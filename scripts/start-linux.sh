#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Optional shell-style settings file. Keep it owner-readable only.
if [[ -f "$ROOT/.env.linux" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT/.env.linux"
  set +a
fi

PUBLIC_IP="${WG_PUBLIC_IP:-${PUBLIC_IP:-}}"
PUBLIC_ORIGIN="${WG_PUBLIC_ORIGIN:-}"
ADMIN_PUBLIC="${WG_ADMIN_PUBLIC:-1}"
ADMIN_REQUIRE_HTTPS="${WG_ADMIN_REQUIRE_HTTPS:-1}"
if [[ "$ADMIN_REQUIRE_HTTPS" != "1" ]]; then echo 'Remote admin requires HTTPS; WG_ADMIN_REQUIRE_HTTPS cannot be disabled.' >&2; exit 2; fi
if [[ "$PUBLIC_ORIGIN" == https://* ]]; then GATEWAY_BIND="127.0.0.1"; else GATEWAY_BIND="0.0.0.0"; fi
PUBLIC_PORT="${WG_PUBLIC_PORT:-3000}"
BACKEND_PORT="${WG_BACKEND_PORT:-3001}"
DATA_DIR="${WG_DATA_DIR:-data/linux-public}"

usage() {
  cat <<'USAGE'
Usage: scripts/start-linux.sh [options]

Options:
  --public-ip IPV4       Override auto-detected public IPv4
  --public-port PORT     Public participant gateway port (default: 3000)
  --backend-port PORT    Loopback-only game/admin port (default: 3001)
  --data-dir PATH        Persistent data directory (default: data/linux-public)
  --foreground           Accepted for systemd compatibility
  -h, --help             Show this help

The gateway listens on 0.0.0.0:PUBLIC_PORT for raw-IP mode, and on 127.0.0.1
when WG_PUBLIC_ORIGIN is HTTPS (Caddy front door). The game server always listens
only on 127.0.0.1:BACKEND_PORT. Firewall range 3000-3010/tcp is configured
by install-linux.sh when UFW or firewalld is available.
USAGE
}

while (($#)); do
  case "$1" in
    --public-ip) [[ $# -ge 2 ]] || { echo 'Missing value for --public-ip' >&2; exit 2; }; PUBLIC_IP="$2"; shift 2 ;;
    --public-port) [[ $# -ge 2 ]] || { echo 'Missing value for --public-port' >&2; exit 2; }; PUBLIC_PORT="$2"; shift 2 ;;
    --backend-port) [[ $# -ge 2 ]] || { echo 'Missing value for --backend-port' >&2; exit 2; }; BACKEND_PORT="$2"; shift 2 ;;
    --data-dir) [[ $# -ge 2 ]] || { echo 'Missing value for --data-dir' >&2; exit 2; }; DATA_DIR="$2"; shift 2 ;;
    --foreground) shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [[ "$(uname -s)" != Linux ]]; then
  echo 'This launcher is for Linux.' >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo 'Node.js >=22.13 is required. Run scripts/install-linux.sh --install-node or install Node.js 24 LTS.' >&2
  exit 1
fi
if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)'; then
  echo "Node.js $(node --version) is too old; require >=22.13. Install Node.js 24 LTS." >&2
  exit 1
fi
if ! command -v curl >/dev/null 2>&1; then
  echo 'curl is required for public IPv4 detection. Install curl or set WG_PUBLIC_IP.' >&2
  exit 1
fi

valid_port() { [[ "$1" =~ ^[0-9]+$ ]] && ((10#$1 >= 3000 && 10#$1 <= 3010)); }
valid_port "$PUBLIC_PORT" || { echo 'Public port must be within 3000-3010.' >&2; exit 2; }
valid_port "$BACKEND_PORT" || { echo 'Backend port must be within 3000-3010.' >&2; exit 2; }
[[ "$PUBLIC_PORT" != "$BACKEND_PORT" ]] || { echo 'Public and backend ports must be different.' >&2; exit 2; }

if [[ -z "$PUBLIC_IP" ]]; then
  echo 'Detecting Linux public IPv4 (IPIP first, then fallback providers)...'
  PUBLIC_IP="$(node --input-type=module -e 'import {detectPublicIP} from "./scripts/public-ip.js"; console.log(await detectPublicIP())')"
else
  PUBLIC_IP="$(node --input-type=module -e 'import {publicIPv4} from "./scripts/public-ip.js"; console.log(publicIPv4(process.argv[1]))' "$PUBLIC_IP")"
fi

if command -v ss >/dev/null 2>&1; then
  for port in "$PUBLIC_PORT" "$BACKEND_PORT"; do
    if ss -H -ltn "sport = :$port" | grep -q .; then
      echo "TCP port $port is already listening. Stop the previous service or choose another port in 3000-3010." >&2
      exit 1
    fi
  done
fi

mkdir -p "$DATA_DIR"
chmod 700 "$DATA_DIR"
export WG_TUNNEL_MODE=direct
export WG_DIRECT_PUBLIC=1
export WG_HIDE_ADMIN_KEY=1
export WG_PORT="$BACKEND_PORT"
export WG_GATEWAY_PORT="$PUBLIC_PORT"
export WG_PUBLIC_PORT="$PUBLIC_PORT"
export WG_PUBLIC_IP="$PUBLIC_IP"
export WG_PUBLIC_ORIGIN="$PUBLIC_ORIGIN"
export WG_ADMIN_PUBLIC="$ADMIN_PUBLIC"
export WG_ADMIN_REQUIRE_HTTPS="$ADMIN_REQUIRE_HTTPS"
export WG_GATEWAY_BIND="$GATEWAY_BIND"
export WG_DATA_DIR="$DATA_DIR"
printf '\nLinux public IPv4: %s\n' "$PUBLIC_IP"
if [[ -n "$PUBLIC_ORIGIN" ]]; then printf 'Public participant URL: %s\n' "$PUBLIC_ORIGIN"; else printf 'Public participant URL: http://%s:%s\n' "$PUBLIC_IP" "$PUBLIC_PORT"; fi
printf 'Public gateway bind: %s:%s\n' "$GATEWAY_BIND" "$PUBLIC_PORT"
printf 'Private game/admin bind: 127.0.0.1:%s\n' "$BACKEND_PORT"
printf 'Remote admin routes: %s (HTTPS + admin token required)\n' "$ADMIN_PUBLIC"
if [[ "$PUBLIC_ORIGIN" == https://* ]]; then printf 'Remote admin URL: %s/admin\n' "$PUBLIC_ORIGIN"; else printf 'Remote admin: configure HTTPS domain with scripts/configure-admin-https.sh DOMAIN\n'; fi
printf 'Data directory: %s\n' "$DATA_DIR"
printf '\nIMPORTANT: IP detection does not prove inbound reachability. Check cloud security group, router/NAT and firewall. HTTP is unencrypted; use HTTPS for real guest data.\n\n'

exec node scripts/tunnel-launcher.js
