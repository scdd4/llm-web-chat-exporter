const fs = require('fs');
const assert = require('assert');
const SRC = require('path').join(__dirname, '..', 'ChatGPT会话批量导出.user.js');
const src = fs.readFileSync(SRC, 'utf8');

const REAL_REPORT = `# 2026 年大模型长上下文机制深度研究报告

## 摘要

本报告系统梳理了长上下文注意力的稀疏化、外推与记忆压缩路线，对比不同方法在百万 token 评测集上的精度与延迟表现。

## 核心技术路线

1. 线性注意力与状态空间模型（SSM）
2. 分块检索增强与分层 KV 缓存压缩
3. 原生动态稀疏注意力机制

${'本节详细分析实验结果、显存占用曲线与吞吐对比数据，结合公开论文与基准测试给出工程选型建议。'.repeat(6)}

## 参考来源

1. [arXiv 2026 Survey](https://arxiv.org/abs/2601.00001)
`;

const SECOND_REPORT = `# 多模态代理评测基准专题调研报告

## 背景与指标

${'围绕多模态浏览、代码执行与工具调用基准展开系统横向对比，分析评测污染与复现性问题。'.repeat(8)}
`;

const FOLLOWUP_REPLY = `## 简要总结

好的，基于上面那篇报告，给你提炼三条落地建议：

- 第一条：优先评估任务上下文长度分布。
- 第二条：线上先用 KV 压缩验证延迟收益。
- 第三条：注意评测集与真实业务的长尾差异。

${'这是对话后续追问得到的普通最新输出，并不是 Deep Research 报告正文。'.repeat(6)}
`;

function makeEl(tag = '', text = '', opts = {}) {
  const kids = [];
  const el = {
    tagName: tag.toUpperCase(), textContent: text, innerHTML: '', className: opts.className || '',
    childNodes: kids, get children() { return kids.filter(c => c.tagName); },
    parentElement: null, style: {}, dataset: {}, attrs: opts.attrs || {},
    value: '', checked: false, hidden: false, disabled: false, title: '',
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {},
    closest(sel) { return opts.closest ? opts.closest(sel) : null; },
    matches(sel) { return opts.matches ? opts.matches(sel) : false; },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k] ?? null; },
    removeAttribute(k) { delete this.attrs[k]; },
    hasAttribute(k) { return k in this.attrs; },
    querySelector(sel) {
      for (const c of kids) {
        if (!c.tagName) continue;
        if (sel === c.tagName.toLowerCase()) return c;
        const sub = c.querySelector && c.querySelector(sel);
        if (sub) return sub;
      }
      return null;
    },
    querySelectorAll(sel) {
      const want = new Set(sel.split(',').map(s => s.trim().toLowerCase()));
      const out = [];
      const walk = n => {
        for (const c of (n.children || [])) {
          if (want.has(c.tagName.toLowerCase())) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    },
    appendChild(c) {
      if (c.tagName) c.parentElement = this;
      kids.push(c);
      return c;
    },
    attachShadow() { return shadow; }
  };
  if (text && !kids.length) kids.push({ nodeType: 3, textContent: text });
  return el;
}

const elements = new Map();
let shadowHTML = '';
const shadow = {
  get innerHTML() { return shadowHTML; }, set innerHTML(v) { shadowHTML = v; },
  getElementById: id => { if (!elements.has(id)) elements.set(id, makeEl()); return elements.get(id); },
  querySelectorAll: () => []
};
let selectorMap = {};
const document = {
  body: makeEl('body'),
  documentElement: makeEl('html'),
  title: 'Gemini - 2026 年大模型长上下文机制深度研究报告',
  createElement: tag => makeEl(tag),
  addEventListener() {},
  querySelector: sel => (selectorMap[sel] && selectorMap[sel][0]) || null,
  querySelectorAll: sel => selectorMap[sel] || []
};
const location = { hostname: 'gemini.google.com', origin: 'https://gemini.google.com', href: 'https://gemini.google.com/app/deadbeef1234', pathname: '/app/deadbeef1234' };
const store = new Map();
const mkStore = () => ({
  getItem: k => store.has(k) ? store.get(k) : null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k), key: () => null, get length() { return store.size; }
});
const win = { addEventListener() {}, WIZ_global_data: {}, open: () => null };
const fn = new Function(
  'window', 'document', 'location', 'localStorage', 'sessionStorage', 'navigator', 'fetch',
  'Blob', 'TextEncoder', 'CompressionStream', 'DecompressionStream', 'Response',
  'URL', 'console', 'setTimeout', 'clearTimeout', 'setInterval', 'Headers', 'XMLHttpRequest',
  'AbortController', 'DOMParser',
  src + '\nreturn window.__CBE2__;'
);
const api = fn(win, document, location, mkStore(), mkStore(),
  { clipboard: { writeText: async () => {} } }, async () => new Response('not found', { status: 404 }),
  Blob, TextEncoder, CompressionStream, DecompressionStream, Response,
  URL, console, setTimeout, clearTimeout, () => 0, Headers, undefined,
  AbortController, undefined);

