# 变更记录（CHANGELOG）

作者：Sine · 项目短 ID：`llm-export` · 脚本名：大模型网页端对话导出

## v2.4.9 — 双管理器兼容与一键安装页
- 明确同时兼容暴力猴（Violentmonkey）与篡改猴（Tampermonkey）：`@grant none` 无私有 API，文档与脚本头同步更新。
- 新增可下载零依赖单文件 `install.html`（线上 `https://sine.yn.cn/userscript/install.html`）：一键安装按钮由管理器拦截，另提供 `.user.js` 文件下载与版本自动读取。
- 补充公开安装、自动更新与自建更新源说明，新增 MIT `LICENSE`。

## v2.4.8 — 界面精简优化
- 渐进披露：日期/归档/仅DR 收进「筛选 ▾」，项目筛选/排序/清空/反选收进「更多 ▾」，格式/附件/打包/并发收进「导出选项 ▾」，位置/字号收进顶栏「⋮」设置菜单。
- 移除首次引导横幅；「暂停/取消」仅在导出运行时显示；摘要文案精简。
- 唯一主 CTA：绿色仅保留「开始导出」；主模式选中态与「扫描会话」统一蓝色系，顶栏「⚡ 当前对话」降为次要样式。
- 面板宽度 620px / 高度 660px，统一 8px 间距节奏；右下角保留 `v2.4.8` 与「检查更新」。
- 新增专项 UI 精简测试，6 组回归全部通过。

## v2.4.7 — 恢复面板右下角版本与检查更新
- 在面板底部状态行右侧恢复版本号与「检查更新」按钮；入口按钮 tooltip 不带版本号。

## v2.4.6 — 移除左下角版本与检查更新按键
- 删除 `#footBadge` / `#checkUpdate` 常驻元素，保留内部更新比对能力，由暴力猴负责自动更新。

## v2.4.5 — Deep Research 纯净报告导出
- 修复 MD/PDF 混入用户提问、研究计划与重复大标题的问题；仅输出「标题 + 报告正文 + 来源」。
- 识别 `deep_research_confirmation_content/*` 占位链接，不再导出假报告；优先读取已打开报告页 DOM。
- 跨标签页报告正文缓存与协同；批量报告 `_dr-report.json` 记录未解析条目。

## v2.4.4 — 顶部双主模式
- 新增「💬 导出对话」与「📁 导出模型生成的文件」两个主模式，配置、摘要与 ZIP 命名按模式切换。
- 文件模式只打包生成文件与可选附件，附 `文件清单.md` 与 `_export-report.json`。

## v2.4.3 — 版本与检查更新移入面板右下角
- 移除屏幕左下角 `#cornerBadge`，改为面板底部状态行右端 `v2.4.3` +「检查更新」。

## v2.4.2 — 作者署名改为 Sine
- `@author Sine`。

## v2.4.1 — 入口按钮精简与左下角角标
- FAB 文案回到「⇩ 导出」；新增低存在感的左下角版本与检查更新角标。

## v2.4.0 — 模型输出文件导出
- 支持图片、PPT/PDF/文档、音视频、Deep Research 文档与上传附件打包；修复 PPT 链接引用与 `sandbox:/mnt/data/` 相对路径引用。
- Gemini 媒体字段 1/7/59/86 解析；主页卡片与线上脚本同步发布。

## v2.3.2 — 统一显示名与交接文档
- `@name` 统一为「大模型网页端对话导出」，新增 `CBE_VERSION` 与版本徽章。
- 生成 6 章节项目交接文档、`project_manifest.json`（`id=llm-export`）与 `.env.example`，完成线上哈希与敏感信息自检。

## v2.3.1 — Gemini HTTP 400 与 DR 识别修复
- 改为回放页面自身 `batchexecute` 模板并补齐 `bl` / `f.sid` / `x-goog-ext-*`；JSPB 稀疏字段 `gField` 解析与宽容 turn 定位；缓存键升级 `cbe2:gv4`。

## v2.2.1 — Trusted Types 兼容
- 定位 Gemini 侧边入口不弹出的根因为 Trusted Types 阻断；13 处 `innerHTML` / `document.write` 全部改为 `safeHTML` / `setHTML`。

## v2.2.0 — 优选入口与挂载加固
- 入口改为顶栏居中胶囊，避开侧栏、头像与底部输入区；`document-start` 阶段挂载加固与站点容器替换恢复。

## v2.1.0 — 公网自动更新与暴力猴单扩展
- 新增 `@updateURL` / `@downloadURL` 指向 `https://sine.yn.cn/userscript/cbe.user.js`；配置 Caddy `/userscript/*` 静态路由与 CORS；明确只用暴力猴。

## v2.0.0 — 双平台与批量导出基础版
- 自动识别 ChatGPT / Gemini，直连已登录会话，按项目/对话批量导出 Markdown / HTML / JSON / TXT，本地 ZIP 打包、并发与失败重试。
