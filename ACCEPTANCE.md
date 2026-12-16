# Wedding Games V2.2.3 验收摘要

- 全量自动化测试：56/56 PASS（Node.js 22.16.0）。
- 新增 IP HTTPS 管理后台：公网 IPv4 + TCP 3000，无需 DNS 域名。
- IP 证书配置：Caddy 2.11.1+、Let's Encrypt `shortlived` profile、HTTP-01 TCP 80。
- HTTPS 模拟集成：管理员页面必须经过 loopback 可信代理；管理 API 必须携带 bearer token。
- HTTPS 模式监听隔离：Caddy 公网入口 3000，网关 `127.0.0.1:3002`，后端 `127.0.0.1:3001`。
- 公网 IP 与证书 IP 不匹配时 fail closed。
- 真实 Let's Encrypt 签发、云安全组入站、外部浏览器登录及微信扫码仍待目标 Linux 服务器验收。

---

## 公网扫码补丁验收

- 新增 2 项网关测试通过；全量 40/40 测试通过（Linux Node 22.16.0）。
- 300 名模拟用户通过本机网关入场及轮询，HTTPS 二维码内容校验通过，管理员和私有资源隔离通过。
- Windows PowerShell、真实 Cloudflare 隧道及公网 300 人持续计分尚未验证。
- 详细安装与验收见 PUBLIC-TUNNEL.md。

# V2.1 验收补充

- 38/38 Node 自动化测试通过（Linux / Node 22.16.0），新增起播边界、试听循环以及大屏延迟起播测试。见 `tests/unit-result.txt`。
- 真实 Chromium 离线 Web Audio 渲染 70 秒合成测试信号：37 秒音频设置起点 5 秒，两次跨循环边界都不出现前 5 秒样本。HTMLAudioElement 试听使用合成 WAV，连续三次 ended 事件均返回 0.5 秒。见 `tests/money-loop-browser-result.txt`，可选复现 `python tests/money-loop-browser.py`（需 playwright + Chromium）。不是现场实际音乐听感测试。
- 修改决策：大屏每次重新启动背景音乐都从设定位置播放，不使用轮询延迟补偿；不合法起点不回退到零。统一声音开关、数据库、游戏规则、内置音轨不变。
- Windows/手机现场联动仍待验证；本次未重跑 300 人专项压测。旧性能记录仅供历史参考。

---

# V2.0 验收补充

- 35/35 Node 自动化测试通过（Linux / Node 22.16.0）。详见 `tests/unit-result.txt`。
- MP4 音轨提取与 FFmpeg 全文件解码通过：AAC 源约 37.13s，输出 MP3 44.1kHz mono，约 37.22s，447226 bytes。未确认曲名。
- HTTP 测试覆盖默认音源、配置音源兼容、导入、起播秒数校验、保存、重启、恢复默认及鉴权；音频模拟测试覆盖统一静音、重新开启、自动播放手势授权和从指定位置循环；静态检查确认仅后台有统一开关且大屏没有开关。
- 手机网页及小程序钞票声音同步修改，未完成真机测试。浏览器自动播放和试听效果须现场确认；本版未进行300人专项压测。历史性能报告不代表本次测试。
- 现场清单：新部署默认开；管理员第一次点击关闭、再次开启；大屏无开关；READY/3/2/1 语音与音乐一起静音；手机上滑音效一起静音但计分正常；上传区没有声音开关；从 0 或 10 秒起播并试听，保存后刷新及重启仍生效；45 秒结束音乐停止，下一轮从设置位置开始；浏览器阻止自动播放时点击页面授权，不改变后台状态；听歌识曲不受影响。
- 兼容决策：保留已保存的音频和静音配置，默认源优先级遵循 V2.0 README；本次音频不足45秒，循环播放起播位置之后的片段，未变速或伪造曲名。

---

# V1.9 验收补充

- `npm test`：33/33 PASS（Node.js 22.16.0，Linux）。新增本地音频上传/权限/格式拒绝/保存/开关/重启/恢复默认 HTTP 回归；新增主持人背景音乐开关及大屏独立静音/自动播放解锁模拟测试。
- JavaScript 修改文件语法检查通过。
- 浏览器 smoke test：未通过环境访问阶段，Chromium `ERR_BLOCKED_BY_ADMINISTRATOR`，没有完成真实上传控件、试听、音乐播放及手机/大屏联动验收。
- V1.9 没有重做 300 人专项压测，下列历史性能记录不可当作本版实测。
- Windows 本机待验收：新环境默认开启、后台首次点击关闭、大屏自动同步、导入自有音乐试听、保存后重启仍可用、恢复默认、45秒/3轮、手机仅钞票音效。
- 设计决策：配置按 DATA_DIR 持久化且作用于该部署的数钞票活动；管理员只控制背景音乐，大屏开关独立控制本机所有声音；没有内置版权音乐或自动剪辑。

