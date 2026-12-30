# Setup guide

## Run locally

**Requirements:** Docker Desktop.

```bash
git clone https://github.com/kondatrivedi/DevSecOps_Pipeline.git
cd DevSecOps_Pipeline
docker compose up -d --build
```

Open **http://localhost:8080**.

**API tests** (need a MongoDB):

```bash
docker run -d --name test-mongo -p 27017:27017 mongo:7
cd backend && npm ci && npm test
docker rm -f test-mongo
```

**OWASP ZAP baseline scan** of the running stack (Git Bash on Windows):

```bash
MSYS_NO_PATHCONV=1 docker run --rm --network devsecops_pipeline_default \
  -v "$(pwd -W):/zap/wrk" ghcr.io/zaproxy/zaproxy:stable \
  zap-baseline.py -t http://frontend -r zap-report.html
```

## Deploy to AWS

> ⚠️ EKS costs money (~$0.27/hour for this setup). Create it only when needed and destroy it the same day.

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

## Destroy (in this order)

```bash
kubectl delete -f argocd/taskflow-app.yaml
kubectl delete namespace taskflow      # removes the Load Balancer
cd infra/eks && terraform destroy
```

Kubernetes creates the Load Balancer outside Terraform, so it must be deleted first, or the VPC can't be destroyed.

## Monitoring (local Kubernetes)

```bash
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm install monitoring prometheus-community/kube-prometheus-stack -n monitoring --create-namespace
kubectl apply -f monitoring/taskflow-alerts.yaml
```

`TaskflowBackendDown` fires when the backend deployment has 0 available pods for 1 minute.

## Repository structure

```
.github/workflows/ci.yml   pipeline: lint, sonar, backend, frontend, deploy
backend/                   Express API, Dockerfile, tests/
frontend/                  React app, Dockerfile, nginx.conf (security headers)
compose.yaml               local and EC2 stack
infra/                     Terraform: EC2 environment
infra/ecr/                 Terraform: ECR repositories (long-lived)
infra/eks/                 Terraform: EKS cluster + VPC (temporary)
helm/taskflow/             Helm chart + values-eks.yaml
argocd/                    ArgoCD Application
monitoring/                Prometheus alert rules
k8s/                       plain manifests (reference)
docs/                      architecture diagram, lessons, setup, screenshots
```