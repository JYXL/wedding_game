# Remote admin over plain HTTP (public IP + port)

If you want to avoid domain names and HTTPS certificates, configure the Linux gateway for HTTP:

```bash
sudo bash scripts/configure-admin-http.sh
# or provide the public IPv4 explicitly
sudo bash scripts/configure-admin-http.sh 203.0.113.10
```

Open inbound TCP 3000 in the cloud security group. The resulting admin URL is `http://PUBLIC_IP:3000/admin`; participant URLs use the same origin. The gateway listens on `0.0.0.0:3000`, while the application/backend remains bound to `127.0.0.1:3001`. Admin APIs continue to require the generated bearer token.

**Important:** HTTP does not encrypt the bearer token or other traffic. Anyone able to observe or modify the network path may steal the token and take over the admin console. Use only on a trusted network, preferably for temporary testing. HTTPS is recommended for real public events.

The HTTP switch script stops and disables the project Caddy service because it must release the public port. Do not use it if that Caddy instance hosts unrelated sites.

---

# Linux 远程管理员后台：公网 IP + 端口（无需域名）

V2.2.3 支持两种模式：HTTP 直接访问（无需证书，但不加密）以及 HTTPS IP 证书访问。优先使用 HTTPS；HTTP 仅适合可信网络或临时测试。

## 1. HTTPS 一键配置（推荐）

在 Linux 项目根目录执行：

```bash
sudo bash scripts/configure-admin-ip.sh
```

脚本优先使用 `https://myip.ipip.net` 自动检测公网 IPv4，失败时使用项目已有备用 IP 查询接口。也可以手动指定：

```bash
sudo bash scripts/configure-admin-ip.sh 203.0.113.10
```

将示例替换为服务器实际公网 IPv4。

## 2. HTTPS 访问地址

```text
https://<公网IPv4>:3000/admin
```

宾客入口和二维码使用同一个 HTTPS origin：

```text
https://<公网IPv4>:3000/play
```

不需要 DNS A 记录，也不需要域名。

## 3. 证书和网络要求（HTTPS 模式）

- 使用 Caddy 2.11.1+ 和 Let's Encrypt IP-address certificate。
- 配置 `shortlived` ACME profile；证书有效期约 160 小时，Caddy 自动续期。
- 为保证 HTTP-01 验证，公网 TCP 80 必须可达。
- HTTPS 应用入口为 TCP 3000。云安全组和主机防火墙需要开放 TCP 80、3000。
- 服务器必须拥有可入站访问的公网 IPv4。IPIP 查询成功不代表入站端口可达。CGNAT、上游 NAT 或运营商封锁会导致验证失败。

## 4. 端口隔离（HTTPS 模式）

| 端口 | 绑定 | 用途 |
|---|---|---|
| 80 | Caddy 公网 | ACME HTTP-01 验证及 HTTP 跳转 |
| 3000 | Caddy 公网 HTTPS | 宾客入口及管理员入口 |
| 3001 | `127.0.0.1` | 游戏服务及管理 API |
| 3002 | `127.0.0.1` | 参与者安全网关 |

外部客户端不能直接连接 3001 或 3002。虽然安装脚本按项目要求在防火墙开放 TCP 3000–3010，但内部服务仍然绑定 loopback，不会因为防火墙规则而暴露。

## 5. 管理员登录（HTTPS 模式）

1. 打开 `https://<公网IPv4>:3000/admin`。
2. 在 Linux 服务器通过 SSH 读取管理员密钥：

```bash
sudo cat /opt/wedding-games/data/linux-public/admin-token.txt
```

如果配置了自定义 `WG_DATA_DIR`，请从该目录读取 `admin-token.txt`。

3. 将密钥输入主持人后台，点击“连接后台”。

登录成功后，在活动中点击「打开现场大屏」。请用同一浏览器打开新标签页。若在另一台电脑投屏，请先在那台电脑上登录主持人后台。服务重启或登录过期后需重新登录。

远程网关会校验大屏页面、入场码和数钞票音频的主持人登录状态。大屏只读取公开游戏进度，主持人可见的答案和未公布的结果不会提前投影。只开放宾客入口时，请继续使用本机大屏。

## 6. 公网 IP 变化（HTTPS 模式）

证书和 URL 都绑定当前公网 IP。如果使用自动检测模式，启动时会检测当前公网 IP；如果 IP 已变化，启动脚本会拒绝使用旧证书 URL。此时重新运行：

```bash
sudo bash scripts/configure-admin-ip.sh
```

启动脚本会自动检测公网 IP；如果发现配置的证书 IP 与当前公网 IP 不一致，会拒绝启动并提示重新配置，避免生成失效二维码。

## 7. 域名可选（HTTPS 模式）

如果以后需要固定域名，可继续使用：

```bash
sudo bash scripts/configure-admin-https.sh games.example.com
```

域名模式使用 Caddy TCP 443，反向代理到 `127.0.0.1:3002`。


## V2.2.4：首次输入 Token，之后自动恢复登录

新版管理员页面不再要求每次打开都重复输入密钥。首次登录时输入 `DATA_DIR/admin-token.txt` 中的 Token；服务端验证后发放 8 小时有效的随机 `HttpOnly; SameSite=Strict` 会话 Cookie，HTTPS 下额外设置 `Secure`。刷新或重新打开 `/admin` 时，页面会自动检查 Cookie 并恢复后台。点击「退出登录」可撤销当前会话。会话保存在服务进程内存中，服务重启或 8 小时到期后需要重新登录。

管理员 Token 仍只保存在服务器数据目录，不会写入项目源码、HTML、JavaScript 或 localStorage。HTTP 模式下首次登录请求和 Cookie 均不加密，仍可能被网络路径上的其他人截获；公网使用应优先启用 HTTPS。
