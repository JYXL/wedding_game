# Linux 远程管理员后台：公网 IP + 端口（无需域名）

V2.2.2 支持直接使用公网 IPv4 + 端口访问后台，不需要购买或配置域名。为保护管理员密钥，正式远程管理使用 HTTPS IP 证书，不提供公网明文 HTTP 管理模式。

## 1. 一键配置

在 Linux 项目根目录执行：

```bash
sudo bash scripts/configure-admin-ip.sh
```

脚本优先使用 `https://myip.ipip.net` 自动检测公网 IPv4，失败时使用项目已有备用 IP 查询接口。也可以手动指定：

```bash
sudo bash scripts/configure-admin-ip.sh 203.0.113.10
```

将示例替换为服务器实际公网 IPv4。

## 2. 访问地址

```text
https://<公网IPv4>:3000/admin
```

宾客入口和二维码使用同一个 HTTPS origin：

```text
https://<公网IPv4>:3000/play
```

不需要 DNS A 记录，也不需要域名。

## 3. 证书和网络要求

- 使用 Caddy 2.11.1+ 和 Let's Encrypt IP-address certificate。
- 配置 `shortlived` ACME profile；证书有效期约 160 小时，Caddy 自动续期。
- 为保证 HTTP-01 验证，公网 TCP 80 必须可达。
- HTTPS 应用入口为 TCP 3000。云安全组和主机防火墙需要开放 TCP 80、3000。
- 服务器必须拥有可入站访问的公网 IPv4。IPIP 查询成功不代表入站端口可达。CGNAT、上游 NAT 或运营商封锁会导致验证失败。

## 4. 端口隔离

| 端口 | 绑定 | 用途 |
|---|---|---|
| 80 | Caddy 公网 | ACME HTTP-01 验证及 HTTP 跳转 |
| 3000 | Caddy 公网 HTTPS | 宾客入口及管理员入口 |
| 3001 | `127.0.0.1` | 游戏服务及管理 API |
| 3002 | `127.0.0.1` | 参与者安全网关 |

外部客户端不能直接连接 3001 或 3002。虽然安装脚本按项目要求在防火墙开放 TCP 3000–3010，但内部服务仍然绑定 loopback，不会因为防火墙规则而暴露。

## 5. 管理员登录

1. 打开 `https://<公网IPv4>:3000/admin`。
2. 在 Linux 服务器通过 SSH 读取管理员密钥：

```bash
sudo cat /opt/wedding-games/data/linux-public/admin-token.txt
```

如果配置了自定义 `WG_DATA_DIR`，请从该目录读取 `admin-token.txt`。

3. 将密钥输入主持人后台，点击“连接后台”。

所有 `/api/admin/*`、活动控制、获奖记录、曲库管理、背景音乐管理均要求正确的 `Authorization: Bearer` 密钥和 HTTPS。`/screen` 不会自动暴露。

## 6. 公网 IP 变化

证书和 URL 都绑定当前公网 IP。如果使用自动检测模式，启动时会检测当前公网 IP；如果 IP 已变化，启动脚本会拒绝使用旧证书 URL。此时重新运行：

```bash
sudo bash scripts/configure-admin-ip.sh
```

启动脚本会自动检测公网 IP；如果发现配置的证书 IP 与当前公网 IP 不一致，会拒绝启动并提示重新配置，避免生成失效二维码。

## 7. 域名可选

如果以后需要固定域名，可继续使用：

```bash
sudo bash scripts/configure-admin-https.sh games.example.com
```

域名模式使用 Caddy TCP 443，反向代理到 `127.0.0.1:3002`。
