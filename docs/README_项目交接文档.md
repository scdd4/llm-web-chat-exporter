# 《项目交接文档》—— 大模型网页端对话导出（llm-export）

> **仓库说明**：本文档为 **v2.3.2 历史核实基线**，保留当时的哈希、字节数与校验记录；当前最新版本为 **v2.4.9**（含 `install.html` 一键安装页与双管理器兼容），详见仓库根目录 `CHANGELOG.md`。文中的 `YOUR_ECS_HOST` 为真实服务器 IP 的脱敏占位。
>
> **仓库现状补充（v2.4.9 之后）**：`tools/publish_userscript.py` 已升级为全量环境变量配置并从仓库根目录 `.env` 读取（无硬编码主机/密码/明文回退），变量清单见 `docs/.env.example`；本文档 §5.2 / §6.4 中关于「仅读取 ECS_PASS」「硬编码」的描述属于 v2.3.2 当时状态，已过时，仅供历史对照。
>
> 盘点与复核：2026-12-27 19:30–19:35 CST
> 核实依据：本地源码、发布脚本、线上实机文件与 HTTP 响应（已逐项比对哈希/版本；见附录 A）。
> 本文档不包含任何真实密码、私钥或生产 Token；敏感配置统一以 `.env.example` 占位说明。

---

## 1. 项目概览与主页展示信息

| 项目 | 内容 |
| --- | --- |
| 项目名称 | **大模型网页端对话导出**（脚本 `@name`；个人主页卡片标题为「大模型网页对话导出」；历史名「ChatGPT 会话批量导出」；源文件名 `ChatGPT会话批量导出.user.js`） |
| 项目代号（短 ID） | **`llm-export`**（与个人主页 `/projects.js` 中条目 `id` 一致；仅用于主页卡片/清单标识，线上目录沿用历史命名 `/opt/openremote/userscripts/`） |
| 当前版本 | **v2.3.2**（脚本头 `@version 2.3.2`，源码内 `CBE_VERSION = '2.3.2'`，两者一致） |
| 开发状态 | **已可用（live）** —— 已发布至 `https://sine.yn.cn/userscript/cbe.user.js`，线上文件与本地源码逐字节一致（SHA256 `158ad4925413c1044f569a342f4afe1f35923a63d50d05e5eb91cdb95c03f951`，136,750 字节） |
| 一句话简介（≤40 字） | 批量导出 ChatGPT 与 Gemini 对话为多种格式 |
| 技术标签 | `UserScript`、`ChatGPT`、`Gemini`、`本地导出`、`零依赖` |
| 访问性质 | **公开展示 + 仅供下载/脚本更新**（公开静态文件，无需鉴权；不提供在线后端，不接收用户数据） |

**详细功能说明（≤120 字）**

> 自动识别 ChatGPT 与 Gemini 网页端，按项目或逐条批量导出对话为 Markdown / HTML / JSON / TXT，支持预览、增量导出、目录索引与报告 PDF。

**已核实功能要点（来自源码分节，非推测）**

- 平台自动识别：`chatgpt.com` / `chat.openai.com` / `gemini.google.com`，在页面顶栏居中注入胶囊按钮，点击打开面板（Shadow DOM 封闭模式，样式隔离）。
- 导出格式：Markdown、HTML、JSON、TXT；支持按项目范围或逐条勾选批量导出，产物可打包为 ZIP（原生 `CompressionStream` 实现 ZIP 写入，零第三方依赖）。
- 当前对话一键导出：无需先扫描列表，面板顶栏「⚡ 导出当前对话」。
- 预览与质量自检、增量导出（记录已完成条目，支持仅导出未 Done 项）、目录索引（`buildIndexMd`）。
- Gemini Deep Research：提取报告正文（DOM + RPC），支持导出 MD 与「打印为 PDF」（打开打印窗口后另存为 PDF）。
- 偏好记忆：位置/字号/排序等存于页面 `localStorage`（`cbe2:*`），不落我方服务器。
- 更新通道：脚本管理器按 `@updateURL` 自动检查；线上响应 `Cache-Control: no-cache, must-revalidate`。

---

## 2. 项目形态与交付物清单

本项目属于以下类别（可多选）：

- [x] **浏览器油猴脚本（`.user.js`）** —— 主交付物
- [x] **纯静态网页（单文件 HTML，本地离线工具）** —— 附属交付物，未上线
- [x] **CLI 工具（发布脚本）** —— 运维辅助，非对外发布产物
- [ ] Web 后端 / API 服务（无）
- [ ] 桌面端 / 客户端安装包（无）
- [ ] 网络 / 代理 / 模型推理服务（无）

**本地交付物（绝对路径）**

