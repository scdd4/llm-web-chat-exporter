# 大模型网页端对话导出（LLM Web Chat Exporter）

面向 **ChatGPT** 与 **Gemini** 网页端的开源导出工具（同时提供 **Chrome / Edge Manifest V3 浏览器扩展** 与 **油猴用户脚本** 双形态，共享单一核心源码）：直连浏览器已登录会话，批量导出对话正文、模型生成文件与纯净 Deep Research 报告。全程在浏览器本地处理，零第三方依赖、不上传用户数据。

- 当前版本：**v3.2.1**
- 作者：**Sine**
- 许可：**MIT**（见 [LICENSE](LICENSE)，任何人可自由安装、使用、分发与部署）
- 支持形态：**Chrome / Edge 原生扩展（Manifest V3）**、**暴力猴（Violentmonkey）**、**篡改猴（Tampermonkey）**
- 脚本标识：`@name 大模型网页端对话导出`；项目短 ID：`llm-export`
- 隐私政策：[docs/privacy-policy.md](docs/privacy-policy.md)（100% 本地处理，零数据上传）
- 商店上架资料：[store-listing/SUBMISSION_GUIDE.md](store-listing/SUBMISSION_GUIDE.md)（Edge Add-ons / Chrome Web Store 提审包与 1280×800 截图）
- 官方一键安装页（油猴版）：`https://sine.yn.cn/userscript/install.html`（可下载单文件 [install.html](install.html)）
- 官方自动更新地址（油猴版）：`https://sine.yn.cn/userscript/cbe.user.js`（公开只读，由作者域名服务器统一提供）

## 快速安装（两种形态任选其一）

### 方式一：Chrome / Edge 浏览器扩展（Manifest V3，免装油猴）

1. 运行 `python tools/build_extension.py`（或直接使用仓库内已同步的 `extension/` 目录与 `dist/llm-web-chat-exporter-mv3-v3.2.1.zip`）。
2. 在 Edge 打开 `edge://extensions`（或在 Chrome 打开 `chrome://extensions`），开启右上角「开发人员模式」。
3. 点击「加载解压缩的扩展」，选择本仓库的 `extension/` 文件夹即可立即使用。
4. 扩展模式下内置原生 `chrome.downloads` 稳定下载通道与跨源受控抓取（解决预签名附件 CORS 问题），并附工具栏一键弹窗。
5. 如需向 **Microsoft Edge Add-ons** 或 **Chrome Web Store** 提审上架，请直接按 [store-listing/SUBMISSION_GUIDE.md](store-listing/SUBMISSION_GUIDE.md) 操作。

### 方式二：油猴用户脚本（暴力猴 / 篡改猴）