---

# V1.8 新增验收

- 31/31 项 Node.js 自动化测试通过（本次实际 Linux / Node 22.16.0）。
- 45 秒、3 轮服务端默认值、可覆盖配置：PASS。
- 默认开启声音、模拟自动播放阻止后手动重试、静音跨轮保持：PASS（模拟）。
- 内置音轨与自定义 MP3 本机 HTTP 资源选择：PASS（使用项目已有测试音，非 Victory）。
- Victory 原曲未提供，真实剪辑、Windows PowerShell 脚本执行、浏览器试听及现场网络：待本机验收。
- 以下为 V1.7 及以前的历史记录；不能视作 V1.8 重测。

# V1.7 三模式婚礼游戏验收记录（含 V1.6 及以前历史验收）

实际测试环境：独立 Linux 容器 Node.js 22.16.0，非用户 Windows 电脑。

| 验收项 | 结果 |
|---|---|
| 12 道婚礼题随机抽取 5 道、不重复、填空题 | PASS |
| 300 人入场、301 人拒绝 | PASS |
| 5 轮各 300 人并发提交，每轮 3 WINNER / 297 CORRECT | PASS |
| 共 15 份婚礼礼品；跨题重复中奖 | PASS |
| 第三名产生后仍保持 ACTIVE，主持人手动结束才公布 | PASS |
| 无答题截止时间；模拟 24 小时后仍能答题 | PASS |
| 连续 31 次答错后仍能提交正确答案；保留 350ms 限频 | PASS |
| 同题重复获奖防重、请求幂等、单独核销 | PASS |
| 重名 409；12 个不同身份同时注册同名只有一人成功 | PASS |
| 同身份重新入场、不同活动同名允许 | PASS |
| 新注册不保存头像；API 对普通参与者隐藏入场人数及剩余奖品字段 | PASS |
| 固定活动标题与婚礼礼品名称、旧数据库迁移与重启 | PASS |
| 本地 API、QR 生成、PUBLIC_ORIGIN 格式校验 | PASS |
| JS 语法检查 | PASS |
| 浏览器页面 E2E | BLOCKED：Chromium ERR_BLOCKED_BY_ADMINISTRATOR |
| 实际手机、微信真机、Windows 与公网链路 | 待验收 |

测试证据：V1.6 历史单测（24/24；当前 `tests/unit-result.txt` 为 V1.7）、`tests/load-result.json`（1500 次答题请求）、`tests/browser-result.txt`（浏览器环境阻塞）。

## 现场验收

- [ ] 备份旧项目，覆盖更新，运行 `scripts/verify-local.ps1 -Participants 300`。
- [ ] 新建活动，确认随机 5 道填空题。
- [ ] 手机注册无头像输入；另一手机注册重复昵称时出现醒目错误提示。
- [ ] 手机连续答错超过 3 次，输入框每次清空、红色提示可见，仍可继续提交。
- [ ] 等待超过 30 秒仍可答题；第三名产生后本轮不自动结束，第四名答对无额外奖励。
- [ ] 主持人手动结束，正确答案和获奖者显示；未满三名时只发实际获奖份数。
- [ ] 同一用户跨题可继续获奖，单题最多一份。
- [ ] 表情包游戏页标题「表情包大作战」，英文 `YU & LAO WEDDING GAMES`。
- [ ] 仅主持人页面显示入场人数；任何页面均不显示剩余奖品数量；礼品统一显示「婚礼礼品」。
- [ ] 核销、CSV、服务重启后结果保持一致。
- [ ] 现场实际网络 300 人验证，公网使用 HTTPS，准备备用网络。

旧活动保留历史规则，必须新建活动验证 V1.5 新规则。开题前 3 秒准备倒计时保留，不是答题截止时间。

验收人：________ 日期：________ 结论：________


## 听歌识曲新增自动化验收

