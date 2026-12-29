# Chrome Web Store & Microsoft Edge Add-ons 上架提审指南（v3.1.0）

本目录包含可直接提交到 **Microsoft Edge Add-ons**（免费）与 **Chrome Web Store**（开发者注册费一次性 \$5）的完整合规文案、权限说明、隐私问卷答案与 1280×800 宣传截图。

---

## 一、提审前构建与本地加载自检

### 1. 生成提审 ZIP 包
```powershell
python tools/build_extension.py
```
生成产物位于：`dist/llm-web-chat-exporter-mv3-v3.1.0.zip`（Manifest V3，含原创 16/32/48/128 PNG 图标、中英双语 `_locales`、零远程可执行代码）。

### 2. 在 Edge / Chrome 本地实机加载验证
1. 打开 `edge://extensions`（或 `chrome://extensions`）。
2. 开启右上角「**开发人员模式**」。
3. 点击「**加载解压缩的扩展**」，选择仓库内的 `extension/` 文件夹。
4. 若之前安装过油猴版（Violentmonkey / Tampermonkey）本脚本，请**暂时关闭油猴版**以避免重复注入。
5. 访问 `https://chatgpt.com` 或 `https://gemini.google.com`，点击顶栏 `⇩ 导出` 或浏览器工具栏扩展图标验证导出与下载。

---

## 二、商店基础信息（可直接复制粘贴）

### 基本参数
- **安装包文件**：`dist/llm-web-chat-exporter-mv3-v3.1.0.zip`
- **版本号**：`3.1.0`
- **主分类（Category）**：`Productivity`（效率工具 / 生产力）
- **默认语言**：简体中文（`zh_CN`），附带英文（`en`）
- **官网 / 支持网址**：`https://github.com/scdd4/llm-web-chat-exporter`
- **隐私政策 URL（必填）**：`https://github.com/scdd4/llm-web-chat-exporter/blob/main/docs/privacy-policy.md`
- **1280×800 宣传截图**：
  1. `store-listing/screenshots/01_chatgpt_workspace.png` — ChatGPT 双栏工作区（按项目筛选与批量导出）
  2. `store-listing/screenshots/02_chatgpt_options.png` — 浮层式「导出选项 ▾」多格式与并发配置
  3. `store-listing/screenshots/03_gemini_deep_research.png` — Gemini 模型文件与纯净 Deep Research 报告导出
  4. `store-listing/screenshots/04_extension_popup.png` — 原生 MV3 工具栏弹窗与核心特性总览

### 中文商店文案（zh_CN）
- **名称**：`大模型网页端对话导出`
- **简短说明（83 字，≤132 限制）**：
  > 本地批量导出 ChatGPT 与 Gemini 对话正文、模型生成文件与纯净 Deep Research 报告（MD/HTML/JSON/TXT/PDF/ZIP），零服务器上传。
- **详细说明**：
  ```text
  「大模型网页端对话导出」是一款 100% 本地运行的开源浏览器扩展，帮助你把 ChatGPT 与 Gemini 网页端的对话、项目记录、模型生成文件以及 Deep Research 深度研究报告一键备份到本地。

  【核心功能】
  1. 双平台自动识别：打开 ChatGPT（chatgpt.com / chat.openai.com）或 Gemini（gemini.google.com）自动提供顶栏「导出」按钮与工具栏快捷入口（快捷键 Alt+Shift+E）。
  2. 双主模式清晰分工：
     - 「导出对话」：支持按项目、按对话、全部对话扫描与关键词/日期/仅未导出增量筛选；双栏宽阔工作区，长列表清晰不拥挤。
     - 「导出模型生成的文件」：一键批量提取对话中代码解释器生成的文档、图片、压缩包等真实文件，并集成 Gemini Deep Research 纯净报告提取（自动过滤思考过程并保留引用来源）。
  3. 丰富本地导出格式：支持 Markdown（含公式/代码块/表格还原）、独立 HTML、原始 JSON、纯文本 TXT、打印版 PDF 与纯前端 ZIP 打包。
  4. 稳定下载体验：内置 MV3 原生 downloads 通道与跨源受控下载能力，支持一键「保存 ZIP」重下，告别下载静默失败。

  【隐私与开源】
  - 100% 本地浏览器内处理，不设任何后台服务器，不收集或上传任何对话内容与账号信息。
  - 代码完全开源（MIT 协议）：https://github.com/scdd4/llm-web-chat-exporter

  【免责声明】
  本扩展为独立开源工具，与 OpenAI 或 Google 无任何官方隶属、赞助或授权关系。
  ```

### English Store Listing (en)
- **Name**: `LLM Web Chat Exporter`
- **Summary (125 chars, ≤132 limit)**:
  > Locally batch-export ChatGPT & Gemini chats, generated files, and Deep Research reports to MD/HTML/JSON/PDF/ZIP. Zero upload.
