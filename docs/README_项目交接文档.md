# 《项目交接文档》—— 大模型网页端对话导出（llm-export）

> 盘点与更新：2026-12-29（对应版本 **v2.5.0**）
> 核实依据：本地源码、回归测试集、加固版发布脚本、线上 HTTPS 实时端点。
> **安全声明**：本文档已完整脱敏，不包含任何真实公网 IP、密码、私钥或生产 Token；敏感配置统一以 `.env.example` 占位说明。

---

## 1. 项目概览与主页展示信息

| 项目 | 内容 |
| --- | --- |
| 项目名称 | **大模型网页端对话导出**（脚本 `@name`；仓库名 `llm-web-chat-exporter`；源文件名 `ChatGPT会话批量导出.user.js`） |
| 项目代号（短 ID） | **`llm-export`**（与个人主页 `/projects.js` 中条目 `id` 一致） |
| 当前版本 | **v2.5.0**（脚本头 `@version 2.5.0` 与源码 `CBE_VERSION = '2.5.0'` 一致；上线发布前线上为 `v2.4.9`） |
| 开发状态 | **已可用（live）** —— MIT 开源公开分发，支持暴力猴（Violentmonkey）与篡改猴（Tampermonkey） |
| 一句话简介（≤40 字） | 批量导出 ChatGPT 与 Gemini 对话、模型生成文件与纯净 Deep Research 报告 |
| 技术标签 | `UserScript`、`ChatGPT`、`Gemini`、`MIT`、`零依赖` |
| 访问性质 | **公开展示 + 公开静态下载/自动更新**（无需鉴权；无自有后端，不接收任何用户对话数据） |

**详细功能说明（≤120 字）**

> 自动识别 ChatGPT 与 Gemini 网页端，支持「导出对话」与「导出模型生成的文件」双主模式及纯净 Deep Research 报告导出（MD/PDF）；v2.5.0 采用单层折叠与平铺筛选栏精简界面，兼容暴力猴与篡改猴，全程本地零依赖。

**核心功能与设计红线**

- **双平台与双主模式**：自动识别 `chatgpt.com` / `chat.openai.com` / `gemini.google.com`；顶部常驻「💬 导出对话」与「📁 导出模型生成的文件」双主模式。
- **纯净 Deep Research 报告**：仅输出「标题 + 报告正文 + 来源」，剔除提问、研究计划与思考过程，优先读取已打开报告页 DOM 规避占位链接，支持单篇/批量 MD（ZIP）与 PDF（合并打印）。
- **单层折叠精简界面（v2.5.0）**：全界面仅保留底部 **「导出选项 ▾」** 唯一折叠层；日期筛选、「含归档 / 仅深度研究报告」、搜索、仅未导出、排序、「全选 / 清空」全部直观平铺；顶栏居中绿色胶囊「⇩ 导出」（`Alt+Shift+E`），绿色仅用于唯一主 CTA「开始导出 / 导出模型文件」；面板右下角保留版本号与「检查更新」。
- **零依赖与合规**：`@grant none`、封闭 Shadow DOM、全量 Trusted Types 兼容（`safeHTML`/`setHTML`，无裸写 `innerHTML`/`document.write`）、原生 `CompressionStream` 本地 ZIP 打包。

---

## 2. 项目形态与交付物清单

- [x] **浏览器油猴脚本（`.user.js`）** —— 主交付物
- [x] **一键安装引导页（`install.html`）** —— 官方线上入口，也可下载离线保存
- [x] **纯静态离线解析页（`examples/ChatGPT对话批量导出工具.html`）** —— 已托管于 `/userscript/offline-export.html`，免装插件解析 ChatGPT 官方导出包
- [x] **运维发布脚本（`tools/publish_userscript.py`）** —— 管理员本机 CLI（备份 + `.tmp/mv` 原子上传 + 只读 Caddy 检查）

**仓库交付物清单（v2.5.0）**

| 角色 | 仓库路径 | 线上 URL / 服务器路径 | 说明 |
| --- | --- | --- | --- |
| 油猴主脚本 | `ChatGPT会话批量导出.user.js` | `https://sine.yn.cn/userscript/cbe.user.js`<br>`/opt/openremote/userscripts/cbe.user.js` | 单文件 ES2020，无构建步骤；LF 大小 `170,657 B`（SHA256 `3b61671a1a65...`） |
| 一键安装页 | `install.html` | `https://sine.yn.cn/userscript/install.html`<br>`/opt/openremote/userscripts/install.html` | 自动读取线上 `@version`，兼容暴力猴 / 篡改猴；LF 大小 `6,385 B` |
| 离线解析工具 | `examples/ChatGPT对话批量导出工具.html` | `https://sine.yn.cn/userscript/offline-export.html`<br>`/opt/openremote/userscripts/offline-export.html` | 纯前端单文件，解析 ChatGPT 官方导出 ZIP / `conversations.json`；`40,078 B` |
| 加固发布脚本 | `tools/publish_userscript.py` | 仅本机运行 | 全量 `.env`/环境变量、远端时间戳备份、`.tmp + mv` 原子替换、只读 Caddy 检查、`--check` 门禁 |
| 交接文档与清单 | `handoff/` & `docs/` | 仓库公开脱敏版 | `README_项目交接文档.md`、`project_manifest.json`、`.env.example` |
| 回归测试集 | `tests/cbe2_v*.js`、`tests/cbe2_make_harness.py` | 仅本机运行 | 5 组零依赖 Node 回归测试 + 本地模拟预览生成器 |

