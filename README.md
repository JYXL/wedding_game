> **公网扫码补丁**：不同 Wi-Fi / 4G / 5G 用户可使用 HTTPS 隧道入场。请先阅读 [PUBLIC-TUNNEL.md](PUBLIC-TUNNEL.md)。原局域网启动方法不变。

# Wedding Games V2.2.3 · Windows + Linux Deployment Guide

面向 300 人婚礼/年会抢答。支持 Windows 本地部署，以及 Linux systemd 公网部署；宾客通过手机浏览器扫码答题。无需云服务器、域名、Docker、微信 AppID 或 npm 外部依赖。Node.js 22.13+（建议 24 LTS）内置 HTTP/SQLite。此版保留 V1.0 微信小程序源码，但默认纯局域网入口是网页二维码，不是微信小程序码。

## 一次扫码，全场参与

1. 登录主持人控制台，点击「打开现场大屏」。把大屏窗口拖到投影屏上，点击「全屏」以启用声音，检查浏览器和现场音响的音量。入场码始终显示在大屏右上角。
2. 宾客扫码后填写昵称，保持页面打开。主持人选择「表情包大作战」「听歌识曲」「数钞票」或「随机抽奖」卡片，配置并创建游戏。手机和大屏自动同步，换游戏无需再扫码。后到宾客可随时扫码入场。
3. 切换前先结束并公布正在进行的轮次。四个游戏共用宾客名单，入场人数上限默认为 300 人，无需每次设置。宾客在「我的奖品」中查看全场记录，主持人在「全场领奖记录」中核销或导出 CSV。
4. 「结束本轮」用于保留并展示本轮结果。点击「结束活动」并确认后，手机和大屏自动回到欢迎页，主持人回到四个游戏入口。原入场码、宾客身份和领奖记录继续有效。
5. 使用相同浏览器、相同网址并保留本地存储，刷新页面可恢复身份。更换设备、浏览器或清除数据可能产生新身份，请提醒宾客全程使用同一部手机和浏览器。

**下一场婚礼或演练结束后**，先结束当前游戏并导出所需记录，再点击「清理本场数据并更换入场码」并确认。此操作会永久删除本场欢迎页设置、婚纱照、宾客、游戏和中奖记录，需重新打开大屏。平时切换游戏请直接选卡片。刷新或重启服务会保留原入场码和记录。升级前的独立活动保留在原数据库中，不会自动合并进新婚礼。

## 婚礼欢迎页

在主持人控制台顶部点击「欢迎页设置」，填写新郎、新娘姓名、婚礼日期和欢迎语。各项均可留空。选择横版婚纱照后，先看预览，再点「保存欢迎页」。大屏会自动更新，右上角保留原入场码。游戏期间隐藏背景照片，结束活动后恢复欢迎页。

- 支持 JPG、PNG、WebP，原图最大 20 MiB。浏览器将长边缩至最多 2560 像素，转为不超过 4 MiB 的 JPEG 后上传。照片会铺满大屏，边缘可能被裁切。
- 用登录主持人控制台的同一浏览器打开大屏。宾客端可看到新人姓名、日期和欢迎语，无法下载后台保存的照片。只修改文字会保留照片。「移除照片」后保存可恢复默认背景。
- 数钞票大屏在 READY、3、2、1 后播放一次 GO，随后按设置循环播放背景音乐。主持人可用原有声音开关统一静音。若浏览器拦截声音，请在开始前点击大屏或「全屏」。

## 随机抽奖

1. 点击「随机抽奖」卡片，填写抽奖名额，范围为 1 到 300 人。
2. 点击「添加礼品」，分别填写名称和份数。**红包数 = 抽奖名额 − 所有婚礼礼品的份数之和**。例如，10 个名额配 2 份喜糖、1 份香薰，系统会分配 7 个红包。礼品可留空，也可占满全部名额。
3. 创建抽奖后，控制台显示可抽人数。系统自动排除本场婚礼前三种游戏及此前抽奖中已获奖的宾客，无论是否领奖。可抽人数不足时不能开奖。前三种游戏自身的获奖规则保持不变。
4. 点击「开始抽奖」并确认，系统立即锁定本轮名单。每轮只能开奖一次，之后入场的宾客可参与下一轮。再次选择「随机抽奖」卡片可配置新一轮。
5. 倒计时 3 秒后，大屏播放开奖铃声，在每位中奖者昵称下展示红包或具体礼品，超过 8 人自动翻页。若浏览器限制声音，请在开奖前点击大屏上的「点击启用开奖音效」。红包由现场发放，系统仅记录奖品和领取状态。

## Linux standalone deployment (V2.2)

The project can run directly on Linux as a systemd service. See [LINUX-DEPLOY.md](LINUX-DEPLOY.md). In raw HTTP/IP mode the participant gateway and remote admin UI share `0.0.0.0:3000`; the game/admin backend remains loopback-only at `127.0.0.1:3001`. To enable remote admin over plain HTTP by public IP, run `sudo bash scripts/configure-admin-http.sh` (or pass a public IPv4). The URL becomes `http://PUBLIC_IP:3000/admin`; admin APIs still require the 32+ character bearer token, but HTTP does not encrypt it. Use this only on a trusted network; HTTPS remains strongly recommended for public/untrusted networks. Optional HTTPS domain/IP modes remain available through `configure-admin-https.sh` and `configure-admin-ip.sh`. The installer opens TCP 3000-3010 in UFW/firewalld where available. Startup detects Linux public IPv4 using IPIP first and fallback providers; IP detection does not prove inbound reachability. The existing Windows + FRP V2.2 deployment remains supported.

Linux quick start (Ubuntu/Debian with sudo):

```bash
bash scripts/install-linux.sh --install-node
sudo systemctl status wedding-games
sudo journalctl -u wedding-games -f
```

## V2.2 最新使用说明（覆盖历史版本的声音规则）

