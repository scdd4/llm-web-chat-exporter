# 开发迭代记录（按真实版本与时间重建）

作者：Sine · 项目短 ID：`llm-export` · 脚本名：大模型网页端对话导出

数据来源：本对话历史（49 条用户侧消息，其中 39 条真实需求；1369 次工具调用）与本地文件历史备份（501 个快照条目，其中 325 份为主脚本逐次源码快照）。

共 25 次正式版本迭代：v1.0.0（2026-12-26 05:48:25）→ v2.4.9（2026-12-28 19:50:27）。每笔提交对应一个真实发布版本及其定稿源码；逐条用户需求见 [docs/对话历史记录.md](docs/对话历史记录.md)。


| 迭代 | 版本 | 真实时间（+0800） | 源码快照 | 字节 | SHA256 前缀 |
|---|---|---|---|---|---|
| iter-01 | v1.0.0 | 2026-12-26 05:48:25 | `033ee871aa835016@v11` | 37442 | `9dffc5806d78` |
| iter-02 | v1.1.0 | 2026-12-26 13:50:20 | `033ee871aa835016@v12` | 40774 | `66e330ab5904` |
| iter-03 | v1.2.0 | 2026-12-26 13:56:09 | `033ee871aa835016@v21` | 47604 | `b6cc2b75645e` |
| iter-04 | v1.2.1 | 2026-12-26 13:57:23 | `033ee871aa835016@v25` | 48348 | `71eaaa35eb71` |
| iter-05 | v1.2.2 | 2026-12-26 14:10:02 | `033ee871aa835016@v31` | 49765 | `04165b1e9caa` |


## iter-01 · v1.0.0 — 直连已登录会话的 ChatGPT 批量导出首版

- 真实时间：2026-12-26 05:48:25 +0800
- 源码快照：`033ee871aa835016@v11` · 37442 字节 · SHA256 `9dffc5806d78db85572a191c56cf9911d0a3b72c0b2567f441b26e336e29416f`
- 触发需求：我在edge浏览器中配置好了油猴，你在里面写脚本导出，直接从已登录会话批量拉取
- hook fetch 捕获 token 与 chatgpt-account-id，`/api/auth/session` 取 accessToken
- 直连 `/backend-api/conversations`（offset/limit 100）、`/backend-api/gizmos/{id}/conversations`、`/backend-api/conversation/{id}`、`/backend-api/files/{id}/download`
- Shadow DOM 面板支持日期筛选、项目扫描、勾选、429 退避、失败报告与 sessionStorage 断点缓存
- 沿 current_node 主线重建对话，导出 Markdown / HTML / JSON / TXT 与附件 ZIP，本地 CompressionStream 打包


## iter-02 · v1.1.0 — 真实项目识别与高对比界面优化

- 真实时间：2026-12-26 13:50:20 +0800
- 源码快照：`033ee871aa835016@v12` · 40774 字节 · SHA256 `66e330ab59046dd4f486c30fd9756986add9b3fcb5563410b5099d70370578a3`
- 触发需求：看不清文字，可选项目也是错的，这是对话，优化一下各方面
- 改用 `/backend-api/gizmos/snorlax/sidebar?conversations_per_gizmo=1&owned_only=true` 获取真实项目，修复把侧栏对话标题误当项目的问题
- 新增「仅根目录对话」「当前打开的对话」「含归档」
- 界面加宽至 720px、基础字号 15px、A+ 三档字号切换与高对比配色
- 清理 U+E000 私有区引用标记与 citeturn 噪声，过滤 thoughts/隐藏消息，支持语音转写 multimodal_text


## iter-03 · v1.2.0 — 范围三档重构：按项目 / 按对话 / 全部

- 真实时间：2026-12-26 13:56:09 +0800
- 源码快照：`033ee871aa835016@v21` · 47604 字节 · SHA256 `b6cc2b75645ef717dfb5ff5b8726a193ff96dd176e29eba0277e4ef011339dba`
- 触发需求：我希望范围可以按项目，按对话
- 按项目：项目多选（含「根目录对话」虚拟项），扫描仅请求所选项目接口
- 按对话：扫描候选后默认不勾选，支持标题搜索、项目筛选、逐条勾选
- 支持粘贴 chatgpt.com/c/… 链接或「添加当前对话」直接指定单条


## iter-04 · v1.2.1 — 深色配色修复，消除黑字

- 真实时间：2026-12-26 13:57:23 +0800
- 源码快照：`033ee871aa835016@v25` · 48348 字节 · SHA256 `71eaaa35eb71750d2c23546676c45ec52ba159d9ec4ce402cabb88971cecb003`
- 触发需求：不要用黑色文字，看不清！
- 面板强制 `color-scheme:dark`，统一文本与原生控件（含 select option、日期控件、placeholder）浅色底线
- 提示与状态文字提亮，解决深色背景下黑字难以辨认


## iter-05 · v1.2.2 — 项目列表根因修复（双层嵌套与分页）

- 真实时间：2026-12-26 14:10:02 +0800
- 源码快照：`033ee871aa835016@v31` · 49765 字节 · SHA256 `04165b1e9caa081b7ee8e9dfa0534506429af334c5c544705f93f143ac218ca9`
- 触发需求：另外当前方案获取不到项目列表，排查
- 对照 pionxzh/chatgpt-exporter 的 src/api.ts，确认 sidebar 响应为双层嵌套 `items[i].gizmo.gizmo.display.name`
- 使用 `conversations_per_gizmo=0` + cursor 分页、`X-Authorization` 请求头与项目会话 `cursor=0&limit=50`
- 保留 DOM 兜底与失败原因提示
