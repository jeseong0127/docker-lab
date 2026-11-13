#!/bin/bash
# 메모리가 작은 인스턴스(1GB)를 위한 Swap 2GB 설정
set -euo pipefail

SWAP_FILE=/swapfile
SWAP_SIZE=2G

if swapon --show | grep -q "$SWAP_FILE"; then
  echo "Swap이 이미 설정되어 있습니다."
  swapon --show
  exit 0
fi

sudo fallocate -l "$SWAP_SIZE" "$SWAP_FILE"
sudo chmod 600 "$SWAP_FILE"
sudo mkswap "$SWAP_FILE"
sudo swapon "$SWAP_FILE"

# 재부팅 후에도 Swap 유지
echo "$SWAP_FILE none swap sw 0 0" | sudo tee -a /etc/fstab > /dev/null

echo "Swap 설정 완료"
free -h
