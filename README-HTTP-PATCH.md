# Wedding Games V2.2.3 — HTTP remote admin patch

This patch changes the Linux public-IP deployment so the host admin page can be reached over plain HTTP without a domain or TLS certificate.

## Apply the patch

Stop the existing service first, then extract this ZIP over the existing project root (for example `/opt/wedding-games`). It does not include or overwrite the `data/` directory or `.env.linux` file.

```bash
cd /opt/wedding-games
unzip -o wedding_games_v2.2.3_http_admin_patch.zip -d .
chmod +x scripts/configure-admin-http.sh
sudo bash scripts/configure-admin-http.sh
```

If IPIP auto-detection is unavailable, provide the server's actual public IPv4:

```bash
sudo bash scripts/configure-admin-http.sh YOUR_PUBLIC_IPV4
```

The script writes these settings to `.env.linux`:

```ini
WG_PUBLIC_ORIGIN=http://PUBLIC_IP:3000
WG_PUBLIC_PORT=3000
WG_GATEWAY_PORT=3000
WG_BACKEND_PORT=3001
WG_ADMIN_PUBLIC=1
WG_ADMIN_REQUIRE_HTTPS=0
```

It stops/disables the project Caddy service so the raw HTTP gateway can own TCP 3000, opens TCP 3000 in UFW/firewalld where available, and restarts `wedding-games.service`. Open inbound TCP 3000 in the cloud security group as well.

## Access

- Remote admin: `http://PUBLIC_IP:3000/admin`
- Guest entry: `http://PUBLIC_IP:3000/play?id=ACTIVITY_ID`
- Backend: `127.0.0.1:3001` (loopback only)

The admin API still requires the generated 32+ character bearer token in `data/linux-public/admin-token.txt` (or the configured `WG_DATA_DIR`). `/screen` is not exposed by this setting.

## Security warning

Plain HTTP does not encrypt the bearer token or any other traffic. A person able to observe or modify the network path can steal the token and take over the admin console. Use this mode only on a trusted/private network or for temporary testing. HTTPS is strongly recommended for real public events. Rotate the admin token if it may have been exposed.

The script disables the Caddy service on this host. Do not use it if that Caddy instance serves unrelated websites. A public-IP lookup also does not prove inbound reachability; CGNAT, upstream NAT, cloud security groups, and provider firewall rules can still block TCP 3000.

## Verify

```bash
npm test
sudo systemctl status wedding-games
sudo journalctl -u wedding-games -n 100 --no-pager
ss -lntp | grep -E ':(3000|3001)\\b'
```

Expected listeners: public gateway `0.0.0.0:3000`, backend `127.0.0.1:3001`.