(async () => {
  assert.strictEqual(api.CBE_VERSION, '3.0.1');

  // ── 1) 核心 Bug 复现与修复：对话含真实 DR 报告 + 最新普通聊天追问回复，绝不误导出最新回复 ──
  const convWithFollowup = {
    id: 'deadbeef1234',
    title: '2026 年大模型长上下文机制深度研究报告',
    messages: [
      { role: 'user', text: '做一篇大模型长上下文机制的深度研究' },
      { role: 'assistant', text: REAL_REPORT },
      { role: 'user', text: '帮我总结三条落地建议' },
      { role: 'assistant', text: FOLLOWUP_REPLY }
    ],
    _drDocs: [{ id: 'doc1', title: '2026 年大模型长上下文机制深度研究报告', content: REAL_REPORT, sources: [], placeholder: false }]
  };
  // 模拟 DOM 中未打开 DR 面板，仅聊天流中的 .markdown-main-panel 渲染了最新的普通追问输出
  const genericChatBubble = makeEl('div');
  genericChatBubble.appendChild(makeEl('h2', '简要总结'));
  genericChatBubble.appendChild(makeEl('p', FOLLOWUP_REPLY));
  genericChatBubble.textContent = FOLLOWUP_REPLY;
  selectorMap = { '.markdown-main-panel': [genericChatBubble] };
  const genericDom = await api.drExtractDOM('2026 年大模型长上下文机制深度研究报告');
  // 短聊天追问应直接被 Tier-2 启发式过滤掉
  assert.strictEqual(genericDom, null, '短普通追问聊天泡泡不应被识别为 DOM 报告');

  // 即使人为传入一个 domTier='generic' 的假 DOM 报告，有效 RPC DR 文档也必须优先于 generic DOM
  const fakeGenericDom = { title: '简要总结', markdown: FOLLOWUP_REPLY, from: 'DOM', domTier: 'generic' };
  const picked1 = api.drFromConversation(convWithFollowup, fakeGenericDom);
  assert(picked1 && picked1.from === 'RPC', '有效 RPC 报告必须优先于 generic 聊天泡泡 DOM');
  assert(picked1.markdown.includes('长上下文注意力的稀疏化'), '未导出真正的 DR 报告正文');
  assert(!picked1.markdown.includes('并不是 Deep Research 报告正文'), '错误混入了最新聊天追问输出');

  // ── 2) 占位链接保护：当 _drDocs 为占位链接 + 后续存在较长普通追问输出时，严禁把追问输出当成报告 ──
  const convPlaceholderWithFollowup = {
    id: 'deadbeef1234',
    title: '2026 年大模型长上下文机制深度研究报告',
    messages: [
      { role: 'user', text: '做一篇深度研究' },
      { role: 'assistant', text: '这是主要的研究方案，如果你需要更新，请告诉我。' },
      { role: 'user', text: '再详细说说落地建议' },
      { role: 'assistant', text: FOLLOWUP_REPLY + '\n\n## 补充说明\n\n' + '普通追问补充内容。'.repeat(40) }
    ],
    _drDocs: [{ id: 'doc0', title: '2026 年大模型长上下文机制深度研究报告', content: 'http://googleusercontent.com/deep_research_confirmation_content/0', sources: [], placeholder: true }]
  };
  assert.strictEqual(
    api.drFromConversation(convPlaceholderWithFollowup, null),
    null,
    '占位 DR 文档绝不能回退误导出后续普通聊天输出'
  );

  // ── 3) 专用 DR 面板（deep-research-immersive-panel）打开 + 嵌套 div/section/table-block 块提取 ──
  const immersivePanel = makeEl('div');
  const secWrap = makeEl('section');
  secWrap.appendChild(makeEl('h1', '2026 年大模型长上下文机制深度研究报告'));
  secWrap.appendChild(makeEl('h2', '核心结论'));
  secWrap.appendChild(makeEl('p', '本报告从算法复杂度、显存带宽与评测精度三个维度全面对比当前主流长上下文架构，并给出不同上下文长度下的最佳实践配置建议。'.repeat(3)));
  const tblWrap = makeEl('div');
  const tbl = makeEl('table');
  const tr1 = makeEl('tr'); tr1.appendChild(makeEl('th', '方案')); tr1.appendChild(makeEl('th', '复杂度'));
  const tr2 = makeEl('tr'); tr2.appendChild(makeEl('td', '稀疏注意力')); tr2.appendChild(makeEl('td', 'O(N log N)'));
  tbl.appendChild(tr1); tbl.appendChild(tr2);
  tblWrap.appendChild(tbl);
  secWrap.appendChild(tblWrap);
  immersivePanel.appendChild(secWrap);
  immersivePanel.textContent = '2026 年大模型长上下文机制深度研究报告 核心结论 ' + '本报告从算法复杂度、显存带宽与评测精度三个维度全面对比当前主流长上下文架构。'.repeat(6);

  // 同时存在一个普通聊天最新输出在 .markdown-main-panel，专用面板必须胜出且保留嵌套表格与标题
  selectorMap = {
    'deep-research-immersive-panel .markdown-main-panel': [immersivePanel],
    '.markdown-main-panel': [genericChatBubble]
  };
  const panelDom = await api.drExtractDOM('2026 年大模型长上下文机制深度研究报告');
  assert(panelDom && panelDom.domTier === 'panel', '应命中 Tier-1 专用报告面板');
  assert(panelDom.markdown.includes('## 核心结论'), '嵌套 section 内的 h2 标题丢失');
  assert(panelDom.markdown.includes('| 方案 | 复杂度 |') && panelDom.markdown.includes('| 稀疏注意力 | O(N log N) |'), '嵌套 div 内的表格结构丢失');
  const pickedFromPanel = api.drFromConversation(convPlaceholderWithFollowup, panelDom);
  assert(pickedFromPanel && pickedFromPanel.from === 'DOM' && pickedFromPanel.markdown.includes('稀疏注意力'), 'Tier-1 面板应覆盖占位 RPC');

  // ── 4) JSPB 稀疏字段 30 + 单对话多篇 DR 报告精确选择 + 研究方案过滤 ──
  const sparseCand = ['rc_sparse', ['已生成报告']];
  sparseCand[12] = [];
  sparseCand[31] = {
    31: [
      ['d_a', null, '2026 年大模型长上下文机制深度研究报告', 't_a', REAL_REPORT],
      ['d_b', null, '多模态代理评测基准专题调研报告', 't_b', SECOND_REPORT]
    ]
  };
  const sparseTurn = [['c_deadbeef1234', 'turn_1'], [0], [['请生成两份调研报告']], [[sparseCand], null, null, 'rc_sparse'], [1767000000, 0]];
  const blk = api.gParseGeminiTurn(sparseTurn);
  assert(blk && blk.drDocs.length === 2, '应从稀疏字段 30 解析出全部 2 篇 DR 报告，实际 ' + (blk && blk.drDocs.length));
  const multiConv = { id: 'deadbeef1234', title: '我的科研对话', messages: [], _drDocs: blk.drDocs };
  const list = api.drListFromConversation(multiConv);
  assert.strictEqual(list.length, 2, 'drListFromConversation 应返回 2 篇报告');
  const selSecond = api.drFromConversation(multiConv, null, 1);
  assert(selSecond && selSecond.title === '多模态代理评测基准专题调研报告', '指定第 2 篇报告时应精准返回第 2 篇');
  assert(api.drLooksLikePlan('Before answering your request, I\'m starting by constructing a comprehensive research plan.\n\n## 研究步骤\n1. 调研'), '研究方案应被 drLooksLikePlan 识别');

  // ── 5) DR 缓存污染防护：generic DOM 与通用标题不得写入/误命中缓存 ──
  api.drCacheSave({ title: 'Gemini Deep Research 报告', markdown: REAL_REPORT, from: 'DOM', domTier: 'generic', citations: 0, sources: 0 }, 'other_id');
  assert.strictEqual(api.drCacheLookup('other_id', 'Gemini Deep Research 报告'), null, 'generic DOM 不应写入缓存');
  api.drCacheSave({ title: 'Gemini Deep Research 报告', markdown: REAL_REPORT, from: 'DOM', domTier: 'panel', citations: 1, sources: 1 }, 'id_only_1');
  assert.strictEqual(api.drCacheLookup('different_id', 'Gemini Deep Research 报告'), null, '通用标题不应跨对话误命中缓存');

  // ── 6) mdToHtml 有序列表 <ol> 与行内代码 * 保护 ──
  const renderedHtml = api.mdToHtml('1. 第一项\n2. 第二项\n\n测试 `a*b*c` 与 *斜体*');
  assert(renderedHtml.includes('<ol>\n<li>第一项</li>\n<li>第二项</li>\n</ol>'), 'mdToHtml 未正确渲染有序列表 <ol>: ' + renderedHtml);
  assert(renderedHtml.includes('<code>a*b*c</code>') && renderedHtml.includes('<em>斜体</em>'), '行内代码内的 * 不应被误解析为斜体: ' + renderedHtml);

  // ── 7) 当前对话一键导出标题兜底：meta.title 为 hex ID 时应使用真实文档标题 ──
  const convObj = api.geminiToConversation(
    { id: 'deadbeef1234', blocks: [blk], drDocs: blk.drDocs },
    { id: 'deadbeef1234', title: 'deadbeef1234' }
  );
  assert.strictEqual(convObj.title, '2026 年大模型长上下文机制深度研究报告', '不应保留裸 hex ID 作为对话标题: ' + convObj.title);

  // ── 8) DR 归属文件导出模式：默认聊天导出隐藏，切换文件模式显示，且文件模式导出纯净 DR 报告 ──
  assert.strictEqual(elements.get('drBox').hidden, true, '默认聊天导出模式应隐藏 #drBox');
  assert.strictEqual(elements.get('drOnlyLabel').hidden, true, '默认聊天导出模式应隐藏 #drOnlyLabel');
  api.setMainMode('files');
  assert.strictEqual(elements.get('drBox').hidden, false, '文件导出模式应显示 #drBox');
  assert.strictEqual(elements.get('drOnlyLabel').hidden, false, '文件导出模式应显示 #drOnlyLabel');
  const fileMedia = api.collectGeminiMedia({
    id: 'deadbeef1234',
    blocks: [{
      media: [],
      drDocs: [{
        id: 'doc-c', title: '2026 年大模型长上下文机制深度研究报告',
        content: REAL_REPORT + '\n参考观点见 [cite: 1]。',
        sources: [{ n: 1, url: 'https://arxiv.org/abs/2601.00001', title: 'arXiv 2026 Survey' }],
        placeholder: false
      }]
    }]
  });
  assert.strictEqual(fileMedia.length, 1, '文件模式应产出 1 份 DR 报告文件');
  const fileMd = new TextDecoder().decode(fileMedia[0].data);
  assert(fileMd.includes('[1](https://arxiv.org/abs/2601.00001)') && !fileMd.includes('[cite: 1]'), '文件模式导出的 DR 报告应已解析引用链接');
  assert(fileMd.includes('title: "2026 年大模型长上下文机制深度研究报告"'), '文件模式导出的 DR 报告应包含纯净 frontmatter');

  console.log('[DR 精准定位与文件导出整合] OK：DR 归属文件模式、拦截最新聊天误导、专用面板优先、嵌套块无损、多报告切换、缓存防污染、<ol>/行内代码修复');
  console.log('ALL PASS v3.0.1');
})().catch(e => { console.error('FAIL:', e.stack || e.message); process.exit(1); });