| 验收项 | 结果 |
|---|---|
| 曲库不足3首拒绝创建；从至少3首曲库随机不重复抽3首 | PASS（Store） |
| 每首前三名自动结束、同一人三轮均可获奖、同题请求幂等 | PASS（Store / HTTP负载） |
| 手动结束、自然结束回调接口、预计播放进度兜底截止、过期事件隔离 | PASS（Store / HTTP） |
| 歌曲资源上传、真实 WAV 字节传输、本地路径限制、HTTPS地址/环境变量解析 | PASS（HTTP / Store） |
| 普通用户不能访问曲库、资源文件和当前曲目音频地址；结束前不泄露歌名和歌手 | PASS（HTTP / Store） |
| 300人三轮并发，每轮3 WINNER / 297 CLOSED，共9份婚礼礼品 | PASS（HTTP） |
| 真实浏览器试听、自动播放和自然 ended 事件、停止音响 | 待本机验证（Chromium策略阻塞，未通过浏览器 E2E） |
| 线上平台实际授权资源可用性、完整歌曲、正式OAuth/SDK | 未接入个人会员；实际合法音频地址待用户提供并试听 |

测试证据：`tests/unit-result.txt`、`tests/music-load-result.json`。首次并行压测发生固定端口冲突，之后分开执行两种模式均通过；延迟仅供合成测试参考。浏览器策略阻塞记录 `tests/browser-result.txt`。

### 音乐模式现场验收清单

- [ ] 连接现场音响，打开独立主持端和大屏；试听三首有权播放的歌曲，核对歌曲与完整时长、音量。
- [ ] 验证无效链接/不支持音频无法正常试听录入；合法环境变量链接可试听；本地文件可离线试听。
- [ ] 建立音乐活动，随机3首不重复；换游戏无需重复扫码，原表情包模式可正常使用。
- [ ] 主持人加载歌曲，预加载成功后点击开始，音频从头播放、不循环；手机显示歌名输入框，未结束不显示歌名歌手。
- [ ] 三台手机答对：前三名确定后自动停止音乐并公布名次，第四名无奖。
- [ ] 第二轮只答对1人，主持人手动结束，音乐停止，仅1份礼品。
- [ ] 第三轮无人答对，让歌曲完整自然播放一次，自动公布无人获奖；测试两名答对后自然结束的情况。
- [ ] 测试断开主持浏览器或刷新后的兜底结束，不应自动重新播放；验证长时间缓冲手动结束。
- [ ] 同一参与者可跨曲重复中奖；分别核销、CSV、重启后记录正确。
- [ ] 300人实际网络、手机、音响及公网 HTTPS 验收。


## V1.5 曲库录入与搜索验收

- PASS：新曲库录入仅允许三种平台，资源类型、资源字段、别名从 HTML 移除；按平台切换上传/搜索区域（静态及 JS 检查）。
- PASS：授权曲库按歌名、可选歌手检索，平台隔离、无结果、无播放权、配置错误提示。
- PASS：授权 HTTPS 搜索适配器模拟请求、按 ID 解析、Token 仅服务端、连接异常处理；未使用真实平台授权。
- PASS：搜索接口必须主持人认证，返回结果不包含音频 URL，新录入歌曲核对来源和元数据、只接受标准歌名；旧直链引用可解析。
- PASS：20 项自动化测试，双模式 300 人分别 5 轮/3 轮压测；15/9 份礼品。
- TODO：Windows 真机操作、真实授权平台接入与试听、现场音响和网络。浏览器交互须本机验证。

现场新增检查：本地平台显示上传；网易云/QQ 隐藏上传；搜索无配置、无结果、无播放资源的提示；选择搜索结果、试听并保存；重启后再次试听；取消或修改歌名/平台时必须重新选择/试听；旧曲库仍能使用。


## V1.6 数钞票验收

| 验收项 | 结果 |
|---|---|
| 轮数、时长、面额配置；准备期、截止期不计分 | PASS（单元） |
| 服务端令牌桶限速、批次幂等、非法计数拦截 | PASS（单元） |
| 最终按得分排序，同分按达到最终分数时间及 ID | PASS（单元） |
| 自动截止、手动结束、仅正分获奖、结算防重 | PASS（单元） |
| 多轮重复获奖、独立核销、数据库重启恢复 | PASS（单元） |
| 300 用户 30 秒持续计分和状态轮询 | PASS（功能/负载测试） |
| 全量 24 项自动测试 | PASS（最终代码） |
| 原表情包 300×5、音乐 300×3 | PASS（V1.6 初版回归，最后的性能优化之后再次通过全量单元/API 测试） |
| 浏览器实际手势、大屏动画及手机端交互 | BLOCKED（当前 Chromium 拒绝访问本地 HTTP，见 money-browser-result.txt） |
| Windows、微信真机、公网/现场 Wi-Fi | 待验收 |

