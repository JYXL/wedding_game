# Wedding Games V2.2 - Linux standalone deployment

This is an additional Linux deployment mode. The original Windows scripts and the V2.2 FRP relay/client deployment remain available.

## Supported environment

- Ubuntu 22.04/24.04, Debian 12, or another systemd-based Linux distribution.
- Node.js 22.13 or newer (Node.js 24 LTS recommended).
- `curl` and `systemd` for installation and public-IP detection.
- The application has no external npm runtime dependencies; `npm install` is not required.

## Network and port layout

The default public URL is `http://<detected-public-ip>:3000`.

| Port | Binding | Purpose |
|---|---|---|
| TCP 3000 | `0.0.0.0` in raw-IP mode; `127.0.0.1` after HTTPS domain setup | Participant gateway / Caddy upstream |
| TCP 3001 | `127.0.0.1` | Game backend and host admin APIs |
| TCP 80/443 | Caddy public listener (optional) | HTTPS certificate issuance and secure remote admin |
| TCP 3002-3010 | No default listener | Reserved for future services; firewall range is opened as requested |

The gateway forwards an explicit participant allowlist. When `WG_PUBLIC_ORIGIN` is an HTTPS domain, the gateway automatically binds to loopback, so Caddy on 443 becomes the only public web entry. Remote admin can be enabled separately through HTTPS: `/admin` and admin APIs are accepted only behind the trusted local Caddy reverse proxy, and every admin API requires the 32+ character bearer key. Plain HTTP admin requests are rejected. `/screen`, unrelated private routes and the backend port remain blocked. The backend stays on loopback; do not change its bind to `0.0.0.0`.

The installer adds TCP 3000-3010 rules to UFW or firewalld when available. It does not enable an inactive firewall automatically. You must also allow TCP 3000-3010 in the cloud provider security group/network ACL. Ports 3002-3010 are opened in the firewall but are not used by this version. For remote admin over Caddy HTTPS, additionally allow TCP 80 and 443 in the cloud security group; `configure-admin-https.sh` adds host firewall rules when possible.

## 1. Extract the project

For example, install it under `/opt/wedding-games` or a user's home directory. Avoid spaces in the project path because the generated systemd unit uses that path directly.

```bash
cd /opt
sudo unzip wedding_games_v2.2.zip -d wedding-games
sudo chown -R "$USER:$USER" /opt/wedding-games
cd /opt/wedding-games
```

If you extracted the archive as the target user, the `chown` step is unnecessary.

## 2. Install as a systemd service

Run as a normal user with sudo permission:

```bash
bash scripts/install-linux.sh --install-node
```

`--install-node` installs Node.js 24 LTS from NodeSource on Debian/Ubuntu if a suitable Node.js version is not already present. On other distributions, install Node.js 24 LTS manually and run the installer again.

The installer:

1. Checks Node.js and runs `npm test`.
2. Creates `.env.linux` if it does not exist.
3. Creates a private data directory.
4. Adds TCP 3000-3010 firewall rules when UFW/firewalld is available.
5. Installs and enables `wedding-games.service`.
6. Starts the service.

Options:

```bash
bash scripts/install-linux.sh --skip-tests
bash scripts/install-linux.sh --no-firewall
```

## 3. Public IPv4 detection

At service startup, the script tries these providers in order:

1. `https://myip.ipip.net`
2. `https://4.ipw.cn`
3. `https://api.ipify.org`
4. `https://icanhazip.com`
5. `https://ifconfig.me/ip`

Responses are parsed and checked to reject private, loopback, shared and reserved IPv4 ranges. This detects the server's outbound public address; it does **not** prove that inbound traffic can reach the server. A cloud security group, upstream firewall, NAT or provider policy can still block the service.

To pin or override the address, edit `.env.linux`:

```bash
WG_PUBLIC_IP=203.0.113.10
```

Replace the example with the actual public IPv4. Leave it commented/empty to auto-detect at every service start. You can also run the service manually with:

```bash
bash scripts/start-linux.sh --public-ip YOUR_PUBLIC_IPV4
```

## 4. Service management

```bash
sudo systemctl status wedding-games
sudo journalctl -u wedding-games -f
sudo systemctl restart wedding-games
sudo systemctl stop wedding-games
sudo systemctl start wedding-games
```

Or use the helper scripts:

```bash
bash scripts/status-linux.sh
bash scripts/stop-linux.sh
```

Run in the foreground without systemd:

```bash
bash scripts/start-linux.sh
```

Press Ctrl+C to stop it. The systemd service restarts after an unexpected process exit. The game server and database are local to the Linux host; a public IP change is detected on service restart.

## 5. Remote host admin over HTTPS

Linux V2.2 enables the remote-admin gateway by default (`WG_ADMIN_PUBLIC=1`) but **does not accept admin requests over plain HTTP**. To use the admin page from another network, configure a DNS name and Caddy TLS reverse proxy.

