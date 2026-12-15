# V2.1 公网 IPv4 一键启动补丁

本补丁可覆盖 V2.1 原版或已安装的 V2.1 公网隧道补丁。保留全部游戏、音乐、数据库，不覆盖 data/。默认仅供公网明文 HTTP 连通性测试，使用虚拟昵称，不收集真实宾客信息。正式活动应使用受信任 HTTPS。

## 一次性配置

1. `Get-NetIPConfiguration -InterfaceAlias WLAN` 确认电脑的 LAN IPv4（此前为 192.168.100.6，实际可能变化）。查看路由器 WAN IPv4 是否与 IPIP 返回值一致；出口地址不等于一定具备入站能力。CGNAT、上级 NAT、运营商限制等均可能阻止访问。
2. 路由器配置 TCP 外部 3000 -> 电脑 LAN IPv4:3001。若之前映射到 3000，必须修改。不要开放本地后台 3000，也不要使用 DMZ。建议 DHCP 地址保留。
3. 在可信任家庭网络且 Windows 网络类型为 Private 时，以管理员 PowerShell 添加测试防火墙规则：

```powershell
Get-NetConnectionProfile
New-NetFirewallRule -DisplayName 'Wedding Games Public Gateway 3001' -Direction Inbound -Protocol TCP -LocalPort 3001 -Action Allow -Profile Private
```

如果网络不是 Private，规则不会生效；请按实际可信网络和管理员策略设置，不要禁用防火墙。脚本不会自行改动路由器或防火墙。

## 启动

双击项目根目录 `start-public.cmd`，或者在 PowerShell 执行：

```powershell
cd F:\coding\wedding_games
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-public.ps1
```

脚本通过 Node 启动 curl.exe：`curl.exe -4 -fsS --connect-timeout 5 --max-time 8 https://myip.ipip.net`，提取中文响应中的单一合法 IPv4，拒绝常见非公网保留地址。查询失败输出原因及手动指定建议，不会对空值 Trim，也不会使用旧的 PUBLIC_IP/PUBLIC_ORIGIN。默认二维码为 `http://公网IP:3000/play?id=...`。游戏主服务仅监听 `127.0.0.1:3000`，参与者网关监听 `0.0.0.0:3001`，拒绝后台、控制、领奖记录、私有音乐资源等请求。程序验证本地健康检查与网关 /admin 返回403；不会把本地检测误称为公网验证（部分路由器不支持 NAT 回环）。

使用终端打印的本地后台地址和管理员密钥登录，打开本地大屏，刷新二维码。保持窗口运行，Ctrl+C 停止。实际公网测试：手机关闭 Wi-Fi，使用移动数据打开终端输出的公网 `/health` 地址，再扫码进入游戏。不要分享终端管理员密钥。

默认使用 `data/public-test`（旧 DirectHttpTest 数据目录）；若曾用 `data/local`，可加 `-DataDir data/local`。不迁移数据。更换 URL 后浏览器身份可能变化，请勿在正式活动中途切换地址。

## 可选参数

- `-PublicIp` 手动指定当前路由器公网 IPv4，跳过查询。例如 `$ip = Read-Host 'Router WAN IPv4'; .\scripts\start-public.ps1 -PublicIp $ip`。
- `-PublicPort 8080` 修改公网二维码的端口；路由器外部端口同步改成 8080，内部仍转发 3001。
- `-GatewayPort` 修改本机参与者网关监听端口，路由器及防火墙规则同步修改。`-Port` 为本机后台端口，两者必须不同。
- `-DirectHttpTest` 兼容原命令；默认即为该模式。旧环境变量 PUBLIC_ORIGIN 不再被隐式使用。
- `-PublicOrigin 'https://games.example.com'` 保留已有 HTTPS 反向代理模式（显式指定真实域名，代理必须指向回环 3001；默认 data/local）。`start-tunnel.ps1` 的 Quick/Named/Existing 模式不变。

## 验收与清理

`npm test`；实际公网入站必须在手机移动网络验证。HTTP 请求及参与者 token 明文传输，不适合真实宾客信息。正式活动建议 HTTPS、固定公网入口及实际300人压力测试，确认微信内置浏览器支持。活动结束后停止服务、删除路由器映射，并以管理员 PowerShell 删除临时规则：

```powershell
Remove-NetFirewallRule -DisplayName 'Wedding Games Public Gateway 3001'
```
