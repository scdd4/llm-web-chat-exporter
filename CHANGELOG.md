# 开发迭代记录（按真实版本与时间重建）

作者：Sine · 项目短 ID：`llm-export` · 脚本名：大模型网页端对话导出

数据来源：本对话历史（49 条用户侧消息，其中 39 条真实需求；1369 次工具调用）与本地文件历史备份（501 个快照条目，其中 325 份为主脚本逐次源码快照）。

共 33 次正式版本迭代：v1.0.0（2026-12-26 05:48:25）→ v3.2.1（2026-12-31 09:50:00）。每笔提交对应一个真实发布版本及其定稿源码；逐条用户需求见 [docs/对话历史记录.md](docs/对话历史记录.md)。


| 迭代 | 版本 | 真实时间（+0800） | 源码快照 | 字节 | SHA256 前缀 |
|---|---|---|---|---|---|
| iter-01 | v1.0.0 | 2026-12-26 05:48:25 | `033ee871aa835016@v11` | 37442 | `9dffc5806d78` |
| iter-02 | v1.1.0 | 2026-12-26 13:50:20 | `033ee871aa835016@v12` | 40774 | `66e330ab5904` |
| iter-03 | v1.2.0 | 2026-12-26 13:56:09 | `033ee871aa835016@v21` | 47604 | `b6cc2b75645e` |
| iter-04 | v1.2.1 | 2026-12-26 13:57:23 | `033ee871aa835016@v25` | 48348 | `71eaaa35eb71` |
| iter-05 | v1.2.2 | 2026-12-26 14:10:02 | `033ee871aa835016@v31` | 49765 | `04165b1e9caa` |
| iter-06 | v1.3.0 | 2026-12-26 16:50:01 | `033ee871aa835016@v42` | 53637 | `cdf4d7931681` |
| iter-07 | v1.4.0 | 2026-12-26 20:51:52 | `033ee871aa835016@v59` | 64333 | `7ccabfced813` |
| iter-08 | v1.4.1 | 2026-12-27 02:21:45 | `033ee871aa835016@v65` | 66428 | `798201158212` |
| iter-09 | v2.0.0 | 2026-12-27 02:50:26 | `033ee871aa835016@v108` | 102493 | `04ae1d131faf` |
| iter-10 | v2.1.0 | 2026-12-27 04:25:01 | `033ee871aa835016@v140` | 113828 | `f0ae634e1604` |
| iter-11 | v2.2.0 | 2026-12-27 04:36:02 | `033ee871aa835016@v150` | 118255 | `1c35ef033d41` |
| iter-12 | v2.2.1 | 2026-12-27 04:42:27 | `033ee871aa835016@v151` | 118255 | `9c98fd38db74` |
| iter-13 | v2.3.0 | 2026-12-27 13:36:02 | `033ee871aa835016@v176` | 135741 | `53862dc9446a` |
| iter-14 | v2.3.1 | 2026-12-27 15:09:36 | `033ee871aa835016@v179` | 136407 | `aff5949a17a8` |
| iter-15 | v2.3.2 | 2026-12-27 19:25:04 | `033ee871aa835016@v186` | 136750 | `158ad4925413` |
| iter-16 | v2.4.0 | 2026-12-28 16:11:34 | `033ee871aa835016@v223` | 156348 | `bbab195f8f4b` |
| iter-17 | v2.4.1 | 2026-12-28 16:27:19 | `033ee871aa835016@v232` | 159004 | `65eb25bfcb2a` |
| iter-18 | v2.4.2 | 2026-12-28 16:28:34 | `033ee871aa835016@v234` | 158999 | `6920cb1aea33` |
| iter-19 | v2.4.3 | 2026-12-28 16:31:15 | `033ee871aa835016@v244` | 158891 | `54aae4282545` |
| iter-20 | v2.4.4 | 2026-12-28 16:45:13 | `033ee871aa835016@v266` | 163830 | `9fc4ddee9b34` |
| iter-21 | v2.4.5 | 2026-12-28 16:59:32 | `033ee871aa835016@v287` | 175208 | `b8fb999ab089` |
| iter-22 | v2.4.6 | 2026-12-28 17:11:41 | `033ee871aa835016@v294` | 173854 | `eb6d6be78f5a` |
| iter-23 | v2.4.7 | 2026-12-28 17:21:06 | `033ee871aa835016@v299` | 175161 | `7a79d559bab0` |
| iter-24 | v2.4.8 | 2026-12-28 17:33:16 | `033ee871aa835016@v323` | 177376 | `1ab65d2a5726` |
| iter-25 | v2.4.9 | 2026-12-28 19:50:27 | `033ee871aa835016@v325` | 177406 | `1a6a5bdd8888` |
| iter-26 | v2.5.0 | 2026-12-29 11:35:00 | git working tree | 173735 | `c6a311ad2302` |
| iter-27 | v2.5.1 | 2026-12-30 03:40:00 | git working tree | 188395 | `7e72d028586e` |
| iter-28 | v2.5.2 | 2026-12-30 03:45:00 | git working tree | 191209 | `fac96ab05deb` |
| iter-29 | v3.0.0 | 2026-12-30 03:55:00 | git working tree | 193119 | `644383fcc70b` |
| iter-30 | v3.0.1 | 2026-12-30 04:05:00 | git working tree | 196731 | `9bd4d91160ae` |
| iter-31 | v3.1.0 | 2026-12-30 04:15:00 | git working tree | 200624 | `ddf0763b1809` |
| iter-32 | v3.2.0 | 2026-12-31 09:40:00 | git working tree | 244390 | `edd14fea8b1b` |
| iter-33 | v3.2.1 | 2026-12-31 09:50:00 | git working tree | 247943 | `6c8a7cc388ef` |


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


