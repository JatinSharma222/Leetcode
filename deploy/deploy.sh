#!/bin/bash
# Runs on the server, called by .github/workflows/deploy.yml.
#   echo "$REGISTRY_TOKEN" | bash deploy.sh <image-prefix> <image-tag> <registry-user>
set -euo pipefail

export IMAGE_PREFIX="$1" IMAGE_TAG="$2"
REGISTRY_USER="$3"
cd /srv/judge

trap 'docker logout ghcr.io >/dev/null 2>&1 || true' EXIT
docker login ghcr.io -u "$REGISTRY_USER" --password-stdin
exec </dev/null

echo "==> Pulling images"
docker compose --profile tools pull --quiet
for language in cpp python javascript; do
  docker pull --quiet "$IMAGE_PREFIX-sandbox-$language:latest"
  docker tag "$IMAGE_PREFIX-sandbox-$language:latest" "leetcode-sandbox-$language"
done

echo "==> Migrating the database"
docker compose up -d --wait postgres redis
docker compose run --rm -T migrate

echo "==> Starting the app"
docker compose up -d --wait --remove-orphans

# Remember the release so manual `docker compose` commands use it too
sed -i '/^IMAGE_PREFIX=/d; /^IMAGE_TAG=/d' .env
printf 'IMAGE_PREFIX=%s\nIMAGE_TAG=%s\n' "$IMAGE_PREFIX" "$IMAGE_TAG" >> .env

echo "==> Scheduling the nightly demo reset"
# 22:30 UTC = 4:00 AM IST. Only touches the demo accounts in seed-demo.ts.
demo_reset='30 22 * * * cd /srv/judge && docker compose run --rm -T migrate bun prisma/seed-demo.ts > demo-reset.log 2>&1 # judge-demo-reset'
{ crontab -l 2>/dev/null | grep -v '# judge-demo-reset$' || true; echo "$demo_reset"; } | crontab -

echo "==> Cleaning up"
# Only app/web images carry this label. A plain `prune -a` would also delete
# the sandbox images, which have no containers between submissions.
docker image prune -af --filter label=judge.prune=true >/dev/null
docker image prune -f >/dev/null
# Sandboxes and scratch folders left behind if a worker was killed mid-job
docker container prune -f --filter until=1h >/dev/null
find tmp -mindepth 1 -maxdepth 1 -name 'sandbox-*' -mmin +60 -exec rm -rf {} +

echo "==> Checking HTTPS (the first deploy waits for the certificate)"
domain="$(sed -n 's/^DOMAIN=//p' .env)"
for _ in $(seq 24); do
  if curl -fsS -m 5 --resolve "$domain:443:127.0.0.1" "https://$domain/health"; then
    echo
    echo "Deployed $IMAGE_TAG to https://$domain"
    exit 0
  fi
  sleep 5
done
echo "The app is running but https://$domain/health failed. Check DNS, then: docker compose logs web"
exit 1
