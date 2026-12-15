#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
INSTALL_NODE=0
SKIP_TESTS=0
CONFIGURE_FIREWALL=1
for arg in "$@"; do
  case "$arg" in
    --install-node) INSTALL_NODE=1 ;;
    --skip-tests) SKIP_TESTS=1 ;;
    --no-firewall) CONFIGURE_FIREWALL=0 ;;
    -h|--help)
      cat <<'USAGE'
Usage: scripts/install-linux.sh [--install-node] [--skip-tests] [--no-firewall]

Installs Wedding Games as a systemd service for Ubuntu/Debian and other
systemd Linux distributions. Opens TCP 3000-3010 in UFW/firewalld when found.
--install-node installs Node.js 24 LTS from NodeSource on Debian/Ubuntu.
USAGE
      exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

if [[ "$(uname -s)" != Linux ]]; then echo 'Linux only.' >&2; exit 1; fi
if [[ ! -f "$ROOT/package.json" || ! -f "$ROOT/server/index.js" ]]; then echo 'Run this script from an extracted Wedding Games project.' >&2; exit 1; fi
case "$ROOT" in *[[:space:]]*) echo 'Move the project to a path without spaces (for example /opt/wedding-games).' >&2; exit 1;; esac

if [[ "$EUID" -eq 0 ]]; then
  APP_USER="${SUDO_USER:-}"
  if [[ -z "$APP_USER" || "$APP_USER" == root ]]; then
    echo 'For safety, run this installer as a normal user with sudo access, not directly as root.' >&2
    exit 1
  fi
else
  APP_USER="$(id -un)"
fi
APP_GROUP="$(id -gn "$APP_USER")"
NODE_BIN="$(command -v node 2>/dev/null || true)"
NODE_DIR="$(dirname "$NODE_BIN")"

if ! command -v sudo >/dev/null 2>&1; then echo 'sudo is required to install the systemd unit and firewall rules.' >&2; exit 1; fi
if ! command -v systemctl >/dev/null 2>&1; then echo 'systemd is required for service installation. You can still run scripts/start-linux.sh manually.' >&2; exit 1; fi

node_ok() {
  command -v node >/dev/null 2>&1 && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)'
}
if ! node_ok; then
  if [[ "$INSTALL_NODE" -ne 1 ]]; then
    echo 'Node.js >=22.13 is required. Re-run with --install-node on Ubuntu/Debian, or install Node.js 24 LTS manually.' >&2
    exit 1
  fi
  if ! command -v apt-get >/dev/null 2>&1; then echo '--install-node currently supports Debian/Ubuntu (apt-get). Install Node.js 24 LTS manually on this distribution.' >&2; exit 1; fi
  command -v curl >/dev/null 2>&1 || { sudo apt-get update; sudo apt-get install -y curl ca-certificates; }
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt-get install -y nodejs
  node_ok || { echo 'Node.js installation did not provide >=22.13.' >&2; exit 1; }
fi
command -v curl >/dev/null 2>&1 || { echo 'curl is required. Install curl first.' >&2; exit 1; }

mkdir -p "$ROOT/data/linux-public" "$ROOT/reports"
chmod 700 "$ROOT/data" "$ROOT/data/linux-public"
sudo chown -R "$APP_USER:$APP_GROUP" "$ROOT/data" "$ROOT/reports"
if [[ ! -f "$ROOT/.env.linux" ]]; then
  cat > "$ROOT/.env.linux" <<'ENVFILE'
# Optional overrides for the Linux public deployment.
WG_PUBLIC_PORT=3000
WG_BACKEND_PORT=3001
WG_DATA_DIR=data/linux-public
WG_ADMIN_PUBLIC=1
WG_ADMIN_REQUIRE_HTTPS=1
# For no-domain remote admin: sudo bash scripts/configure-admin-ip.sh
# For domain remote admin: sudo bash scripts/configure-admin-https.sh games.example.com
# These scripts set WG_PUBLIC_ORIGIN and WG_GATEWAY_PORT=3002.
# Set this only if automatic external IPv4 detection is unavailable.
# WG_PUBLIC_IP=203.0.113.10
# Optional music settings can be added here, for example MUSIC_DIR=/srv/wedding-games/music.
ENVFILE
  chmod 600 "$ROOT/.env.linux"
fi
sudo chown "$APP_USER:$APP_GROUP" "$ROOT/.env.linux"
chmod 600 "$ROOT/.env.linux"

if [[ "$SKIP_TESTS" -eq 0 ]]; then
  echo 'Running automated tests before service installation...'
  (cd "$ROOT" && npm test)
fi

if [[ "$CONFIGURE_FIREWALL" -eq 1 ]]; then
  if command -v ufw >/dev/null 2>&1; then
    sudo ufw allow 3000:3010/tcp comment 'Wedding Games' || true
    if ! sudo ufw status 2>/dev/null | grep -q 'Status: active'; then
      echo 'UFW has a Wedding Games allow rule but is inactive. Enable UFW only after checking existing SSH rules.'
    fi
  elif command -v firewall-cmd >/dev/null 2>&1 && sudo firewall-cmd --state >/dev/null 2>&1; then
    sudo firewall-cmd --permanent --add-port=3000-3010/tcp
    sudo firewall-cmd --reload
  else
    echo 'No active UFW/firewalld detected. Open TCP 3000-3010 in your cloud security group or host firewall.'
  fi
fi

UNIT_FILE="/etc/systemd/system/wedding-games.service"
cat > "/tmp/wedding-games.service.$$" <<UNITFILE
[Unit]
Description=Wedding Games V2.2 Linux public service
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$APP_USER
Group=$APP_GROUP
WorkingDirectory=$ROOT
ExecStart=/bin/bash $ROOT/scripts/start-linux.sh --foreground
Restart=on-failure
RestartSec=5
KillSignal=SIGINT
TimeoutStopSec=15
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
LimitNOFILE=65535
Environment=NODE_ENV=production
Environment=PATH=$NODE_DIR:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

[Install]
WantedBy=multi-user.target
UNITFILE
sudo install -o root -g root -m 0644 "/tmp/wedding-games.service.$$" "$UNIT_FILE"
rm -f "/tmp/wedding-games.service.$$"
sudo systemctl daemon-reload
sudo systemctl enable --now wedding-games.service

cat <<'MESSAGE'
Wedding Games Linux service installed.
Service: wedding-games.service
Default public gateway: 0.0.0.0:3000
Default backend/admin: 127.0.0.1:3001 (loopback only)
Firewall range: TCP 3000-3010 (where supported)
MESSAGE
printf 'Project: %s\nRun user: %s\n' "$ROOT" "$APP_USER"
printf '\nUseful commands:\n  sudo systemctl status wedding-games\n  sudo journalctl -u wedding-games -f\n  sudo systemctl restart wedding-games\n  sudo systemctl stop wedding-games\n'
printf '\nAdmin access from your workstation (SSH tunnel):\n  ssh -L 3001:127.0.0.1:3001 %s@YOUR_LINUX_SERVER\n' "$APP_USER"
printf 'Then open http://127.0.0.1:3001/admin\nRead the admin key on the server: %s/data/linux-public/admin-token.txt\n' "$ROOT"
printf '\nThe service auto-detects the public IPv4 address at startup. Check journal logs for the QR origin. Detection does not prove inbound reachability; configure the cloud security group for TCP 3000-3010 and verify from a phone on mobile data.\n'