## iter-06 · v1.3.0 — 范围强绑定与并行导出加速

- 真实时间：2026-12-26 16:50:01 +0800
- 源码快照：`033ee871aa835016@v42` · 53637 字节 · SHA256 `cdf4d79316814cdc5ee437426a52f935ff1f800a6106db42df327e06400d978c`
- 触发需求：为什么我只是选择了一个项目下的对话却全选了225条，检查，当前逻辑仍然存在问题，另外能不能加速导出速度，批量时候支持并行导出
- 修复「勾选单个项目却导出上次全量 225 条」：引入 metaCache、项目勾选即 syncScopeFromCache、导出前强制按 chosenProjects() 过滤并自动补扫
- 新增并发选择 1/2/4/6/8（默认 4），worker pool 并行拉取详情与附件，结果按原序汇总
- 429 自动退避并动态降速，保留暂停/取消/失败报告


## iter-07 · v1.4.0 — 按软件设计规范重构交互体验

- 真实时间：2026-12-26 20:51:52 +0800
- 源码快照：`033ee871aa835016@v59` · 64333 字节 · SHA256 `7ccabfced8132ecaca3ff1bdd2e62cd610c1284db3c8405df6f8a0c0aeb6acc3`
- 触发需求：查阅学习相关的软件设计规范，优化工具体验
- 依据 Nielsen 十大可用性原则、WCAG 2.2 与 WAI-ARIA APG 重构
- 新增导出前选择摘要、>50 条确认门槛、进度百分比与速率 ETA、aria 属性
- 部分失败清单与「仅重试失败项」、取消二次确认、Esc 关闭与 `/` 聚焦搜索、焦点返回 FAB、:focus-visible 高对比焦点环
- 面板标题栏拖动与双击复位、列表每页 100 条分页、排序与搜索一键清空


## iter-08 · v1.4.1 — 入口移出右下角交互区

- 真实时间：2026-12-27 02:21:45 +0800
- 源码快照：`033ee871aa835016@v65` · 66428 字节 · SHA256 `798201158212522aac0dbe5e4028117e79bfe229ab1443e97f29f22561c342a2`
- 触发需求：不要放在右下角，卡住了我和对话交互的位置，换一个位置
- 默认从右下角改为左侧边缘中部细长竖排标签，避开 ChatGPT 底部输入框与发送按钮
- 面板默认停靠左侧 top:64px，标题栏新增「⇤ 位置」循环切换四种停靠位并持久化到 cbe2:dock


## iter-09 · v2.0.0 — ChatGPT / Gemini 双平台与 Deep Research 报告导出

- 真实时间：2026-12-27 02:50:26 +0800
- 源码快照：`033ee871aa835016@v108` · 102493 字节 · SHA256 `04ae1d131faf7a2ca12a3b79a5932b53195ded0ed983c9d1841192b859320d5a`
- 触发需求：这个插件能不能自动识别ChatGPT和Gemini，同时添加一个导出Gemini对话的功能，还有一个导出Gemini的deepresearch报告为md文档和PDF的功能
- 按 location.hostname 自动识别平台并切换 UI，保持 @name/@namespace 兼容已有安装
- Gemini 适配器：batchexecute observe-replay 学习 MaZiqc 列表 / hNvQHb 内容模板、_reqid 递增、at/bl/f.sid 兜底
- 解析提问/回答/思考过程，支持分页扫描、当前对话、指定链接、日期过滤、仅深度研究报告筛选与 4 并发 ZIP
- Deep Research：DOM 提取 structured-content-container[data-test-id="deep-research-block"] .markdown-main-panel，展开 sources-carousel-inline 来源为 [n](url)，支持单篇/批量 MD 与本地打印 PDF


