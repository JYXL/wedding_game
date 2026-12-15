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
| TCP 3000 | `0.0.0.0` | Public participant gateway and QR URL |
| TCP 3001 | `127.0.0.1` | Game backend, host admin and screen pages |
| TCP 3002-3010 | No default listener | Reserved for future services; firewall range is opened as requested |

The gateway forwards only an explicit participant allowlist. It rejects `/admin`, `/screen`, admin APIs, winner exports, music management and private audio. The backend stays on loopback. Do not change the backend bind to `0.0.0.0`.

The installer adds TCP 3000-3010 rules to UFW or firewalld when available. It does not enable an inactive firewall automatically. You must also allow TCP 3000-3010 in the cloud provider security group/network ACL. Ports 3002-3010 are opened in the firewall but are not used by this version.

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

## 5. Host admin and screen access

The public gateway does not expose the host admin or screen pages. Use an SSH local port forward from your workstation:

```bash
ssh -L 3001:127.0.0.1:3001 USER@YOUR_LINUX_SERVER
```

Then open:

- Host admin: `http://127.0.0.1:3001/admin`
- Big screen: `http://127.0.0.1:3001/screen`

The admin key is stored with mode 0600 at `data/linux-public/admin-token.txt` by default. Read it locally on the server; do not place it in the QR code or share it with guests. The service log prints the file path, not the key value.

## 6. Data and music

Default data directory:

```text
data/linux-public/
```

To use another database/data directory, edit `.env.linux`:

```bash
WG_DATA_DIR=data/linux-public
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

The public gateway only exposes participant routes. Keep ports 3001-3010 without public listeners unless you intentionally deploy another service there. Do not expose the backend/admin port.

## 9. Remove the systemd service

```bash
bash scripts/uninstall-linux.sh
```

This removes the systemd unit but preserves project files, database, music and firewall rules. Remove the firewall rules manually if they are no longer needed.