| 角色 | 本地绝对路径 | 大小 / 行数 | 说明 |
| --- | --- | --- | --- |
| 油猴脚本（主产物） | `C:\Users\11952\WorkBuddy\本地工作\ChatGPT会话批量导出.user.js` | 136,750 B / 2,423 行 | 单文件，无构建；线上名 `cbe.user.js` |
| 离线 HTML 工具（附属） | `C:\Users\11952\WorkBuddy\本地工作\ChatGPT对话批量导出工具.html` | 40,078 B / 773 行 | 单文件内联 CSS/JS；读取 ChatGPT 官方导出 ZIP / `conversations.json`，可 `file://` 直接打开；**未部署到线上** |
| 发布脚本 | `C:\Users\11952\WorkBuddy\本地工作\tools\publish_userscript.py` | 3,876 B | Python 3 + `paramiko`；上传脚本、校验/补齐 Caddy 路由并重载、线上验证 |
| 本项目交接文档 | `C:\Users\11952\WorkBuddy\本地工作\handoff\README_项目交接文档.md` | 本文档 | 人工阅读 |
| 本项目结构化清单 | `C:\Users\11952\WorkBuddy\本地工作\handoff\project_manifest.json` | JSON | 主页/自动化读取 |
| 环境变量模板 | `C:\Users\11952\WorkBuddy\本地工作\handoff\.env.example` | 文本模板 | 发布前复制为 `.env` 填写；含 `ECS_PASS` 说明，无真实值 |

**服务器端产物（已上线）**

| 线上 URL / 路径 | 说明 |
| --- | --- |
| `https://sine.yn.cn/userscript/cbe.user.js` | 脚本公开发布地址；`200 OK`、`Content-Type: text/javascript; charset=utf-8`、`Content-Length: 136750`、`Cache-Control: no-cache, must-revalidate` |
| `/opt/openremote/userscripts/cbe.user.js` | 服务器物理路径，与本地源码 SHA256 一致（`158ad492…c03f951`） |
| `/opt/openremote/Caddyfile` | `handle_path /userscript/*` 静态路由（`root * /opt/openremote/userscripts` + `file_server` + `Cache-Control: no-cache, must-revalidate`） |

**油猴脚本元数据与建议更新地址（现状即为建议值）**

```text
@name         大模型网页端对话导出
@namespace    https://workbuddy.local/chatgpt-export
@version      2.3.2
@match        https://chatgpt.com/*
@match        https://chat.openai.com/*
@match        https://gemini.google.com/*
@updateURL    https://sine.yn.cn/userscript/cbe.user.js
@downloadURL  https://sine.yn.cn/userscript/cbe.user.js
@grant        none
@run-at       document-start
```

- 建议 `@updateURL` / `@downloadURL` 保持上述地址（已在线可用、无需改域名）；若域名迁移，只需同步修改脚本头第 10–11 行两处并重新发布。
- 安装入口即下载地址：`https://sine.yn.cn/userscript/cbe.user.js`（暴力猴会自动识别为脚本安装/更新）。

---

## 3. 架构、端口与子路径适配（重点）

### 3.1 推荐挂载子路径与线上现状

- 推荐子路径：**`/userscript/`**，入口文件 **`/userscript/cbe.user.js`**（即 `https://sine.yn.cn/userscript/cbe.user.js`）。
- 线上现状（2026-12-27 19:25 实测）：`/userscript/cbe.user.js` → `200 OK`；`/userscript/` 与 `/userscript/nope.txt` → `404`（未开启目录列表，符合预期）。
- 个人主页集成：站点 `https://sine.yn.cn/` 的 `/projects.js` 已包含条目 `id: 'llm-export'`，`version: 'v2.3.2'`，主按钮 `安装脚本 → /userscript/cbe.user.js`，次按钮「复制地址」；主页卡片已可用。**注意**：主页站点根路由由 Caddy `handle` 提供静态站点 `/opt/sine-website` 并带严格 CSP；`/userscript/*` 是独立路由，不受该 CSP 影响。

### 3.2 子路径兼容性核查

