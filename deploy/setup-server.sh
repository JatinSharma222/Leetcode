#!/bin/bash
# One-time setup for a fresh Ubuntu 24.04 server. Safe to run again.
#   sudo bash setup-server.sh judge.example.com
set -euo pipefail

DOMAIN="${1:?Usage: sudo bash setup-server.sh <domain>}"
APP_DIR=/srv/judge
OWNER="${SUDO_USER:-ubuntu}"

[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
# The worker container runs as uid 1000 and writes to $APP_DIR/tmp
[ "$(id -u "$OWNER")" = 1000 ] || { echo "Run this as the default 'ubuntu' user (uid 1000)."; exit 1; }

echo "==> Swap (2 GB)"
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
fi
grep -qx /swapfile <<< "$(swapon --show=NAME --noheadings)" || swapon /swapfile
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab

echo "==> Docker"
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2 curl openssl
usermod -aG docker "$OWNER"
if [ ! -f /etc/docker/daemon.json ]; then
  mkdir -p /etc/docker
  echo '{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }' > /etc/docker/daemon.json
  systemctl restart docker
fi
systemctl enable docker

echo "==> $APP_DIR"
install -d -o "$OWNER" -g "$OWNER" "$APP_DIR"
install -d -o "$OWNER" -g "$OWNER" -m 700 "$APP_DIR/tmp"
if [ ! -f "$APP_DIR/.env" ]; then
  (
    umask 077
    cat > "$APP_DIR/.env" <<ENV
DOMAIN=$DOMAIN
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 32)
DOCKER_GID=$(getent group docker | cut -d: -f3)
WORKER_CONCURRENCY=1
ENV
  )
  chown "$OWNER:$OWNER" "$APP_DIR/.env"
else
  echo "Keeping the existing .env"
fi

echo "Done. The server is ready for the Deploy workflow."
