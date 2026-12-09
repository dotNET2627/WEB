#!/usr/bin/env bash
set -euo pipefail

STAGING_HTTP_PORT="${STAGING_HTTP_PORT:-8080}"
MONGO_ROOT_PASSWORD="${MONGO_ROOT_PASSWORD:-Staging_Mongo_S3cret_2026!}"
REDIS_PASSWORD="${REDIS_PASSWORD:-Staging_Redis_S3cret_2026!}"
JWT_SECRET_KEY="${JWT_SECRET_KEY:-Staging_JwtSecretKeyWithAtLeast32Characters_2026!}"
FRONTEND_ORIGIN="${FRONTEND_ORIGIN:-http://localhost:${STAGING_HTTP_PORT},https://*.trycloudflare.com}"

echo "==> Writing .env.staging..."
cat > .env.staging <<EOF
MONGO_ROOT_PASSWORD=${MONGO_ROOT_PASSWORD}
REDIS_PASSWORD=${REDIS_PASSWORD}
JWT_SECRET_KEY=${JWT_SECRET_KEY}
FRONTEND_ORIGIN=${FRONTEND_ORIGIN}
STAGING_HTTP_PORT=${STAGING_HTTP_PORT}
EOF

echo "==> Building and starting Staging backend, frontend, and databases..."
docker compose -f docker-compose.staging.yml --env-file .env.staging up -d --build --remove-orphans api frontend

echo "==> Recreating Nginx proxy (refreshes container DNS & healthcheck)..."
docker compose -f docker-compose.staging.yml --env-file .env.staging up -d --force-recreate --no-deps proxy

echo "==> Waiting for local Nginx proxy /health (http://127.0.0.1:${STAGING_HTTP_PORT}/health)..."
API_READY=0
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${STAGING_HTTP_PORT}/health" >/dev/null 2>&1; then
    API_READY=1
    echo "    API health check passed!"
    break
  fi
  echo "    Waiting for API... ($i/30)"
  sleep 3
done

if [ "$API_READY" -ne 1 ]; then
  echo "ERROR: Staging API failed health check."
  docker compose -f docker-compose.staging.yml --env-file .env.staging logs --tail=60 api proxy
  exit 1
fi

echo "==> Verifying Next.js Frontend (http://127.0.0.1:${STAGING_HTTP_PORT}/login)..."
FE_READY=0
for i in $(seq 1 20); do
  HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${STAGING_HTTP_PORT}/login" || echo "000")
  if [ "$HTTP_CODE" = "200" ] || [ "$HTTP_CODE" = "307" ] || [ "$HTTP_CODE" = "308" ]; then
    FE_READY=1
    echo "    Frontend check passed (HTTP ${HTTP_CODE})!"
    break
  fi
  echo "    Waiting for Frontend... ($i/20, status=${HTTP_CODE})"
  sleep 3
done

if [ "$FE_READY" -ne 1 ]; then
  echo "ERROR: Staging Frontend failed check."
  docker compose -f docker-compose.staging.yml --env-file .env.staging logs --tail=60 frontend proxy
  exit 1
fi

echo "==> Starting/refreshing Cloudflare Quick Tunnel..."
docker compose -f docker-compose.staging.yml --env-file .env.staging up -d --force-recreate --no-deps tunnel

echo "==> Extracting free HTTPS Cloudflare Quick Tunnel URL..."
TUNNEL_URL=""
for i in $(seq 1 20); do
  TUNNEL_URL=$(docker logs dental_staging_tunnel 2>&1 | grep -Eo 'https://[a-zA-Z0-9-]+\.trycloudflare\.com' | tail -n 1 || true)
  if [ -n "$TUNNEL_URL" ]; then
    echo "    Tunnel URL: ${TUNNEL_URL}"
    break
  fi
  echo "    Waiting for Cloudflare Tunnel URL... ($i/20)"
  sleep 2
done

if [ -z "$TUNNEL_URL" ]; then
  echo "WARNING: Could not extract trycloudflare.com URL from logs. Local URL still available."
  TUNNEL_URL="http://localhost:${STAGING_HTTP_PORT}"
fi

echo "==> Pruning old unused Docker images to save disk space..."
docker image prune -f >/dev/null 2>&1 || true

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "staging_url=${TUNNEL_URL}" >> "${GITHUB_OUTPUT}"
  echo "local_url=http://localhost:${STAGING_HTTP_PORT}" >> "${GITHUB_OUTPUT}"
fi

echo "==> Staging deploy completed successfully: ${TUNNEL_URL}"