- 数钞票默认 45 秒、3 轮。已将用户提供的 MP4 音轨提取为 `web/audio/wedding-bgm.mp3`，源 AAC 44.1 kHz 单声道约 37.13 秒，转换为 MP3，容器时长约 37.22 秒（含编码填充）。未识别或核实歌曲名称，不包含视频画面，不做变速。
- 主持人登录后，「数钞票」卡片内只有一个「数钞票游戏声音」开关，默认开启；首次点击关闭，再点击开启。统一控制大屏倒计时语音、背景音乐、手机钞票音效。设置按 DATA_DIR 保存；此前主动保存的关闭状态会保留。听歌识曲不受影响。
- 大屏没有音乐或声音开关。浏览器可能要求用户手势授权音频：如出现提示，点击大屏任意位置或原有全屏按钮即可授权；这不是开关，不会修改后台设置。
- 「数钞票」的背景音乐支持设置「起始秒数」和「结束秒数」，可以填小数。起始秒数默认 0，结束秒数须大于起始秒数且不超过音乐时长。例如设置 5 到 25 秒，游戏每 20 秒回到第 5 秒。这只改变背景音乐循环，不改变游戏时长。
- 点击「试听当前音乐」核对循环区间。使用现有音乐时点击「保存循环区间」，选择新文件后点击「保存为背景音乐」一起保存。结束秒数留空时自动跳过片尾静音，手动设置时以填写的区间为准。恢复默认音乐会清空结束秒数。
- 例如将一首 35 秒的音乐设为从第 5 秒起播，在没有片尾静音时，游戏第 30、60 秒都会从歌曲第 5 秒重新播放。系统跳过末尾连续至少 0.25 秒、所有声道均低于 −60 dB 的静音。内置歌曲的有效音乐约为 34.1 秒，设为从第 5 秒起播时每约 29.1 秒循环。大屏每轮首次起播、解除静音或重新加载音乐时均从设定起点开始，不因状态轮询延迟跳过片段；游戏截止仍按服务器时间停止音乐。试听可手动暂停。
- 新版默认音源是本次上传的音频；保留既有用户导入优先级。如果旧版已导入别的音乐，点击「恢复默认音乐」；若仍设置 MONEY_BGM_FILE 或存在 data/music/victory-45s.mp3，先清除该配置或移走旧默认文件（先备份），再重启。旧配置、数据库及曲库不会被覆盖。恢复默认重置起播位置为 0，不改变声音开关。
- 音频文件只用于你的活动部署，请确认有现场播放权，不要将含该音频的项目公开分发。使用远程主持人后台时，请登录后在同一浏览器点击「打开现场大屏」。大屏、入场码和数钞票音频通过项目网关验证主持人身份。仅开放宾客入口时请用本机大屏，切勿将公网代理直接指向后端。
- V2.1 基线 38 项 Node 自动化测试通过；Chromium 离线真实音频引擎循环边界及 HTML 音频试听循环测试通过。未重跑 300 人专项压测，未完成真实手机/Windows 联动验收。

以下历史章节保留供参考，如与 V2.2 最新说明冲突，以本节为准。

## V1.7 展示规则

表情包模式的游戏页标题为「表情包大作战」，音乐模式为「听歌识曲」，滑动模式为「数钞票」，英文标识为 `YU & LAO WEDDING GAMES`。入场人数仅主持人后台显示，任何页面均不显示剩余奖品数量；手机和大屏显示题目进度，仅表情包模式不显示答题倒计时；数钞票显示本轮剩余时间。表情包保留开题前 3 秒准备倒计时；数钞票采用 READY / 3 / 2 / 1 共 4 秒。旧头像数据不再由前端读取或展示，原数据库中的历史头像仍保留，活动结束后可通过删除活动清理。

## 1. 更新原有项目（不覆盖活动数据）

将本压缩包下载至 Downloads。先停止旧服务（终端 Ctrl+C）。PowerShell 执行以下命令；压缩包根目录直接包含项目文件，且不含 data、.env、node_modules。先备份已有目录，避免覆盖自定义源码。备份路径应有足够磁盘空间。

```powershell
$dest = 'F:\coding\wedding_games'
$backup = "$dest-backup-$(Get-Date -Format yyyyMMdd-HHmmss)"
Copy-Item -LiteralPath $dest -Destination $backup -Recurse
Expand-Archive -Path "$HOME\Downloads\wedding_games_v2.1.zip" -DestinationPath $dest -Force
Set-Location $dest
```

本地版数据单独保存于 `data/local`，公网 HTTP 测试数据在 `data/public-test`。首次启动会自动创建 awards 表、songs 表，给 rounds 新增 music 列并迁移旧中奖记录。旧活动仍保留创建时的答题规则和历史记录（可能限时、限次或自动结束），请新建活动启用新版规则；三种模式均统一英文标题、礼品名称和不加载头像的展示方式；不要在旧程序中打开升级后的数据库。若需回滚，停止服务并恢复完整备份。原 demo 数据不被覆盖，也不会自动导入。不要将 data 目录复制给其他人。

## 2. 安装环境并自动验收

```powershell
cd F:\coding\wedding_games
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-local.ps1
```

脚本检查 Node.js 版本；若缺失/过旧，则调用 Windows winget 安装 Node LTS（可能需要网络和管理员批准）。winget 不可用时，从 https://nodejs.org/ 手动安装 Node.js 24 LTS，打开新 PowerShell 后重试。不需要 `npm install`。安装后自动执行单元/API 测试与三种模式 300 人并发测试，输出记录至 `reports/verify-*.txt`。该脚本未在真实 Windows 主机执行过，需本地确认。

独立复验：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\verify-local.ps1 -Participants 300
```

如压测端口 18765 已占用，可先设置 `$env:LOAD_PORT='18766'`。测试使用临时数据目录，不修改正式活动数据库。自动化检查通过不等于真机验收。

## 3. 启动与入场

### 3.1 单机演练（不能给手机扫码）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-local.ps1 -Loopback
```

控制台 http://127.0.0.1:3000/admin，主持人密钥在启动窗口显示，也保存在 `data/local/admin-token.txt`。使用不同浏览器/独立浏览器配置文件模拟不同用户，同一浏览器同一活动会恢复身份，不会创建多个参与者。请勿把密钥发给宾客。

### 3.2 现场局域网

