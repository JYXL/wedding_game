#!/bin/sh
set -eu
cd "$(dirname "$0")"
command -v docker >/dev/null || { echo 'Install Docker Engine and Compose v2 first.' >&2; exit 1; }
docker compose version >/dev/null
[ -f .env ] || { echo 'Copy .env.example to .env and edit WG_DOMAIN and ACME_EMAIL.' >&2; exit 1; }
if grep -Eq '^(WG_DOMAIN=games\.example\.com|ACME_EMAIL=you@example\.com)$' .env; then echo 'Replace sample domain and email in .env.' >&2; exit 1; fi
umask 077
if [ ! -e server_token ]; then
    command -v openssl >/dev/null || { echo 'Install openssl first.' >&2; exit 1; }
    openssl rand -hex 32 > server_token
fi
chmod 600 server_token
if ! grep -Eq '^[0-9a-fA-F]{64}$' server_token; then echo 'Invalid server_token; expected 64 hex characters.' >&2; exit 1; fi
docker compose config --quiet
docker compose up -d
printf '%s\n' 'Cloud services started. Check docker compose logs -f.' 'Securely transfer server_token to your Windows client. Never publish the token.'
