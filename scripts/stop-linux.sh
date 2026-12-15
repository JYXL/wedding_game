#!/usr/bin/env bash
set -Eeuo pipefail
if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files wedding-games.service --no-legend 2>/dev/null | grep -q wedding-games.service; then
  sudo systemctl stop wedding-games.service
  echo 'Wedding Games service stopped.'
else
  echo 'No wedding-games systemd service found. Stop the foreground start-linux.sh process with Ctrl+C.'
fi
