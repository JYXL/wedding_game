#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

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
PUBLIC_PORT="${WG_PUBLIC_PORT:-3000}"
BACKEND_PORT="${WG_BACKEND_PORT:-3001}"
GATEWAY_PORT="${WG_GATEWAY_PORT:-}"
DATA_DIR="${WG_DATA_DIR:-data/linux-public}"
HTTPS_FRONTEND=0
[[ "$PUBLIC_ORIGIN" == https://* ]] && HTTPS_FRONTEND=1
GATEWAY_BIND="0.0.0.0"
[[ "$HTTPS_FRONTEND" -eq 1 ]] && GATEWAY_BIND="127.0.0.1"

usage() {
  cat <<'USAGE'
Usage: scripts/start-linux.sh [options]

Options:
  --public-ip IPV4       Override auto-detected public IPv4
  --public-port PORT     Public URL / HTTPS front-door port (default: 3000)
  --gateway-port PORT    Internal participant gateway port (default: 3000 HTTP, 3002 HTTPS)
  --backend-port PORT    Loopback-only game/admin backend port (default: 3001)
  --data-dir PATH        Persistent data directory (default: data/linux-public)
  --foreground           Accepted for systemd compatibility
  -h, --help             Show this help

Raw HTTP mode: gateway listens on 0.0.0.0:PUBLIC_PORT.
HTTPS mode: Caddy listens on PUBLIC_PORT; gateway is loopback-only on GATEWAY_PORT.
The game/admin backend always listens on 127.0.0.1:BACKEND_PORT.
USAGE
}

while (($#)); do
  case "$1" in
    --public-ip) [[ $# -ge 2 ]] || { echo 'Missing value for --public-ip' >&2; exit 2; }; PUBLIC_IP="$2"; shift 2 ;;
    --public-port) [[ $# -ge 2 ]] || { echo 'Missing value for --public-port' >&2; exit 2; }; PUBLIC_PORT="$2"; shift 2 ;;
    --gateway-port) [[ $# -ge 2 ]] || { echo 'Missing value for --gateway-port' >&2; exit 2; }; GATEWAY_PORT="$2"; shift 2 ;;
    --backend-port) [[ $# -ge 2 ]] || { echo 'Missing value for --backend-port' >&2; exit 2; }; BACKEND_PORT="$2"; shift 2 ;;
    --data-dir) [[ $# -ge 2 ]] || { echo 'Missing value for --data-dir' >&2; exit 2; }; DATA_DIR="$2"; shift 2 ;;
    --foreground) shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [[ -z "$GATEWAY_PORT" ]]; then
  if [[ "$HTTPS_FRONTEND" -eq 1 ]]; then GATEWAY_PORT=3002; else GATEWAY_PORT="$PUBLIC_PORT"; fi
fi

if [[ "$(uname -s)" != Linux ]]; then echo 'This launcher is for Linux.' >&2; exit 1; fi
if ! command -v node >/dev/null 2>&1; then echo 'Node.js >=22.13 is required. Run scripts/install-linux.sh --install-node or install Node.js 24 LTS.' >&2; exit 1; fi
if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)'; then echo "Node.js $(node --version) is too old; require >=22.13. Install Node.js 24 LTS." >&2; exit 1; fi
if ! command -v curl >/dev/null 2>&1; then echo 'curl is required for public IPv4 detection. Install curl or set WG_PUBLIC_IP.' >&2; exit 1; fi
if [[ "$ADMIN_REQUIRE_HTTPS" != "0" && "$ADMIN_REQUIRE_HTTPS" != "1" ]]; then echo 'WG_ADMIN_REQUIRE_HTTPS must be 0 or 1.' >&2; exit 2; fi
if [[ "$ADMIN_PUBLIC" == "1" && "$ADMIN_REQUIRE_HTTPS" == "0" ]]; then echo 'WARNING: remote admin is enabled over plain HTTP. The bearer token is sent without encryption; use only on a trusted network.' >&2; fi

valid_port() { [[ "$1" =~ ^[0-9]+$ ]] && ((10#$1 >= 3000 && 10#$1 <= 3010)); }
valid_port "$PUBLIC_PORT" || { echo 'Public port must be within 3000-3010.' >&2; exit 2; }
valid_port "$GATEWAY_PORT" || { echo 'Gateway port must be within 3000-3010.' >&2; exit 2; }
valid_port "$BACKEND_PORT" || { echo 'Backend port must be within 3000-3010.' >&2; exit 2; }
[[ "$GATEWAY_PORT" != "$BACKEND_PORT" ]] || { echo 'Gateway and backend ports must be different.' >&2; exit 2; }
if [[ "$HTTPS_FRONTEND" -eq 1 && "$GATEWAY_PORT" == "$PUBLIC_PORT" ]]; then
  echo 'HTTPS mode requires a separate loopback gateway port (default 3002); public port belongs to Caddy.' >&2; exit 2
fi
if [[ "$HTTPS_FRONTEND" -eq 0 && "$GATEWAY_PORT" != "$PUBLIC_PORT" ]]; then
  echo 'Raw HTTP mode requires gateway port to equal public port.' >&2; exit 2
fi

if [[ -z "$PUBLIC_IP" ]]; then
  echo 'Detecting Linux public IPv4 (IPIP first, then fallback providers)...'
  PUBLIC_IP="$(node --input-type=module -e 'import {detectPublicIP} from "./scripts/public-ip.js"; console.log(await detectPublicIP())')"
else
  PUBLIC_IP="$(node --input-type=module -e 'import {publicIPv4} from "./scripts/public-ip.js"; console.log(publicIPv4(process.argv[1]))' "$PUBLIC_IP")"
fi

# A public-IP HTTPS certificate is bound to one exact IP. If the WAN address
# changes, rerun configure-admin-ip.sh so Caddy and the QR origin are updated.
if [[ "$PUBLIC_ORIGIN" =~ ^https?://([0-9]+\.[0-9]+\.[0-9]+\.[0-9]+)(:[0-9]+)?$ ]]; then
  ORIGIN_IP="${BASH_REMATCH[1]}"
  if [[ "$ORIGIN_IP" != "$PUBLIC_IP" ]]; then
    echo "Configured public origin IP ($ORIGIN_IP) differs from detected public IP ($PUBLIC_IP)." >&2
    if [[ "$PUBLIC_ORIGIN" == https://* ]]; then
      echo 'Run: sudo bash scripts/configure-admin-ip.sh' >&2
    else
      echo 'Run: sudo bash scripts/configure-admin-http.sh' >&2
    fi
    exit 2
  fi
fi

if command -v ss >/dev/null 2>&1; then
  for port in "$GATEWAY_PORT" "$BACKEND_PORT"; do
    if ss -H -ltn "sport = :$port" | grep -q .; then
      echo "Internal TCP port $port is already listening. Stop the previous service or choose another port in 3000-3010." >&2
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
export WG_GATEWAY_PORT="$GATEWAY_PORT"
export WG_PUBLIC_PORT="$PUBLIC_PORT"
export WG_PUBLIC_IP="$PUBLIC_IP"
export WG_PUBLIC_ORIGIN="$PUBLIC_ORIGIN"
export WG_ADMIN_PUBLIC="$ADMIN_PUBLIC"
export WG_ADMIN_REQUIRE_HTTPS="$ADMIN_REQUIRE_HTTPS"
export WG_GATEWAY_BIND="$GATEWAY_BIND"
export WG_DATA_DIR="$DATA_DIR"
printf '\nLinux public IPv4: %s\n' "$PUBLIC_IP"
if [[ -n "$PUBLIC_ORIGIN" ]]; then printf 'Public origin: %s\n' "$PUBLIC_ORIGIN"; else printf 'Public participant URL: http://%s:%s\n' "$PUBLIC_IP" "$PUBLIC_PORT"; fi
printf 'Public front-door port: %s\n' "$PUBLIC_PORT"
printf 'Gateway listener: %s:%s\n' "$GATEWAY_BIND" "$GATEWAY_PORT"
printf 'Backend/admin listener: 127.0.0.1:%s\n' "$BACKEND_PORT"
printf 'Remote admin: %s\n' "$ADMIN_PUBLIC"
if [[ "$ADMIN_PUBLIC" == "1" ]]; then
  if [[ "$ADMIN_REQUIRE_HTTPS" == "1" && "$HTTPS_FRONTEND" -eq 0 ]]; then
    printf 'Remote admin: blocked on raw HTTP. Run configure-admin-http.sh to explicitly enable HTTP, or configure HTTPS.\n'
  elif [[ -n "$PUBLIC_ORIGIN" ]]; then
    printf 'Remote admin URL: %s/admin\n' "$PUBLIC_ORIGIN"
  else
    printf 'Remote admin URL will use detected IP: http://%s:%s/admin\n' "$PUBLIC_IP" "$PUBLIC_PORT"
  fi
  if [[ "$ADMIN_REQUIRE_HTTPS" == "0" ]]; then printf 'WARNING: HTTP admin is unencrypted; protect the network and admin token.\n'; fi
else printf 'Remote admin: disabled\n'; fi
printf 'Data directory: %s\n' "$DATA_DIR"
printf '\nIMPORTANT: IP detection does not prove inbound reachability. Plain HTTP exposes traffic and bearer tokens to network interception. Use only on a trusted network; HTTPS is strongly recommended for public internet use.\n\n'
exec node scripts/tunnel-launcher.js