| 检查项 | 结论 | 依据 / 需修改位置 |
| --- | --- | --- |
| 前端静态资源 / `base href` | 不适用（无 HTML 页面、无外部 CSS/JS/图片/字体依赖） | 油猴脚本为单文件内联；无相对资源路径 |
| 前端路由 / Hash 路由 | 不适用（脚本不提供页面路由） | — |
| API 请求前缀 | 不适用（无自有后端 API；脚本只请求目标站点同源接口：ChatGPT `/backend-api/*`，Gemini `/batchexecute`，均在目标站点页面内发起） | 无需配置 |
| WebSocket / SSE / UDP | 无 | — |
| 更新地址硬编码 | **有，且为绝对 URL**：脚本头第 10–11 行 `https://sine.yn.cn/userscript/cbe.user.js` | 若更换域名/子路径，修改这两行并重新发布；否则自动更新会 404 |
| 其它根路径 `/` 硬编码 | 无（`@namespace https://workbuddy.local/chatgpt-export` 仅作为脚本管理器身份标识，不产生网络请求） | — |
| 离线 HTML 工具 | 单文件，全部 CSS/JS 内联，无任何外部资源/接口请求；`file://` 或任意子路径均可直接打开 | 若公开线上化，直接放 `/opt/openremote/userscripts/` 下访问 `/userscript/<文件名>.html` 即可（该路由无 CSP 头，内联脚本可运行）；**当前未部署（TODO）** |
| 发布脚本硬编码 | `tools/publish_userscript.py` 第 14–18 行硬编码 `HOST/PORT/USER/REMOTE_DIR/REMOTE_FILE/CADDYFILE/URL`；第 20–35 行 `DOMAIN_BLOCK` 为旧版 Caddy 配置模板 | 若部署环境变化需改这几行；见第 6.4 节风险提醒 |

### 3.3 后端监听配置（端口规划）

**本项目无需新增任何监听端口、无需新增 systemd 服务，也无需修改阿里云安全组。** 静态文件由现有 Caddy（`openremote-caddy.service`，Caddy v2.11.9）在 443 端口统一托管。

已知占用端口（不可冲突）：`80/tcp`、`443/tcp+udp`、`2019/tcp`（Caddy admin）、`3478/tcp+udp`、`8080/tcp`（127.0.0.1 站点后端）、`49160–49259/udp`。本项目不触碰以上任何端口。

| 端点 | 协议 | 处理者 | 说明 |
| --- | --- | --- | --- |
| `/userscript/cbe.user.js` | HTTPS GET/HEAD | Caddy 静态文件 | 唯一样本产物；`Accept-Ranges` 支持，`Cache-Control: no-cache, must-revalidate` |
| `/userscript/*`（其它文件） | HTTPS | Caddy 静态文件 | 目录 `/opt/openremote/userscripts/`，不存在返回 404，无鉴权 |
| `https://sine.yn.cn/`、`/projects.js` | HTTPS | Caddy 静态站 `/opt/sine-website` | 个人主页/卡片清单（展示层，不属于本项目代码） |
| `https://sine.yn.cn/openremote/*` 等 | HTTPS | Caddy 反代 `127.0.0.1:8080` | 其它项目，与本案无关 |

- 安全组额外放行：**无**（仅复用已放行的 443）。
- 脚本运行时访问的第三方端点（在用户浏览器中发生，不经过本服务器）：`https://chatgpt.com/*`、`https://chat.openai.com/*`、`https://gemini.google.com/*`。

### 3.4 CSP 与响应头要求

**（A）服务器对本项目文件（`/userscript/*`）的要求**

- 必须返回 `Content-Type: text/javascript; charset=utf-8`（Caddy 按 `.js` 自动设置，已实测）。
- `Cache-Control: no-cache, must-revalidate`（已配置，保证版本更新立刻可拉取）。
- **不要**对该路径添加登录鉴权 / Basic Auth / IP 白名单：脚本管理器的更新检查无法携带交互式凭据，会导致自动更新失败。
- 无需（也不建议）对本路径施加 `Content-Security-Policy`：脚本管理器只把它当文本下载，不在本域页面执行；如需加固可加 `X-Content-Type-Options: nosniff`，但不要改变 `Content-Type`。
- 若未来在该路径托管离线 HTML 工具（如 `/userscript/tool.html`），注意该 HTML 使用**内联样式与内联脚本**，且下载走 `Blob` + `URL.createObjectURL`：当前 `/userscript/*` 路由不加 CSP 头，可直接运行；如另设 CSP，需 `style-src 'unsafe-inline'`、`script-src 'unsafe-inline'`、`default-src 'self' blob:` 级别放行，**不能**套用主页 `default-src 'self'; script-src 'self'; style-src 'self'` 的严格策略，否则会被拦截。

**（B）油猴脚本在目标站点（ChatGPT / Gemini）运行时涉及的能力（供安全评审，不归我方 Caddy 管）**