## iter-10 · v2.1.0 — 功能增强与自动更新地址接入

- 真实时间：2026-12-27 04:25:01 +0800
- 源码快照：`033ee871aa835016@v140` · 113828 字节 · SHA256 `f0ae634e1604e0c446cbe1e590a0fa323a5be400f9892450b8b785c5795b8537`
- 触发需求：以后都只用暴力猴的脚本，另外给我优化使用体验，你思考，参考其他的工具，能不能加功能
- 新增「⚡ 导出当前对话」、单条内容预览（复制 Markdown / 下载 MD）、仅未导出增量筛选与「已导出」徽章
- ZIP 内生成 index.md 项目分组目录索引；新增质量自检与设置持久化
- 新增 @updateURL / @downloadURL 自动更新（先指向本地稳定服务，随后切至公网域名）


## iter-11 · v2.2.0 — 顶栏居中入口与 document-start 挂载加固

- 真实时间：2026-12-27 04:36:02 +0800
- 源码快照：`033ee871aa835016@v150` · 118255 字节 · SHA256 `1c35ef033d41e2dc418b0562f3200e78345367ea6d3daedfbb86837a11cb3aba`
- 触发需求：侧边还是没有正常弹出导出，换一个位置，换一个格式化的优选的位置
- 入口改为顶栏居中绿色胶囊，避开侧栏、头像与底部输入区
- document-start 阶段挂载加固与站点容器替换恢复，首次注入一次性提示入口与快捷键


## iter-12 · v2.2.1 — Trusted Types 兼容修复

- 真实时间：2026-12-27 04:42:27 +0800
- 源码快照：`033ee871aa835016@v151` · 118255 字节 · SHA256 `9c98fd38db748730735ed0e23ed6eb35300d30a9c1874e9c24df089df7e0897b`
- 触发需求：仍然没有，你自行测试，确保正常运作
- 定位 Gemini 页面入口不弹出的根因为 Trusted Types 阻断 innerHTML
- 13 处 innerHTML / document.write 全部改为 safeHTML / setHTML


## iter-13 · v2.3.0 — Gemini HTTP 400 与 DR 识别首轮修复

- 真实时间：2026-12-27 13:36:02 +0800
- 源码快照：`033ee871aa835016@v176` · 135741 字节 · SHA256 `53862dc9446a4a9b71b11ad97f3109edf84eb25649a5142ee12141c46e4c2d15`
- 触发需求：扫描失败：Gemini 请求失败：HTTP 400，另外也扫描不到dr对话文档
- 回放页面自身 batchexecute 模板并补齐请求参数，扩展深研文档字段解析与 XML/JSON 混合响应处理
- 增加 HTTP 400 诊断信息，为后续稀疏字段解析与模板回放重构打基础


## iter-14 · v2.3.1 — Gemini 协议参数与 JSPB 稀疏字段修复

- 真实时间：2026-12-27 15:09:36 +0800
- 源码快照：`033ee871aa835016@v179` · 136407 字节 · SHA256 `aff5949a17a8098956894ab73ed2d9a5436eda1e5d12c52f1242200eaf96b4d3`
- 触发需求：扫描失败：Gemini 请求失败：HTTP 400，另外也扫描不到dr对话文档
- 模板回放补齐 bl / f.sid / x-goog-ext-* 请求参数，解决 HTTP 400
- 实现 gField JSPB 稀疏字段解析与宽容 turn 定位，修复 DR 文档扫描
- 缓存键升级 cbe2:gv4


## iter-15 · v2.3.2 — 统一显示名与项目交接文档

- 真实时间：2026-12-27 19:25:04 +0800
- 源码快照：`033ee871aa835016@v186` · 136750 字节 · SHA256 `158ad4925413c1044f569a342f4afe1f35923a63d50d05e5eb91cdb95c03f951`
- 触发需求：这里要显示名字，大模型网页端对话导出，后面跟上版本号
- @name 统一为「大模型网页端对话导出」，新增 CBE_VERSION 与版本徽章
- 生成 6 章节项目交接文档、project_manifest.json（id=llm-export）与 .env.example
- 完成线上哈希与敏感信息自检，主页卡片同步 v2.3.2


