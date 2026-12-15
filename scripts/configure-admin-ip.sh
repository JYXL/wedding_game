#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
INPUT_IP="${1:-}"
PUBLIC_PORT="${WG_PUBLIC_PORT:-3000}"
GATEWAY_PORT="${WG_GATEWAY_PORT:-3002}"
BACKEND_PORT="${WG_BACKEND_PORT:-3001}"

if [[ "$EUID" -ne 0 ]]; then
  echo 'Run with sudo: sudo bash scripts/configure-admin-ip.sh [PUBLIC_IPV4]' >&2
  exit 1
fi
if [[ ! -f "$ROOT/package.json" || ! -f "$ROOT/scripts/public-ip.js" ]]; then
  echo 'Run this script from the extracted Wedding Games project.' >&2
  exit 1
fi
if ! command -v apt-get >/dev/null 2>&1 || ! command -v systemctl >/dev/null 2>&1; then
  echo 'Automatic IP HTTPS setup currently supports Debian/Ubuntu with systemd.' >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo 'Node.js is required. Run scripts/install-linux.sh --install-node first.' >&2
  exit 1
fi
if ! systemctl cat wedding-games.service >/dev/null 2>&1; then
  echo 'Wedding Games systemd service is not installed. Run scripts/install-linux.sh first.' >&2
  exit 1
fi
if [[ ! "$PUBLIC_PORT" =~ ^[0-9]+$ || "$PUBLIC_PORT" -lt 3000 || "$PUBLIC_PORT" -gt 3010 ]]; then
  echo 'WG_PUBLIC_PORT must be between 3000 and 3010.' >&2; exit 2
fi
if [[ "$PUBLIC_PORT" != "3000" || "$GATEWAY_PORT" != "3002" || "$BACKEND_PORT" != "3001" ]]; then
  echo 'IP HTTPS mode currently uses public HTTPS 3000, gateway 3002, backend 3001.' >&2
  echo 'Set WG_PUBLIC_PORT=3000, WG_GATEWAY_PORT=3002 and WG_BACKEND_PORT=3001.' >&2
  exit 2
fi

if [[ -n "$INPUT_IP" ]]; then
  PUBLIC_IP="$(node --input-type=module -e 'import {publicIPv4} from "./scripts/public-ip.js"; console.log(publicIPv4(process.argv[1]))' "$INPUT_IP")"
  PIN_IP=1
else
  echo 'Detecting public IPv4 via IPIP and fallback providers...'
  PUBLIC_IP="$(cd "$ROOT" && node --input-type=module -e 'import {detectPublicIP} from "./scripts/public-ip.js"; console.log(await detectPublicIP())')"
  PIN_IP=0
fi

install_caddy_repo() {
  apt-get update
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
  install -d -m 0755 /usr/share/keyrings
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  chmod 0644 /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt -o /etc/apt/sources.list.d/caddy-stable.list
  apt-get update
  apt-get install -y caddy
}

CADDY_VERSION="$(caddy version 2>/dev/null | sed -n '1{s/^v//;s/ .*//;p;}' || true)"
if [[ -z "$CADDY_VERSION" ]] || ! dpkg --compare-versions "$CADDY_VERSION" ge 2.11.1 || ! systemctl cat caddy.service >/dev/null 2>&1; then
  echo 'Installing/upgrading Caddy from the official repository (2.11.1+ required for public IP certificates)...'
  install_caddy_repo
fi
CADDY_VERSION="$(caddy version | sed -n '1{s/^v//;s/ .*//;p;}')"
if ! dpkg --compare-versions "$CADDY_VERSION" ge 2.11.1; then
  echo "Caddy $CADDY_VERSION is too old. Need 2.11.1 or newer for Let's Encrypt IP certificates." >&2
  exit 1
fi

ENV_FILE="$ROOT/.env.linux"
mkdir -p "$(dirname "$ENV_FILE")"
tmp="$(mktemp)"
if [[ -f "$ENV_FILE" ]]; then
  grep -vE '^(WG_PUBLIC_IP|WG_PUBLIC_ORIGIN|WG_PUBLIC_PORT|WG_GATEWAY_PORT|WG_BACKEND_PORT|WG_ADMIN_PUBLIC|WG_ADMIN_REQUIRE_HTTPS)=' "$ENV_FILE" > "$tmp" || true
