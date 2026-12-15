# 云端任务 · 活动抢答 / Wedding Games

一个面向婚礼、年会、团建的微信小程序抢答项目。默认 **300 人/场、10 道示例题、每题 30 秒、每人每题最多答 3 次、每场最多获奖 1 次**。首次部署不需要安装 npm 依赖；使用 Node.js 自带 HTTP 与 SQLite。

> 当前交付为可运行 MVP，而非已经发布的小程序。已通过本地 Node.js 单元测试和 300 人 HTTP 并发测试；未连接真实微信账号、未使用微信开发者工具编译/真机验收、未测试公网 300 人及实际图片流量。浏览器自动化环境禁止访问本地测试地址，因此 Web 页面完整交互尚需按下述步骤人工验收。

## 1. User Guide：Windows 本地快速启动（无需微信账号）

### 1.1 安装并解压

1. 安装 [Node.js 24 LTS](https://nodejs.org/)（项目最低 Node 22.13；推荐 24）。打开 PowerShell 检查 `node -v` 与 `npm -v`。
2. 下载 `wedding_games.zip` 到 Downloads。压缩包根目录直接包含 README、package.json 等文件，不额外嵌套一层目录。
3. 在 PowerShell 执行（如果目录已经有项目，请先备份；不要盲目覆盖）：

```powershell
$dest = 'F:\coding\wedding_games'
New-Item -ItemType Directory -Path $dest -Force | Out-Null
Expand-Archive -Path "$HOME\Downloads\wedding_games.zip" -DestinationPath $dest
Set-Location $dest
```

### 1.2 启动演示环境

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-demo.ps1
```

脚本仅对该次 PowerShell 进程使用执行策略覆盖。服务监听 `127.0.0.1:3000`，数据保存在 `data/demo/games.sqlite`。浏览器会打开后台；若未打开，请手动访问：

- 控制台：http://127.0.0.1:3000/admin
- 主持人密钥：`local-demo-change-me`（仅本地演示使用！）
- 健康检查：http://127.0.0.1:3000/health

停止服务：在终端按 Ctrl+C。重启后活动及中奖数据保留。若 3000 端口占用，修改脚本及小程序 config 的端口。也可以在项目目录手动启动：

```powershell
Copy-Item .env.example .env
npm start
```

`.env.example` 为本地测试配置，切勿直接用于公网。

### 1.3 主持人操作流程

1. 输入密钥，点击「连接后台」。展开「创建新活动 / 设置题库」。默认加载 10 道示例题。修改活动名称、题干、选项、答案、礼品；示例题是演示用，请在实际活动前检查题意是否有歧义。
2. 图片题：选 PNG/JPEG/WebP 文件，单张 ≤800 KB；推荐 ≤100–200 KB。Emoji 题可直接粘贴 Emoji。选项每行一个，留空即输入题；正确答案每行一个，可以为同义词。选择题只允许一个正确选项。
3. 点击「创建活动」。记录活动 ID（大屏/浏览器参与端链接中的 `id`）。创建后题库不可修改，避免活动过程中题目被替换；若有错误，结束并删除旧活动，再创建新活动。
4. 点击「打开现场大屏」，在投影电脑打开该页面，点击全屏。演示环境再打开两个独立的「打开浏览器参与端（演示）」页面，输入不同昵称、同意规则并加入。
5. 点击「加载下一题」→「开始抢答」。服务端先提供 3 秒倒计时，到点才公开题目；默认 30 秒内答题。
6. 测试一位用户答错、一位答对；大屏和参与端会显示中奖者。若关闭自动公布，则先锁定本轮，主持人点击「公布结果」。无人答对时到期也会结束。
7. 主持人现场核对昵称/头像后，在中奖记录点击「确认领取」。参与者的“我的奖品”会显示已领取。每道题对应一份礼品；无人中奖的礼品不会自动滚入下一题。
8. 点击「加载下一题」，重复流程。最后点击「结束活动」，再导出 CSV（Excel 可打开）。确定无需留存参与资料后，点击「删除活动及个人数据」（不可撤销）。CSV 等离线副本须另外清理。

大屏/参与端以约 0.6–0.9 秒间隔轮询服务端；画面上的人数是已入场人数，不代表所有人实时在线。主持人控制台独立于大屏，不要将主持人页面投影给参与者。

## 2. 微信小程序真实接入

### 2.1 准备条件

- 注册微信小程序：[微信公众平台](https://mp.weixin.qq.com/)，取得 AppID 和 AppSecret。
- 安装 [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)。
- 准备一台持久化云服务器（建议初始 2–4 vCPU / 4–8 GB RAM，按压测调整）、域名、可信 HTTPS 证书；微信平台及云服务商要求的备案、域名审核、主体资质须自行办理。
- 在小程序管理后台配置隐私保护指引与涉及的个人信息类型、用途、保留期限及删除联系方式；使用头像昵称相关能力时按微信最新审核规则完成配置及授权。不要将真实头像、姓名强制作为入场条件：头像可选，昵称允许自定义。

### 2.2 在开发者工具导入

1. 项目目录选择 `F:\coding\wedding_games\miniprogram`（不是整个仓库）。
2. 在工具中填写实际 AppID，或编辑 `miniprogram/project.config.json` 的 `appid`。
3. 本地模拟：保持 `miniprogram/utils/config.js` 中 `DEMO_MODE: true`、`API_BASE: 'http://127.0.0.1:3000'`，仅在开发者工具中临时关闭合法域名校验；启动本地后端。在模拟器手动输入活动 ID，填写昵称，加入活动。
4. 手机真机不能使用电脑的 `127.0.0.1`。请先部署 HTTPS 后端，在公众平台配置 request 合法域名；根据图片展示方式和平台要求配置相关下载域名。修改 `miniprogram/utils/config.js`：

```js
module.exports = {
  API_BASE: 'https://games.example.com', // 换成真实域名，不带末尾斜杠
  DEMO_MODE: false
};
```

5. 使用真实 AppID 编译、预览、上传并设置体验版，完成真机联调及隐私授权验收。后端 `.env` 中 `WX_CODE_ENV=trial` 对应体验版，只有具有体验权限的微信用户可进入。正式婚礼前必须通过审核并发布正式版，然后切换 `WX_CODE_ENV=release`、重启后端并重新生成正式小程序码。
6. 主持人打开真实后台、创建活动、点击「生成微信小程序码」。二维码会保存在当前活动数据库中，大屏等待入场时自动显示，也可下载打印。扫码参数 `scene` 为活动 ID（16 字符）；小程序自动填写。尚未生成小程序码时，大屏不显示虚假的二维码。

微信登录使用 `wx.login` → 后端 `jscode2session` 获取 OpenID → 服务器发放随机活动会话 token。头像通过用户主动点击 `chooseAvatar` 获取、压缩及上传，昵称使用 `type=nickname` 或用户自行填写。不能静默获取微信头像昵称。微信 AppSecret 仅放后端，严禁提交 Git 或放进小程序代码。

参考官方文档：
- [小程序登录](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/login.html)
- [头像昵称填写能力](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/userProfile.html)
- [小程序码](https://developers.weixin.qq.com/miniprogram/dev/OpenApiDoc/qrcode-link/qr-code/getUnlimitedQRCode.html)
- [网络请求](https://developers.weixin.qq.com/miniprogram/dev/framework/ability/network.html)

## 3. 云服务器部署（Docker + Caddy HTTPS）

采用单实例 Node.js + SQLite 持久化磁盘，而非上一版设计中的 CloudBase 云函数/数据库。选择原因：300 人规模下便于本地完整复现、并发串行判定、不必先购买多个云组件。可部署到腾讯云轻量服务器/CVM 等有持久盘的环境。不要把 SQLite 放到临时容器文件系统、网络共享文件系统或多副本部署中。

### 3.1 配置

将整个项目上传至服务器，安装 Docker Engine 和 Compose 插件，域名 A/AAAA 记录指向服务器，放行 TCP 80/443（SSH 仅允许管理地址）。在项目根目录创建 `.env`，内容示例：

```dotenv
DOMAIN=games.example.com
DEMO_MODE=0
ADMIN_TOKEN=replace_with_a_random_secret_at_least_32_characters
WX_APPID=wx_your_real_appid
WX_SECRET=your_real_secret
WX_CODE_ENV=trial
```

生成主持人密钥：`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` 或 Linux `openssl rand -hex 32`。设置文件权限 `chmod 600 .env`，不要使用示例密钥。

```bash
# 从仓库根目录执行
 docker compose --env-file .env -f deploy/compose.yaml up -d --build
 docker compose --env-file .env -f deploy/compose.yaml logs -f games
```

Caddy 自动向证书机构申请 HTTPS 证书（前提是域名可解析并可访问 80/443）。服务容器不直接暴露 3000 端口；反向代理转发真实来源 IP。生产模式禁用 `/play` 与伪造 demoId 登录。使用 `https://真实域名/admin` 管理，`https://真实域名/health` 检查健康。

### 3.2 数据及运维

- Docker volume `games-data` 保存 SQLite 数据库，容器重启不丢失；不要执行 `docker compose down -v`。
- 后端必须保持一个实例；不能启用 Node cluster/多副本。如果需要高可用或千人级活动，迁移到 Redis 原子判定 + 持久数据库，并进行跨实例集成测试。
- 活动前备份：先停止 games 容器，再用 `docker compose ... cp games:/data/games.sqlite ./backup.sqlite`；若存在 WAL 文件，应一并备份整个 `/data` 目录或使用 SQLite 在线备份 API。完成后启动容器。实际活动中不要为备份停机。
- 昵称与头像由同意后展示；活动链接仅向宾客分享，公开状态含最近 24 位参与者资料及中奖者，不要视为强访问控制。头像及题图客户端缓存约 60 秒。活动结束后按事先告知的期限清理数据库记录、备份与导出文件。SQLite 已开启 secure_delete，但不保证存储介质和备份的物理擦除。
- 主持人密钥为整个后端的共享管理权限，不做多管理员 RBAC。正式使用应限制后台访问来源、保护密钥、定期轮换并监控异常；不要公开密钥。默认可容纳 300 人，容量最大 500 只是配置上限，不是压测承诺。
- 生产环境建议增加网关限流、监控、告警与备份。当前对入场请求做 IP 限流（1000/分钟），对答题做每人每轮 350ms 限频、尝试次数限制及会话校验。

## 4. 架构及公平性

```mermaid
flowchart TD
  WX[微信小程序] --> API[HTTPS / Node.js HTTP API]
  HOST[主持人 Web] --> API
  SCREEN[大屏 Web] --> API
  API --> WXAPI[微信登录及小程序码 API]
  API --> DB[(SQLite WAL 持久化数据库)]
  API --> ENGINE[抢答引擎 / 同步事务]
  ENGINE --> DB
```

- 状态机：LOBBY → WAITING → COUNTDOWN → ACTIVE → LOCKED/REVEALED → WAITING（下一题）/ FINISHED。倒计时、截止时间以服务端时间为准。
- 题库答案只在服务端保存；参与者仅在结果公布后看到正确答案。题图仅在当前题可见时才可读取。管理员可预览题干、Emoji、选项及答案，图片在开始后显示。
- 第一个完整请求体被单实例服务端受理、完成验证且正确的答题请求，在同步 SQLite 事务中获得中奖资格。同步事务不让其他请求交叉执行；数据库唯一索引 `one_winner` 再保证每轮最多一个 WINNER；中奖、轮次锁定、提交记录一起提交。重复 requestId 返回此前结果。
- 不是按手机点击时间排序。网络延迟、请求体接收顺序、轮询时机、设备差异可能影响公平性；活动规则应提前告知。小型礼品活动可接受，重大赛事不建议直接使用该 MVP。
- 轮询采用随机间隔且每用户仅一条轮询请求在途，约 300–500 次状态查询/秒。图片和头像可能产生额外流量，实际图片题需单独压测；建议在相同 Wi-Fi 环境演练，并避免过大的图片。

## 5. 测试与验收

```powershell
npm test
npm run load -- 300
```

`npm test` 不需要先启动服务。`npm run load -- 300` 自动启动独立临时测试服务（默认端口 18765），创建活动、并发加入 300 人、启动轮询、300 人同时提交正确答案，检查唯一获奖者及重复提交的幂等性，结束后删除临时数据库。不会写入正式数据库。测试结果保存在 `tests/load-result.json`（本次生成时的实测快照）。

已验证：4 组单元测试通过；300 人并发 HTTP 测试仅 1 人中奖、299 人返回 CLOSED。测试只走本地 API，未模拟真实微信身份交换、头像图片下载、公网 TLS、真实 Wi-Fi 或实际云磁盘。

正式活动前人工验收清单：

- [ ] 两台真实手机扫码入场、主动选择头像/昵称、默认头像、重复扫码不重复计数。
- [ ] 大屏二维码可扫描，昵称/头像墙显示正常，横屏/投影无裁切。
- [ ] 选择题和输入题、图片题、答错重试、截止时间、无人中奖、手动公布、重复获奖限制正常。
- [ ] 主持人切题、核销领奖、CSV 导出、活动结束及数据删除正常。
- [ ] 300 人真实网络或等价并发压测；关注 CPU、内存、磁盘延迟、网络带宽、P95/P99 延迟、错误率。使用实际部署环境测试时，不要对生产活动运行模拟入场测试；另建隔离测试环境。
- [ ] 使用正式发布版的小程序码，确认无需体验成员权限；准备备用投影电脑、Wi-Fi 和现场人工发奖方案。

## 6. 项目目录

```text
wedding_games/
├── README.md                  # 本文件：User Guide、部署、验收
├── package.json               # npm start / test / load
├── .env.example               # 本地配置模板
├── server/
│   ├── index.js                # HTTP API、认证、微信接口
│   └── store.js                # DB schema、状态机、抢答事务
├── web/
│   ├── admin.html              # 主持人后台
│   ├── screen.html             # 现场大屏
│   ├── play.html               # 浏览器模拟参与端（仅演示）
│   ├── app.js                  # 前端业务逻辑
│   └── style.css
├── miniprogram/
│   ├── project.config.json
│   ├── pages/index/            # 入场、大厅、答题、结果、我的奖品
│   └── utils/                  # API 与环境配置
├── tests/
│   ├── store.test.js           # 单元测试
│   ├── load.js                 # 300 人 HTTP 并发测试
│   └── load-result.json        # 已运行的测试指标
├── scripts/start-demo.ps1
├── Dockerfile
└── deploy/                     # Docker Compose、Caddy HTTPS
```

## 7. 常见问题

| 问题 | 处理 |
| --- | --- |
| npm start 报 SQLite 模块不存在 | 升级 Node.js 24 LTS；22.13 以上也可运行但可能有实验性警告 |
| 本地后台打不开 | 确认终端服务仍运行，访问 /health，检查端口占用 |
| 小程序无法请求 | 检查 API_BASE、手机能否访问 HTTPS、微信合法域名配置、证书 |
| 微信接口错误 | 核对 AppID/Secret、体验版/正式版、微信 API 返回错误码；真实登录 code 一次有效 |
| 二维码生成失败 | 本地 demo 无真实 AppID 不能生成微信码；检查页面路径与发布状态 |
| 答题时画面稍慢 | 当前轮询而非 WebSocket，约 1 秒刷新；检查网络，减少图片大小 |
| 断网/重启 | 数据持久化在 SQLite；重连后拉取当前状态；已超时的轮次不可补答 |
| 达到人数限制 | 重复同一 OpenID 可入场；新用户达到 capacity 后被拒绝 |
| 临时改题 | 题库创建后不修改；结束旧活动，创建新活动，重新生成活动码 |
