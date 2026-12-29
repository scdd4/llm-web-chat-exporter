# 隐私政策 / Privacy Policy

**生效日期 / Effective Date**: 2026-12-30  
**扩展名称 / Extension Name**: 大模型网页端对话导出 / LLM Web Chat Exporter  
**开源仓库 / Source Repository**: <https://github.com/scdd4/llm-web-chat-exporter>  
**维护者 / Maintainer**: Sine

---

## 中文说明

### 1. 数据收集声明
本扩展（**大模型网页端对话导出**）**不收集、不存储、不传输、不出售**任何用户个人数据、对话内容、账号凭据或浏览历史至开发者服务器或任何第三方服务器。

本扩展不包含任何分析统计脚本、广告代码、遥测上报或远程可执行代码。

### 2. 本地数据处理方式
本扩展的全部功能均在您的浏览器本地执行：
- 当您在 `chatgpt.com`、`chat.openai.com` 或 `gemini.google.com` 主动点击「导出」时，扩展会使用您当前网页已登录的会话状态，仅向对应平台官方接口读取您所勾选的对话正文、模型生成文件或 Deep Research 报告。
- 所获取的数据仅在浏览器本地内存中转换为 Markdown / HTML / JSON / TXT / PDF / ZIP 文件，随后通过浏览器原生下载机制保存到您的本地设备。
- 扩展在页面本地 `localStorage` 中仅保存您的导出偏好与已导出对话 ID 索引（用于「仅未导出」增量筛选），不离开您的浏览器设备。

### 3. 权限使用说明
本扩展遵循最小权限原则，仅申请以下权限：
- **`downloads`**：用于将本地打包生成的导出文件（ZIP / MD / HTML / JSON / TXT）保存到用户本地下载目录，确保大文件与批量导出稳定触发下载。
- **`activeTab`**：当用户点击工具栏扩展图标时，用于检测当前标签页是否为 ChatGPT 或 Gemini，以便一键展开/收起导出面板。
- **`host_permissions`**：仅限定于 `chatgpt.com`、`chat.openai.com`、`gemini.google.com`、`*.oaiusercontent.com` 与 `*.googleusercontent.com`，用于注入导出面板以及下载用户所选对话中的官方附件与模型生成文件，不访问任何其他网站。

### 4. 免责声明与联系方式
本扩展为独立开源工具（MIT 协议），与 OpenAI 或 Google 无任何官方隶属、赞助或授权关系。  
如对本隐私政策有疑问，请通过 GitHub Issues 联系维护者：<https://github.com/scdd4/llm-web-chat-exporter/issues>。

---

## English Version

### 1. Data Collection Statement
**LLM Web Chat Exporter** does **not** collect, store, transmit, sell, or share any personal data, conversation content, account credentials, or browsing history with the developer or any third-party servers.

This extension contains no analytics, no tracking, no advertising, and no remotely hosted executable code.

### 2. Local-Only Processing
All operations run 100% locally inside your browser:
- Only when you explicitly trigger an export on `chatgpt.com`, `chat.openai.com`, or `gemini.google.com`, the extension uses your existing authenticated browser session to fetch the conversations, model-generated files, or Deep Research reports you selected from the official platform endpoints.
- Exported data is converted locally in memory to Markdown / HTML / JSON / TXT / PDF / ZIP and saved directly to your device via the browser's download API.
- User preferences and a local index of exported conversation IDs (for incremental "only unexported" filtering) remain solely inside your browser's local storage.

### 3. Permissions Justification
This extension requests only the minimum permissions necessary for its single purpose:
- **`downloads`**: Saves locally generated export packages (ZIP / MD / HTML / JSON / TXT) reliably to the user's download folder.
- **`activeTab`**: Detects whether the active tab is ChatGPT or Gemini when the user clicks the toolbar icon, to toggle the in-page export panel.
- **`host_permissions`**: Strictly scoped to `chatgpt.com`, `chat.openai.com`, `gemini.google.com`, `*.oaiusercontent.com`, and `*.googleusercontent.com` to mount the export UI and download user-selected official attachments/generated files. No other websites are accessed.

### 4. Affiliation Disclaimer & Contact
This is an independent open-source project licensed under MIT and is not affiliated with, endorsed by, or sponsored by OpenAI or Google.  
For privacy inquiries, please open an issue at <https://github.com/scdd4/llm-web-chat-exporter/issues>.