fi
{
  if [[ "$PIN_IP" -eq 1 ]]; then printf 'WG_PUBLIC_IP=%s\n' "$PUBLIC_IP"; fi
  printf 'WG_PUBLIC_ORIGIN=https://%s:%s\n' "$PUBLIC_IP" "$PUBLIC_PORT"
  printf 'WG_PUBLIC_PORT=%s\n' "$PUBLIC_PORT"
  printf 'WG_GATEWAY_PORT=%s\n' "$GATEWAY_PORT"
  printf 'WG_BACKEND_PORT=%s\n' "$BACKEND_PORT"
  printf 'WG_ADMIN_PUBLIC=1\n'
  printf 'WG_ADMIN_REQUIRE_HTTPS=1\n'
} >> "$tmp"
APP_USER="${SUDO_USER:-}"
if [[ -z "$APP_USER" || "$APP_USER" == root ]]; then
  APP_USER="$(systemctl show wedding-games.service -p User --value 2>/dev/null || true)"
fi
if [[ -z "$APP_USER" || "$APP_USER" == root ]]; then
  echo 'Could not determine the non-root Wedding Games service user. Run this command with sudo from the user that installed the service.' >&2
  exit 1
fi
APP_GROUP="$(id -gn "$APP_USER")"
install -o "$APP_USER" -g "$APP_GROUP" -m 0600 "$tmp" "$ENV_FILE"
rm -f "$tmp"

install -d -m 0755 /etc/caddy
CADDY_TMP="$(mktemp)"
cat > "$CADDY_TMP" <<CADDY
http://${PUBLIC_IP} {
    redir https://${PUBLIC_IP}:${PUBLIC_PORT}{uri} permanent
}

${PUBLIC_IP}:${PUBLIC_PORT} {
    tls {
        issuer acme {
            profile shortlived
            disable_tlsalpn_challenge
        }
    }
    reverse_proxy 127.0.0.1:${GATEWAY_PORT} {
        header_up X-Forwarded-Proto {scheme}
        header_up X-Real-IP {remote_host}
    }
}
CADDY
caddy validate --config "$CADDY_TMP" --adapter caddyfile
install -o root -g root -m 0644 "$CADDY_TMP" /etc/caddy/Caddyfile
rm -f "$CADDY_TMP"

# Stop the old raw-HTTP gateway before Caddy claims TCP 3000.
systemctl stop wedding-games.service 2>/dev/null || true

if command -v ufw >/dev/null 2>&1; then
  ufw allow 80/tcp comment 'Wedding Games IP certificate HTTP-01 challenge' || true
  ufw allow "${PUBLIC_PORT}/tcp" comment 'Wedding Games HTTPS by public IP' || true
elif command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
  firewall-cmd --permanent --add-port=80/tcp
  firewall-cmd --permanent --add-port="${PUBLIC_PORT}/tcp"
  firewall-cmd --reload
else
  echo 'No active UFW/firewalld detected. Open TCP 80 and 3000 in the cloud security group.'
fi

systemctl enable --now caddy
systemctl restart caddy
systemctl restart wedding-games.service
DATA_DIR="$(sed -n 's/^WG_DATA_DIR=//p' "$ENV_FILE" | tail -n 1)"
DATA_DIR="${DATA_DIR:-data/linux-public}"
if [[ "$DATA_DIR" == /* ]]; then KEY_FILE="$DATA_DIR/admin-token.txt"; else KEY_FILE="$ROOT/$DATA_DIR/admin-token.txt"; fi

cat <<MESSAGE
IP-based HTTPS and remote admin configured.
Public IPv4: ${PUBLIC_IP}
Remote admin: https://${PUBLIC_IP}:${PUBLIC_PORT}/admin
Participant URL: https://${PUBLIC_IP}:${PUBLIC_PORT}

No DNS record or domain is required.
Caddy version: ${CADDY_VERSION}
Certificate: Let's Encrypt IP SAN, shortlived profile (160 hours), automatic renewal.
ACME validation: HTTP-01 on TCP 80; application HTTPS uses TCP ${PUBLIC_PORT}.
Gateway: 127.0.0.1:${GATEWAY_PORT}
Backend/admin: 127.0.0.1:${BACKEND_PORT}

Requirements:
- Cloud security group must allow inbound TCP 80 and ${PUBLIC_PORT}.
- The detected IPv4 must be publicly routable and assigned/routed to this server.
- If the public IP changes, rerun: sudo bash scripts/configure-admin-ip.sh
- Read admin key on the server: ${KEY_FILE}
MESSAGE
