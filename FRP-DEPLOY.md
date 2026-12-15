# Wedding Games V2.2 — FRP fixed HTTPS entry

## 1. Architecture and prerequisites

The game engine, SQLite, admin UI, screen and music stay on Windows. The cloud host only relays traffic. This version deliberately uses FRP **WSS over TCP 443**, not a public FRPS 7000 port. One public DNS hostname points to the cloud host's stable IP, never to the Windows machine. No home/hotel router port forwarding, inbound Windows firewall rule, Cloudflare or public-IP lookup is required. New Wi-Fi must allow outbound DNS and HTTPS/WSS to the configured host. Brief disconnection interrupts guest requests and does not pause rounds; lost requests are not guaranteed to be replayed.

```
Guest HTTPS :443 -> Caddy on cloud -> 127.0.0.1:16001 (FRPS TCP proxy)
                                       ^
Windows FRPC -- WSS :443 --> Caddy /~!frp -> 127.0.0.1:7000 (FRPS control)
Windows FRPC --> 127.0.0.1:3001 (participant allowlist gateway)
                 -> 127.0.0.1:3000 (local game/admin/screen)
```

- Windows: existing Node.js >=22.13, PowerShell 5.1+, AMD64 or ARM64, FRPC pinned to 0.72.0. Download is optional and uses pinned official ZIP SHA256. No executable is bundled.
- Public relay: example deployment on **Linux** (Ubuntu with Docker Engine + Docker Compose v2). Docker host networking is intentional: FRPS and Caddy share host loopback. This Compose file is not a Windows Docker Desktop recipe. The game is NOT deployed on Linux. If you already have a Windows public server, native FRPS/Caddy equivalents are possible but are not packaged/tested here.
- One real public domain (e.g. `games.yourdomain.com`), A record to relay IP, public TCP 80/443 available, certificate issuance reachable. Remove stale AAAA records unless relay IPv6 works. If deployed in mainland China, check applicable filing requirements with the provider before going live. HTTPS does not guarantee WeChat acceptance.
- Use one relay per wedding installation. Two simultaneously connected Windows clients with the same proxy name/port will conflict. Avoid running the old launcher at the same time.

## 2. Cloud setup (once)

1. Obtain a relay with stable public IP and install Docker Engine, Compose v2 and openssl. A 2-vCPU/2-GB instance is a starting point, not a capacity guarantee; provision bandwidth and test 300 participants before the event.
2. DNS: set the domain A record to the relay public IPv4. Open TCP 80 and 443 in the cloud security group and firewall. Keep SSH restricted to your management IP. Do NOT open 7000, 16001, 3000, 3001 or use a public Docker socket. Avoid exposing other host services. Close any old direct-IP router mapping on Windows.
3. Copy only `deploy/frp/` to the Linux relay (including `.env.example`; no game or music data needs to be copied). For example, from the project root in PowerShell:

```powershell
scp -r .\deploy\frp user@YOUR_RELAY_IP:~/wedding-frp
```

4. On Linux:

```bash
cd ~/wedding-frp
cp .env.example .env
nano .env
# Set WG_DOMAIN to your real DNS name, ACME_EMAIL to your email.
# If already deployed, edit existing .env instead of overwriting it.
sh setup.sh
docker compose ps
docker compose logs -f
```

`setup.sh` creates a 256-bit random hexadecimal `server_token` only if absent, with 0600 permissions, and starts Caddy and pinned FRPS 0.72.0. Run with a user allowed to use Docker. Keep `.env`, `server_token`, and Caddy certificate volumes. `docker compose down` stops the relay without deleting its volumes; do not add `-v` unless you intend to erase certificate storage.

Caddy automatically obtains/renews a public TLS certificate. It routes the exact FRP upgrade path `/~!frp` to loopback port 7000, and other HTTP traffic to the FRP proxy at loopback port 16001. Before Windows connects, `/health` may return 502 (normal). Verify DNS, ACME logs and port bindings, e.g. `ss -lnt` (7000 and 16001, when connected, must be 127.0.0.1). Cloud containers share the host network; no public FRP control port or dashboard is published. The FRP client validates the public CA chain, FRPS authenticates the 64-hex token and restricts the proxy port to 16001. The loopback hop after TLS termination is cleartext, intentionally not exposed. The server's `transport.tls.force` must be false for this WSS topology. Do not change it to true.

5. Privately obtain the content of `server_token` (e.g. read it in your trusted SSH session; do not send it to chat or commit it). This is not the Wedding Games admin key. Use the same value in the Windows secure prompt. Rotate by stopping the relay/client, replacing both token files and restarting both; never share the token or terminal transcript.

## 3. Windows setup (first run)

Stop the old launcher. Back up the project directory (especially `data`). Extract the V2.2 ZIP or cumulative patch into the project folder, with overwrite. The archive does not contain a database, `.env`, FRP secrets or an executable. Existing data is unchanged.

```powershell
cd F:\coding\wedding_games
powershell -NoProfile -ExecutionPolicy Bypass `
    -File .\scripts\start-frp.ps1 `
    -Domain "games.yourdomain.com" `
    -InstallFrpc
