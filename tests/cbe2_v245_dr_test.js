const fs = require('fs');
const SRC = require('path').join(__dirname, '..', 'ChatGPT会话批量导出.user.js');
const src = fs.readFileSync(SRC, 'utf8');

const REPORT = `# 单细胞因果生成模型参考文献

## 概述

本文综述单细胞因果推断与生成模型结合的方法学进展与应用。

## 方法与讨论

${'这里是对相关文献与实验结果的详细综述，包含引用 [cite: 1] 与具体分析。'.repeat(8)}

## 参考来源

1. [Nature Methods](https://www.nature.com/articles/s41592-024-00001-x)
`;

function makeEl(tag = '', text = '') {
  const kids = [];
  const el = {
    tagName: tag.toUpperCase(), textContent: text, innerHTML: '', className: '',
    childNodes: kids, get children() { return kids.filter(c => c.tagName); }, parentElement: null, style: {},
    dataset: {}, attrs: {}, value: '', checked: false, hidden: false, disabled: false, title: '',
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {}, closest() { return null; },
    matches(sel) { return !!this._match && this._match(sel); },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k] ?? null; },
    removeAttribute(k) { delete this.attrs[k]; },
    hasAttribute(k) { return k in this.attrs; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    appendChild(c) { c.parentElement = this; kids.push(c); return c; },
    attachShadow() { return shadow; }
  };
  return el;
}
const elements = new Map();
let shadowHTML = '';
const shadow = {
  get innerHTML() { return shadowHTML; }, set innerHTML(v) { shadowHTML = v; },
  getElementById: id => { if (!elements.has(id)) elements.set(id, makeEl()); return elements.get(id); },
  querySelectorAll: () => []
};
const docEl = makeEl('html');
const body = makeEl('body');
const document = {
  body, documentElement: docEl, title: 'Gemini - 单细胞因果生成模型参考文献',
  createElement: tag => makeEl(tag), addEventListener() {},
  querySelector: () => null, querySelectorAll: () => []
};
const location = { hostname: 'gemini.google.com', origin: 'https://gemini.google.com', href: 'https://gemini.google.com/app/abc123', pathname: '/app/abc123' };
const store = new Map();
const mkStore = () => ({
  getItem: k => store.has(k) ? store.get(k) : null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k), key: () => null, get length() { return store.size; }
});
const win = { addEventListener() {}, WIZ_global_data: {}, open: () => null };
let seq = 0;
const blobs = new Map();
const URL2 = Object.assign(function (...a) { return new URL(...a); }, URL, {
  createObjectURL: b => { const k = 'blob:fake:' + (++seq); blobs.set(k, b); return k; },
  revokeObjectURL() {}
});
const fetchStub = async () => new Response('not found', { status: 404 });
const fn = new Function(
  'window', 'document', 'location', 'localStorage', 'sessionStorage', 'navigator', 'fetch',
  'Blob', 'TextEncoder', 'CompressionStream', 'DecompressionStream', 'Response',
  'URL', 'console', 'setTimeout', 'clearTimeout', 'setInterval', 'Headers', 'XMLHttpRequest',
  'AbortController', 'DOMParser',
  src + '\nreturn window.__CBE2__;'
);
const api = fn(win, document, location, mkStore(), mkStore(),
  { clipboard: { writeText: async () => {} } }, fetchStub,
  Blob, TextEncoder, CompressionStream, DecompressionStream, Response,
  URL2, console, setTimeout, clearTimeout, () => 0, Headers, undefined,
  AbortController, undefined);

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  assert(api.CBE_VERSION === '3.1.0', '版本号未升级：' + api.CBE_VERSION);
  assert(api.drIsPlaceholder('http://googleusercontent.com/deep_research_confirmation_content/0'), '占位链接未被识别');
  assert(api.drIsPlaceholder('https://example.com/a'), '纯 URL 未被识别为占位');
  assert(!api.drIsPlaceholder(REPORT), '正常报告被误判为占位');

  const conv = {
    id: 'abc123', title: '单细胞因果生成模型参考文献',
    messages: [
      { role: 'user', text: '基于我的信息，我需要跟单细胞因果生成模型相关的参考文献' },
      { role: 'thought', text: "Before answering your request, I'm starting by constructing a comprehensive research plan." },
      { role: 'thought', text: '这是主要的研究方案，如果你需要更新，请告诉我。' },
      { role: 'assistant', text: REPORT }
    ],
    _drDocs: [{ id: 'doc1', title: '单细胞因果生成模型参考文献', content: REPORT, sources: [] }]
  };
  const rep = api.drFromConversation(conv);
  assert(rep, '未能提取纯净报告');
  assert(rep.from === 'RPC', '来源应为 RPC');
  const body = api.drStripFrontmatter(rep.markdown);
  assert(!/研究问题|研究思考过程|报告正文|research plan|这是主要的研究方案|基于我的信息/.test(body), '报告仍包含提问或方案：\n' + body.slice(0, 400));
  assert((body.match(/^# /gm) || []).length === 1, '标题重复：' + (body.match(/^# /gm) || []).length);
  assert(body.includes('## 参考来源'), '参考来源丢失');
  assert(body.includes('本文综述单细胞因果推断'), '正文丢失');

  // 占位链接必须被拒绝，绝不能输出 placeholder URL 充当报告
  const phConv = {
    ...conv,
    messages: [
      { role: 'user', text: '基于我的信息，我需要跟单细胞因果生成模型相关的参考文献' },
      { role: 'thought', text: "Before answering your request, I'm starting by constructing a comprehensive research plan." },
      { role: 'assistant', text: '这是主要的研究方案，如果你需要更新，请告诉我。' }
    ],
    _drDocs: [{ id: 'd0', title: '单细胞因果生成模型参考文献', content: 'http://googleusercontent.com/deep_research_confirmation_content/0', placeholder: true, sources: [] }]
  };
  assert(api.drFromConversation(phConv) === null, '占位链接被错误当成报告正文');
  assert(api.collectGeminiMedia({ blocks: [{ drDocs: phConv._drDocs, media: [] }] }).length === 0, '文件模式不应导出占位 MD');
  assert(api.collectGeminiMedia({ blocks: [{ drDocs: conv._drDocs, media: [] }] }).length === 1, '文件模式应导出真实 DR MD');

  // 从其他字段找回正文
  const d = ['doc2', null, '标题', 'task-1', 'http://googleusercontent.com/deep_research_confirmation_content/0', null, null, null, null, null, null, null, null, null, null, null, null, [null, REPORT]];
  assert(api.drFindMarkdownInDoc(d) === REPORT.trim(), '未能从备用字段找回报告正文');

  // 噪声章节清理
  const dirty = `## 研究问题\n\n用户提问内容\n\n## 生成研究计划\n\n方案 A\n\n## 报告正文\n\n${REPORT}\n`;
  const clean = api.drStripNoiseSections(dirty);
  assert(!/研究问题|生成研究计划|报告正文|用户提问内容|方案 A/.test(clean), '噪声章节未清理：' + clean.slice(0, 200));
  assert(clean.includes('本文综述单细胞因果推断'), '清理时误删正文');
  assert(clean.includes('## 参考来源'), '清理时误删参考来源');

  // PDF 打印 HTML：不重复大标题，不含 prompt/plan
  let printed = '';
  win.open = () => ({
    document: { open() {}, write(s) { printed = s; }, close() {} },
    focus() {}, print() {}
  });
  assert(api.drPrintReports([rep]) === true, '打印窗口未打开');
  assert((printed.match(/<h1/g) || []).length === 1, 'PDF 中标题重复：' + (printed.match(/<h1/g) || []).length);
  assert(!/研究问题|研究思考过程|research plan|这是主要的研究方案/.test(printed), 'PDF 仍含提问/方案');
  assert(printed.includes('本文综述单细胞因果推断'), 'PDF 缺正文');

  // DOM 提取：模拟报告页面结构（正文容器内只含报告）
  const setText = (el, t) => { el.textContent = t; el.childNodes.push({ nodeType: 3, textContent: t }); return el; };
  const h1 = setText(makeEl('h1'), '单细胞因果生成模型参考文献');
  const h2 = setText(makeEl('h2'), '概述');
  const longP = ('本文综述单细胞因果推断与生成模型结合的方法学进展与应用，详细讨论文献与实验结果，涵盖数据集构建、因果图学习、反事实生成与评估指标体系，并比较不同方法在单细胞扰动预测任务上的表现与局限。').repeat(3);
  const p = setText(makeEl('p'), longP);
  const panel = makeEl('div');
  panel.appendChild(h1); panel.appendChild(h2); panel.appendChild(p);
  panel.textContent = '单细胞因果生成模型参考文献 概述 ' + longP;
  const drBlock = makeEl('structured-content-container');
  drBlock.appendChild(panel);
  drBlock.textContent = panel.textContent;
  document.querySelectorAll = () => [panel];
  document.querySelector = () => panel;
  const domRep = await api.drExtractDOM();
  assert(domRep && domRep.from === 'DOM' && domRep.markdown.includes('本文综述单细胞因果推断'), 'DOM 提取失败');
  assert(!/研究问题|研究思考过程/.test(domRep.markdown), 'DOM 提取混入非报告内容');

  // DOM 优先于占位 RPC
  const domOver = api.drFromConversation(phConv, domRep);
  assert(domOver && domOver.from === 'DOM' && domOver.markdown.includes('本文综述'), 'DOM 未覆盖占位 RPC');

  // 跨标签页缓存：已打开报告页的正文可被其它标签页复用
  api.drCacheSave(domOver, 'abc123');
  const cached = api.drCacheLookup('abc123', '单细胞因果生成模型参考文献');
  assert(cached && cached.markdown.includes('本文综述'), 'DR 缓存未保存');
  const fromCache = api.drFromConversation(null, cached);
  assert(fromCache && fromCache.markdown.includes('本文综述') && !/研究问题|研究思考过程/.test(fromCache.markdown), '缓存报告非纯净正文');

  console.log('[DR 纯净报告] OK：无提问/方案、无重复标题、拒绝占位链接、DOM 优先、PDF 干净');
  console.log('ALL PASS v3.1.0');
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