最终独立 30 秒测试：300 人、13,121 个计分请求（59 个到达截止后，正确拒绝）、8,465 个状态轮询请求、39,170 张确认钞票、3 个获奖记录。计分延迟 P50 166.5 ms / P95 753.4 ms / 最大 2287.9 ms。状态轮询 P95 787.4 ms。测试客户端连接池最多 150 个连接。首轮使用默认 fetch 的压力测试出现请求超时；第二轮与表情包回归并行，功能通过但计分 P95 4911.8 ms，报告保留为 money-load-parallel-result.json。最终版本使用连接复用、预编译 SQL、短时排行榜缓存、实时计分 WAL NORMAL（结算 FULL）后独立测试通过。以上不意味着 300 台真机的性能已达标；有最后一批过期风险，需现场网络和终端验收。未使用真实现金；无完全防脚本能力。

### 现场验收（未实测）

- [ ] Windows 执行 verify-local.ps1，三模式通过。
- [ ] 创建 2 轮数钞票活动，设置 30 秒、100 喜币，手机扫码不需要头像、重名有提示。
- [ ] 开始前无法计分；V1.7 为 4 秒后上滑有效，点击/短滑/下滑无效；滑动区域不滚动页面。
- [ ] 多台手机同时快速滑动，大屏动态显示前十名，手机显示个人已确认分数。
- [ ] 刷新后恢复身份及已确认分数；网络重试不会重复计分。
- [ ] 自然倒计时结束、手动停止两种路径均准确结算，最多三份婚礼礼品；零分不发奖。
- [ ] 下一轮无需重新扫码，可再次获奖；CSV 含钞票张数，礼品独立核销。
- [ ] 手机端和大屏不显示入场人数或剩余礼品；三模式标识统一。
- [ ] 实际 300 人现场 Wi-Fi/公网持续滑动测试，观察服务器延迟、计分反馈和最后一批接受率。

## V1.7 数钞票声音与布局验收（本次）

| 验收项目 | 结果 |
|---|---|
| 全量自动化测试 | PASS，28/28 |
| 服务端数钞票 4 秒准备期，表情包仍为 3 秒 | PASS |
| READY / 3 / 2 / 1 边界及本地时钟插值 | PASS |
| 语音只播一次、背景音乐仅 ACTIVE、截止及结束停止 | PASS（模拟音频对象） |
| 手机不启用大屏语音与背景音乐 | PASS（代码及模拟测试） |
| 六个离线 MP3 文件正确 HTTP MIME、ffmpeg 解码 | PASS |
| 小程序音效与网页一致 | PASS（文件校验） |
| 300 人持续计分 30 秒 | PASS（独立合成 HTTP 测试） |
| 实际浏览器声音、滑动和 60% 高度测量 | BLOCKED（Chromium ERR_BLOCKED_BY_ADMINISTRATOR） |
| Windows / iOS / Android / 微信真机音频和现场网络 | 待现场验收 |

V1.7 独立 30 秒压测：300 人，15,257 个计分请求、9,490 个状态轮询请求、45,190 张确认钞票、3 个获奖记录。195 个请求到达时超过截止时间，按规则拒绝。计分 P50 150.6 ms / P95 573.3 ms；状态轮询 P95 621.4 ms。报告 `tests/money-load-result.json` 已更新；`tests/load-result.json`、`tests/music-load-result.json` 为 V1.6 历史压测（本版未重新执行两种旧模式的 300 人压测，已执行全量自动测试）。

未使用第三方歌曲。音频为合成英文语音和原创生成的节奏音乐及纸张音效。浏览器首次必须手动启用音频；客户端时间显示与声音受轮询/网络影响，不承诺帧级同步。手机滑动区域为 60dvh/60vh 的设计目标，未完成真机测量。请按 README 第 12.1 节验收。

## V2.1 公网 IPv4 直连补丁验收

