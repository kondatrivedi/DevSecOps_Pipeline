# DevSecOps Pipeline – TaskFlow

[![CI](https://github.com/kondatrivedi/DevSecOps_Pipeline/actions/workflows/ci.yml/badge.svg)](https://github.com/kondatrivedi/DevSecOps_Pipeline/actions/workflows/ci.yml)
[![Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=kondatrivedi_DevSecOps_Pipeline&metric=alert_status)](https://sonarcloud.io/summary/overall?id=kondatrivedi_DevSecOps_Pipeline)

An end-to-end **DevSecOps pipeline** for a MERN task-manager app (**TaskFlow**). Every push is linted, analysed, tested and scanned for vulnerabilities **before** an image can reach a registry. The app is deployed to **AWS EC2** (Docker Compose, via SSM) and **Amazon EKS** (Helm + ArgoCD GitOps), with all infrastructure in **Terraform** and monitoring with **Prometheus + Grafana**.

I built this from scratch to learn how production pipelines work, including how they break. Each phase ended with a **Break & Fix** lab, and I documented the real incidents I hit (see [Lessons learned](docs/LESSONS.md)).

> 🎥 **Demo video:** _add link here_

---

## Architecture

![Architecture](docs/images/architecture.png)

_Editable source: [`docs/architecture.drawio`](docs/architecture.drawio) (open in [diagrams.net](https://app.diagrams.net))._

### How it works

1. **Push.** I push code to GitHub. The repo holds everything: app code, Dockerfiles, the Helm chart, Terraform and the workflow. Git is the single source of truth.
2. **Lint.** `actionlint` + `shellcheck` check the workflow and its shell scripts, so mistakes like a trailing space after `\` are caught before anything runs.
3. **Static analysis.** SonarQube Cloud scans the code for bugs, security hotspots and code smells. Its **quality gate** can fail the pipeline.
4. **Test.** The backend's API tests run with Node's test runner and **Supertest** against a real **MongoDB service container**, a throwaway database for every run.
5. **Build and scan.** Both images are built, then **Trivy** scans them and **fails the build on CRITICAL vulnerabilities**. An **SBOM** (CycloneDX) lists every package in each image.
6. **Push.** Only images that pass every gate are pushed to **Docker Hub** and **Amazon ECR**, tagged with the **commit SHA** and `latest`. AWS access uses **GitHub OIDC**: short-lived credentials, no access keys stored anywhere.
7. **Deploy, environment A (EC2).** The deploy job finds the server **by tag** and runs `docker compose pull && up -d` through **AWS SSM**: no SSH and no open port 22 needed for deploys. If no server is running, it skips with a warning.
8. **Deploy, environment B (EKS).** **ArgoCD** watches the Helm chart in Git and syncs the cluster automatically. A change is a commit; a rollback is a `git revert`. Manual `kubectl` changes are undone (self-heal).
9. **Run.** Users hit Nginx (React app + security headers), which proxies `/api` to the Express backend, which talks to MongoDB. On EKS, a Load Balancer sits in front, and the nodes run in private subnets behind a NAT gateway.
10. **Observe.** Prometheus collects cluster metrics (kube-state-metrics), Grafana shows dashboards, and a custom alert **`TaskflowBackendDown`** fires when the backend has no available pods.
11. **Attack.** **OWASP ZAP** runs a baseline scan against the running app to find runtime issues like missing security headers.

### Security layers

| Layer | Tool | What it catches |
|---|---|---|
| Workflow & scripts | actionlint, shellcheck | Broken workflow syntax, unsafe or broken shell |
| Code (SAST) | SonarQube Cloud | Bugs, security hotspots, code smells |
| Dependencies & images (SCA) | Trivy + SBOM | Known CVEs in OS packages and npm modules |
| Running app (DAST) | OWASP ZAP | Missing headers, info leaks, runtime misconfig |
| Cloud access | GitHub OIDC + IAM | No long-lived keys; role scoped to this repo and branch |
| Secrets | Kubernetes Secret, GitHub Secrets | Nothing sensitive in Git |
| Least privilege | Tag-scoped IAM policy, security groups | Deploy role can only reach the tagged server; SSH only from my IP |

---

## Tech stack

| Area | Tools |
|---|---|
| App | React (Vite), Node.js, Express, MongoDB, Mongoose |
| Containers | Docker (multi-stage builds), Docker Compose, Nginx reverse proxy |
| CI/CD | GitHub Actions, Docker Hub, Amazon ECR, AWS SSM |
| Infrastructure as Code | Terraform (S3 remote state with locking, 3 separate states), terraform-aws-modules (VPC, EKS) |
| Kubernetes | Docker Desktop Kubernetes, Amazon EKS, Helm, ArgoCD |
| Security | SonarQube Cloud, Trivy, CycloneDX SBOM, OWASP ZAP, actionlint, shellcheck |
| Monitoring | Prometheus, Grafana, Alertmanager (kube-prometheus-stack) |
| Cloud | AWS: VPC, EC2, IAM, OIDC, S3, ECR, EKS, ELB, NAT Gateway, SSM, CloudTrail |

---

## Repository structure

```
.
├── .github/workflows/ci.yml   # The pipeline: lint, sonar, backend, frontend, deploy
├── backend/                   # Express API, Dockerfile, tests/
├── frontend/                  # React app, Dockerfile, nginx.conf (security headers)
├── compose.yaml               # Local and EC2 stack: frontend, backend, mongo
├── infra/                     # Terraform: EC2 environment (VPC, SG, IAM, EC2)
│   ├── ecr/                   # Terraform: ECR repositories (long-lived)
│   └── eks/                   # Terraform: EKS cluster + VPC (temporary)
├── k8s/                       # Plain Kubernetes manifests (reference)
├── helm/taskflow/             # Helm chart + values-eks.yaml
├── argocd/                    # ArgoCD Application
├── monitoring/                # Prometheus alert rules
├── sonar-project.properties   # SonarQube Cloud config
└── docs/                      # Architecture diagram, lessons learned, screenshots
```

---

## Run it locally

**Requirements:** Docker Desktop.

```bash
git clone https://github.com/kondatrivedi/DevSecOps_Pipeline.git
cd DevSecOps_Pipeline
docker compose up -d --build
```

Open **http://localhost:8080**.

**Run the API tests** (needs a MongoDB):

```bash
docker run -d --name test-mongo -p 27017:27017 mongo:7
cd backend && npm ci && npm test
docker rm -f test-mongo
```

**Run a ZAP baseline scan** against the running stack (Git Bash on Windows):

```bash
MSYS_NO_PATHCONV=1 docker run --rm --network devsecops_pipeline_default \
  -v "$(pwd -W):/zap/wrk" ghcr.io/zaproxy/zaproxy:stable \
  zap-baseline.py -t http://frontend -r zap-report.html
```

---

## Deploy to AWS

> ⚠️ EKS costs money (~$0.27/hour for this setup: control plane, NAT gateway, nodes). I create it only when needed and destroy it the same day.

**1. ECR (once, long-lived)**

```bash
cd infra/ecr && terraform init && terraform apply
```

**2a. EC2 environment**

```bash
cd infra && terraform init && terraform apply
```

`user_data` installs Docker, writes the Compose file and starts the app. After that, every push to `main` deploys automatically through SSM.

**2b. EKS environment**

```bash
cd infra/eks && terraform init && terraform apply      # ~15–20 min
aws eks update-kubeconfig --region ap-south-1 --name devsecops-eks

kubectl create namespace taskflow
kubectl create secret generic backend-secret -n taskflow \
  --from-literal=MONGO_URI=mongodb://mongo:27017/taskflow

kubectl create namespace argocd
kubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl apply -f argocd/taskflow-app.yaml
kubectl get svc frontend -n taskflow                   # EXTERNAL-IP = app URL
```

**Destroy (in this order)**

```bash
kubectl delete -f argocd/taskflow-app.yaml
kubectl delete namespace taskflow      # removes the Load Balancer
cd infra/eks && terraform destroy
```

Kubernetes creates the Load Balancer outside Terraform, so it must be deleted first, or the VPC can't be destroyed.

---

## Monitoring

On local Kubernetes (Docker Desktop):

```bash
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm install monitoring prometheus-community/kube-prometheus-stack -n monitoring --create-namespace
kubectl apply -f monitoring/taskflow-alerts.yaml
```

The alert `TaskflowBackendDown` fires when the backend deployment has 0 available pods for 1 minute.

---

## Screenshots

| | |
|---|---|
| ![Pipeline](docs/images/pipeline-green.png) **Green pipeline**: all gates passed | ![Trivy](docs/images/trivy-blocked.png) **Trivy blocking a vulnerable image** |
| ![SonarQube](docs/images/sonarcloud.png) **SonarQube Cloud quality gate** | ![ArgoCD](docs/images/argocd-synced.png) **ArgoCD Healthy & Synced on EKS** |
| ![Alert](docs/images/alert-firing.png) **Prometheus alert firing** | ![ZAP](docs/images/zap-before-after.png) **ZAP: 8 → 4 warnings after adding headers** |

---

## Lessons learned

I hit **60+ real issues** while building this. The best ones are in **[docs/LESSONS.md](docs/LESSONS.md)**, for example:

- Debugging a GitHub OIDC trust policy by printing the actual token claims
- An EKS node group stuck in CREATING because of the account's Free-plan instance limits
- A dependency downgrade that fixed the tests but added a **critical CVE**, which Trivy caught before the push
- Terraform state recovery after credentials expired in the middle of an apply

---

## What I'd add next

- Persistent MongoDB on EKS (EBS CSI driver) or a managed database
- HTTPS with a domain and ACM certificate
- CI updating the image tag in Git (full GitOps, no `latest`)
- ZAP as a CI job against a temporary environment
- Pin GitHub Actions to commit SHAs (supply-chain hardening)

---

**Author:** Trivedi Konda · [LinkedIn](https://www.linkedin.com/in/trivedi-konda)