1. 电脑优先用网线接入现场路由器/交换机，宾客连接同一网络的 Wi-Fi。准备可承载 300 设备的企业级 AP 与足够 DHCP 地址；关闭仅阻断宾客访问活动服务器的隔离规则，保留其他安全隔离。不要使用普通手机热点承担 300 人。
2. 运行 `ipconfig`，查找现场网卡 IPv4 地址（例如 192.168.1.20；实际以现场为准）。不要选 VPN、WSL 或虚拟网卡，也不要选 127.0.0.1。
3. 停止单机服务后启动：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-local.ps1
# 或明确指定（示例，请替换为真实 IPv4）：
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-local.ps1 -LanIp 192.168.1.20
```

脚本列出网卡并要求选择真实 IPv4，只绑定指定网卡（不监听其他接口）。如果 IP 改变，需要重启服务并重新展示二维码。默认端口 3000，可使用 `-Port 3001`。服务终端必须保持打开，Ctrl+C 可正常停止。建议固定 DHCP 租约、电脑接电、防止自动休眠。

4. 手机连 Wi-Fi 后，在浏览器输入 `http://实际IP:3000/health`，看到 `ok:true`、`local:true` 才继续。若连接失败，检查网卡、网络隔离、Windows 防火墙及端口。仅在可信专用网络且确实需要时，以管理员 PowerShell 新建限定本地子网的规则（端口须与启动参数一致）：

```powershell
New-NetFirewallRule -DisplayName 'Wedding Games LAN 3000' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3000 -Profile Private -RemoteAddress LocalSubnet
```

活动结束后删除该规则：`Remove-NetFirewallRule -DisplayName 'Wedding Games LAN 3000'`。不要关闭整个防火墙、配置公网端口转发、使用公共/不可信 Wi-Fi。若网络划分多个子网，请让网络管理员配置仅允许访客访问活动主机的端口，而不是开放全网。

## 4. 主持人 User Guide

1. 打开启动窗口给出的 `/admin`，复制密钥，点击「连接后台」。点击「表情包大作战」卡片，默认题库含 12 道婚礼成语题。在「随机抽取题数」中设置本场题数，默认抽取 5 道不同题，最多可抽取题库中的全部题目，每题不限时、不限答错次数，由主持人手动结束。全部为填空题，每题前三名获奖，跨题不限获奖次数，按题数乘以 3 准备礼品，默认最多 15 份。可修改题库，所有礼品名称固定为「婚礼礼品」；每题至少有 Emoji 或图片，正确答案每行一个，可设同义词。枣和柿子没有专用标准 Emoji，默认用 🫘、🍅 近似替代，可自行上传图片。图片 ≤800 KB，现场强烈建议压缩至 100 KB 左右。不需要上传或选择头像。
2. 点击「随机抽取5题并创建活动」→「打开现场大屏」，拖到投影屏并全屏。大厅自动生成入场二维码，也可在后台点「查看入场码」并保存 SVG。二维码编码的是当前服务器的 LAN URL，非微信官方小程序码。大屏只显示入场二维码，文字链接可在控制台通过「手机参与端」复制。
3. 宾客先连接现场 Wi-Fi，再使用系统相机或扫码器扫描。如果微信扫一扫不打开 HTTP 内网链接，复制链接到系统浏览器手工打开。微信内置浏览器能否打开需在真实设备验证，不能保证。参与者只需填写昵称并勾选展示同意。同一活动内其他身份使用相同昵称时会收到重复名称提示（忽略大小写、首尾空白及全角半角差异）；同一浏览器身份可恢复原昵称。
4. 「加载下一题」→「开始抢答」。3 秒倒计时后公开题目。前三位不同参与者按服务端处理顺序获得第 1、2、3 名，每人每题最多一份奖品，其他题可继续获奖。答错自动清空输入框并显示醒目红色提示，可不限次数重试（仍保留 350ms 防刷提交间隔）。第三位答对后本轮仍继续，之后答对者不会获得额外礼品。只有主持人点击「结束本轮」才结束；未满三名时仅发实际获奖份数。自动公布关闭时点「公布结果」。手机与大屏按约 0.6–0.9 秒轮询同步。
5. 现场核对每位获奖者及名次，分别点击「确认领取」；参与者查看「我的奖品」。点击下一题重复活动，结束时导出 CSV 后按约定期限删除活动及本地备份。题目图片、昵称和中奖数据保存在本地，只有主持人负责发实物礼品。

## 5. 300 人验收与现场注意

见 `ACCEPTANCE.md`、`tests/load-result.json`（表情包）及 `tests/music-load-result.json`（听歌识曲）。音乐模式另行测试 3 轮、900 次答题请求、9 份奖励。本地测试为 300 并发 HTTP 请求，包含 301 人拒绝、轮询、每轮三名中奖及主持人手动结束（共五轮、1500 次答题请求），不代表现场 Wi-Fi 或 300 手机性能。300 人平均约 330–500 次状态查询/秒，图片题可能在同一时刻产生大量流量。优先 Emoji 题，现场用两台真实手机先完成验收，并组织多设备实际演练；不要将模拟压测视为现场网络验收。活动当天准备备用电脑及备份数据库，停止旧实例后备份整个 `data/local`，含 SQLite 文件、WAL/SHM 及密钥，避免同时启动两实例。

## 6. 安全与身份边界

纯 LAN 网页使用浏览器本地随机身份，不是微信 OpenID，也不能读取微信头像。重复扫码同一浏览器、同一地址且保留本地存储可恢复身份；清理浏览器数据、切换浏览器或地址、隐私模式可能创建另一身份。不可保证一人一号；礼品现场核实，不适用于高价值竞赛。用户资料及管理密钥在 HTTP 内网传输不具备 TLS 保护；仅在可信、隔离的私有网络运行，避免敏感信息和真实姓名。不要使用默认演示密钥。微信扫码打开网页的兼容性待现场验证。若浏览器禁止本地存储，改用正常浏览器窗口。

### 可选：真微信小程序仍可使用本地电脑作为后端

微信基础库支持局域网 IP 通信（参见微信开发文档 https://developers.weixin.qq.com/miniprogram/dev/framework/ability/network.html），不意味着可以绕过小程序注册、发布审核、隐私要求，或者在断网时调用微信登录与小程序码 API。若要求真正的微信 OpenID，需微信 AppID/AppSecret、互联网、合法的发布/体验权限，使用现有 `miniprogram/` 源码，另行进行真机验证。现有原版后端微信接口保留，可用 `LOCAL_MODE=0, DEMO_MODE=0`，在 `.env` 配置 `HOST=实际LAN IP`、`PORT=3000`、强 `ADMIN_TOKEN`、`WX_APPID`、`WX_SECRET`、`WX_CODE_ENV=trial` 与独立 `DATA_DIR`，`npm start` 启动；小程序 `API_BASE` 修改为本机 LAN 地址、`DEMO_MODE:false`。是否适用于实际设备与正式版须按微信规则验证；不能用默认网页模式生成真正小程序码。原版微信接入参考见 `README-v1-reference.md`，其中云部署是历史可选方案，**不是本次本地部署的步骤**。