**油猴脚本关键元数据（不可随意修改 `@name` / `@namespace`）**

```text
@name         大模型网页端对话导出
@namespace    https://workbuddy.local/chatgpt-export
@version      2.5.0
@match        https://chatgpt.com/*
@match        https://chat.openai.com/*
@match        https://gemini.google.com/*
@updateURL    https://sine.yn.cn/userscript/cbe.user.js
@downloadURL  https://sine.yn.cn/userscript/cbe.user.js
@grant        none
@run-at       document-start
```

---

## 3. 架构、端口与子路径适配

- **子路径与托管**：挂载于 `https://sine.yn.cn/userscript/`，由既有 `openremote-caddy.service`（443 端口）的 `(site_routes)` 片段托管：
  ```caddyfile
  handle_path /userscript/* {
      root * /opt/openremote/userscripts
      file_server
      header Cache-Control "no-cache, must-revalidate"
      header Access-Control-Allow-Origin "*"
  }
  ```
- **端口与服务隔离**：**不新增任何监听端口、不新增 systemd 服务、不修改安全组**；严禁触碰既有端口（`80 / 443 / 2019 / 3478 / 8080 / 49160–49259`）或整份覆写 `/opt/openremote/Caddyfile`。
- **响应头与安全边界**：`/userscript/*` 必须公开免鉴权、返回 `Cache-Control: no-cache, must-revalidate` 与 `Access-Control-Allow-Origin: *`，不可套用主页严格 CSP（否则 `/userscript/install.html` 与 `/userscript/offline-export.html` 的内联脚本将被阻断）。

---

## 4. 验证、发布与回滚指南

### 4.1 发布前本地门禁（必跑）

```bash
node --check "ChatGPT会话批量导出.user.js"
for t in tests/cbe2_v*.js; do node "$t" || exit 1; done
python -m py_compile tools/publish_userscript.py tests/cbe2_make_harness.py
python tools/publish_userscript.py --check
```

### 4.2 安全发布流程（备份 + 原子替换）

```bash
cp docs/.env.example .env   # 填入 ECS_HOST / ECS_USER / ECS_PASS(或 ECS_SSH_KEY) / UPDATE_URL 等（禁止提交 git）
python tools/publish_userscript.py
```

脚本执行顺序：
1. 校验 `@version == CBE_VERSION`、`@updateURL == @downloadURL == UPDATE_URL`，规范化 LF 行尾；
2. 对远端已有 `cbe.user.js` / `install.html` 做带时间戳备份至独立备份目录 `ECS_BACKUP_DIR`（默认 `/opt/openremote/userscripts-backups`，不暴露在公网静态目录下）；
3. 先上传 `.tmp` 临时文件并校验字节数，再 `chmod 0644 && mv -f` 原子替换；
4. 若提供 `ECS_CADDYFILE`，仅做只读路由检查（绝不修改 Caddyfile）；
5. 自动校验线上 HTTP 200、`no-cache`、`CORS: *` 与 LF 归一化 SHA256 一致性。

### 4.3 上线验收与回滚

- **只读验收**：检查 `/userscript/cbe.user.js`、`/userscript/install.html`、`/userscript/offline-export.html` 均返回 `200` 且 LF-SHA256 与本地一致，`/userscript/` 返回 `404`。
- **回滚方案**：从 `/opt/openremote/userscripts-backups/cbe.user.js.bak.<时间戳>` 原子恢复；注意油猴管理器通常不自动降级，若需强制客户端回退，可将旧版源码递增版本号重新发布。
- **个人主页联动**：发版后同步通知网站管家更新 `/opt/sine-website/projects.js` 中 `llm-export` 的版本号与摘要（本仓库不直接修改主页目录）。

---

## 5. 待办与风险提醒

1. **发布凭据管理**：发布时通过未入库的 `.env` 或临时环境变量提供 `ECS_PASS` / `ECS_SSH_KEY`（推荐迁移为专用 SSH 密钥认证）。
2. **第三方平台改版风险**：脚本依赖 ChatGPT `/backend-api/*` 与 Gemini `batchexecute` / DOM，平台改版后需结合回归测试与真机浏览器冒烟及时适配。
3. **域名证书有效期**：`sine.yn.cn` Let's Encrypt 证书到期前需按服务器运维手册续期，以免中断自动更新。
4. **双管理器防重**：提醒用户仅在暴力猴或篡改猴中启用其一，避免页面双份注入。
