# 开发迭代记录（按真实版本与时间重建）

作者：Sine · 项目短 ID：`llm-export` · 脚本名：大模型网页端对话导出

数据来源：本对话历史（49 条用户侧消息，其中 39 条真实需求；1369 次工具调用）与本地文件历史备份（501 个快照条目，其中 325 份为主脚本逐次源码快照）。

共 25 次正式版本迭代：v1.0.0（2026-12-26 05:48:25）→ v2.4.9（2026-12-28 19:50:27）。每笔提交对应一个真实发布版本及其定稿源码；逐条用户需求见 [docs/对话历史记录.md](docs/对话历史记录.md)。


| 迭代 | 版本 | 真实时间（+0800） | 源码快照 | 字节 | SHA256 前缀 |
|---|---|---|---|---|---|
| iter-01 | v1.0.0 | 2026-12-26 05:48:25 | `033ee871aa835016@v11` | 37442 | `9dffc5806d78` |


## iter-01 · v1.0.0 — 直连已登录会话的 ChatGPT 批量导出首版

- 真实时间：2026-12-26 05:48:25 +0800
- 源码快照：`033ee871aa835016@v11` · 37442 字节 · SHA256 `9dffc5806d78db85572a191c56cf9911d0a3b72c0b2567f441b26e336e29416f`
- 触发需求：我在edge浏览器中配置好了油猴，你在里面写脚本导出，直接从已登录会话批量拉取
- hook fetch 捕获 token 与 chatgpt-account-id，`/api/auth/session` 取 accessToken
- 直连 `/backend-api/conversations`（offset/limit 100）、`/backend-api/gizmos/{id}/conversations`、`/backend-api/conversation/{id}`、`/backend-api/files/{id}/download`
- Shadow DOM 面板支持日期筛选、项目扫描、勾选、429 退避、失败报告与 sessionStorage 断点缓存
- 沿 current_node 主线重建对话，导出 Markdown / HTML / JSON / TXT 与附件 ZIP，本地 CompressionStream 打包