1. Create an A record such as `games.example.com` pointing to this Linux server's public IPv4. The IPIP detection in `start-linux.sh` still runs at startup; when `WG_PUBLIC_ORIGIN` is configured, the QR code uses the HTTPS domain instead of the raw IP URL.
2. In the cloud security group, allow TCP 80 and 443 in addition to the requested TCP 3000-3010 range. The Caddy setup script also adds host firewall rules for 80/443 when UFW/firewalld is available.
3. Run the setup script as root via sudo:

```bash
sudo bash scripts/configure-admin-https.sh games.example.com
```

The script installs Caddy from its official Debian/Ubuntu package repository if needed, writes `/etc/caddy/Caddyfile`, validates it, enables HTTPS, stores `WG_PUBLIC_ORIGIN=https://games.example.com` and the remote-admin flags in `.env.linux`, and restarts the Wedding Games service. DNS must already point to this server and inbound TCP 80/443 must be reachable for certificate issuance.

4. Open the admin page from any network:

```text
https://games.example.com/admin
```

5. Read the admin bearer key on the server over SSH and enter it in the admin page:

```bash
sudo cat /opt/wedding-games/data/linux-public/admin-token.txt
```

Use the actual project/data path if different. The key is 64 hex characters by default. Do not put it in a URL, QR code, chat, or source control. The browser sends it in the `Authorization: Bearer` header over HTTPS.

Security behavior:

- The `/admin` login shell is available only through HTTPS.
- All `/api/admin/*`, activity control, winner export, QR generation, song management, and private BGM endpoints require the admin bearer key and HTTPS.
- The gateway trusts `X-Forwarded-Proto: https` only when the TCP peer is loopback (Caddy on the same host). A public client cannot bypass HTTPS by spoofing that header.
- `/screen` is not automatically exposed by enabling remote admin. The game backend remains bound to `127.0.0.1:3001`; the gateway remains the only public application listener.
- Guest participant endpoints continue to work through the same HTTPS domain. The generated activity QR uses the configured `WG_PUBLIC_ORIGIN`.

To disable remote admin again, set `WG_ADMIN_PUBLIC=0` in `.env.linux` and restart:

```bash
sudo systemctl restart wedding-games
```

SSH port forwarding remains available as a fallback without exposing admin over the internet:

```bash
ssh -L 3001:127.0.0.1:3001 USER@YOUR_LINUX_SERVER
```

Then open `http://127.0.0.1:3001/admin` locally.

## 6. Data and music

Default data directory:

```text
data/linux-public/
```

To use another database/data directory, edit `.env.linux`:

```bash
WG_DATA_DIR=data/linux-public
WG_ADMIN_PUBLIC=1
WG_ADMIN_REQUIRE_HTTPS=1
# Set by configure-admin-https.sh after DNS is configured.
# WG_PUBLIC_ORIGIN=https://games.example.com
```

If importing a previous Windows deployment, copy its intended data directory while the old service is stopped, then set `WG_DATA_DIR` to that directory. Back up the complete data directory, including SQLite WAL/SHM files if present. Do not run two instances against the same SQLite database.

Optional music configuration can also be placed in `.env.linux`, for example:

```bash
MUSIC_DIR=/srv/wedding-games/music
MONEY_BGM_FILE=/srv/wedding-games/music/wedding-bgm.mp3
```

Make sure the service user can read the audio files and write to the data directory.

## 7. Validation

On the Linux host:

```bash
curl -fsS http://127.0.0.1:3000/health
ss -ltnp | grep -E ':(3000|3001)\\b'
```

Expected listeners:

- `0.0.0.0:3000` (public participant gateway)
- `127.0.0.1:3001` (private backend/admin)

From a phone with Wi-Fi disabled, open the public URL printed by the service:

```text
http://PUBLIC_IPV4:3000/health
```

Then scan the activity QR. If the host check succeeds but the phone cannot connect, check the cloud security group, UFW/firewalld, upstream firewall and whether the detected IP is truly assigned/routed to this Linux server.

## 8. Important security and WeChat notes

This direct-IP mode uses HTTP, not HTTPS. Do not use it to collect sensitive personal information or expose it on an untrusted network. A bare IP + HTTP URL may also be restricted by WeChat's in-app browser or external-link security checks. For a formal wedding, use a domain with HTTPS (Caddy) or the existing V2.2 FRP fixed-domain architecture. The Linux direct mode is intended for public-IP testing and environments where the network permits inbound TCP.

In raw-IP HTTP mode, the public gateway exposes participant routes only; remote admin is rejected. In HTTPS-domain mode, Caddy is the public entry and the gateway binds to loopback; admin routes are enabled only through trusted HTTPS and require the bearer key. Keep the backend/admin port 3001 private and do not expose it.

## 9. Remove the systemd service

```bash
bash scripts/uninstall-linux.sh
```

This removes the systemd unit but preserves project files, database, music and firewall rules. Remove the firewall rules manually if they are no longer needed.