1. 在 Edge / Chrome 安装 **暴力猴** 或 **篡改猴**（任选其一，不要同时启用两个管理器运行本脚本）。
2. 打开 **[一键安装页](https://sine.yn.cn/userscript/install.html)**，点击「一键安装脚本」；或下载本仓库的 `ChatGPT会话批量导出.user.js` 拖入管理器导入；或直接打开 **[https://sine.yn.cn/userscript/cbe.user.js](https://sine.yn.cn/userscript/cbe.user.js)** 由管理器拦截安装。
3. 打开 `chatgpt.com` 或 `gemini.google.com` 并登录，页面顶栏中央会出现绿色「⇩ 导出」按钮（快捷键 `Alt+Shift+E`）；点击打开面板。
4. 面板右下角显示当前版本与「检查更新」按钮；管理器按 `@updateURL` 自动检查并确认安装新版本（篡改猴在「设定 → 一般 → 自动更新」中保持开启）。

> 脚本使用 `@grant none`，无管理器私有 API，两份管理器行为一致。若曾安装旧名称条目（如「ChatGPT 会话批量导出」），升级后如出现两个同名条目，请删除旧条目。

## 功能概览

- **双平台自动识别**：ChatGPT（`/backend-api/*`）与 Gemini（`batchexecute` 模板回放 + JSPB 稀疏字段解析）。
- **顶部双主模式**：
  - `导出对话`：专注导出对话正文（Markdown / HTML / JSON / TXT），界面清爽无报告区干扰；可附带附件、模型输出文件、YAML 头与目录索引 `index.md`。
  - `导出模型生成的文件`：v3.2.0 新增真实**文件清单与来源对话视图**——扫描后逐条列出可导出的模型图片、代码解释器沙箱文件（支持 `/interpreter/download` 直下）、Canvas 画布文档、上传附件与 **ChatGPT / Gemini Deep Research 报告**，每行清晰标注文件名、类型标签与**来源对话**，支持按类型/关键词筛选、单文件下载/预览/MD/PDF 及按勾选打包 ZIP（附结构化来源对话映射表 `文件清单.md` 与 `_export-report.json`）。
- **范围与筛选**：ChatGPT 支持按项目（真实 gizmo 列表）/ 按对话 / 全部；Gemini 支持全部对话 / 仅当前对话；支持日期、含归档、仅深度研究报告、按标题筛选、仅未导出（增量）。
- **纯净 Deep Research 报告**：精准区分专用报告面板（`deep-research-immersive-panel` / `immersive-panel` / `deep-research-block`）与普通聊天流，优先定位真实报告正文与来源，绝不误导出对话最新追问回复；支持嵌套表格/标题无损提取、单对话多报告切换、MD / PDF / 批量 MD（ZIP）/ 批量 PDF（合并打印）。
- **速度与可靠性**：并发 1–8 可调、429 自动退避重试、暂停/取消、失败清单与仅重试失败项；ZIP 使用原生 `CompressionStream` 本地打包。
- **其他**：当前对话一键导出、内容预览、设置记忆、质量自检、面板位置与字号切换。

## 界面设计

v3.0.0 全新重构为「双栏宽阔工作区 + 浮层选项」设计，彻底消除列表挤压与元素遮挡：
- **四区清晰结构**：顶栏融合标题与「导出对话 / 模型文件」双主模式切换；操作栏单排整合范围、搜索、仅未导出与扫描；中部宽阔双栏工作区（ChatGPT「按项目」下左侧独立项目栏 + 右侧大视野对话列表，可同时浏览 10+ 条对话，窄屏自动响应式堆叠）；底栏合并选项、摘要与主 CTA。
- **浮层单层折叠**：唯一折叠层「导出选项 ▾」向上浮出在底栏之上，收纳格式/附件/打包/并发以及低频的日期/归档筛选，**展开绝不挤压对话列表**，点空白或按 `Esc` 自动收起。
- **防遮挡入口与精准层次**：ChatGPT 顶栏入口自动避让居中项目面包屑停靠右上空区，Gemini 停靠顶栏居中；绿色仅保留给入口与唯一主 CTA；面板右下角保留版本号与「检查更新」。

## 目录结构

| 路径 | 说明 |
| --- | --- |
| `ChatGPT会话批量导出.user.js` | 单一核心源码 / 油猴主脚本（可直接安装） |
| `extension/` | Chrome / Edge Manifest V3 浏览器扩展源码与双语资源（可直接加载解压缩） |
| `tools/build_extension.py` | 一键构建 MV3 扩展包、生成原创图标与打包 `dist/*.zip` 提审包 |
| `store-listing/` | Edge / Chrome 商店提审指南、300×300 Logo 与 4 张 1280×800 宣传截图 |
| `docs/privacy-policy.md` | 中英双语公开隐私政策（商店提审必填 URL） |
| `install.html` | 可下载的一键安装页（暴力猴 / 篡改猴通用，零依赖） |
| `handoff/README_项目交接文档.md` | 项目交接与技术核实文档（唯一真源） |
| `handoff/project_manifest.json` | 结构化项目清单（唯一真源） |
| `handoff/.env.example` | 发布环境变量模板（无真实凭据） |
| `CHANGELOG.md` | 按真实版本、时间与源码快照重建的 33 次迭代记录 |
| `docs/对话历史记录.md` | 按真实时间整理的历史需求与版本对照 |
| `tools/publish_userscript.py` | 将脚本发布到自有服务器的示例脚本（全量环境变量配置） |
| `examples/Caddyfile.userscript.example` | Caddy 静态路由与 CORS 示例 |
| `examples/ChatGPT对话批量导出工具.html` | 早期离线原型（历史留存） |
| `tests/` | 9 组 Node 回归与 MV3 专项测试 + 本地预览生成器 |

## 本地验证

```bash
python tools/build_extension.py
node --check ChatGPT会话批量导出.user.js
node tests/cbe2_v320_files_dr_test.js
node tests/cbe2_ext_mv3_test.js
node tests/cbe2_v301_download_fix_test.js
node tests/cbe2_v251_dr_targeting_test.js
node tests/cbe2_v248_ui_polish_test.js
node tests/cbe2_v241_ui_test.js
node tests/cbe2_v245_dr_test.js
node tests/cbe2_v244_mode_test.js
node tests/cbe2_v240_test.js
python tests/cbe2_make_harness.py
```

测试使用零外部依赖的 DOM/fetch 模拟环境，覆盖界面精简与折叠交互、版本与检查更新、纯净 DR 报告、双主模式与 ChatGPT/Gemini 输出文件解析。

## 公开部署与自动更新

本仓库**公开授权，任何人都可以安装、分发、Fork 与部署这个脚本**。

- **官方更新源**：脚本头部默认 `@updateURL` / `@downloadURL` 指向 `https://sine.yn.cn/userscript/cbe.user.js`，由作者的域名服务器以静态文件方式提供（`Cache-Control: no-cache, must-revalidate`、`Access-Control-Allow-Origin: *`）。任何安装者都无需配置即可自动获取后续版本；该端点只返回公开脚本源码，不含用户数据，也不需要登录或密钥。
- **可下载自动安装页**：`install.html` 为独立零依赖单文件，部署在 `https://sine.yn.cn/userscript/install.html`。点击「一键安装脚本」由暴力猴 / 篡改猴拦截并弹出安装确认；点击「下载 .user.js 文件」可保存脚本离线导入。页面自动读取线上 `@version` 并显示当前版本。
- **自己托管更新源**：Fork 后如需完全独立维护版本，把脚本头部的 `@updateURL` 与 `@downloadURL` 改成自己的地址即可；未改动则仍从官方地址接收更新。
- **发布方法**：`examples/Caddyfile.userscript.example` 展示 `/userscript/*` 静态路由与 CORS 配置；`tools/publish_userscript.py` 读取环境变量上传并校验线上版本：

```bash
cp handoff/.env.example .env   # 填写 ECS_HOST / ECS_USER / ECS_PASS（或 ECS_SSH_KEY）/ UPDATE_URL 等
python tools/publish_userscript.py --check   # 本地只读校验版本号与元数据一致性
python tools/publish_userscript.py           # 远端备份 + .tmp/mv 原子发布 + 线上哈希验收
```

> 发布脚本会自动读取仓库根目录 `.env`（也可直接 export 同名环境变量，环境变量优先）；发布前自动对远端既有文件做带时间戳备份（存于独立备份目录 `ECS_BACKUP_DIR`，避免暴露在静态站点下），采用 `.tmp + mv` 原子替换；仅在设置 `ECS_CADDYFILE` 时做只读路由检查，绝不自动改写 Caddyfile。

**隐私与安全边界**：自动更新仅拉取脚本源码；导出全程在用户浏览器本地完成，脚本直接使用页面已登录会话访问 ChatGPT / Gemini 同源接口，不经过任何第三方中转或上传对话内容。请不要把 `.env`、私钥、服务器密码或 Token 提交到仓库。

## 版本历史与开发记录

- [CHANGELOG.md](CHANGELOG.md)：按真实迭代时间、版本号与源码哈希重建的 33 次发布记录（v1.0.0 → v3.2.1），每次提交对应一个真实发布版本及其定稿源码。
- [docs/对话历史记录.md](docs/对话历史记录.md)：全部历史真实需求与指令的时间线及版本对照。

数据来源：本对话历史（49 条用户侧消息、1369 次工具调用）与本地文件历史备份（501 个快照条目，其中 325 份为主脚本逐次源码快照）。