```

Replace the domain with your actual DNS name (without `https://` or port). Paste the cloud token when prompted; input is hidden. The script saves the domain and the token separately in `data/frp/domain.txt` and `data/frp/client_token`; the token file ACL is restricted to the current Windows user and SYSTEM. Treat this folder and backups as secret. A local user who controls the machine can still access credentials. Use `-Configure` to change/re-enter settings. The generated JSON has the path to the token, not the token itself.

If GitHub is inaccessible, manually obtain the matching official v0.72.0 archive from https://github.com/fatedier/frp/releases/tag/v0.72.0 (Windows AMD64 or ARM64), then use the checksum-verifying installer:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass `
    -File .\scripts\install-frpc.ps1 `
    -Archive "$HOME\Downloads\frp_0.72.0_windows_amd64.zip"
```

Use the ARM64 archive instead if appropriate. Do not use unknown mirrors or disable certificate verification. Retry `start-frp.ps1` after installation. The installed client lives under `tools/frpc.exe`, independent of PATH. `--version` must return `0.72.0`.

## 4. Daily one-click launch

Double-click `start-frp.cmd` in the root. It reads the saved hostname and token, installs FRPC only if missing, and starts the game, gateway and FRPC. Alternatively:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-frp.ps1
```

Default data directory is `data/public-test`, matching V2.1 direct public mode. If your previous activity was in `data/local`, use `-DataDir data/local` on EVERY launch (including `start-frp.cmd -DataDir data/local`), otherwise that activity will not be visible. No migration is performed. `-Port` and `-GatewayPort` allow distinct custom local ports; cloud remote proxy port is fixed at 16001. Old local/direct/Cloudflare launchers remain available separately.

Expected output (illustrative):

```
Local gateway verified: http://127.0.0.1:3001
Fixed public HTTPS origin (awaiting verification): https://games.yourdomain.com
Local admin: http://127.0.0.1:3000/admin
[FRP] Public HTTPS NOT verified: ... Local game remains running; retrying.
[FRP] Public HTTPS verified: https://games.yourdomain.com
```

Open local admin `http://127.0.0.1:3000/admin`, select the existing or new activity, refresh the screen/QR once after upgrading from IP URLs. QR becomes `https://games.yourdomain.com/play?id=<activityID>` and remains the same across network changes for that activity. Different activities have different IDs. Wait for verified status before inviting guests. The check compares a random instance header and exact origin, and requires `/admin` to return 403. This is a probe from Windows, not proof every guest network can connect. Verify from a phone with Wi-Fi disabled. Keep the terminal open; Ctrl+C stops the managed services. Public failure does not stop local gameplay: FRPC retries internally, the launcher restarts unexpected FRPC exits with bounded backoff, and probes HTTPS periodically. Do not switch Wi-Fi while a round is running: countdown/game deadlines continue, in-flight requests may be lost.

## 5. Acceptance and troubleshooting

```powershell
Test-NetConnection games.yourdomain.com -Port 443
Resolve-DnsName games.yourdomain.com -Type A
Get-NetTCPConnection -LocalPort 3000,3001 -State Listen
curl.exe -i https://games.yourdomain.com/health
curl.exe -i https://games.yourdomain.com/admin
npm test
```

Both Windows listeners must be 127.0.0.1. Public `/health` should return 200 with `x-wg-instance`, `/admin` should return 403 after connection. Public `/screen`, music download, admin APIs and admin credentials must be blocked. Check a real WeChat client using 5G; then switch the PC Wi-Fi outside an active round and wait for reconnection. Re-scan the same QR and verify stored participant identity (same browser), data and activity state. If status stays unverified: inspect FRPC terminal logs, `docker compose logs frps caddy`, certificate DNS/80/443, token equality, and whether the Wi-Fi permits WSS upgrade. An HTTPS certificate error is not a reason to disable validation. If 443 works for HTTP but WSS is blocked, use a permitted network or evaluate another provider. Cloud server failure still interrupts public access; local game remains active. Run 300-user sustained public tests with synthetic names, not real attendees. No automatic pause or offline score replay is provided.

Reference docs (FRP 0.72.0):
- https://gofrp.org/en/docs/features/common/network/network-websocket/
- https://gofrp.org/en/docs/features/common/authentication/
- https://github.com/fatedier/frp/releases/tag/v0.72.0
- https://caddyserver.com/docs/automatic-https

## 6. Verification scope

48 Node.js tests passed in the Linux development container (including existing 300-client local gateway admission/status checks). FRPC process failure/restart, fixed QR, gateway binding, instance validation and monitoring were tested using simulated FRPC and HTTP responses. No real FRP/Caddy binaries, Docker or Windows PowerShell were available in this environment, and outbound GitHub DNS failed; Windows installer/ACL, cloud Compose execution, real WSS/TLS, Wi-Fi switch, actual WeChat access and 300-user sustained public load still require live acceptance. No game logic or schema changes.