| 能力 / API | 用途 | CSP / 权限备注 |
| --- | --- | --- |
| `fetch` 同源拦截（observe） | 捕获页面已登录请求头（Authorization / account-id）与 Gemini `batchexecute` 请求模板 | 不修改响应；`@grant none` 运行于页面上下文；不请求我方域名 |
| 内联 `<style>` 注入到 closed Shadow DOM | 面板 UI 样式隔离（第 1401–1404 行 `attachShadow({mode:'closed'})`） | 已内置 Trusted Types 兼容层（第 150–160 行，`safeHTML` / `setHTML`）以适配 Gemini 的 `require-trusted-types-for 'script'` |
| `localStorage` / `sessionStorage` | 偏好、增量 Done 记录、会话级缓存（键：`cbe2:prefs`、`cbe2:done:<platform>`、`cbe2:detail:<id>`（sessionStorage）、`cbe2:hint`、`cbe2:dock`、`cbe2:dockv2`；`cbe2-host` 为宿主元素 id，非存储键） | 页面同源存储，无跨站 |
| `navigator.clipboard.writeText` | 预览区「复制 Markdown 到剪贴板」 | 需安全上下文 + 用户手势（HTTPS 目标站点满足） |
| `window.open` + `document.write` | Gemini Deep Research 报告打印窗口（用户另存为 PDF） | **需允许弹窗**；被拦截时状态栏提示「浏览器拦截了新窗口，请允许弹出窗口后重试 PDF 导出」 |
| `Blob` + `URL.createObjectURL` + `a[download]` | 下载导出的 MD/HTML/JSON/TXT、ZIP | 批量导出多个文件时，Chrome 可能弹出「允许下载多个文件」提示 |
| `CompressionStream('deflate-raw')` / `DecompressionStream` | 本地 ZIP 打包/解包（零依赖） | 需较新浏览器（Chrome 80+/103+；Firefox 113+）；不可用时自动回退为未压缩存储（源码内置 fallback） |
| `innerHTML` | 面板/预览渲染（经 `safeHTML` 转义封装） | 无 `eval`、无 `new Function`、无 `WebAssembly`、无 `Worker` |

- **无**摄像头、麦克风、定位、通知、跨域第三方字体或 CDN；脚本运行时仅与当前目标站点同源通信，不向 `sine.yn.cn` 上传任何数据（`sine.yn.cn` 仅出现在脚本头 `@updateURL`/`@downloadURL`，由脚本管理器在检查更新时请求）。

---

## 4. 运行环境与资源评估

| 项 | 说明 |
| --- | --- |
| 服务端运行时 | **无新增运行时**。静态文件由既有 Caddy v2.11.9（单文件二进制，`/opt/openremote/caddy`）直接 `file_server` 托管，CentOS 7 x86_64 完全兼容 |
| 服务端系统依赖 | 无（不依赖 Python/Node/DB/Redis） |
| 客户端（用户浏览器） | 需安装油猴管理器（暴力猴 Violentmonkey 为主，兼容 Chrome/Edge/Firefox 桌面版）；目标站点需已登录；需现代 Chromium/Firefox（`CompressionStream` / Shadow DOM / Trusted Types 兼容） |
| 发布端（仅管理员本机） | Python 3（实测 3.13.14）+ `paramiko`（实测 5.0.0）+ SSH 出网访问 ECS:22；`node --check` 校验需 Node.js（实测 v22.23.4，可选） |
| 是否需新增监听/容器 | 否。无需 Docker、无需单文件编译二进制（文件是静态文本） |
| 常驻内存 | **服务器新增 0 MB**（无独立进程；单文件由 Caddy 按需读盘） |
| 峰值内存 / CPU | 服务器可忽略（传输 134 KB 文件）；脚本本体 CPU/内存开销发生在用户浏览器，取决于对话数量，属客户端开销，不占服务器 |
| 磁盘空间 | 约 **137 KB**（`/opt/openremote/userscripts/cbe.user.js`）；备份副本按需另计 |
| 公网带宽 | 每次安装/更新下载 ≈ **1.09 Mbit**（136,750 字节）；无持续连接、无视频/大文件流量。3 Mbps 完全足够（即使 10 并发下载也仅数秒） |
| 2C2G + 3 Mbps 是否足够 | **足够**，且不占用现有端口与常驻资源 |
| 是否需要 GPU / 外部推理 API | 否。全程在用户浏览器本地处理，不调用任何外部 AI API、不需要 GPU |

---

## 5. 构建、部署与运行指南

### 5.1 从源码到可部署产物（无构建步骤）

本项目是原生 ES2020 单文件用户脚本，**无打包/编译产物**——源码文件本身就是发布产物：

```bash
cd "C:/Users/11952/WorkBuddy/本地工作"

# 1) 语法校验（必做，实测通过：Node v22.23.4）
node --check "ChatGPT会话批量导出.user.js"

# 2) 发布脚本语法校验（可选）
python -m py_compile tools/publish_userscript.py

# 3) 产物即：ChatGPT会话批量导出.user.js（发布时改名为 cbe.user.js）
```