- 全量自动化测试 43/43 通过，含旧网关300人模拟入场/状态查询。
- IPIP 中文响应提取、非法/保留地址拒绝、curl 参数及失败诊断：通过（模拟响应）。
- 直连启动、手动IP、独立端口、二维码、公网网关管理员隔离、非回环监听、停止清理：通过（本地 Node.js 集成）。
- Windows PowerShell/CMD 实际执行、真实 IPIP 查询、路由器映射、Windows 防火墙、蜂窝公网访问、300 人公网计分：未在当前环境验证。用户已反馈 IPIP 在本机可达；不等于入站连通。
- 未改动游戏业务、数据库结构或音频文件；未运行新的公网计分压测。

## V2.2 FRP fixed HTTPS entry

- 48/48 Node.js tests passed (`tests/frp-v22-test-result.txt`). Existing 43 tests retained, including 300 synthetic guest local gateway join and state checks.
- Five new tests: fixed DNS/WSS configuration and system-CA setting, FRPC supervisor restart/stop (mock), public instance + admin 403 verification (mock), health state transitions (mock), actual local launcher/QR/gateway integration with intentionally failing fake FRPC process (not real FRP).
- Both local ports bind loopback in FRP mode, token value excluded from generated FRPC JSON, original game data/schema/media retained, shutdown releases ports in Linux integration test.
- Cloud config: static syntax/structure inspection only, no Docker/FRP/Caddy or Windows PowerShell runtime present. External GitHub DNS resolution failed; no real binary downloaded. Real WSS, TLS issuance, Windows PowerShell and ACL, WeChat, actual Wi-Fi handoff, sustained public 300-person load pending. See FRP-DEPLOY.md.


## Linux deployment additions (V2.2)

- Full Node.js automated suite: **51/51 passed** (`tests/linux-full-test-result.txt`). This includes the 48 V2.2 baseline tests plus three Linux deployment tests.
- Linux shell syntax checks (`bash -n`) passed for all five Linux scripts.
- Linux local integration: public gateway on 0.0.0.0, backend/admin on 127.0.0.1, fixed public-IP QR origin, admin isolation, participant join, and graceful shutdown passed in the current Linux container.
- IPIP-first public IPv4 detection and fallback-provider selection passed with mocked HTTP command results.
- Linux standalone deployment scripts added: `install-linux.sh`, `start-linux.sh`, `stop-linux.sh`, `status-linux.sh`, and `uninstall-linux.sh`.
- Public participant gateway defaults to TCP 3000 on `0.0.0.0`; game/admin backend defaults to TCP 3001 on `127.0.0.1`.
- Installer adds TCP 3000-3010 firewall rules when UFW or firewalld is available and installs a systemd service. Cloud security-group rules still need to be configured separately.
- Startup auto-detects public IPv4 using IPIP first, then fallback providers; `WG_PUBLIC_IP` or `--public-ip` can override detection.
- Public IP detection is not proof of inbound reachability. Actual systemd installation, UFW/firewalld changes, cloud security-group rules, NAT, ISP policy, HTTPS and WeChat client behavior require host-level acceptance.


## V2.2 Linux remote-admin HTTPS extension

- Full Node.js automated suite: **52/52 passed** after the remote-admin change.
- Admin UI and admin APIs are separately classified by the public gateway. Remote admin requires `WG_ADMIN_PUBLIC=1`, a valid bearer token for privileged API routes, and HTTPS.
- HTTPS is trusted only when the request arrives from loopback (the local Caddy reverse proxy) with `X-Forwarded-Proto: https`; direct public HTTP and forwarded-header spoofing from non-loopback peers are rejected.
- Admin routes covered: `/admin`, `/api/admin/*`, activity `music`, `qr`, `winners`, `control/*`, and admin-authenticated activity `state`; `/screen` remains blocked.
- Added `scripts/configure-admin-https.sh` and `deploy/linux/Caddyfile.example`. Caddy terminates TLS and proxies to the participant gateway on `127.0.0.1:3000`; backend/admin service remains on `127.0.0.1:3001`.
- `WG_PUBLIC_ORIGIN=https://<domain>` is persisted and used for QR generation. Firewall/security group must allow TCP 80/443 for Caddy certificate issuance and HTTPS, in addition to the existing TCP 3000-3010 application range.
- Tests cover missing/wrong token, HTTP rejection, HTTPS proxy acceptance, admin API forwarding, participant route compatibility, and `/screen` isolation.
- Real DNS, ACME certificate issuance, public internet admin login, and browser/WeChat access remain host-level acceptance items; they were not exercised in this build environment.


