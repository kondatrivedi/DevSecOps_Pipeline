#!/bin/bash
set -e

# Swap memory (1 GB RAM instance)
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

# Docker
apt-get update
apt-get install -y docker.io docker-compose-v2
usermod -aG docker ubuntu
systemctl enable --now docker

# App
mkdir -p /home/ubuntu/app
cat > /home/ubuntu/app/compose.yaml <<'EOF'
services:
  mongo:
    image: mongo:7
    restart: unless-stopped
    volumes:
      - mongo-data:/data/db

  backend:
    image: trivedi199922/devsecops-backend:latest
    restart: unless-stopped
    environment:
      MONGO_URI: mongodb://mongo:27017/taskflow
      PORT: 5000
    depends_on:
      - mongo

  frontend:
    image: trivedi199922/devsecops-frontend:latest
    restart: unless-stopped
    ports:
      - "80:80"
    depends_on:
      - backend

volumes:
  mongo-data:
EOF
chown -R ubuntu:ubuntu /home/ubuntu/app

cd /home/ubuntu/app
docker compose up -d