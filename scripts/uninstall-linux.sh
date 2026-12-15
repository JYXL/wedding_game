#!/usr/bin/env bash
set -Eeuo pipefail
if ! command -v sudo >/dev/null 2>&1 || ! command -v systemctl >/dev/null 2>&1; then echo 'sudo and systemd are required.' >&2; exit 1; fi
sudo systemctl disable --now wedding-games.service 2>/dev/null || true
sudo rm -f /etc/systemd/system/wedding-games.service
sudo systemctl daemon-reload
printf '%s\n' 'Wedding Games systemd service removed.' 'Project files, database, music and firewall rules were preserved.'
printf '%s\n' 'Remove TCP 3000-3010 firewall rules manually if no longer needed.'
