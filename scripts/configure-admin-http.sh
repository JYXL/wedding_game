#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
INPUT_IP="${1:-}"
PUBLIC_PORT="${WG_PUBLIC_PORT:-3000}"
GATEWAY_PORT="${WG_GATEWAY_PORT:-3000}"
BACKEND_PORT="${WG_BACKEND_PORT:-3001}"

if [[ "$EUID" -ne 0 ]]; then
  echo 'Run with sudo: sudo bash scripts/configure-admin-http.sh [PUBLIC_IPV4]' >&2
  exit 1
fi
if [[ ! -f "$ROOT/package.json" || ! -f "$ROOT/scripts/public-ip.js" ]]; then
  echo 'Run this script from the extracted Wedding Games project.' >&2
  exit 1
fi
if ! command -v systemctl >/dev/null 2>&1; then
  echo 'systemd is required. Install the Linux service first.' >&2
  exit 1
fi
if ! systemctl cat wedding-games.service >/dev/null 2>&1; then
  echo 'Wedding Games systemd service is not installed. Run scripts/install-linux.sh first.' >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo 'Node.js is required. Run scripts/install-linux.sh --install-node first.' >&2
  exit 1
fi
if [[ "$PUBLIC_PORT" != "3000" || "$GATEWAY_PORT" != "3000" || "$BACKEND_PORT" != "3001" ]]; then
  echo 'HTTP public-IP mode currently uses gateway/public port 3000 and loopback backend 3001.' >&2
  echo 'Set WG_PUBLIC_PORT=3000, WG_GATEWAY_PORT=3000 and WG_BACKEND_PORT=3001.' >&2
  exit 2
fi

if [[ -n "$INPUT_IP" ]]; then
  PUBLIC_IP="$(node --input-type=module -e 'import {publicIPv4} from "./scripts/public-ip.js"; console.log(publicIPv4(process.argv[1]))' "$INPUT_IP")"
  PIN_IP=1
else
  echo 'Detecting public IPv4 via IPIP and fallback providers...'
  PUBLIC_IP="$(node --input-type=module -e 'import {detectPublicIP} from "./scripts/public-ip.js"; console.log(await detectPublicIP())')"
  PIN_IP=0
fi

APP_USER="${SUDO_USER:-}"
if [[ -z "$APP_USER" || "$APP_USER" == root ]]; then
  APP_USER="$(systemctl show wedding-games.service -p User --value 2>/dev/null || true)"
fi
if [[ -z "$APP_USER" || "$APP_USER" == root ]]; then
  echo 'Could not determine the non-root Wedding Games service user. Run this command with sudo from the user that installed the service.' >&2
  exit 1
fi
APP_GROUP="$(id -gn "$APP_USER")"
ENV_FILE="$ROOT/.env.linux"
mkdir -p "$(dirname "$ENV_FILE")"
tmp="$(mktemp)"
if [[ -f "$ENV_FILE" ]]; then
  grep -vE '^(WG_PUBLIC_IP|WG_PUBLIC_ORIGIN|WG_PUBLIC_PORT|WG_GATEWAY_PORT|WG_BACKEND_PORT|WG_ADMIN_PUBLIC|WG_ADMIN_REQUIRE_HTTPS)=' "$ENV_FILE" > "$tmp" || true
fi
{
  if [[ "$PIN_IP" -eq 1 ]]; then printf 'WG_PUBLIC_IP=%s\n' "$PUBLIC_IP"; fi
  printf 'WG_PUBLIC_ORIGIN=http://%s:%s\n' "$PUBLIC_IP" "$PUBLIC_PORT"
  printf 'WG_PUBLIC_PORT=%s\n' "$PUBLIC_PORT"
  printf 'WG_GATEWAY_PORT=%s\n' "$GATEWAY_PORT"
  printf 'WG_BACKEND_PORT=%s\n' "$BACKEND_PORT"
  printf 'WG_ADMIN_PUBLIC=1\n'
  printf 'WG_ADMIN_REQUIRE_HTTPS=0\n'
} >> "$tmp"
install -o "$APP_USER" -g "$APP_GROUP" -m 0600 "$tmp" "$ENV_FILE"
rm -f "$tmp"

# This mode replaces the local Caddy front door with the raw HTTP gateway.
# Do not use this on a host where Caddy serves unrelated websites.
if systemctl cat caddy.service >/dev/null 2>&1; then
  if systemctl is-active --quiet caddy.service; then
    echo 'Stopping Caddy so the raw HTTP gateway can own TCP 3000...'
  fi
  systemctl disable --now caddy.service >/dev/null 2>&1 || true
fi

if command -v ufw >/dev/null 2>&1; then
  ufw allow 3000/tcp comment 'Wedding Games public HTTP gateway' || true
elif command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
  firewall-cmd --permanent --add-port=3000/tcp
  firewall-cmd --reload
else
  echo 'No active UFW/firewalld detected. Open inbound TCP 3000 in the cloud security group/host firewall.'
fi

systemctl restart wedding-games.service
for _ in $(seq 1 30); do
  if systemctl is-active --quiet wedding-games.service; then break; fi
  sleep 1
done
if ! systemctl is-active --quiet wedding-games.service; then
  systemctl status wedding-games.service --no-pager >&2 || true
  echo 'Wedding Games failed to start in HTTP mode. Check journalctl -u wedding-games.' >&2
  exit 1
fi

DATA_DIR="$(sed -n 's/^WG_DATA_DIR=//p' "$ENV_FILE" | tail -n 1)"
DATA_DIR="${DATA_DIR:-data/linux-public}"
if [[ "$DATA_DIR" == /* ]]; then KEY_FILE="$DATA_DIR/admin-token.txt"; else KEY_FILE="$ROOT/$DATA_DIR/admin-token.txt"; fi
cat <<MESSAGE
Plain HTTP remote admin configured.
Public IPv4: ${PUBLIC_IP}
Remote admin: http://${PUBLIC_IP}:${PUBLIC_PORT}/admin
Participant URL: http://${PUBLIC_IP}:${PUBLIC_PORT}
Gateway: 0.0.0.0:${GATEWAY_PORT}
Backend/admin API server: 127.0.0.1:${BACKEND_PORT}
Caddy: disabled by this script (the HTTP gateway now owns port ${PUBLIC_PORT}).

IMPORTANT SECURITY WARNING:
- HTTP does not encrypt traffic. The admin bearer token and all game traffic can be intercepted on the network.
- Use only on a trusted/private network. Do not use this mode for sensitive data or over untrusted public Wi-Fi.
- Admin APIs still require the 32+ character bearer token, but token authentication does not provide transport encryption.
- Anyone who captures the token may control the games. Rotate the admin token after an exposure.
- Open inbound TCP ${PUBLIC_PORT} in the cloud security group. Router/NAT/CGNAT may still prevent inbound access.
- If the public IP changes, rerun: sudo bash scripts/configure-admin-http.sh
- Read admin key on the server: ${KEY_FILE}
MESSAGE
