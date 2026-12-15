# Wedding Games V2.1 公网扫码补丁

适用于 V2.1，保留现有三个游戏、数据库结构、背景音乐及起播位置。Windows 上通过 PowerShell 启动 Cloudflare Tunnel，不需要自购云服务器、公网 IP 或入站端口转发。公网访问依赖第三方隧道及互联网。

如已有公网 IPv4 且可设置路由器端口转发，可改用 `PUBLIC-IP.md` 中的直连模式，无需 cloudflared。

## 1. 临时跨网络测试（无需账户或域名）

停止旧服务，解压补丁到项目根目录（覆盖 package.json 和 verify-local.ps1）。在 PowerShell 执行：

```powershell
cd F:\coding\wedding_games
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-tunnel.ps1 -InstallCloudflared
```

`-InstallCloudflared` 仅在未找到 cloudflared 时用 winget 安装。也可先 `winget install --id Cloudflare.cloudflared --exact`，或从官方 https://developers.cloudflare.com/tunnel/downloads/ 安装。若 PATH 未刷新，重开终端。若已有 `.cloudflared/config.yml` 或 `config.yaml`，Quick Tunnel 可能无法启动；不要删除现有配置，可选 Named 模式或备份后临时移走配置，再恢复。

脚本将启动 loopback 网关 3001、申请临时 HTTPS 域名、启动 loopback 游戏服务 3000，并自动检查本地和公网健康接口及公网 `/admin` 返回 403。成功后终端显示 `Public HTTPS verified` 与本地主持人地址。通过 `http://127.0.0.1:3000/admin` 登录；从该页面打开本地大屏，重新生成活动入场二维码。手机关闭 Wi-Fi，用移动数据扫码测试。不要分享管理员密钥。保持终端运行，Ctrl+C 退出；Quick 地址每次启动都可能变化，旧截图二维码失效。已有大屏应刷新。Quick Tunnel 无可用性保证，200 个同时进行中的请求限制，不能作为 300 人正式活动的容量保证。

## 2. 正式活动：固定域名 Named Tunnel

1. 在 Cloudflare 控制台准备一个已接入的域名，Networking > Tunnels 创建 remotely-managed tunnel。
2. 在 Published application route 配置子域名，例如 `games.example.com`（示例，替换为真实域名），Service URL 必须为 `http://127.0.0.1:3001`，**不可指向 3000**。
3. 从控制台取得 Tunnel token，在当前 PowerShell 临时设置环境变量。可用 `Read-Host -AsSecureString` 避免回显；不要把 token 保存到共享文件或发给他人。

```powershell
$env:PUBLIC_ORIGIN = 'https://games.example.com'
$secret = Read-Host 'Cloudflare tunnel token' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try { $env:TUNNEL_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-tunnel.ps1 -Mode Named -InstallCloudflared
Remove-Item Env:TUNNEL_TOKEN -ErrorAction SilentlyContinue
```

公共参与路由不能配置强制登录的 Cloudflare Access、JS Challenge 等，否则宾客 API 请求可能失败。对正式活动禁用自定义强制缓存规则；不要缓存状态、答案和加入接口。必须实测目标手机、微信内置浏览器及移动运营商网络，尤其跨境或限制网络环境。Cloudflare Tunnel 通常需要出站 TCP/UDP 7844。若现场网络阻止连接，请与管理员确认，不要绕过网络政策。

已另行启动并管理 HTTPS 隧道时，可使用 `-Mode Existing -PublicOrigin 'https://games.example.com'`，仍须让外部隧道指向本地 3001，脚本不负责停止外部进程。无需使用旧 `-DirectHttpTest` 模式。

## 3. 数据目录、音乐与参数

默认 `data/local`，若之前用 `start-public.ps1 -DirectHttpTest`，原活动/曲库在 `data/public-test`，启动时应加 `-DataDir data/public-test`。不会迁移、删除或覆盖旧库。之前的 `MUSIC_DIR`、`MONEY_BGM_FILE` 等环境变量继续继承。`-Port` 默认 3000（管理员/大屏），`-GatewayPort` 默认 3001（仅参与者网关），须不同；更改 gateway 端口后同时修改 Named Tunnel 配置。

## 4. 验收

```powershell
node --test tests/public-gateway.test.js
npm test
```

本地集成覆盖 300 个 HTTP 模拟用户通过网关入场及轮询，公网址二维码内容校验，管理员/大屏/私有音频/领奖接口拦截以及管理员凭据拒绝。未在 Windows 实际运行 PowerShell、未建立真实 Cloudflare 隧道、未完成公网 300 人持续计分压测。启动自检与现场手机验证是必要步骤。正式活动须在真实网络下进行 300 人压测和三轮数钞票演练，准备局域网备用方案。公网参与者只能访问已知活动 ID；链接不是身份认证，知道链接的外部人员可尝试注册，请只向宾客分享，活动结束后停止隧道。Cloudflare 作为 HTTPS 中转会处理相关请求流量，请在活动隐私说明中告知。

官方参考：https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/ 、https://developers.cloudflare.com/tunnel/get-started/ 、https://developers.cloudflare.com/tunnel/reference/run-parameters/