## 7. 常见问题

- 端口占用：检查 `Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue`，不要随意结束未知进程，改用 `-Port 3001`。
- 手机打不开：先检查同一 Wi-Fi、正确 IPv4、网络隔离、私有网络防火墙。手机端 `127.0.0.1` 指手机自己。
- 二维码失效：确认 IP 未变化，重新启动服务并刷新大屏。
- 主持人密钥：`Get-Content .\data\local\admin-token.txt`，不要投影终端。
- 现场掉电：重启本地服务后状态及中奖记录仍在数据库，表情包模式的新活动不会自动到期；音乐模式按最后一次播放进度设置的兜底截止时间结束，重新打开后台不会自动重播。主持人确认后继续下一轮。
- 小程序/网页差异：本地版默认网页，微信真机身份未验收；本版所有参与方式均不加载头像。

## 8. 公网访问（本机部署，非云服务器）

**V2.1 公网 IP 直连补丁：** 见 `PUBLIC-IP.md`。双击项目根目录 `start-public.cmd`，或执行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-public.ps1
```

默认自动通过 `https://myip.ipip.net` 获取 IPv4，公网 TCP 3000 转发到电脑 LAN IP 的 TCP 3001（参与者网关），3000 仅监听 127.0.0.1。旧 `-DirectHttpTest` 参数仍可使用。仅用于临时 HTTP 测试，使用虚拟昵称；首次需配置路由器与防火墙。自动查询失败可用 `-PublicIp` 显式指定路由器 WAN IPv4。默认数据目录 `data/public-test`；若此前用 `data/local`，显式传入 `-DataDir data/local`。停止旧实例再启动。

正式活动建议使用 HTTPS 反向代理或 Named Tunnel，详见 `PUBLIC-TUNNEL.md`。已有 HTTPS 反向代理时将回源指向 `127.0.0.1:3001`，执行 `start-public.ps1 -PublicOrigin 'https://games.example.com'`（替换实际域名），默认数据目录 `data/local`。旧环境变量 `PUBLIC_ORIGIN` 不再隐式决定直连启动模式，避免误用旧隧道地址。切回 LAN 时 `start-local.ps1` 清除继承的 `PUBLIC_ORIGIN`。

## 9. 规则说明

答案只在服务端保存。判题使用 Unicode NFKC、忽略空格、常见标点及英文大小写，不使用模糊匹配或自动纠正错别字。主持人可以显式配置同义答案。排名以单实例服务端接收完整请求并执行事务的顺序为准，而不是手机时钟；网络延迟仍影响公平性。数据库 UNIQUE(round, person) 和 UNIQUE(round, rank) 双重约束保证单轮一人一奖、名次唯一。


## 10. 听歌识曲 User Guide（V1.5 新增）

### 10.1 模式及现场设备

- 「表情包大作战」默认抽取 5 题，每题前三名获奖，主持人手动结束，不限时。
- 「听歌识曲」默认从曲库随机抽取 3 首不同歌曲，单曲前三位答对歌曲名的不同用户各获一份「婚礼礼品」，跨曲不限中奖次数，按歌曲数量乘以 3 准备礼品。答错不限次数，仍保留350ms防刷间隔。无需头像，重复昵称校验、兑奖、CSV导出沿用原有能力。
- 四种模式共用婚礼入场码，切换游戏时请保留大屏和宾客页面。
- 听歌识曲的歌曲由主持人控制台播放。使用同一台本地电脑连接现场音响，并将独立 `/screen` 页面投影，主持控制台不要投影（控制台能看到答案）。手机只显示题目并提交歌名，不接收音频、歌曲标题、歌手或资源地址，直到本轮结束才公开正确答案及歌手。
- 现场只保留一个负责播控的主持人控制台标签页。不要在播放时刷新、关闭或切换活动，避免浏览器自动播放限制和系统休眠；保持浏览器未静音，提前确认音频输出设备和音量。

### 10.2 本地授权音频导入（推荐）

1. 启动本地或公网模式，登录 `/admin`，点击「听歌识曲」卡片。
2. 填写歌曲名称、演唱者，资源平台选择「本地文件」。
3. 点击文件选择器导入有权用于本次活动的 MP3、WAV、M4A、AAC、OGG、FLAC 或 WebM 文件（单文件最大32 MiB，浏览器必须支持具体编码）。选择本地文件时才显示导入控件，文件名由系统自动保存，不需要手动填写路径。不支持加密缓存、DRM 文件和直播流。
4. 点击「加载试听 / 检查资源」，在播放器上点播放。本地文件直接在浏览器试听，点击「录入歌曲」时才上传。上传失败可保留当前选择并重试。确认确实是目标歌曲、不是广告/试听片段，且完整长度正确。勾选「已试听，确认歌曲、完整时长及现场播放授权」，点「录入歌曲」。新录入歌曲仅使用歌曲名判题，无别名字段；不同版本同一歌曲名禁止重复录入。曲库列表可再次试听或删除。改错可先删除再录入；已经创建的活动保留原歌曲快照，资源文件应保留。
5. 在「随机抽取歌曲数」中填写首数，默认 3 首。可选 1 首至曲库全部歌曲，点击随机抽取按钮创建活动。抽题结果写入数据库，刷新不会重新抽曲。创建时不再次访问线上资源，正式活动前务必逐首试听检查，确保抽中的曲目仍可播放。

默认音频目录随数据目录区分：LAN/正式HTTPS为 `data/local/music`，临时公网HTTP为 `data/public-test/music`。如希望指定固定音频目录，可在启动前设置（目录仅服务端使用）：

```powershell
$env:MUSIC_DIR = 'F:\coding\wedding_games\music_library'
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-local.ps1 -Loopback
```

`MUSIC_DIR` 仅改变文件存储目录，不会合并不同部署模式的 SQLite 曲库。上传的文件以随机文件名保存；删除曲库记录不会自动删除文件，以免破坏已创建活动的快照。试听后未保存的上传文件也会留在目录内。活动完毕停止服务并备份后，可以人工清理确定不再引用的音频。备份时同时备份 data 和自定义 MUSIC_DIR。不要把有版权或签名链接的曲库/数据库公开分发。