### 5.2 环境变量清单与 `.env.example`

发布脚本 `tools/publish_userscript.py` 当前仅从环境变量读取 `ECS_PASS`（未设置时回退为从本地旧交接 README 解析，仅适用于本机开发环境）。**不要**把真实密码写入仓库或本文件。

模板文件已随本文档提供：**`handoff/.env.example`**（部署/发布前复制为 `.env` 并填写，禁止提交真实值；下为同内容参考）：

```dotenv
# ---- ECS SSH（发布脚本使用；密码/密钥向服务器管理员获取，勿写入仓库） ----
ECS_HOST=YOUR_ECS_HOST            # 默认值：当前 ECS 公网 IP
ECS_PORT=22                    # 默认值
ECS_USER=root                  # 默认值
ECS_PASS=CHANGE_ME             # 【必填·敏感】ECS root SSH 密码；当前 publish_userscript.py 实际读取此变量
ECS_SSH_KEY=                   # 可选·推荐：改为私钥路径，替代密码登录（TODO：脚本尚未支持）

# ---- 发布目标（当前脚本内硬编码，此处为期望配置示意） ----
REMOTE_DIR=/opt/openremote/userscripts       # 服务器脚本目录（默认）
REMOTE_FILE=cbe.user.js                      # 线上文件名（默认）
PUBLIC_URL=https://sine.yn.cn/userscript/cbe.user.js  # 公开访问/更新地址（默认）
```

> 获取方式：ECS SSH 密码由服务器管理员提供或从服务器控制台重置；未来建议改为 SSH 密钥认证并把脚本改为只读 `.env`。

### 5.3 服务器部署目录建议

- 当前沿用路径：**`/opt/openremote/userscripts/cbe.user.js`**（与更新 URL `/userscript/cbe.user.js` 一一对应，**不要随意改名/移动**，否则已安装用户无法自动更新）。
- 路由定义在 `/opt/openremote/Caddyfile` 的 `(site_routes)` 片段中（2026-12-27 19:20 现状）：

```caddyfile
(site_routes) {
	...
	handle_path /userscript/* {
		root * /opt/openremote/userscripts
		file_server
		header Cache-Control "no-cache, must-revalidate"
	}
	handle {
		root * /opt/sine-website
		file_server
		...
	}
}
sine.yn.cn { tls ...; import site_routes }
:443 { tls ...; import site_routes }
```

- **无需新增 systemd 服务**。复用既有 `openremote-caddy.service`（重载命令：`systemctl reload openremote-caddy`；不支持 reload 时 `systemctl restart openremote-caddy`）。既有单元参考：

```ini
[Unit]
Description=OpenRemote Caddy HTTPS Reverse Proxy
After=network-online.target openremote-signal.service
Wants=network-online.target
[Service]
Type=simple
Restart=always
RestartSec=3
EnvironmentFile=/etc/openremote/config.env
ExecStart=/opt/openremote/caddy run --config=/opt/openremote/Caddyfile --adapter=caddyfile
[Install]
WantedBy=multi-user.target
```

### 5.4 发布流程（推荐：脚本自动发布）

```powershell
# Windows PowerShell（管理员本机）
$env:ECS_PASS = "<从密码库获取，勿写进脚本>"
python tools\publish_userscript.py
```

```bash
# Git Bash / Linux（等价）
ECS_PASS='<从密码库获取>' python tools/publish_userscript.py
```

脚本行为（已核实源码）：读取本地 `ChatGPT会话批量导出.user.js` → 校验头部含 `https://sine.yn.cn/userscript/cbe.user.js` → SFTP 覆盖上传到 `/opt/openremote/userscripts/cbe.user.js` → 若 Caddyfile 不含 `handle_path /userscript/*` 则备份并插入路由并 `caddy validate` + 重载 → 通过本机解析请求 `https://sine.yn.cn/userscript/cbe.user.js` 验证状态码与 `content_type` 并打印版本号。**当前线上 Caddyfile 已含该路由，脚本会跳过 Caddy 修改步骤。**

**手工发布（备用）**

```bash
scp "ChatGPT会话批量导出.user.js" root@YOUR_ECS_HOST:/opt/openremote/userscripts/cbe.user.js
# 服务器侧验证（避免本机代理干扰，用 --resolve 直连）：
ssh root@YOUR_ECS_HOST 'sha256sum /opt/openremote/userscripts/cbe.user.js; curl -sI --resolve sine.yn.cn:443:127.0.0.1 https://sine.yn.cn/userscript/cbe.user.js | head -5'
```

