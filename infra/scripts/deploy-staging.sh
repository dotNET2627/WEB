#!/usr/bin/env bash
set -euo pipefail

# Strip trailing CR/LF from a value and validate that no control characters or
# leading/trailing whitespace remain. Never prints the secret value.
sanitize_secret() {
  local name="$1"
  local raw="${!name-}"

  # Strip trailing CR and LF (e.g. from Windows CRLF files or copy-pasted secrets)
  while [[ "$raw" == *$'\r' || "$raw" == *$'\n' ]]; do
    raw="${raw%$'\r'}"
    raw="${raw%$'\n'}"
  done

  if [[ -z "$raw" ]]; then
    echo "ERROR: Required secret ${name} is missing or empty." >&2
    exit 1
  fi

  # Reject embedded CR/LF/control characters (ASCII < 0x20 or 0x7F; rejected by MongoDB SASLprep)
  if printf '%s' "$raw" | LC_ALL=C grep -q '[[:cntrl:]]'; then
    echo "ERROR: Secret ${name} contains prohibited control characters (CR/LF/control)." >&2
    exit 1
  fi

  # Reject accidental leading or trailing whitespace
  if [[ "$raw" =~ ^[[:space:]] || "$raw" =~ [[:space:]]$ ]]; then
    echo "ERROR: Secret ${name} contains leading or trailing whitespace." >&2
    exit 1
  fi

  printf -v "$name" '%s' "$raw"
}

sanitize_config() {
  local name="$1"
  local raw="${!name-}"
  raw="${raw//$'\r'/}"
  raw="${raw//$'\n'/}"
  printf -v "$name" '%s' "$raw"
}

# Pure-bash RFC 3986 percent-encoder for MongoDB URI userinfo passwords
urlencode_rfc3986() {
  local LC_ALL=C
  local input="$1"
  local out=""
  local i ch
  for ((i = 0; i < ${#input}; i++)); do
    ch="${input:i:1}"
    case "$ch" in
      [a-zA-Z0-9.~_-]) out+="$ch" ;;
      *) printf -v out '%s%%%02X' "$out" "'$ch" ;;
    esac
  done
  printf '%s' "$out"
}

# MongoDB replica set keyfile (persistent on host/self-hosted runner; never regenerated if present)
MONGO_KEYFILE_PATH="${MONGO_KEYFILE_PATH:-$HOME/.config/dental-staging/mongo-keyfile}"
sanitize_config MONGO_KEYFILE_PATH

mkdir -p "$(dirname "$MONGO_KEYFILE_PATH")"

if [[ ! -f "$MONGO_KEYFILE_PATH" ]]; then
  echo "==> Creating persistent MongoDB replica set keyfile at ${MONGO_KEYFILE_PATH}..."
  umask 077
  openssl rand -base64 756 > "$MONGO_KEYFILE_PATH"
fi

chmod 600 "$MONGO_KEYFILE_PATH"

if [[ ! -s "$MONGO_KEYFILE_PATH" ]]; then
  echo "ERROR: MongoDB keyfile is missing or empty at ${MONGO_KEYFILE_PATH}." >&2
  exit 1
fi

STAGING_HTTP_PORT="${STAGING_HTTP_PORT:-8080}"
sanitize_config STAGING_HTTP_PORT
if [[ ! "$STAGING_HTTP_PORT" =~ ^[0-9]+$ ]]; then
  echo "ERROR: STAGING_HTTP_PORT must be a numeric port." >&2
  exit 1
fi

sanitize_secret MONGO_ROOT_PASSWORD
sanitize_secret REDIS_PASSWORD
sanitize_secret JWT_SECRET_KEY

if (( $(printf '%s' "$JWT_SECRET_KEY" | wc -c) < 32 )); then
  echo "ERROR: JWT_SECRET_KEY must be at least 32 bytes." >&2
  exit 1
fi

MONGO_ROOT_PASSWORD_ENCODED="$(urlencode_rfc3986 "$MONGO_ROOT_PASSWORD")"
FRONTEND_ORIGIN="${FRONTEND_ORIGIN:-http://localhost:${STAGING_HTTP_PORT},https://*.trycloudflare.com}"
sanitize_config FRONTEND_ORIGIN

# Export sanitized variables so Docker Compose never inherits stale CR-contaminated shell env vars
export MONGO_KEYFILE_PATH
export MONGO_ROOT_PASSWORD
export MONGO_ROOT_PASSWORD_ENCODED
export REDIS_PASSWORD
export JWT_SECRET_KEY
export FRONTEND_ORIGIN
export STAGING_HTTP_PORT

echo "==> Writing .env.staging (LF-only, mode 600)..."
(
  umask 077
  cat > .env.staging.tmp <<EOF
MONGO_KEYFILE_PATH=${MONGO_KEYFILE_PATH}
MONGO_ROOT_PASSWORD=${MONGO_ROOT_PASSWORD}
MONGO_ROOT_PASSWORD_ENCODED=${MONGO_ROOT_PASSWORD_ENCODED}
REDIS_PASSWORD=${REDIS_PASSWORD}
JWT_SECRET_KEY=${JWT_SECRET_KEY}
FRONTEND_ORIGIN=${FRONTEND_ORIGIN}
STAGING_HTTP_PORT=${STAGING_HTTP_PORT}
EOF
  mv -f .env.staging.tmp .env.staging
  chmod 600 .env.staging 2>/dev/null || true
)

echo "==> Validating Docker Compose staging configuration..."
docker compose -f docker-compose.staging.yml --env-file .env.staging config --quiet

echo "==> Building and starting Staging databases, replica-set init, backend, and frontend..."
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

echo "==> Verifying Next.js Frontend (http://127.0.0.1:${STAGING_HTTP_PORT}/dental/login)..."
FE_READY=0
for i in $(seq 1 20); do
  HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${STAGING_HTTP_PORT}/dental/login" || echo "000")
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
