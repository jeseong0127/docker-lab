#!/bin/bash
# Ubuntu에 Docker Engine과 Docker Compose 플러그인 설치
# 참고: https://docs.docker.com/engine/install/ubuntu/
set -euo pipefail

# 1. Docker 공식 저장소 등록에 필요한 패키지 설치
sudo apt-get update
sudo apt-get install -y ca-certificates curl

# 2. Docker 공식 GPG 키 등록
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

# 3. Docker 공식 저장소 추가
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

# 4. Docker Engine, CLI, Compose 플러그인 설치
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# 5. sudo 없이 docker 명령어를 사용할 수 있도록 현재 사용자를 docker 그룹에 추가
sudo usermod -aG docker "$USER"

echo
echo "Docker 설치 완료. 그룹 설정을 적용하려면 SSH 접속을 끊고 다시 접속하세요."