## iter-16 · v2.4.0 — 导出模型生成的文件（图片 / PPT / PDF / 音视频）

- 真实时间：2026-12-28 16:11:34 +0800
- 源码快照：`033ee871aa835016@v223` · 156348 字节 · SHA256 `bbab195f8f4b61aa34b4ed27e6c72f936dc714fcae3275deabb1efc2a6aa3a4f`
- 触发需求：我还需要添加一个导出模型输出文件的功能，比如模型输出了一张图片或者一个ppt
- ChatGPT：collectGeneratedFiles 扫描主线 assistant 节点，覆盖 image_asset_pointer / file-service:// / metadata.attachments / sandbox:/mnt/data/
- Gemini：解析候选 [12] 的 field 1/7/59/86 与 [30] DR 文档，支持 data URL 与 download_url
- ZIP 路径与正文引用统一相对路径，修复 PPT 链接包裹与引用缺失
- _export-report.json 增加 model_output_files 与 file_warnings


## iter-17 · v2.4.1 — 入口按钮精简与左下角版本角标

- 真实时间：2026-12-28 16:27:19 +0800
- 源码快照：`033ee871aa835016@v232` · 159004 字节 · SHA256 `65eb25bfcb2a30681f560aa2d12fb702915a8f50a460ab3d35fb36a02c6f5cba`
- 触发需求：按键名字还是导出，找一个小角落写版本号和检查更新按钮
- FAB 文案回到「⇩ 导出」，移除入口与面板头的版本徽章
- 新增低存在感左下角 #cornerBadge（版本号 + 检查更新）与 cmpSemver / checkScriptUpdate 三分支逻辑
- Caddy /userscript/* 增加 Access-Control-Allow-Origin *，通过 admin API 热重载


## iter-18 · v2.4.2 — 作者署名改为 Sine

- 真实时间：2026-12-28 16:28:34 +0800
- 源码快照：`033ee871aa835016@v234` · 158999 字节 · SHA256 `6920cb1aea33aadcd072d87cbacd8782e50854de6a5007e21653651a29b1a760`
- 触发需求：作者是Sine
- // @author 由 WorkBuddy 改为 Sine，同步升级版本号触发自动更新


## iter-19 · v2.4.3 — 版本与检查更新移入面板右下角

- 真实时间：2026-12-28 16:31:15 +0800
- 源码快照：`033ee871aa835016@v244` · 158891 字节 · SHA256 `54aae42825452272815a31428afe6fa5c231a77e5a892039c0a21cdd2af9f3d4`
- 触发需求：这个地方，右下角增加版本号和检查更新的按钮
- 移除屏幕左下角 #cornerBadge，改为面板底部状态行右端 #footMeta / #footBadge
- checkScriptUpdate 同步更新 #footBadge 标题


## iter-20 · v2.4.4 — 顶部双主模式：导出对话 / 导出模型生成的文件

- 真实时间：2026-12-28 16:45:13 +0800
- 源码快照：`033ee871aa835016@v266` · 163830 字节 · SHA256 `9fc4ddee9b34acb060b7b4971739fd86b2de33dc3b82906cb75c29276aeb68e0`
- 触发需求：在上面可选，两个主要模式，一个是导出对话，另一个是导出模型生产的文件
- 新增 #mainMode 两个主模式并持久化选择状态
- 文件模式不生成正文，只打包生成文件与可选附件，附 文件清单.md 与 _export-report.json（mode=files），ZIP 名 <platform>-files-<date>.zip
- 对话模式保持正文 + 可选文件 + index.md


## iter-21 · v2.4.5 — Deep Research 纯净报告导出

- 真实时间：2026-12-28 16:59:32 +0800
- 源码快照：`033ee871aa835016@v287` · 175208 字节 · SHA256 `b8fb999ab0890beed1ec6b1dd77ba76edee88600de2f8f779e5a3225a36f40f5`
- 触发需求：当前导出deepresearch的pdf是这样的，md也有问题，导出的不是纯净的报告，而有报告方案和prompt等无关的东西
- 仅输出「标题 + 报告正文 + 来源」，删除提问、研究思考过程与重复大标题
- 识别 deep_research_confirmation_content/* 占位链接，不再导出假报告
- 优先从已打开报告页 DOM 提取，跨标签页缓存与协同，批量报告记录未解析条目


## iter-22 · v2.4.6 — 移除页面左下角版本与检查更新按键

- 真实时间：2026-12-28 17:11:41 +0800
- 源码快照：`033ee871aa835016@v294` · 173854 字节 · SHA256 `eb6d6be78f5ada2f689fe57664e92bba534cb31246dd63ea9f72c9eff0ed7925`
- 触发需求：把页面左下角那个版本和检查更新的按键去掉
- 删除 #footBadge / #checkUpdate 与入口按钮 tooltip 中的版本号
- 保留 cmpSemver / checkScriptUpdate 作为内部能力，自动更新继续由脚本管理器负责


## iter-23 · v2.4.7 — 恢复面板右下角版本号与检查更新

- 真实时间：2026-12-28 17:21:06 +0800
- 源码快照：`033ee871aa835016@v299` · 175161 字节 · SHA256 `7a79d559bab09c8660368e41cfc8016f44d3729ff1cd0794a76953a67b0929c4`
- 触发需求：保留点开页面的右下角的版本号和更新提示
- 面板底部状态行右侧恢复 v2.4.7 与「检查更新」按钮，入口按钮仍不显示版本


## iter-24 · v2.4.8 — 界面精简优化（渐进披露与唯一主操作）

- 真实时间：2026-12-28 17:33:16 +0800
- 源码快照：`033ee871aa835016@v323` · 177376 字节 · SHA256 `1ab65d2a5726d4e9a459f4a100d3c5ea84fb1f65c1dc133006680beaf6f81892`
- 触发需求：当前有太多冗余元素，看起来太乱太复杂了，进行精简优化，参考优秀软件工程和软件设计规范
- 日期/归档/仅DR 收进「筛选 ▾」，列表筛选收进「更多 ▾」，格式/附件/打包/并发收进「导出选项 ▾」，位置/字号收进顶栏「⋮」
- 移除首次引导横幅，暂停/取消仅运行时显示；绿色仅保留「开始导出」主 CTA
- 面板收至 620×660px，统一 8px 间距节奏；新增专项 UI 精简测试


## iter-25 · v2.4.9 — 双管理器兼容、MIT 许可与可下载一键安装页

- 真实时间：2026-12-28 19:50:27 +0800
- 源码快照：`033ee871aa835016@v325` · 177406 字节 · SHA256 `1a6a5bdd88882a577f564304eb180cbc18d3fd1504f4b9b9788f5b142439aba7`
- 触发需求：需要同时支持暴力猴和篡改猴，另外还要提供一个可下载的自动安装脚本
- 明确同时兼容暴力猴（Violentmonkey）与篡改猴（Tampermonkey），@grant none 无私有 API
- 新增可下载零依赖单文件 install.html（https://sine.yn.cn/userscript/install.html）：一键安装、.user.js 下载与线上版本自动读取
- 公开授权 MIT LICENSE，完善公开安装、自动更新与自建更新源说明


## iter-26 · v2.5.0 — 界面审美重构（单层折叠）与发布脚本安全加固

- 真实时间：2026-12-29 11:35:00 +0800
- 源码信息：173735 字节（LF 170657 字节） · SHA256 `c6a311ad2302c4d6397d1cfcff349c1df0bd0f6f7ae01e93228c03e972971b05`（LF `3b61671a1a65`）
- 触发需求：根据控件清单自主精简冗余元素、减少折叠层，同时完成工程整备与发布脚本安全加固
- **单层折叠 UI 重构**：将 4 个折叠层压缩为仅保留底部「导出选项 ▾」（展开自动切换为 ▴）；移除顶栏「⋮」菜单（位置/字号/提示文案）、列表「更多 ▾」抽屉与冗余的「按项目二次筛选」「反选」及隐藏模式提示
- **高频操作直观平铺**：日期范围与「含归档 / 仅深度研究报告」平铺为紧凑行（修复 Gemini 下隐藏归档复选框残留文字的小问题）；搜索、仅未导出、排序、统计与「全选 / 清空」直接呈现在列表顶栏
- **深色视觉精细打磨**：分层深海板岩底色、分段控件视觉层级（主模式蓝 / 范围蓝灰）、唯一绿色主 CTA；更新提示文案统一为兼容暴力猴/篡改猴的「油猴管理器」
- **发布脚本安全加固**：`tools/publish_userscript.py` 移除会整块覆盖 Caddyfile 的高危改写分支（改为只读检查），新增远端独立目录时间戳备份、`.tmp + mv` 原子替换、`--check` 本地只读门禁与 LF-SHA256 线上一致性验收；同步刷新 `docs/` 与 `handoff/` 交接基线至 v2.5.0


## iter-27 · v2.5.1 — 修复 Deep Research 报告误定位最新输出及多项使用问题

- 真实时间：2026-12-30 03:40:00 +0800
- 源码信息：188395 字节（LF 185077 字节） · SHA256 `7e72d028586e90df50d4ab68c9dca3f2b36d8340e8d19811ccba05ecac543288`（LF `1e160ee22e03`）
- 触发需求：Deep Research 导出误导出最新聊天输出而非报告本身，并做全量代码自检排查修复
- **根因修复 1（DOM 分层定位）**：将 `DR_PANEL_SELECTORS`（`deep-research-immersive-panel` / `immersive-panel` / `extended-response-panel` / `deep-research-block` / `canvas-content` / `markdown-viewer`）与普通聊天流 `.markdown-main-panel` 严格分级隔离，排除研究方案/思考过程/侧栏节点；有效 RPC 报告优先级高于普通聊天流 DOM，彻底杜绝后续追问覆盖报告
- **根因修复 2（占位链接拦截与多报告支持）**：对话含 DR 占位文档时严禁回退导出后续普通聊天回复，改为明确提示先打开该篇报告面板；`gParseGeminiTurn` 改用 `gField(chosen, 30)` 兼容 JSPB 稀疏字段并遍历全部报告条目，新增多报告下拉选择 `#drSelect`（单篇时自动隐藏）
- **根因修复 3（递归块提取与缓存防污染）**：`drExtractDOM` 改用递归 `drWalkBlocks` 修复嵌套 `div/section/table-block/code-block` 中标题与表格被压平的问题；`drCacheSave/Lookup` 禁止缓存普通聊天 DOM 及通用兜底标题；手动检测/导出绕过陈旧 `sessionStorage` 缓存
- **自检排查修复**：新增 SPA 切页自动刷新 DR 状态与清理陈旧报告；修复「⚡ 当前对话」未扫描时用裸 hex ID 作标题的问题；文件模式支持从已打开 DR 面板/缓存恢复占位 DR 报告；`mdToHtml` 新增有序列表 `<ol>` 渲染并保护行内代码中的 `*` 不被误转为斜体；新增专项回归测试 `tests/cbe2_v251_dr_targeting_test.js`


## iter-28 · v2.5.2 — 将 Deep Research 报告导出整合归入「导出模型生成的文件」模式

- 真实时间：2026-12-30 03:45:00 +0800
- 源码信息：191209 字节（LF 187847 字节） · SHA256 `fac96ab05debcf55af511f9647383c7d1fefb87c40e14c8ac77c4ca71bc02675`（LF `961b7db9802b`）
- 触发需求：Deep Research 报告导出功能应该被整合到文件导出，而不是聊天导出
- **模式职责分离**：通过 `data-main-mode` 与显式 `.hidden` 状态将 `#drBox` 与「仅深度研究报告」筛选 `#drOnlyLabel` 严格归属到「📁 导出模型生成的文件」模式；「💬 导出对话」模式下自动隐藏且不触发多余的 DR RPC 检测，界面更清爽
- **文件导出链路升级**：在「导出模型生成的文件」批量打包中，Deep Research 报告统一经 `gResolveDoc` + `drBuildReport` 输出纯净正文（自动解析 `[cite: N]` 引用链接、补齐 `## 参考来源` 与 YAML 头），并完整接入「报告面板 DOM → 占位解析 → 本地缓存 → 跨标签页协同」恢复链路及缺失提醒
- **回归测试扩展**：更新 `cbe2_v248_ui_polish_test.js` 与 `cbe2_v251_dr_targeting_test.js`，覆盖聊天/文件模式切换显隐断言及文件模式纯净 DR 报告产物校验


## iter-29 · v3.0.0 — 深度界面重构：双栏宽阔工作区、浮层选项抽屉与零遮挡布局

- 真实时间：2026-12-30 03:55:00 +0800
- 源码信息：193119 字节（LF 189730 字节） · SHA256 `644383fcc70b94bf18d038bdd8fa7ee65c671a7294cfe8ff5ffdfe5ab198f98a`（LF `484bdc9cc242`）
- 触发需求：旧版 13 层纵向堆叠导致对话列表被挤压至不足 1 行、按钮折行孤立、元素遮挡与计数重复，要求深度重构优化
- **双栏宽阔工作区（820×740）**：将 13 层纵向堆叠重构为 4 个清爽区域；ChatGPT「按项目」模式下左侧为独立 232px 全高项目栏（含全选/清空/刷新），右侧为 450px+ 高视野对话列表，同时可见 10–14 条对话；窄屏自动响应式堆叠
- **浮层式唯一折叠抽屉**：将「导出选项 ▾」（格式/打包/并发 + 低频的日期范围与含归档筛选）改为向上浮出在底栏之上的悬浮面板，展开绝不挤压对话列表，支持点击空白处 / `Esc` / 「收起」关闭
- **顶栏融合与入口避让**：主模式切换融入顶栏，范围/搜索/仅未导出/扫描合为单排操作栏（彻底消除孤立折行的扫描按钮）；ChatGPT 入口按钮自动停靠顶栏右上空区，避开居中项目标题面包屑
- **去重状态栏**：底栏合并选项、精简摘要与主 CTA 到单行，消除导出中 `#progText` 与 `#status` 进度数字滞后打架的问题


## iter-30 · v3.0.1 — 根治上千假文件下载失败、跨源 CORS 拦截与大 ZIP 自动保存被拦问题

- 真实时间：2026-12-30 04:05:00 +0800
- 源码信息：196731 字节（LF 193281 字节） · SHA256 `9bd4d91160aed41f51b01975a17a322258023b777dc630558f7c275ca3554960`（LF `36cb6ab5737c`）
- 触发需求：排查 25 条对话耗时 691 秒、1200 个文件下载失败且最终 ZIP 无法保存的问题
- **根因修复 1（杜绝 1200 个假文件 404）**：重构 `collectAttachments()` 仅遍历当前主线可见消息节点（不再扫隐藏 tool/browsing/thoughts/弃用分支），严禁误抓任意 `part.id`；引入 `isChatGptFileId()` 校验并同时兼容 `file-service://file-...` 与 `sediment://file_...`（含 `/backend-api/files/download/file_...` 404 回退）；同时勾选附件与模型输出文件时自动去重，不再重复下载两遍
- **根因修复 2（跨源签名链接 CORS 失败）**：新增 `fetchSignedOrDirect()`，对 `files.oaiusercontent.com` 等跨源预签名下载链接优先用 `credentials: 'omit'`（避免 `Access-Control-Allow-Origin: *` 与 `credentials: 'include'` 冲突导致的 `Failed to fetch`），仅 401/403 时回退 `include`
- **根因修复 3（长导出后大 ZIP 被浏览器静默拦截 & 提速）**：`createZip()` 对已压缩二进制媒体/文档跳过 deflate（改用 STORE）大幅降内存与提速；导出完成后保留 `state.lastZip` 并在底栏显示 **「⬇ 保存 ZIP」** 手动按钮，即使长耗时导致浏览器拦截自动 `a.click()` 也可一键重新保存；新增专项测试 `tests/cbe2_v301_download_fix_test.js`


## iter-31 · v3.1.0 — 正式支持 Chrome / Edge Manifest V3 浏览器扩展与商店上架提审包

- 真实时间：2026-12-30 04:15:00 +0800
- 源码信息：200624 字节（LF 197087 字节） · SHA256 `ddf0763b180918ced8a66dcd010904a9eda057afe158aa727c5bb1db2a36746b`（LF `c01ab76aed8a`）
- 触发需求：将工具正式打包为 Chrome / Edge 浏览器扩展并完成测试与商店提审准备
- **单源码双形态架构**：`ChatGPT会话批量导出.user.js` 保持唯一核心真源，新增 `CBE_IS_EXTENSION` 编译开关与 `MAIN ↔ ISOLATED` 安全桥接（`extBridgeCall` / `extFetchResponse`）；通过 `tools/build_extension.py` 自动构建合规 MV3 扩展包 `extension/core.js`（剥离 UserScript 头部与远程更新地址，零远程代码引用）并打包 `dist/llm-web-chat-exporter-mv3-v3.1.0.zip`
- **MV3 原生能力与最小权限**：新增 `extension/`（`manifest.json`、`background.js`、`bridge.js`、`popup.html`、`popup.js`、中英双语 `_locales`、原创 16/32/48/128 PNG 图标），仅申请 `downloads` + `activeTab` 与受限 `host_permissions`；支持跨源签名文件 CORS 回退下载、`chrome.downloads` 稳定触发保存、工具栏弹窗一键开关导出面板；扩展模式下自动隐藏「检查更新」按钮
- **商店合规与自动化验证**：新增中英双语隐私政策 `docs/privacy-policy.md`、Edge / Chrome 上架提审指南 `store-listing/SUBMISSION_GUIDE.md`、300×300 商店 Logo 与 4 张 1280×800 宣传截图；新增 `tests/cbe2_ext_mv3_test.js` 覆盖 Manifest 门禁、Background 来源/域名/文件名安全校验与端到端桥接测试，全部 8 套 Node 测试与实机 Edge 未打包加载校验通过


## iter-32 · v3.2.0 — 深度修复 Deep Research 报告导出与重构「模型文件」清单/来源对话列表

- 真实时间：2026-12-31 09:40:00 +0800
- 源码信息：244390 字节（LF 240084 字节） · SHA256 `edd14fea8b1bdc8431c30fa1223075493ef88fb58610530819ae06cfac221ab6`（LF `9f65fce95dd6`）
- 触发需求：当前深度研究报告导出仍存在问题，文件导出无法列出具体文件列表和来源对话
- **文件导出列表与来源对话重构**：在「📁 模型文件」模式下新增文件清单解析引擎（`extractConvFileEntries` / `scanFileCatalog`），点击「扫描文件」后逐条列出可导出文件并标注**文件名、类型标签（深度研究 / 生成图片 / 模型文件 / 沙箱文件 / 画布文档 / 上传附件）与来源对话（含项目与日期）**；新增类型筛选胶囊栏与每行快捷操作（预览 / MD / PDF / 单文件下载），勾选后按需打包 ZIP，并在 `文件清单.md` 输出带来源对话直达链接的结构化表格
- **ChatGPT 文件发现深度补全**：`collectGeneratedFiles` 扩展支持受控 `tool` 输出节点（`image_gen` / `dalle.text2im` / `python` `aggregate_result` 图表）、`content_references` 引用、`canmore` Canvas 画布文档与 **ChatGPT Deep Research 报告**（自动解析 `content_references` 引用与参考来源），同时保持对 `browsing`/`tether_browsing_display` 与假 ID 的严格隔离；新增 `fetchSandboxFile()` 打通 `sandbox:/mnt/data/...` 官方 `/interpreter/download` 下载链路
- **Gemini Deep Research 导出修复**：修复 `DR_EXCLUDE_ANCESTOR` 误排除 `<aside>` 导致右侧沉浸式报告抽屉丢失的致命缺陷；新增 Shadow DOM 穿透查找 `queryAllDeep()` 与扩展报告面板选择器；新增 `drUnpackDocList()` 兼容多层嵌套 `[[[doc]]]` RPC 响应并检查候选分支；修复 `#drMd` / `#drPdf` 覆盖 `#drSelect` 用户手动选定报告的问题；新增专项测试 `tests/cbe2_v320_files_dr_test.js`（共 9 套 Node 测试 + 实机 Edge 加载全绿）


## iter-33 · v3.2.1 — 全功能完整性审计与 6 项跨模式边界补齐

- 真实时间：2026-12-31 09:50:00 +0800
- 源码信息：247943 字节（LF 243574 字节） · SHA256 `6c8a7cc388efa862dd2fdbcfbf84dddf7c3805bf6e3105ea1c18ddbd592ed5d9`（LF `d1a3999aa1d9`）
- 触发需求：对全项目进行全功能完整性排查并补齐所有交互边界缺口
- **静态审计 100% 达标**：101 个 Shadow DOM 静态 ID、32 个按钮事件绑定、16 个输入/下拉控件、0 处裸 `innerHTML`、6 处多形态版本号全部一致
- **补齐 6 项跨模式边界细节**：
  1. Gemini 文件模式下 `#drBatchMd` / `#drBatchPdf`（`drCollectSelected`）优先读取用户在文件列表中逐项勾选的深度研究条目，并为批量 DR ZIP 挂载「⬇ 保存 ZIP」兜底按钮；
  2. 勾选「仅深度研究报告」同步联动文件列表类型筛选胶囊切至「深度研究」；
  3. 「按对话」模式通过链接/当前对话添加会话时，即时提取其文件写入文件清单；
  4. `canmore.update_textdoc` 增量补丁自动合并至对应 Canvas 画布文档；
  5. 大范围「扫描文件」（>5 条对话）开放中途「取消」并保留已发现文件；
  6. Gemini 切换「全部对话 / 仅当前对话」下拉框自动同步当前范围