### 5.5 数据持久化与备份范围

本项目无数据库、无日志文件、无上传目录。需要保留/备份的只有：

| 类型 | 路径 | 说明 |
| --- | --- | --- |
| 发布产物 | `/opt/openremote/userscripts/cbe.user.js` | 线上唯一产物；**以本地源码为唯一真源**（本地 `C:\Users\11952\WorkBuddy\本地工作\ChatGPT会话批量导出.user.js`） |
| 路由配置 | `/opt/openremote/Caddyfile`（尤其是 `handle_path /userscript/*` 片段） | 与站点其它路由共用；变更前需备份 |
| 备份建议 | 本地保留每个版本的 `.user.js` 归档（可按 `cbe-v2.3.2.user.js` 命名）；服务器发布前可 `cp cbe.user.js cbe.user.js.bak.$(date +%F-%H%M)`（当前发布脚本未自动做备份，TODO） | 回滚依赖历史版本文件 |
| 用户数据 | 无（偏好/增量记录存在用户浏览器 `localStorage` 中，不在服务器） | 服务器迁移不影响用户本地设置（换域名则会丢失，因 storage 按站点隔离） |

---

## 6. 鉴权、安全与运维验收

### 6.1 鉴权与访问保护

- **无内置鉴权，设计上必须公开可访问**：脚本文件是公开下载/自动更新源，脚本管理器检查 `@updateURL` 时不会进行登录。因此 **不要** 由 Caddy 加 Basic Auth / 反向代理鉴权 / IP 限制，否则自动更新与安装都会失败。
- 脚本本身不含任何密钥、Token 或用户凭据；运行期从目标页面请求头中读取的登录态仅保存在页面内存，用于向目标站点同源接口请求，不会写入 `sine.yn.cn` 或任何外部地址。
- 发布/写权限仅通过 ECS SSH 凭据控制（见 5.2 环境变量），与脚本访问无关。

### 6.2 健康检查与上线验收命令

**单人验收（本机，实测结果引用 2026-12-27 19:25 数据）**

```bash
# 1) HTTP 头：期望 200 / text/javascript / Content-Length: 136750 / Cache-Control: no-cache, must-revalidate
curl -sI --resolve sine.yn.cn:443:YOUR_ECS_HOST https://sine.yn.cn/userscript/cbe.user.js

# 2) 版本号：期望 // @version 2.3.2
curl -s --resolve sine.yn.cn:443:YOUR_ECS_HOST https://sine.yn.cn/userscript/cbe.user.js | head -5

# 3) 内容一致性：期望 158ad4925413c1044f569a342f4afe1f35923a63d50d05e5eb91cdb95c03f951
curl -s --resolve sine.yn.cn:443:YOUR_ECS_HOST https://sine.yn.cn/userscript/cbe.user.js | sha256sum
sha256sum "ChatGPT会话批量导出.user.js"

# 4) 个人主页集成：主页与 projects.js 均 200，projects.js 含 llm-export 与 /userscript/cbe.user.js
curl -sI --resolve sine.yn.cn:443:YOUR_ECS_HOST https://sine.yn.cn/ | head -1
curl -s --resolve sine.yn.cn:443:YOUR_ECS_HOST https://sine.yn.cn/projects.js | grep -n "llm-export\|cbe.user.js"
```

**服务器侧验收**

```bash
ssh root@YOUR_ECS_HOST 'sha256sum /opt/openremote/userscripts/cbe.user.js; curl -sI --resolve sine.yn.cn:443:127.0.0.1 https://sine.yn.cn/userscript/cbe.user.js | head -5; systemctl is-active openremote-caddy'
```

**浏览器核心功能冒烟（人工，发布后必做）**

1. 在安装有暴力猴（Violentmonkey）的浏览器打开 `https://sine.yn.cn/userscript/cbe.user.js` 确认安装/更新为 `2.3.2`。
2. 打开已登录的 `https://chatgpt.com/`：顶栏居中应出现绿色胶囊按钮「⇩ 大模型网页端对话导出 `v2.3.2`」；面板中项目可列出、可勾选，点击「⚡ 导出当前对话」能下载 MD 文件。
3. 打开 `https://gemini.google.com/`：面板平台徽标应显示 Gemini；若存在 Deep Research 报告，确认出现「报告导出 PDF」按钮（弹窗需允许），导出 MD/PDF 正常。
4. 打开 DevTools Network：导出过程中不应出现对 `sine.yn.cn` 的请求（仅脚本管理器检查更新时会有一次 `cbe.user.js` 拉取）。

### 6.3 升级更新流程与回滚方案

**发布升级（标准步骤）**

