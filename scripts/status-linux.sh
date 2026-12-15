#!/usr/bin/env bash
set -Eeuo pipefail
if ! command -v systemctl >/dev/null 2>&1; then echo 'systemd is unavailable.'; exit 1; fi
systemctl --no-pager --full status wedding-games.service
printf '\nListening TCP ports:\n'
if command -v ss >/dev/null 2>&1; then ss -ltnp | awk 'NR==1 || $4 ~ /:(300[0-9]|3010)$/'; fi
