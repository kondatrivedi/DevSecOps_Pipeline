# DevSecOps Pipeline – TaskFlow

[![CI](https://github.com/kondatrivedi/DevSecOps_Pipeline/actions/workflows/ci.yml/badge.svg)](https://github.com/kondatrivedi/DevSecOps_Pipeline/actions/workflows/ci.yml)
[![Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=kondatrivedi_DevSecOps_Pipeline&metric=alert_status)](https://sonarcloud.io/summary/overall?id=kondatrivedi_DevSecOps_Pipeline)

An end-to-end **DevSecOps pipeline** for a MERN task app. Every push is linted, analysed, tested and scanned **before** an image can reach a registry. The app runs on **AWS EC2** (Docker Compose via SSM) and **Amazon EKS** (Helm + ArgoCD GitOps), with all infrastructure in **Terraform** and monitoring in **Prometheus + Grafana**.

Built from scratch, with a **Break & Fix** lab after every phase and **60+ real incidents** documented.

> 🎥 **Demo video:** _add link here_

## Architecture

![Architecture](docs/images/architecture.png)

1. **Push** to GitHub. The repo holds the app, Dockerfiles, Helm chart, Terraform and the workflow.
2. **Lint**: actionlint + shellcheck check the workflow and its scripts.
3. **SAST**: SonarQube Cloud quality gate.
4. **Test**: API tests against a real MongoDB service container.
5. **Build + scan**: Trivy fails the build on CRITICAL vulnerabilities; an SBOM lists every package.
6. **Push** to Docker Hub and ECR, only if every gate passed. AWS access via **GitHub OIDC**, no stored keys.
7. **Deploy**: EC2 through **SSM** (no SSH), or EKS through **ArgoCD** watching Git.
8. **Observe**: Prometheus alert `TaskflowBackendDown` fires when the backend has no pods.
9. **Attack**: OWASP ZAP scans the running app (DAST).

## Security layers

| Layer | Tool |
|---|---|
| Workflow & scripts | actionlint, shellcheck |
| Code (SAST) | SonarQube Cloud |
| Dependencies & images (SCA) | Trivy + CycloneDX SBOM |
| Running app (DAST) | OWASP ZAP |
| Cloud access | GitHub OIDC + scoped IAM role |
| Secrets | GitHub Secrets, Kubernetes Secrets (nothing in Git) |

## Tech stack

**App:** React, Node.js, Express, MongoDB · **Containers:** Docker, Compose, Nginx · **CI/CD:** GitHub Actions, Docker Hub, ECR, SSM · **IaC:** Terraform (S3 remote state, locking) · **Kubernetes:** EKS, Helm, ArgoCD · **Monitoring:** Prometheus, Grafana, Alertmanager · **AWS:** VPC, EC2, IAM, S3, ECR, EKS, ELB, NAT, CloudTrail

## Screenshots

| | |
|---|---|
| ![Pipeline](docs/images/pipeline-green.png) **All gates green** | ![Trivy](docs/images/trivy-blocked.png) **Trivy blocking a vulnerable image** |
| ![SonarQube](docs/images/sonar-cloud.png) **SonarQube Cloud quality gate** | ![ArgoCD](docs/images/argocd-sync.png) **ArgoCD Healthy & Synced on EKS** |
| ![EKS](docs/images/eks-app.png) **App on EKS: pods from ECR, served via Load Balancer** | ![Alert](docs/images/alert-firing.png) **Prometheus alert firing** |
| ![ZAP before](docs/images/zap/zap-before.png) **ZAP before: 8 warnings** | ![ZAP after](docs/images/zap/zap-after.png) **ZAP after security headers: 4 warnings** |


## Lessons learned

Highlights from **[docs/LESSONS.md](docs/LESSONS.md)**:

- Debugged a GitHub OIDC trust policy by printing the real token claims
- EKS node group stuck in CREATING because of the account's instance-type limits
- A dependency downgrade added a **critical CVE**; Trivy caught it before the push
- Recovered Terraform state after credentials expired mid-apply

## Run it

```bash
git clone https://github.com/kondatrivedi/DevSecOps_Pipeline.git
cd DevSecOps_Pipeline && docker compose up -d --build   # http://localhost:8080
```

AWS deployment (EC2, EKS, ArgoCD), monitoring and teardown: **[docs/SETUP.md](docs/SETUP.md)**

---

**Trivedi Konda** · [LinkedIn](https://www.linkedin.com/in/trivedi-konda)