1. 修改 `ChatGPT会话批量导出.user.js`，**同步更新两处版本号**：第 4 行 `// @version x.y.z` 与第 22 行 `const CBE_VERSION = 'x.y.z'`（必须一致）。
2. 运行 `node --check "ChatGPT会话批量导出.user.js"` 做语法门禁；人工回归冒烟（ChatGPT + Gemini 至少各一次导出）。
3. 保留旧版备份：本地另存 `cbe-v2.3.2.user.js`；服务器可先 `cp` 一份远端备份（TODO 自动化）。
4. 执行发布：`ECS_PASS='***' python tools/publish_userscript.py`。
5. 线上验证：核对 HTTP 200、`@version` 与 SHA256 一致（见 6.2）。
6. 更新个人主页卡片版本号：`/opt/sine-website/projects.js` 中 `llm-export.version` 当前为 `'v2.3.2'`，需人工/脚本同步（TODO 自动化）。

**回滚方案**

- 将上一版 `.user.js` 重新上传覆盖 `cbe.user.js` 并复查 SHA256；但注意脚本管理器自动更新通常**不降级**——如需让用户真正回退，建议把旧版内容用**更高的版本号**重新发布（如当前 2.3.2 出问题，可用 2.3.2 回滚内容标记为 2.3.3 发布），或通知用户手动重装。
- 因无数据库/服务端状态，回滚只涉及单文件覆盖，无数据迁移风险。

### 6.4 已知限制、待办（TODO）与踩坑提醒

1. **依赖第三方页面私有接口/DOM（高脆弱性）**：脚本通过拦截 ChatGPT `backend-api` 与 Gemini `batchexecute`、解析页面 DOM 实现；平台改版即可能失效。当前无自动化端到端测试，只有 `node --check` 语法校验 + 人工冒烟（TODO：补充回归用例）。
2. **版本号三处同步**：脚本头第 4 行、`CBE_VERSION` 第 22 行、个人主页 `/opt/sine-website/projects.js` 的 `llm-export.version`（当前 `v2.3.2`）——升级时需同步（TODO：脚本/发布流程自动同步）。
3. **发布脚本硬编码**：`tools/publish_userscript.py` 第 14–18 行硬编码主机、目录、URL；仅 `ECS_PASS` 走环境变量，且未设置时会回退读取本地明文交接文档（第 37–44 行 `get_pass()`）。**TODO**：改为全量 `.env` + SSH 密钥，移除明文回退。
4. **发布脚本的 Caddyfile 自动改写与新版站点结构不兼容**：线上 Caddyfile 已重构为 `(site_routes)` 片段（`sine.yn.cn` 内仅 `import site_routes`）。若将来 `/userscript/*` 路由缺失，脚本第 20–35 行 `DOMAIN_BLOCK` 模板 + 第 76–89 行改写分支的旧配置会替换整个 `sine.yn.cn` 块（丢掉 `import site_routes`），连带破坏主页与 `/openremote/` 路由。**当前路由存在，脚本不会触发该分支**；维护时不要删掉 Caddyfile 里的 `handle_path /userscript/*`。**TODO**：改造发布脚本为幂等路由注入或禁用自动改写。
5. **上传非原子**：发布脚本直接 SFTP 覆盖目标文件，传输中断可能留下半截文件。**TODO**：先传临时文件再 `mv` 原子替换。
6. **无 git 仓库**：当前工作区不是 git 仓库（`git rev-parse` 失败），版本历史靠手工备份文件。**TODO**：初始化仓库并以 tag 对应 `@version`。
7. **离线 HTML 工具未上线且仅支持 ChatGPT 官方导出包**：`ChatGPT对话批量导出工具.html` 仅解析 ChatGPT 导出 ZIP/`conversations.json`，不支持 Gemini，也不用于在线服务；如需公开展示，可放 `/opt/openremote/userscripts/` 下访问 `/userscript/<文件名>.html`（该路由无 CSP 限制，内联脚本可运行），但请先评估与主页入口区分（TODO）。
8. **PDF 导出依赖浏览器打印**：Gemini Deep Research PDF 通过新窗口 + 打印对话框「另存为 PDF」实现，不是直接生成 PDF 文件；需允许弹窗，否则状态栏报错提示。多文件下载可能触发浏览器「允许下载多个文件」授权。
9. **浏览器兼容性**：依赖 Shadow DOM、`CompressionStream`/`DecompressionStream`、Trusted Types 兼容、`navigator.clipboard`；建议 Chromium / Firefox 桌面版 + 暴力猴；Safari/iOS 无成熟油猴管理器，不在支持范围（TODO：明确最低浏览器版本）。
10. **脚本管理器重复注入**：勿在 ChatGPT 页面同时保留篡改猴（Tampermonkey）旧版（历史残留 v1.1.0）与暴力猴版，否则会双份注入；**只保留暴力猴**中的 v2.3.2 作为唯一版本。
11. **改名注意**：脚本 `@name` 已由「ChatGPT 会话批量导出（直连已登录会话）」改为「大模型网页端对话导出」（v2.3.2）；后续若再改 `@name`/`@namespace`，脚本管理器会视为新脚本，需要手动删除旧条目并重新安装。保持 `@namespace` 与 `@version` 仅递增。
12. **域名/证书依赖**：自动更新依赖 `https://sine.yn.cn` 可达与有效证书（Let's Encrypt 证书 2027-03-24 到期，无自动续期；ICP 备案状态待复核），一旦 HTTPS 故障将影响所有用户的更新检查（服务器侧处理方案见 `服务器与域名配置文档/`）。
13. **剪贴板权限**：预览区「复制 Markdown」依赖 `navigator.clipboard`，在部分浏览器无权限/非手势场景可能失败（需 HTTPS 且由点击触发）。
14. **失效回退**：若第三方平台改版导致导出失败，可先保留已安装的旧版本；新版本发布前务必在两类平台分别实测，避免把损坏版本推到线上更新源。

