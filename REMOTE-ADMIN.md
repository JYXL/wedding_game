# Linux 远程管理员后台配置（V2.2）

Linux 版现在支持从外网访问主持人后台。为了避免管理员密钥在 HTTP 中明文传输，远程后台必须通过 HTTPS 域名访问；不能直接用 `http://公网IP:3000/admin` 登录。

## 1. 前置条件

- Linux 服务器有可从公网访问的 IPv4。
- 有一个域名，例如 `games.example.com`。
- DNS A 记录已指向 Linux 服务器公网 IPv4。
- 云安全组允许 TCP 80、443；原有 TCP 3000–3010 规则仍保留。
- 系统为 Ubuntu/Debian 或兼容 systemd 的发行版。

## 2. 一键配置 Caddy HTTPS

在项目根目录运行：

```bash
sudo bash scripts/configure-admin-https.sh games.example.com
```

脚本会：

1. 安装 Caddy（如果尚未安装）。
2. 配置 Caddy 监听 80/443 并申请 HTTPS 证书。
3. 将 HTTPS 流量反向代理到本机参与者网关 `127.0.0.1:3000`。
4. 在 `.env.linux` 中保存 `WG_PUBLIC_ORIGIN=https://games.example.com`、`WG_ADMIN_PUBLIC=1`、`WG_ADMIN_REQUIRE_HTTPS=1`。
5. 配置 UFW/firewalld 的 80/443 规则（如果检测到可用防火墙）。
6. 重启 Wedding Games，使二维码切换为 HTTPS 域名。

如果证书申请失败，优先检查 DNS A 记录和云安全组 TCP 80/443。Caddy 日志：

```bash
sudo journalctl -u caddy -f
```

## 3. 外网登录后台

打开：

```text
https://games.example.com/admin
```

获取管理员密钥（默认数据目录示例）：

```bash
sudo cat data/linux-public/admin-token.txt
```

如果 `.env.linux` 设置了其他 `WG_DATA_DIR`，请从该目录读取 `admin-token.txt`。将密钥输入主持人后台的“主持人密钥”框，点击“连接后台”。不要把密钥放入 URL、二维码或聊天记录。

## 4. 安全策略

- `/admin` 仅通过 HTTPS 提供。
- 所有 `/api/admin/*`、活动控制、获奖记录、二维码生成、歌曲管理、私有音乐接口都需要正确的 `Authorization: Bearer <ADMIN_TOKEN>`。
- 管理员 API 还要求 HTTPS。公网客户端即使伪造 `X-Forwarded-Proto: https`，也不会被信任；只有来自本机 loopback 的 Caddy 反向代理可以提供该标记。
- 当 `WG_PUBLIC_ORIGIN` 设置为 `https://...` 时，参与者网关自动绑定 `127.0.0.1:3000`，公网只暴露 Caddy 80/443；游戏后台仍绑定 `127.0.0.1:3001`。
- `/screen` 不会因开启远程后台而自动暴露。
- 参与者继续通过同一个 HTTPS 域名访问，活动二维码也会使用该域名。

关闭远程后台：在 `.env.linux` 设置 `WG_ADMIN_PUBLIC=0`，然后执行：

```bash
sudo systemctl restart wedding-games
```

## 5. 不配置域名时

仍可通过 SSH 隧道远程管理，不需要公开管理员 API：

```bash
ssh -L 3001:127.0.0.1:3001 USER@LINUX_SERVER_IP
```

然后在本地浏览器打开 `http://127.0.0.1:3001/admin`。
