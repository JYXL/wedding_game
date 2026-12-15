#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
DOMAIN="${1:-}"

if [[ -z "$DOMAIN" ]]; then
  echo "Usage: sudo bash scripts/configure-admin-https.sh games.example.com" >&2
  exit 2
fi
if [[ ! "$DOMAIN" =~ ^([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$ ]]; then
  echo 'Provide a valid fully-qualified DNS hostname, not an IP address.' >&2
  exit 2
fi
if [[ "$EUID" -ne 0 ]]; then
  echo 'Run this script with sudo so it can install/configure Caddy and firewall rules.' >&2
  exit 1
fi
if ! command -v systemctl >/dev/null 2>&1 || ! command -v apt-get >/dev/null 2>&1; then
  echo 'Automatic Caddy setup currently supports systemd-based Debian/Ubuntu systems.' >&2
  exit 1
fi

if ! command -v caddy >/dev/null 2>&1; then
  apt-get update
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
  install -d -m 0755 /usr/share/keyrings
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  chmod 0644 /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt -o /etc/apt/sources.list.d/caddy-stable.list
  apt-get update
  apt-get install -y caddy
fi

install -d -m 0755 /etc/caddy
cat > /etc/caddy/Caddyfile <<CADDY
${DOMAIN} {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3002 {
        header_up X-Forwarded-Proto {scheme}
        header_up X-Real-IP {remote_host}
    }
}
CADDY
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile

# Persist the canonical HTTPS origin for QR generation and remote admin links.
ENV_FILE="$ROOT/.env.linux"
mkdir -p "$(dirname "$ENV_FILE")"
tmp="$(mktemp)"
if [[ -f "$ENV_FILE" ]]; then
  grep -vE '^(WG_PUBLIC_IP|WG_PUBLIC_ORIGIN|WG_PUBLIC_PORT|WG_GATEWAY_PORT|WG_BACKEND_PORT|WG_ADMIN_PUBLIC|WG_ADMIN_REQUIRE_HTTPS)=' "$ENV_FILE" > "$tmp" || true
fi
{
  printf 'WG_PUBLIC_ORIGIN=https://%s\n' "$DOMAIN"
  printf 'WG_PUBLIC_PORT=3000\n'
  printf 'WG_GATEWAY_PORT=3002\n'
  printf 'WG_BACKEND_PORT=3001\n'
  printf 'WG_ADMIN_PUBLIC=1\n'
  printf 'WG_ADMIN_REQUIRE_HTTPS=1\n'
} >> "$tmp"
install -o "${SUDO_USER:-root}" -g "$(id -gn "${SUDO_USER:-root}")" -m 0600 "$tmp" "$ENV_FILE"
rm -f "$tmp"

if command -v ufw >/dev/null 2>&1; then
  ufw allow 80/tcp comment 'Wedding Games HTTPS certificate HTTP challenge' || true
  ufw allow 443/tcp comment 'Wedding Games HTTPS and remote admin' || true
elif command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
  firewall-cmd --permanent --add-service=http
  firewall-cmd --permanent --add-service=https
  firewall-cmd --reload
else
  echo 'No active UFW/firewalld detected. Open TCP 80 and 443 in the cloud security group.'
fi

systemctl enable --now caddy
systemctl reload caddy
if systemctl is-active --quiet wedding-games.service; then
  systemctl restart wedding-games.service
fi

cat <<MESSAGE
Caddy HTTPS reverse proxy configured.
Domain: https://${DOMAIN}
Remote admin: https://${DOMAIN}/admin
Public QR origin: https://${DOMAIN}

Requirements:
- DNS A record for ${DOMAIN} must point to this Linux server's public IPv4.
- Cloud security group must allow TCP 80 and 443.
- Caddy listens on public TCP 443; gateway is 127.0.0.1:3002; backend/admin remains 127.0.0.1:3001.
- Remote admin page is served over HTTPS. Admin APIs require the 32+ character admin bearer token.
- Read the key on the server: ${ROOT}/data/linux-public/admin-token.txt
MESSAGE