---

## 附录 A：核实记录（2026-12-27 19:30–19:35 CST）

| 核实项 | 方式 | 结果 |
|---|---|---|
| 脚本元数据 | 读脚本头（第 1–20 行）+ `node --check` | `@name 大模型网页端对话导出`、`@version 2.3.2`、3 条 `@match`、`@grant none`、`@run-at document-start`；语法检查 exit 0（Node v22.23.4） |
| 本地产物哈希与体积 | `sha256sum` / `wc` | 脚本 `158ad492…c03f951`（136,750 B / 2,423 行）；HTML 工具 `6a9e71a7…edd08`（40,078 B / 773 行）；发布脚本 `0ba80a09…fc94e`（3,876 B / 104 行） |
| 线上文件一致性 | SSH 只读：`sha256sum /opt/openremote/userscripts/cbe.user.js`、`stat` | 与本地脚本逐字节一致；mtime `2026-12-27 15:19:17 +0800` |
| 线上 HTTP 响应 | ECS 本机 `curl -sI --resolve sine.yn.cn:443:127.0.0.1 https://sine.yn.cn/userscript/cbe.user.js` | `HTTP/1.1 200 OK`、`Content-Type: text/javascript; charset=utf-8`、`Content-Length: 136750`、`Cache-Control: no-cache, must-revalidate` |
| 路由与站点配置 | SSH 只读：`cat /opt/openremote/Caddyfile`、`caddy version`、`systemctl is-active openremote-caddy` | `(site_routes)` 片段内 `handle_path /userscript/*` → `root /opt/openremote/userscripts`；主页静态目录 `/opt/sine-website` 带严格 CSP（仅作用于 `handle` 兜底，不影响 `/userscript/*`）；Caddy v2.11.9，服务 active |
| 主页清单集成 | SSH 只读：`grep -n llm-export /opt/sine-website/projects.js` | 条目 `id: 'llm-export'`、`title: '大模型网页对话导出'`、`version: 'v2.3.2'`、主按钮 `安装脚本 → /userscript/cbe.user.js` |
| 路由状态码 | ECS 本机 curl | `/`=200、`/projects.js`=200、`/userscript/`=404、`/userscript/nope.txt`=404 |
| 静态实现细节 | 源码扫描 | `CompressionStream('deflate-raw')` 原生 ZIP；Trusted Types 兼容层（第 150–160 行）；closed Shadow DOM（第 1401–1404 行）；无 `eval` / `new Function` / `WebAssembly` / `Worker`；无第三方外部资源 URL（仅头部 `@namespace`、`@updateURL`、`@downloadURL` 与宿主站点接口） |
| 发布脚本行为 | 读 `tools/publish_userscript.py` + `python -m py_compile` | 语法通过；第 14–18 行硬编码目标；第 37–44 行 `get_pass()` 回退读本机 README；第 76–89 行为旧版 Caddyfile 改写分支（当前不会触发） |
| 敏感信息 | 以配置快照 `credentials` 与 `config.env` 密钥值逐项反查本文档与 `project_manifest.json` | 命中数 0（文中仅含域名、IP、路径、端口、版本等公开信息） |
| 未能复核项 | 本机到公网 443 的直连 curl 超时（网络环境限制） | 线上状态以 ECS 本机回环测试与 SSH 只读结果为准；用户侧浏览器冒烟（6.2-C）仍为发布后必做步骤 |
