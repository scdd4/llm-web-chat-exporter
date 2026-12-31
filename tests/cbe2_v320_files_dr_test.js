const fs = require('fs');
const assert = require('assert');
const SRC = require('path').join(__dirname, '..', 'ChatGPT会话批量导出.user.js');
const src = fs.readFileSync(SRC, 'utf8');

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
const PDF = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52, 10, 65, 66]);
const DR_LONG = '# 2026 多组学因果基础模型深度研究报告\n\n## 1. 研究背景\n\n' +
  '本报告系统评估了单细胞扰动建模、因果表征学习与生成式基础模型在跨组织泛化中的核心瓶颈与突破路径。'.repeat(16) +
  '\n\n## 2. 关键基准与结论\n\n' +
  '在组合基因敲除评测集上，结构因果扩散模型显著优于传统相关性基线方法，并具备良好的可解释性。'.repeat(14);

function makeEl(tag = '') {
  const cl = new Set();
  return {
    tagName: tag.toUpperCase(), id: '', dataset: {}, className: '',
    style: { setProperty() {}, display: '', left: '', top: '', right: '', bottom: '', width: '' },
    classList: {
      add: (...c) => c.forEach(x => cl.add(x)), remove: (...c) => c.forEach(x => cl.delete(x)),
      toggle: (c, on) => { if (on === undefined) { cl.has(c) ? cl.delete(c) : cl.add(c); } else on ? cl.add(c) : cl.delete(c); },
      contains: c => cl.has(c)
    },
    firstElementChild: { style: { width: '' } },
    value: '', checked: false, hidden: false, disabled: false,
    textContent: '', innerHTML: '', title: '', placeholder: '',
    options: [], href: '', download: '', children: [], childNodes: [],
    parentNode: null, parentElement: null, isConnected: false, shadowRoot: null, attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; }, removeAttribute(k) { delete this.attrs[k]; },
    appendChild(c) { c.parentNode = this; c.parentElement = this; c.isConnected = true; this.children.push(c); this.childNodes.push(c); return c; },
    remove() {}, focus() {}, click() {}, addEventListener() {},
    closest() { return null; }, matches() { return false; },
    querySelector() { return null; }, querySelectorAll() { return []; }
  };
}

function makeEnv(hostname, fetchImpl, domHook = null) {
  const elements = new Map();
  let html = '';
  const downloads = [];
  const shadow = {
    get innerHTML() { return html; }, set innerHTML(v) { html = v; },
    getElementById: id => { if (!elements.has(id)) elements.set(id, makeEl(id)); return elements.get(id); },
    querySelectorAll: () => []
  };
  const body = makeEl('body');
  const hostProto = makeEl('div');
  const createElement = tag => {
    const e = makeEl(tag);
    e.attachShadow = () => shadow;
    e.click = () => { if (e.download) downloads.push({ name: e.download, href: e.href }); };
    return e;
  };
  const doc = {
    body, documentElement: Object.assign(makeEl('html'), { lang: 'zh-CN' }), title: hostname.includes('gemini') ? 'Gemini' : 'ChatGPT',
    activeElement: null, createElement, addEventListener() {},
    querySelector: sel => (domHook && domHook.querySelector ? domHook.querySelector(sel) : null),
    querySelectorAll: sel => (domHook && domHook.querySelectorAll ? domHook.querySelectorAll(sel) : [])
  };
  const store = new Map();
  const mkStore = () => ({
    getItem: k => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k), key: () => null, get length() { return store.size; }
  });
  const location = {
    hostname, origin: 'https://' + hostname,
    href: hostname.includes('gemini') ? 'https://gemini.google.com/app/abcdef123456' : 'https://chatgpt.com/c/conv-cg-001',
    pathname: hostname.includes('gemini') ? '/app/abcdef123456' : '/c/conv-cg-001'
  };
  const win = {
    fetch: fetchImpl, addEventListener() {}, open() { return null; },
    WIZ_global_data: { SNlM0e: 'TOK', cfb2h: 'BL', FdrFJe: '123456' },
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' })
  };
  const URL2 = Object.assign(function (...a) { return new URL(...a); }, URL, {
    createObjectURL: () => 'blob:v320:zip', revokeObjectURL() {}
  });
  const fn = new Function(
    'window', 'document', 'location', 'localStorage', 'sessionStorage', 'navigator', 'fetch',
    'Blob', 'TextEncoder', 'TextDecoder', 'CompressionStream', 'DecompressionStream', 'Response',
    'URL', 'console', 'setTimeout', 'clearTimeout', 'setInterval', 'Headers', 'XMLHttpRequest', 'AbortController', 'getComputedStyle',
    src + '\nreturn window.__CBE2__;'
  );
  const api = fn(win, doc, location, mkStore(), mkStore(),
    { clipboard: { writeText: async () => {} } }, fetchImpl,
    Blob, TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Response,
    URL2, console, setTimeout, clearTimeout, () => 0, Headers, undefined, AbortController, win.getComputedStyle);
  return { api, elements, downloads };
}