### 10.3 网易云音乐 / QQ 音乐搜索与终端配置

V1.5 的资源平台仅有本地文件、网易云音乐、QQ 音乐 / 腾讯音乐。线上录入流程：输入歌名（必填）和演唱者（可选）→ 搜索歌曲 → 选择可播放的结果 → 加载试听 → 点击播放器播放 → 勾选确认 → 录入。选中时自动填入标准歌名和歌手。无匹配、未配置曲库、服务连接失败、授权资源缺失均有不同提示。页面不再填写资源类型、文件名、HTTPS 地址、环境变量名或别名。

**搜索范围是启动终端配置的授权曲库，或用户提供的合法搜索适配服务，不是默认直连两家音乐平台的全量曲库。** 个人会员账号密码、Cookie、普通歌曲分享页和歌曲ID不能直接变成完整音频流。本项目没有官方平台 OAuth/SDK 授权，不抓取 VIP 资源、不解密缓存。需要获得实际场景适用的播放许可。推荐本地授权文件，确保离线可用。

#### A. 配置授权曲库（无需额外服务）

复制 `scripts/music-catalog.example.json` 为根目录下 `music-netease.json` 和/或 `music-qq.json`，用 UTF-8 保存，修改每条记录的 `id`（平台内稳定唯一，仅英文数字下划线连字符）、`title`、`artist`、`url`（合法完整 HTTPS 音频地址或 `MUSIC_URL_*` 变量名）。未取得播放授权的曲目可使用 `available:false` 且不填写 URL，仅展示不可播放的搜索结果。

```powershell
cd F:\coding\wedding_games
$env:MUSIC_DIR = 'F:\coding\wedding_games\music_library'
$env:MUSIC_URL_TRACK_01 = 'https://media.example.com/authorized-track-01.mp3'
$env:MUSIC_NETEASE_CATALOG = Get-Content -Raw -Encoding UTF8 .\music-netease.json
$env:MUSIC_QQ_CATALOG = Get-Content -Raw -Encoding UTF8 .\music-qq.json
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-local.ps1 -Loopback
```

仅配置已有的曲库文件；示例域名和曲目不能真实播放。可以将这些设置保存在本地 `scripts/music-config.ps1`，模板为 `scripts/music-config.example.ps1`。之后每次启动先执行 `. .\scripts\music-config.ps1`（点、空格、路径），再运行任一启动脚本。公网脚本同样继承变量；临时 HTTP 仅测试，正式使用 HTTPS。脚本不输出这些凭据。`npm start` 可读取 `.env`，PowerShell 脚本直接继承父进程环境，不自动读取 `.env`。

#### B. 接入已有授权搜索适配器（可选）

```powershell
$env:MUSIC_NETEASE_SEARCH_URL = 'https://your-authorized-adapter.example/search'
$env:MUSIC_NETEASE_SEARCH_TOKEN = 'your-adapter-access-token'
$env:MUSIC_QQ_SEARCH_URL = 'https://your-authorized-adapter.example/search'
$env:MUSIC_QQ_SEARCH_TOKEN = 'your-adapter-access-token'
```

这些地址是自定义接口占位符，非网易云或腾讯官方 API 地址。必须由具备对应授权的服务提供方实现此接口；本项目仅提供客户端适配契约。配置 URL 后优先使用该服务，不会在接口报错时静默切换其他平台。Token 可省略，若配置仅由服务端通过 Authorization: Bearer 发送，不能填写会员密码。请求 HTTPS GET，搜索参数 `q` 和可选 `artist`；按稳定ID解析资源时使用 `id`，返回格式统一为：

```json
{"tracks":[{"id":"track-01","title":"Example song","artist":"Example artist","url":"https://media.example.com/authorized.mp3"}]}
```

未找到返回 `{"tracks":[]}`；无播放权返回元数据及 `available:false`。搜索超时 8 秒。不得把任意第三方平台接口地址当作此适配器，须按契约转换。实际浏览器音频资源必须是可播放的完整 HTTPS 音频地址，不能要求浏览器携带额外的会员 Cookie。线上资源直链仅由主持浏览器播放，不向参与者返回。保存的是平台和稳定曲目引用，试听、正式预加载会重新解析；替换资源应保持 ID、标准歌名、歌手和时长一致，更新环境变量后重启。到期、地域、网络、授权或编码错误需重新试听。

历史曲库及活动不迁移或删除：以前的直链/变量仍可试听和使用，原有别名保留在历史记录中；若需要取消历史别名，请删除该曲目并按新版重新录入、创建新活动。历史「其他授权平台」显示为「历史资源」，不可新录入。不要将实际授权链接、Token、曲库 JSON、数据库提交 Git 或分享。官方参考：腾讯连连 H5 SDK https://cloud.tencent.com/document/product/1081/67456 （需相应授权，不是本项目直接调用的接口）。

### 10.4 开始比赛

1. 从「听歌识曲」卡片创建游戏，已入场宾客会自动进入。主持人点击「加载下一题」；后台预加载本轮资源，等待提示「歌曲已就绪」。如果资源失败，不会开始本轮，10秒后重试；若无法修复，结束该活动并重新创建（或先删除无效曲库记录再创建）。
2. 主持人确认音响正常，点击「开始抢答」。音频从0秒开始播放一次，无循环、无自动重播、无公开播放进度。音频开始播放后由主持浏览器提交开题请求，手机轮询收到 ACTIVE 状态即允许输入歌名；存在少量开题传输和轮询延迟，排名以服务端处理顺序为准。
3. 前三名判定使用相同 SQLite 事务和唯一约束。第三名锁定时服务器立即停止接受新答案、公布结果；主持浏览器通常在下一次约0.75–1秒状态轮询时停止音乐（受网络及浏览器调度影响，不是音频采样级同步）。如果不足3人，音乐继续；主持人「结束本轮」后立即停止本地播放器并公布实际获奖人数。音频自然结束触发 `ended` 事件自动结束，仍不足3人只发实际获奖份数。音频解码错误/播放异常也会尝试结束本轮，避免持续空放。
4. 主持浏览器每约3秒同步播放进度，服务器兜底截止时间为预计剩余时长加10秒。缓冲时仍同步实际进度，正常情况下以实际 ended 事件为准；若浏览器关闭、崩溃或通信断开，截止时间到达后服务器自动结束，不自动重新播放。长时间缓冲请主持人主动结束。若播放启动但开题 API 失败，前端停止音频并提示错误，先确认活动状态再处理。
5. 结束后点击「加载下一题」，重复直至最后一首。奖品认领与原模式相同，后台可逐份核销、导出 CSV。最后结束活动。