## V2.2 Linux remote-admin HTTPS extension (final)

- Full automated suite: **53/53 passed** using `npm test` with serial test-file execution to avoid shared-port collisions in the Linux integration tests.
- Remote admin UI and API routes require `WG_ADMIN_PUBLIC=1`, a valid 64-hex bearer key (32+ characters minimum), and HTTPS. Plain HTTP admin requests return 426.
- HTTPS forwarding is trusted only from loopback peers carrying `X-Forwarded-Proto: https`; direct internet clients cannot bypass this by spoofing the header.
- When `WG_PUBLIC_ORIGIN=https://<domain>` is configured, the Linux gateway binds to `127.0.0.1:3002`; Caddy is the only public web entry on TCP 80/443. The backend remains on `127.0.0.1:3001`.
- `scripts/configure-admin-https.sh` configures Caddy, persists the HTTPS origin for QR generation, and opens host firewall TCP 80/443 when UFW/firewalld is available. Cloud security-group rules and public DNS are manual prerequisites.
- Tests cover admin login page, missing/wrong key, HTTP rejection, HTTPS proxy access, admin API and activity-control forwarding, participant-route compatibility, `/screen` isolation, and loopback-only gateway bind in HTTPS-domain mode.
- Actual DNS resolution, Caddy package installation, ACME certificate issuance, external admin login, WeChat access, and public 300-person load remain target-server acceptance items.


## V2.2.3 Linux IP-based remote admin

- `scripts/configure-admin-ip.sh` shell syntax: PASS
- Public IP detection via IPIP-first helper: PASS (unit/mocked)
- Caddy IP SAN config / shortlived profile / HTTP-01: PASS (static validation)
- HTTPS origin `https://<public-ip>:3000`: PASS (integration simulation)
- Admin UI requires HTTPS trusted loopback proxy: PASS
- Admin APIs require bearer token: PASS
- Backend 3001 and gateway 3002 loopback-only in HTTPS mode: PASS
- QR origin uses public IP HTTPS URL: PASS
- IP mismatch fails closed: PASS
- Real Let's Encrypt issuance, public TCP 80/3000 reachability and external browser login: pending target-server validation.


## V2.2.3 test summary

- Full automated suite: 56 tests passed, 0 failed.
- IP HTTPS configuration script: Bash syntax and static Caddyfile policy checks passed.
- Simulated HTTPS-by-IP gateway: admin UI served only behind a trusted loopback HTTPS proxy; admin APIs require bearer token.
- Backend 3001 and gateway 3002 remain loopback-only in HTTPS mode.
- QR origin uses `https://<public-ip>:3000`.
- IP mismatch fails closed and instructs the operator to reconfigure the IP certificate.
- Actual Let's Encrypt issuance, Caddy service operation, cloud security group reachability, and external browser login remain pending on the target Linux server.


## V2.2.3 HTTP remote admin

- Added `scripts/configure-admin-http.sh` for public IPv4 + TCP 3000 without a domain or certificate.
- Gateway allows `/admin` UI over HTTP only when explicitly configured with `WG_ADMIN_REQUIRE_HTTPS=0`; admin API still requires the bearer token.
- Backend remains loopback-only at 127.0.0.1:3001.
- HTTP bearer token is cleartext; this mode is not recommended for untrusted/public Wi-Fi.
- Added tests for HTTP admin access, token enforcement, public participant join, screen isolation, and public IP mismatch.


Automated test suite result for V2.2.3: 59 tests passed, 0 failed. Real external reachability and a live Linux systemd/Caddy configuration remain deployment-time checks.


## 婚礼入场与抽奖现场验收

- [ ] 先打开大屏并点击全屏，确认投影清晰、音响有声。用两部手机扫码入场，切换四个游戏时确认右上角二维码始终可见，手机自动进入当前游戏。
- [ ] 安排一人先在游戏中获奖，另一人未获奖。创建一个抽奖名额，核对可抽人数为 1，中奖者为未获奖宾客。
- [ ] 确认开奖时大屏响一次铃声，获奖者昵称下显示对应奖品。手机刷新后保留奖品和领奖状态。
- [ ] 再创建一次抽奖，确认两名宾客均被排除。新增宾客入场后再开奖，核对全场领奖记录和 CSV。