async function testChatGptFileCatalogAndDeepResearch() {
  const cgDetail1 = {
    conversation_id: 'conv-cg-001',
    title: '单细胞实验图表与调研',
    current_node: 'n6',
    mapping: {
      n1: { id: 'n1', parent: null, message: { id: 'm1', author: { role: 'user' }, content: { content_type: 'text', parts: ['画图并做深度研究'] }, metadata: { attachments: [{ id: 'file-userdoc01', name: 'raw_input.csv', mime_type: 'text/csv' }] } } },
      // tool: dalle/image_gen 生成图片（此前因 role === 'tool' 被完全漏掉！）
      n2: { id: 'n2', parent: 'n1', message: { id: 'm2', author: { role: 'tool', name: 'image_gen' }, content: { content_type: 'multimodal_text', parts: [{ content_type: 'image_asset_pointer', asset_pointer: 'sediment://file_genimg0001', mime_type: 'image/png' }] } } },
      // tool: python 代码解释器 aggregate_result 图表
      n3: { id: 'n3', parent: 'n2', message: { id: 'm3', author: { role: 'tool', name: 'python' }, content: { content_type: 'execution_output', text: 'done' }, metadata: { aggregate_result: { messages: [{ message_type: 'image', image_url: 'file-service://file-pychart02', name: 'loss_curve.png' }] } } } },
      // tool: browsing 隐藏节点里的假 ID 必须继续被严格忽略
      n3b: { id: 'n3b', parent: 'n3', message: { id: 'm3b', author: { role: 'tool', name: 'tether_browsing_display' }, content: { content_type: 'tether_browsing_display', parts: [{ id: 'fake-browse-999999', name: 'fake.html' }] } } },
      // assistant: Canvas 画布文档（含 create + update_textdoc 增量合并测试）
      n4: { id: 'n4', parent: 'n3b', message: { id: 'm4', author: { role: 'assistant' }, recipient: 'canmore.create_textdoc', metadata: { is_visually_hidden_from_conversation: true }, content: { content_type: 'code', text: JSON.stringify({ name: '实验整理大纲', type: 'document', content: '# 实验整理大纲\n\n第一阶段与第二阶段核心指标对比记录及复现参数清单。' }) } } },
      n4b: { id: 'n4b', parent: 'n4', message: { id: 'm4b', author: { role: 'assistant' }, recipient: 'canmore.update_textdoc', metadata: { is_visually_hidden_from_conversation: true }, content: { content_type: 'code', text: JSON.stringify({ updates: [{ pattern: '复现参数清单', replacement: '完整复现参数与随机种子清单' }] }) } } },
      // assistant: sandbox:/mnt/data/... 链接
      n5: { id: 'n5', parent: 'n4b', message: { id: 'm5', author: { role: 'assistant' }, content: { content_type: 'text', parts: ['已生成报告文件：[下载 PDF](sandbox:/mnt/data/analysis_report.pdf)'] } } },
      // assistant: ChatGPT Deep Research 报告（带 content_references 引用）
      n6: { id: 'n6', parent: 'n5', message: { id: 'm6', author: { role: 'assistant' }, metadata: { model_slug: 'o3-deep-research', is_deep_research: true, content_references: [{ matched_text: '【cite1】', items: [{ url: 'https://nature.com/articles/demo-1', title: 'Nature Causal SC' }] }] }, content: { content_type: 'text', parts: [DR_LONG + '\n\n关键佐证见【cite1】。'] } } }
    }
  };

  let interpreterCalled = false;
  const cgFetch = async input => {
    const u = typeof input === 'string' ? input : input.url;
    if (u.includes('/api/auth/session')) return new Response(JSON.stringify({ accessToken: 'TOK' }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('snorlax/sidebar')) return new Response(JSON.stringify({ items: [{ gizmo: { gizmo: { id: 'g-p1', display: { name: '科研项目A' } } } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('/gizmos/g-p1/conversations')) return new Response(JSON.stringify({ items: [{ id: 'conv-cg-001', title: '单细胞实验图表与调研', update_time: 1767000000 }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('/backend-api/conversations')) return new Response(JSON.stringify({ total: 0, items: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('/backend-api/conversation/conv-cg-001/interpreter/download')) {
      interpreterCalled = true;
      return new Response(JSON.stringify({ download_url: 'https://files.oaiusercontent.com/sandbox/analysis_report.pdf' }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u.includes('/backend-api/conversation/conv-cg-001')) return new Response(JSON.stringify(cgDetail1), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('/backend-api/files/file_genimg0001/download') || u.includes('/backend-api/files/file-pychart02/download')) {
      return new Response(JSON.stringify({ download_url: 'https://files.oaiusercontent.com/img.png' }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u.includes('/backend-api/files/file-userdoc01/download')) {
      return new Response(new TextEncoder().encode('a,b\n1,2\n'), { status: 200, headers: { 'content-type': 'text/csv' } });
    }
    if (u.includes('files.oaiusercontent.com/sandbox/analysis_report.pdf')) return new Response(PDF, { status: 200, headers: { 'content-type': 'application/pdf' } });
    if (u.includes('files.oaiusercontent.com/img.png')) return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
    return new Response('not found', { status: 404 });
  };

  const env = makeEnv('chatgpt.com', cgFetch);
  assert.strictEqual(env.api.CBE_VERSION, '3.2.1');

  // 切到模型文件模式并执行扫描
  env.elements.get('fileModeGen').checked = true;
  env.elements.get('fileModeAtt').checked = true;
  env.api.setMainMode('files');
  await env.elements.get('scan').onclick();

  const items = env.api.getFileItems();
  const kinds = items.map(x => x.kind);
  assert(kinds.includes('image'), '应从 tool(image_gen/python) 提取生成图片: ' + JSON.stringify(kinds));
  assert(kinds.includes('sandbox'), '应提取 sandbox:/mnt/data/analysis_report.pdf: ' + JSON.stringify(kinds));
  assert(kinds.includes('canvas'), '应提取 Canvas 画布文档: ' + JSON.stringify(kinds));
  assert(kinds.includes('dr'), '应提取 ChatGPT Deep Research 报告: ' + JSON.stringify(kinds));
  assert(kinds.includes('attachment'), '开启上传附件后应列出用户上传附件: ' + JSON.stringify(kinds));
  assert(!items.some(x => x.name.includes('fake')), 'browsing 隐藏节点假文件不得混入列表');

  // 每条文件必须带有来源对话标题与项目信息，且渲染在 #list 中
  for (const it of items) {
    assert.strictEqual(it.convTitle, '单细胞实验图表与调研', '文件缺少来源对话标题');
    assert.strictEqual(it.projectName, '科研项目A', '文件缺少所属项目');
  }
  const listHtml = env.elements.get('list').innerHTML;
  assert(listHtml.includes('来源对话：') && listHtml.includes('单细胞实验图表与调研'), '文件列表 UI 未显示来源对话');
  assert(listHtml.includes('analysis_report.pdf') && listHtml.includes('实验整理大纲.md'), '文件列表 UI 未列出具体文件名');

  // 单文件下载（测试沙箱文件走 /interpreter/download）
  const sbItem = items.find(x => x.kind === 'sandbox');
  await env.api.downloadSingleFileItem(sbItem.uid, 'raw');
  assert.strictEqual(interpreterCalled, true, '沙箱文件应通过 /interpreter/download 下载');
  assert(env.downloads.some(d => d.name === 'analysis_report.pdf'), '单文件下载未触发 analysis_report.pdf');

  // 批量导出所选文件，校验 ZIP 内包含真实文件与带来源对话链接的 文件清单.md
  await env.api.doExport();
  const zNames = env.api.getZipFiles().map(f => f.name);
  assert(zNames.some(n => n.endsWith('analysis_report.pdf')), 'ZIP 缺少沙箱 PDF');
  assert(zNames.some(n => n.includes('deep-research/') && n.endsWith('.md')), 'ZIP 缺少 ChatGPT DR 报告');
  assert(zNames.some(n => n.endsWith('实验整理大纲.md')), 'ZIP 缺少 Canvas 画布文档');
  const manifestMd = env.api.getZipFiles().find(f => f.name === '文件清单.md').data;
  assert(manifestMd.includes('| 文件名 | 类型 | 来源对话 | 所属项目 |'), '文件清单.md 缺少来源对话结构化表格');
  assert(manifestMd.includes('[单细胞实验图表与调研](https://chatgpt.com/c/conv-cg-001)'), '文件清单.md 缺少来源对话直达链接');
  const cvFile = env.api.getZipFiles().find(f => f.name.endsWith('实验整理大纲.md'));
  assert(cvFile && new TextDecoder().decode(cvFile.data).includes('完整复现参数与随机种子清单'), 'Canvas update_textdoc 增量更新应已合并');
  const drFile = env.api.getZipFiles().find(f => f.name.includes('deep-research/') && f.name.endsWith('.md'));
  const drText = new TextDecoder().decode(drFile.data);
  assert(drText.includes('[1](https://nature.com/articles/demo-1)') && drText.includes('## 参考来源'), 'ChatGPT DR 报告应解析 content_references 引用');

  console.log('[ChatGPT 文件清单/沙箱/Canvas/DR] OK：列出 ' + items.length + ' 个文件及来源对话、沙箱下载、Canvas/DR 提取均通过');
}

async function testGeminiAsideShadowNestedAndSelection() {
  // 1) 构造位于 <aside> 抽屉且嵌套在开放 Shadow DOM 中的 Gemini DR 面板
  const panelNode = makeEl('div');
  const h1 = makeEl('h1'); h1.textContent = '2026 多组学因果基础模型深度研究报告'; h1.childNodes = [{ nodeType: 3, textContent: h1.textContent }];
  const h2 = makeEl('h2'); h2.textContent = '核心发现'; h2.childNodes = [{ nodeType: 3, textContent: h2.textContent }];
  const p1 = makeEl('p'); p1.textContent = '本报告在右侧 aside 抽屉与 Shadow DOM 中渲染，包含结构因果模型与扩散生成对比结论。'.repeat(5);
  p1.childNodes = [{ nodeType: 3, textContent: p1.textContent }];
  panelNode.appendChild(h1); panelNode.appendChild(h2); panelNode.appendChild(p1);
  panelNode.textContent = h1.textContent + ' ' + h2.textContent + ' ' + p1.textContent;
  // 模拟该节点位于 <aside> 内：closest('aside') 为真，但 closest(DR_EXCLUDE_ANCESTOR) 必须为假！
  panelNode.closest = sel => sel.split(',').some(s => s.trim() === 'aside') ? makeEl('aside') : null;
  panelNode.querySelector = sel => sel === 'h1' ? h1 : null;
  panelNode.querySelectorAll = sel => sel === 'h1,h2,h3' ? [h1, h2] : [];

  const shadowHost = makeEl('gemini-side-drawer');
  shadowHost.shadowRoot = {
    querySelectorAll: sel => sel === 'deep-research-immersive-panel' ? [panelNode] : []
  };

  // 2) 模拟 Gemini 多层嵌套 [[[doc1, doc2]]] 的 RPC 响应
  const nestedDoc1 = ['d1', null, '报告甲：稀疏注意力调研', 't1', DR_LONG];
  const nestedDoc2 = ['d2', null, '报告乙：多模态检索综述', 't2', DR_LONG.replace('2026 多组学因果基础模型深度研究报告', '报告乙：多模态检索综述')];
  const cand = ['rc_1', ['已生成研究报告']];
  cand[30] = [[[nestedDoc1, nestedDoc2]]]; // 三层数组嵌套！
  const turn = [['c_abcdef123456', 'turn_1'], [0], [['请输出两份深度研究']], [[cand], null, null, 'rc_1'], [1767000000, 0]];
  const hNvQHbInner = JSON.stringify([[turn]]);
  const maZiqcInner = JSON.stringify([null, null, [['c_abcdef123456', '深度研究对话A', null, null, null, [1767000000, 0]]]]);

  const gemFetch = async input => {
    const u = typeof input === 'string' ? input : input.url;
    if (u.includes('MaZiqc')) return new Response(")]}'\n\n" + JSON.stringify([['wrb.fr', 'MaZiqc', maZiqcInner]]), { status: 200 });
    if (u.includes('hNvQHb')) return new Response(")]}'\n\n" + JSON.stringify([['wrb.fr', 'hNvQHb', hNvQHbInner]]), { status: 200 });
    return new Response('not found', { status: 404 });
  };

  const env = makeEnv('gemini.google.com', gemFetch, {
    querySelectorAll: sel => sel === '*' ? [shadowHost] : []
  });

  // 验证 <aside> + Shadow DOM 不再被误排除
  const domRep = await env.api.drExtractDOM('2026 多组学因果基础模型深度研究报告');
  assert(domRep && domRep.domTier === 'panel', '位于 <aside> 和 Shadow DOM 内的 DR 报告面板必须被正确提取');
  assert(domRep.markdown.includes('结构因果模型'), 'Shadow DOM 内报告正文未提取');

  // 验证三层嵌套 [[[doc1, doc2]]] 被完整解包
  const unpacked = env.api.drUnpackDocList(cand[30]);
  assert.strictEqual(unpacked.length, 2, '三层嵌套 DR 文档数组应解包出 2 篇文档');
  const parsedTurn = env.api.gParseGeminiTurn(turn);
  assert.strictEqual(parsedTurn.drDocs.length, 2, 'gParseGeminiTurn 应解析出全部 2 篇多层嵌套 DR 报告');

  // 验证用户通过 #drSelect 选择第 2 篇后，点击 #drMd 导出的是所选报告而不是被重检测覆盖
  env.elements.get('fileModeGen').checked = true;
  env.api.setMainMode('files');
  await env.api.drDetect(true, true);
  const sel = env.elements.get('drSelect');
  sel.hidden = false;
  sel.value = '2'; // [0]=DOM, [1]=报告甲, [2]=报告乙（或找索引）
  // 精准找到「报告乙」在 drSelect 中的索引
  const optMatches = [...sel.innerHTML.matchAll(/<option value="(\d+)">([^<]+)/g)];
  const targetOpt = optMatches.find(m => m[2].includes('报告乙'));
  assert(targetOpt, 'drSelect 应包含「报告乙」选项: ' + sel.innerHTML);
  sel.value = targetOpt[1];
  sel.onchange();
  await env.elements.get('drMd').onclick();
  assert(env.downloads.some(d => d.name.includes('报告乙')), '点击导出 MD 应严格导出 #drSelect 中选中的「报告乙」，实际：' + JSON.stringify(env.downloads));

  // 验证 Gemini 文件模式扫描能直接列出 DR 报告与来源对话，且批量 MD 尊重文件勾选并激活 #redownload
  await env.elements.get('scan').onclick();
  const gFiles = env.api.getFileItems();
  assert(gFiles.length >= 2 && gFiles.every(f => f.convTitle === '深度研究对话A' && f.kind === 'dr'), 'Gemini 文件列表应列出全部 DR 报告及其来源对话');
  assert(env.elements.get('list').innerHTML.includes('来源对话：') && env.elements.get('list').innerHTML.includes('报告乙'), 'Gemini 文件列表 UI 未显示报告名与来源对话');
  const drBatchRes = await env.api.drCollectSelected();
  assert.strictEqual(drBatchRes.length, 2, '文件模式下 drCollectSelected 应优先使用已勾选的 DR 文件项');

  console.log('[Gemini DR <aside>/ShadowDOM/嵌套解包/选择保持/文件列表] OK');
}

(async () => {
  await testChatGptFileCatalogAndDeepResearch();
  await testGeminiAsideShadowNestedAndSelection();
  console.log('ALL PASS v3.2.1');
})().catch(e => {
  console.error('FAIL:', e && e.stack || e);
  process.exit(1);
});