### 10.5 自动测试与现场验收

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\verify-local.ps1 -Participants 300
# 或单独测试音乐模式（不修改正式数据库）
node tests/load.js 300 --music
```

测试使用生成的简单 WAV 测试音，不含真实歌曲、不需要平台会员或网络音频资源。完整试听、实际播放声音、浏览器自然结束事件、音响及正式网络需要在本机验收，见 `ACCEPTANCE.md`。公网临时HTTP只用于虚拟昵称测试；正式活动使用HTTPS。


## 11. 数钞票（V1.6 新增）

### 11.1 主持人操作

1. 使用原来的 `start-local.ps1` 或 `start-public.ps1` 启动，在 `/admin` 登录。
2. 展开「数钞票」，设置每轮时长（默认 45 秒，10–120 秒）、轮数（默认 3，1–10）及虚拟钞票面额（默认 100 喜币，1–10000）。点击「创建数钞票活动」。
3. 点击「查看入场码」或「打开现场大屏」，宾客扫码后输入不重复昵称，无需头像。已入场宾客直接参与，各轮和其他游戏均共用入场码。
4. 点击「加载下一轮」，再点击「开始数钞票」。手机、大屏显示 READY、3、2、1 共 4 秒准备倒计时，之后开始计分。大屏默认尝试开启声音；如浏览器拦截，开始前点击「点击启用游戏声音」。
5. 宾客单指向上滑动虚拟钞票，松手时达到最小位移才计一次，网页端钞票跟随手指上移，松手后淡出并露出下一张；点击、向下滑或短距离抖动不计分。手机显示服务端确认张数和个人名次。大屏以钞票堆叠和金额显示前 10 名（轮询间隔约 0.65–0.90 秒，另有最多约 200 ms 的服务端榜单缓存及网络延迟）。
6. 截止时间到达，服务器自动结算，不依赖大屏或主持端仍然在线。也可手动「结束本轮」。排名按确认张数降序、最终分数最早到达时间、内部 ID 排序。仅正分玩家有资格，最多前三名各获一份婚礼礼品。
7. 大屏展示获奖者，手机展示个人成绩。主持人可以核销每份奖品、导出 CSV（含钞票张数）并加载下一轮；跨轮不限中奖次数。

喜币为虚拟分数，不是现金、不充值、不兑换红包。本游戏图案是原创婚礼虚拟钞票，不复制人民币或参考小程序素材。

### 11.2 计分、网络与防刷

- 手机每约 400 ms 合并上报滑动次数，每批 1–20 张；服务器根据轮次、参与者身份、服务端时间和请求 ID 校验计分。重试同一批不会重复计分。
- 每人使用 15 张/秒、突发额度 12 张的令牌桶限制，另有每人每秒 10 个计分请求上限。网页不能证明真实手势，仍无法完全阻止脚本作弊；不是面向高价值竞技的安全系统。
- 计分以服务端接收完整请求时间为准，倒计时之前、截止之后和错误轮次的请求不计分；弱网下尚未送达的最后一批可能不计入。界面仅展示服务器确认分数。
- 数据库新增 `money_scores` 与 `money_batches`。实时计分事务使用 SQLite WAL synchronous=NORMAL，降低磁盘同步开销；结算与原有业务仍为 FULL。异常断电可能丢失最近尚未刷盘的计分，普通进程重启可恢复已提交数据。建议现场稳定供电。沿用 `awards`、`rounds` 和已有注册/核销逻辑。停止服务并备份后再覆盖升级；无需新的依赖或环境变量。
- 浏览器刷新可恢复原有身份和已确认分数，未上传的手势不恢复。服务重启后可恢复已提交分数，并自动结算过期轮次。
- 现场 300 人持续滑动和轮询比抢答模式负载更高。务必以正式网络、电脑和手机进行演练，弱网建议优先使用稳定的局域网。正式公网请用 HTTPS。

### 11.3 自动化验证

```powershell
npm test
node tests/money-load.js 300
# Or run all three game modes
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\verify-local.ps1 -Participants 300
```

数钞票压测默认 45 秒，模拟 300 个独立用户会话持续提交计分批次并轮询状态；HTTP 测试客户端使用连接池（最多 150 个连接），不是 300 部真机物理滑动。`MONEY_TEST_SECONDS` 可改成 10–120 秒。压测使用独立临时数据库。测试报告见 `tests/money-load-result.json` 和 `ACCEPTANCE.md`。若端口冲突可设 `LOAD_PORT`，不要与活动服务共用端口。

微信小程序源码也增加数钞票手势与计分流程；尚未经过微信开发者工具编译、真机和正式发布验证。默认推荐现有手机网页方式。


## 12. V1.7 数钞票声音和布局

- 主持人打开数钞票大屏后默认尝试开启声音，看到「关闭游戏声音」即表示浏览器已解锁并完成音频解码。如显示「点击启用游戏声音」，请点击一次解锁。刷新后会再次尝试自动开启。建议接好音响、保持大屏页面前台，并先进行一轮试听演练。点击关闭游戏声音可静音。
- 服务端统一设置 4 秒准备期：READY 1 秒、3 / 2 / 1 各 1 秒；不占正式游戏时长。手机和大屏以服务端时间为基准在本地刷新显示，网络延迟或后台标签页节流可能导致个别提示被跳过或截短，不进行补播。实际计分以服务端为准。
- 大屏播放英语语音 Ready / Three / Two / One；正式开始后播放配置的 Victory 45 秒片段（未配置时循环播放原创 144 BPM 纯音乐），截止、手动结束、离开或隐藏大屏时停止。手动结束依赖下一次状态同步，网络中断时最多持续至已知截止时间。
- 手机仅在满足有效上滑条件且进入待同步队列时播放短钞票纸张音效，不播放语音或背景音乐；服务器仍可能因限速或迟到拒绝个别计分。浏览器需要用户手势解锁声音，首个手势可能无声；静音模式、音量及微信内置浏览器策略也可能影响播放，不影响计分。
- 手机竖屏时滑动区约占可视高度的 60%，横屏空间有限时左侧显示时间、成绩和排名，右侧滑动。钞票按可用宽高等比缩放，底部留出滑动提示。网页端支持系统的“减少动态效果”。小程序共用的首页允许自动旋转。
- `web/audio/` 内含 4 个合成英文语音、`rush.mp3` 原创节奏纯音乐和 `cash.mp3` 原创纸张音效。全部随项目发布，现场无需联网下载，不依赖网易云或腾讯音乐。`miniprogram/assets/cash.mp3` 为小程序内置音效。无需安装音频生成工具。若开发者希望重新生成，运行 `python scripts/generate-money-audio.py`（仅构建时需 numpy、espeak、ffmpeg）；可自行替换相同文件名的有权使用的音频。语音建议小于 1 秒，背景音乐建议首尾适合循环，替换后刷新缓存。
- V1.7 不修改数据库 schema 或获奖规则，保留现有数据、曲库、环境变量及启动脚本。停止服务后备份覆盖，重新启动并强制刷新浏览器。

### 12.1 现场声音与布局验收

- [ ] 大屏默认尝试启用声音（如被浏览器阻止则点击解锁），开始一轮时依序听到 Ready / Three / Two / One，画面同步。
- [ ] 手机同步显示 READY、3、2、1，但准备阶段没有语音；计时前无法计分。
- [ ] 大屏进入 ACTIVE 后播放纯音乐，手动结束或到时停止，下一轮正常重新播放。
- [ ] 手机有效上滑发出短纸张声，无效手势无声；手机不播放背景音乐。
- [ ] 手机横竖屏切换后，票面、面额与滑动提示均完整可见。连续上滑时页面不滚动，转屏中断的手势不计分。可用 Python Playwright 和 Chromium 运行 `python tests/money-mobile-browser.py` 检查布局和触摸手势。
- [ ] 大屏关闭声音后保持静音，刷新后自动尝试开启；听歌识曲音乐不受影响。
- [ ] iOS、Android 微信内置浏览器和现场外接音响实际试听；微信小程序真机另行测试。


## 13. V1.8 数钞票：Victory、45 秒、3 轮

新建数钞票活动默认 45 秒、3 轮，仍可在后台修改；历史活动保留原规则。每轮前三名，共最多 9 份婚礼礼品，三个游戏全部举行最多 33 份。READY / 3 / 2 / 1 的 4 秒准备阶段不占 45 秒。大屏声音默认开启并尝试自动解锁；浏览器禁止自动播放时，仍需点击独立按钮「点击启用音频播放」。手动关闭后在当前页面保持静音，刷新后恢复默认尝试开启。手机只播放钞票音效。

### 13.1 准备 Victory 音乐

项目未附带 Victory 原曲或其剪辑。请自行提供有权在活动中使用的、可正常解码的音频文件（不要使用加密缓存）。若已有 45 秒 MP3，直接复制到 `data/music/victory-45s.mp3` 即可，无需 FFmpeg。否则可使用以下剪辑脚本；FFmpeg/FFprobe 仅在剪辑时需要，游戏启动不依赖它们。

```powershell
cd F:\coding\wedding_games
# Install FFmpeg and ffprobe first if not available; reopen PowerShell.
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\prepare-victory.ps1 -Source "F:\music\Victory.mp3" -StartSeconds 0
```

默认截取 0–45 秒，最后 0.5 秒淡出；可将 `-StartSeconds` 改为经试听选定的起始秒数（例如 60，仅为示例）。脚本校验输出约 45 秒，源文件不变。默认输出在项目 `data/music/victory-45s.mp3`，下次启动自动读取。可通过启动 PowerShell 设置 `$env:MONEY_BGM_FILE = 'F:\music\victory-45s.mp3'` 覆盖默认路径；也可写入私人 `scripts/music-config.ps1` 并 dot-source。若显式指定的文件不存在或不是符合大小限制的 MP3，启动失败以便及时发现配置错误；未设置且默认文件不存在时，日志会注明使用内置原创 Rush 备用音轨。正式活动前确认启动日志及大屏实际试听。不会自动下载 Victory，也不需要音乐平台账号。

每轮进入 ACTIVE 时从片段开头播放；不足一轮时长的音轨会循环，正常 45 秒轮次到截止时停止；主持人提前结束亦停止。音频由主持人电脑上的大屏加载，其他页面不主动下载。自定义片段只允许本机直连请求；使用公网 HTTPS 反向代理时，必须同时在公共代理层禁止 `/audio/money-bgm.mp3`（代理回源地址可能为 loopback），大屏请用本机地址打开。保留原有所有管理员路径限制。此项配置不影响听歌识曲。

### 13.2 验收

`npm test` 检查默认规则、声音自动开启/被拦截后重试/静音跨轮保留、背景音乐 HTTP 资源切换。实际 Victory 剪辑及试听须使用你的源文件在本机完成，浏览器音频与现场网络也须真机验证。旧版本并发测试报告为历史数据，不代表本次重测。


## 14. V1.9 数钞票后台本地背景音乐导入

默认仍为每轮45秒、3轮。登录主持人后台，在「数钞票」展开「数钞票背景音乐」：

1. 新环境下背景音乐默认开启，按钮显示「背景音乐：开启（点击关闭）」。点击一次关闭，点击第二次恢复开启；打开数钞票活动后的控制区也提供同一开关。后台设置会保存，跨轮、刷新及重启均保留。
2. 选择本地授权音乐文件（MP3 推荐，也支持 WAV、M4A、OGG、FLAC、AAC、WebM；最大16 MiB，浏览器须能解码，时长1秒到30分钟）。用播放器试听，确认后点击「保存为背景音乐」。无需 FFmpeg 或音乐会员。建议提前截取45秒，后台不改写源文件、不自动剪辑；较短片段循环，较长音频在本轮结束时停止。
3. 「试听当前音乐」可检查已保存资源；「恢复默认音乐」删除本次导入并恢复启动环境变量、Victory 默认文件或内置 Rush。
4. 通过后台打开本机大屏。已打开的大屏随状态轮询更新音乐及开关（通常约1秒，另加音频加载时间）；建议在游戏开始前完成设置。大屏独立的「关闭游戏声音」关闭本大屏的全部游戏声音，默认开启，首次点击关闭；再次点击开启。若浏览器阻止自动播放，请点击单独的「点击启用音频播放」，不要误点关闭。后台只控制背景音乐，倒计时语音及手机钞票音效不变。

背景音乐配置及音频存放于当前 `DATA_DIR/money-bgm/`，局域网和公网HTTP测试使用不同数据目录。优先级：后台导入 > `MONEY_BGM_FILE` > `data/music/victory-45s.mp3` > 内置 Rush。删除或恢复默认不会修改源文件或听歌识曲曲库。旧环境变量和剪辑脚本仍支持。

音乐文件不包含于发布包；导入前确认有权在活动中播放。后台保存接口需要主持人权限，服务端检查扩展名、基本音频文件头及大小；实际完整解码/试听需在本机完成。公网HTTPS反向代理仍必须阻止 `/api/admin/*` 及 `/audio/money-bgm.mp3` 等私有资源，使用本机大屏播放。

运行 `npm test` 检查新配置默认值、权限、音频读取、持久化、恢复默认和开关状态同步。历史并发报告是旧版数据，不代表V1.9重新压测。

## V2.2 — Fixed public HTTPS entry (FRP)

For a Windows laptop that changes Wi-Fi, use [FRP deployment guide](FRP-DEPLOY.md). The game stays on Windows and the stable DNS name points to a Linux public relay. The relay uses Caddy HTTPS and FRP WSS on TCP 443; FRPS internal ports are loopback-only. Run `scripts/start-frp.ps1 -Domain YOUR_HOSTNAME -InstallFrpc` once, then double-click `start-frp.cmd`. Default `data/public-test`; use `-DataDir data/local` if that was your previous database. Do not expose 3000/3001. Network outages do not terminate the local game, but can interrupt guest requests and rounds continue. The previous public-IP and Cloudflare launchers remain separate options.


## V2.2 Linux: remote admin access

For no-domain HTTP access by public IP and port, run `sudo bash scripts/configure-admin-http.sh`; the URL is `http://PUBLIC_IP:3000/admin`. This mode is unencrypted: bearer tokens and all traffic can be intercepted. Use only on trusted networks. See `LINUX-DEPLOY.md` for details.


The Linux deployment can expose the host admin page from outside the local network without exposing the backend port. For encrypted access, configure a DNS A record pointing to the Linux server, allow TCP 80/443 in the cloud security group, then run:

```bash
sudo bash scripts/configure-admin-https.sh games.example.com
```

This installs/configures Caddy, reverse-proxies HTTPS to `127.0.0.1:3002`, sets `WG_PUBLIC_ORIGIN=https://games.example.com`, and restarts Wedding Games. In HTTPS mode the gateway automatically binds to loopback, leaving Caddy as the only public web entry. You can also avoid a domain entirely with `sudo bash scripts/configure-admin-ip.sh`; it issues a short-lived public IP certificate and serves `https://PUBLIC_IP:3000/admin`. Open `https://games.example.com/admin` and enter the bearer key from `data/linux-public/admin-token.txt` (adjust the path if `WG_DATA_DIR` differs). In HTTPS mode, admin APIs, activity controls, winner export, music management and private audio require the admin key and HTTPS. Plain HTTP admin requests return 426; spoofed `X-Forwarded-Proto` from non-loopback clients is not trusted. The backend remains on `127.0.0.1:3001`; open `/screen` from the signed-in admin browser.

Set `WG_ADMIN_PUBLIC=0` in `.env.linux` and restart `sudo systemctl restart wedding-games` to disable remote admin. SSH port forwarding remains an alternative. See `LINUX-DEPLOY.md` and `REMOTE-ADMIN.md` for the complete setup and firewall requirements.

## Linux 远程管理员后台（无需域名）

Linux 部署现在支持直接使用公网 IPv4 + 端口访问主持人后台，不需要购买或配置域名。推荐使用受信任的 HTTPS IP 证书，而不是把管理员密钥通过明文 HTTP 发送。

```bash
sudo bash scripts/configure-admin-ip.sh
```

脚本通过 IPIP 优先自动检测公网 IPv4，安装/升级 Caddy 至 2.11.1+，使用 Let's Encrypt `shortlived` IP 地址证书，并配置：

- 管理后台：`https://<公网IPv4>:3000/admin`
- 宾客入口：`https://<公网IPv4>:3000`
- Caddy HTTPS 前门：TCP 3000
- ACME HTTP-01 证书验证：TCP 80
- 参与者网关：`127.0.0.1:3002`
- 游戏服务及管理员 API：`127.0.0.1:3001`

云安全组/主机防火墙需要允许 TCP 80 和 3000。Let's Encrypt IP 证书有效期约 160 小时，由 Caddy 自动续期。公网 IP 变化后重新运行 `sudo bash scripts/configure-admin-ip.sh`，更新证书和访问地址。若不想用 IP，也可继续使用 `sudo bash scripts/configure-admin-https.sh games.example.com`。

注意：公网 IP 必须可入站访问，且 HTTP-01 验证期间 TCP 80 必须从公网可达。IP 查询成功并不代表端口转发或运营商入站策略可用。

## Remote admin over plain HTTP (IP + port)

Run `sudo bash scripts/configure-admin-http.sh` to detect the public IPv4 and expose the admin UI at `http://PUBLIC_IP:3000/admin`. Open inbound TCP 3000 in the cloud security group. Admin APIs still require the bearer token, but HTTP does not encrypt it; use only on a trusted network. HTTPS remains recommended for untrusted/public networks.


## V2.2.4 Admin automatic session restore

The remote admin page supports one-time token login followed by automatic session restore. The token stays in the server-side `DATA_DIR/admin-token.txt`; the browser receives only an 8-hour random `HttpOnly; SameSite=Strict` cookie (also `Secure` when HTTPS is active). Reloading `/admin` checks the cookie and restores the console without re-entering the token. The admin console includes a logout action; service restart or session expiry requires login again. This does **not** embed the admin token in source files, HTML, JavaScript, or localStorage. Plain HTTP remains unencrypted and can expose both the initial login request and session cookie to network interception; use HTTPS for public internet access.