- **Detailed Description**:
  ```text
  LLM Web Chat Exporter is a 100% local, open-source browser extension for backing up ChatGPT and Gemini conversations, project folders, model-generated files, and clean Deep Research reports directly to your computer.

  Key Features:
  - Dual-Platform Support: Automatically activates on ChatGPT (chatgpt.com / chat.openai.com) and Gemini (gemini.google.com) via a non-intrusive top-bar button, toolbar popup, or shortcut (Alt+Shift+E).
  - Two Dedicated Modes:
    * Export Conversations: Filter by Project, Selected Chats, All Chats, date range, keywords, or incremental "unexported only" mode in a spacious two-column workspace.
    * Export Model Files: Batch-download model-generated files (code outputs, documents, charts) and extract clean Gemini Deep Research reports with citations.
  - Multiple Local Formats: Export to Markdown, standalone HTML, raw JSON, plain text (TXT), printable PDF, or bundled ZIP archives generated completely client-side.
  - Reliable Downloads: Uses the native MV3 downloads API and scoped cross-origin fetching for official attachment CDNs.

  Privacy & Open Source:
  - Runs 100% locally in your browser. Zero telemetry, zero analytics, zero remote servers.
  - Open source (MIT License): https://github.com/scdd4/llm-web-chat-exporter

  Disclaimer:
  This is an independent open-source project and is not affiliated with, endorsed by, or sponsored by OpenAI or Google.
  ```

---

## 三、Chrome Web Store「隐私做法 / Privacy Practices」标准填写项

### 1. 单一用途说明（Single Purpose Description）
> Export user-selected ChatGPT and Gemini conversations, model-generated files, and Deep Research reports locally to Markdown, HTML, JSON, TXT, PDF, or ZIP files inside the browser.

### 2. 权限理由（Permission Justifications）
- **`downloads`**：
  > Required to reliably save locally generated ZIP/Markdown/HTML/JSON/TXT export packages to the user's download folder after batch processing completes.
- **`activeTab`**：
  > Required when the user clicks the extension toolbar icon to check whether the active tab is ChatGPT or Gemini and send a toggle command to open or close the in-page export panel.
- **`host_permissions`** (`chatgpt.com`, `chat.openai.com`, `gemini.google.com`, `*.oaiusercontent.com`, `*.googleusercontent.com`)：
  > Strictly scoped to ChatGPT and Gemini web apps to mount the export UI, and to their official attachment/file CDNs (`oaiusercontent.com`, `googleusercontent.com`) so the extension's background service worker can fetch user-selected files and attachments for local ZIP packaging without CORS failures.
- **远程代码使用（Are you using remote code?）**：
  > 选择 **No, I am not using remote code**（所有代码 100% 打包在扩展包内，无任何外部脚本加载、`eval` 或 `new Function`）。

### 3. 数据使用认证（Data Usage Certifications）
- 所有数据收集项（个人身份信息、健康、财务、认证信息、通信内容、位置、浏览历史、网站内容等）：**全部不勾选**（本扩展不向开发者或第三方收集/传输任何用户数据）。
- 勾选官方 3 项合规声明（不出售数据、不用于与核心功能无关的用途、不用于信用评分/放贷）。

---

## 四、提审步骤速查

### A. Microsoft Edge Add-ons（推荐先提，完全免费，审核通常 1–3 个工作日）
1. 登录 [Microsoft Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/overview)（可用个人微软账号免费注册 Edge 扩展开发者）。
2. 点击 **Create new extension** → 上传 `dist/llm-web-chat-exporter-mv3-v3.1.0.zip`。
3. 在 **Store listings** 中分别添加 `zh-CN` 与 `en-US` 文案、上传 `store-listing/screenshots/*.png`（1280×800）和 `store-listing/logo_300x300.png`（300×300 商店 Logo）。
4. 填写 Privacy Policy URL：`https://github.com/scdd4/llm-web-chat-exporter/blob/main/docs/privacy-policy.md`。
5. 在 **Notes for certification** 备注：
   > This extension works only on chatgpt.com, chat.openai.com, and gemini.google.com while signed in. All export operations run locally in the browser with zero external server communication. Click the toolbar icon or the top-right "导出" button on ChatGPT/Gemini to open the export panel.
6. 提交审核（Publish）。

### B. Chrome Web Store（一次性 \$5 注册费，审核通常 1–5 个工作日）
1. 登录 [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)。
2. 点击 **New Item** → 上传 `dist/llm-web-chat-exporter-mv3-v3.1.0.zip`。
3. 依次填写 **Store listing**、**Privacy**（按第三节逐项填入）与 **Distribution**（Public）。
4. 提交审核（Submit for review）。
