# Wedding Games V2.2.3 - Linux standalone deployment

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
| TCP 3000 | `0.0.0.0` in raw HTTP mode; Caddy public HTTPS listener in IP mode | Public entry / participant gateway |
| TCP 3001 | `127.0.0.1` | Game backend and host admin APIs |
| TCP 3002 | `127.0.0.1` in HTTPS mode | Participant gateway behind Caddy |
| TCP 80 | Caddy HTTP-01 listener (IP certificate mode) | IP certificate issuance and HTTP redirect |
| TCP 443 | Caddy public listener (domain mode) | Domain HTTPS and remote admin |
| TCP 3003-3010 | No default listener | Reserved for future services; firewall range is opened as requested |

The gateway forwards an explicit participant allowlist. In raw HTTP/IP mode, the gateway listens on `0.0.0.0:3000`; run `sudo bash scripts/configure-admin-http.sh` to enable `/admin` over HTTP. Admin APIs still require the 32+ character bearer key, but HTTP does not encrypt it. In HTTPS mode (domain or IP), Caddy is the public entry and the gateway binds to loopback on port 3002; plain HTTP admin requests are rejected. The host can open `/screen` after signing in. Unrelated private routes and the backend port remain blocked. The backend stays on loopback; do not change its bind to `0.0.0.0`.

The installer adds TCP 3000-3010 rules to UFW or firewalld when available. It does not enable an inactive firewall automatically. You must also allow the selected public entry port in the cloud provider security group/network ACL. Raw HTTP mode needs inbound TCP 3000 only. IP HTTPS mode additionally needs TCP 80 for ACME HTTP-01; domain HTTPS mode needs TCP 80/443.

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

## 5. Remote host admin over public IP + port (no domain required)

For HTTP without a domain or certificate, see the [plain HTTP instructions](#remote-admin-over-plain-http-public-ip--port) below. For encrypted access, the recommended no-domain option uses a publicly trusted Let's Encrypt IP-address certificate. Caddy 2.11.1 or newer is required; the installer uses the official Caddy repository and requests the `shortlived` ACME profile. IP certificates are valid for about 160 hours and Caddy renews them automatically.

Run as root through sudo from the project directory:

```bash
sudo bash scripts/configure-admin-ip.sh
```

The script detects the public IPv4 using IPIP first, installs/upgrades Caddy if needed, writes `/etc/caddy/Caddyfile`, enables Caddy, and stores the HTTPS origin and port layout in `.env.linux`. It does not require a DNS record.

Access from any network:

```text
https://YOUR_PUBLIC_IPV4:3000/admin
```

The participant QR uses the same HTTPS origin. Caddy listens on public TCP 3000 and proxies to the loopback-only gateway at `127.0.0.1:3002`; the game backend/admin APIs remain on `127.0.0.1:3001`. TCP 80 is required for ACME HTTP-01 certificate validation and HTTP-to-HTTPS redirect. Open TCP 80 and 3000 in the cloud security group and host firewall.

If the public IP changes, rerun `sudo bash scripts/configure-admin-ip.sh`; the certificate SAN and QR origin are tied to the old IP. The startup script detects a mismatch and fails closed rather than advertising an invalid HTTPS URL.

### Alternative: use a DNS domain

If you prefer a domain, configure an A record and run:

```bash
sudo bash scripts/configure-admin-https.sh games.example.com
```

This uses Caddy on TCP 443, with the gateway on `127.0.0.1:3002` and backend on `127.0.0.1:3001`. Open TCP 80 and 443 in the cloud security group. Access `https://games.example.com/admin`.

### Admin security (HTTPS mode)

- `/admin` is served only through HTTPS.
- All `/api/admin/*`, activity controls, winners, QR generation, song management and private music endpoints require the 32+ character admin bearer key.
- The gateway trusts `X-Forwarded-Proto: https` only when the TCP peer is loopback (Caddy on the same host).
- Open the display from the signed-in admin browser. The remote gateway requires the host session for `/screen`, the entry QR code and the countdown and background audio. Guest access stays restricted to participant routes.
- The game backend remains bound to `127.0.0.1:3001`; the HTTPS-mode gateway remains bound to `127.0.0.1:3002`.
- Never put the admin key in a URL, QR code, chat or source control. Read it over SSH from the configured data directory.

If the server is behind CGNAT, upstream NAT, or the provider blocks inbound TCP 80/3000, direct public-IP access and public IP certificate validation will not work. Use the V2.2 FRP fixed-entry deployment instead.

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
# Set WG_ADMIN_REQUIRE_HTTPS=0 only when explicitly enabling plain HTTP with configure-admin-http.sh.
# Set by configure-admin-ip.sh, configure-admin-https.sh or configure-admin-http.sh.
# WG_PUBLIC_ORIGIN=https://PUBLIC_IP:3000
# WG_GATEWAY_PORT=3002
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
# Raw HTTP test mode:
curl -fsS http://127.0.0.1:3000/health

# HTTPS mode, check the internal gateway directly:
curl -fsS http://127.0.0.1:3002/health

ss -ltnp | grep -E ':(3000|3001|3002)\b'
```

Expected listeners:

- Raw HTTP mode: gateway `0.0.0.0:3000`, backend `127.0.0.1:3001`.
- HTTPS IP mode: Caddy public `:3000`, gateway `127.0.0.1:3002`, backend `127.0.0.1:3001`.
- HTTPS domain mode: Caddy public `:443`, gateway `127.0.0.1:3002`, backend `127.0.0.1:3001`.

For local checks in HTTPS mode, query the internal gateway directly at `http://127.0.0.1:3002/health`. Do not expose ports 3001/3002 in the cloud security group.

From a phone with Wi-Fi disabled, open the HTTPS URL printed by the service. In IP HTTPS mode it is `https://PUBLIC_IPV4:3000/health`; in raw HTTP test mode it is `http://PUBLIC_IPV4:3000/health`.

Then scan the activity QR. If the host check succeeds but the phone cannot connect, check the cloud security group, UFW/firewalld, upstream firewall and whether the detected IP is truly assigned/routed to this Linux server.

## 8. Important security and WeChat notes

Raw-IP HTTP mode is for connectivity testing only; it does not expose the remote admin page. For production, use the no-domain IP HTTPS mode or the domain HTTPS mode. IP HTTPS uses a publicly trusted IP-address certificate and therefore still requires inbound TCP 80 for ACME HTTP-01 validation. WeChat may apply its own external-link policy even when HTTPS is correctly configured.

In HTTPS mode, Caddy is the only public web entry and the gateway binds to loopback. Admin routes are enabled only through trusted HTTPS and require the bearer key. Keep the backend/admin port 3001 and gateway port 3002 private; do not bind either to `0.0.0.0`.

## 9. Remove the systemd service

```bash
bash scripts/uninstall-linux.sh
```

This removes the systemd unit but preserves project files, database, music and firewall rules. Remove the firewall rules manually if they are no longer needed.

## Remote admin over plain HTTP (public IP + port)

If you explicitly want HTTP instead of HTTPS and do not want to configure a domain or certificate, run:

```bash
sudo bash scripts/configure-admin-http.sh
```

The script detects the public IPv4 using IPIP first (with fallbacks), writes `WG_PUBLIC_ORIGIN=http://PUBLIC_IP:3000`, enables remote admin, sets `WG_ADMIN_REQUIRE_HTTPS=0`, binds the participant/admin gateway to `0.0.0.0:3000`, and keeps the game/admin backend on `127.0.0.1:3001`. It stops and disables the project Caddy service so Caddy no longer occupies port 3000. Do not run this switch script on a host where the same Caddy instance serves unrelated websites.

You may pass the public IP manually if IP detection is unavailable:

```bash
sudo bash scripts/configure-admin-http.sh 203.0.113.10
```

Open inbound TCP 3000 in the cloud security group. UFW/firewalld is updated when available. Then use `http://PUBLIC_IP:3000/admin` from another network. The admin page shell is public, but admin API calls require the generated bearer token from `WG_DATA_DIR/admin-token.txt`.

**Security warning:** HTTP is unencrypted. The bearer token, admin actions, participant data, and game traffic can be intercepted or modified by someone on the network path. Token authentication does not replace TLS. Use this only on a trusted/private network or temporary testing network; HTTPS is strongly recommended for a public internet event. If the token may have been exposed, rotate it before use.

To switch back to HTTPS, use `configure-admin-ip.sh` or `configure-admin-https.sh` as documented below.


## V2.2.4 管理员会话自动恢复

首次访问 `/admin` 输入服务器 `DATA_DIR/admin-token.txt` 中的密钥。验证成功后服务端签发 8 小时有效的随机 HttpOnly、SameSite=Strict 会话 Cookie；HTTPS 请求还会设置 Secure。后续刷新或重新打开页面会自动恢复登录，无需重复输入 Token。点击「退出登录」撤销当前会话；systemd 服务重启或会话过期后需要重新登录。Token 不写入网页源码或浏览器 localStorage。HTTP 不加密，公网正式使用仍建议 HTTPS。
