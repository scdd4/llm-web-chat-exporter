const fs = require('fs');
const SRC = require('path').join(__dirname, '..', 'ChatGPT会话批量导出.user.js');
const src = fs.readFileSync(SRC, 'utf8');

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
const PPT = new Uint8Array([80, 75, 3, 4, 20, 0, 0, 0, 8, 0]);
const chatDetail = {
  title: '双模式测试对话', current_node: 'a2',
  mapping: {
    a1: { id: 'a1', parent: null, message: { author: { role: 'user' }, create_time: 1766000000,
      content: { content_type: 'text', parts: ['生成图片和 PPT'] } } },
    a2: { id: 'a2', parent: 'a1', message: { author: { role: 'assistant' }, create_time: 1766000010,
      content: { content_type: 'multimodal_text', parts: [
        '已生成：', { content_type: 'image_asset_pointer', asset_pointer: 'file-service://file-img777' }
      ] },
      metadata: { model_slug: 'gpt-4o', attachments: [
        { id: 'file-ppt888', name: 'deck.pptx', mime_type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }
      ] } } }
  }
};
const cgFetch = async input => {
  const u = typeof input === 'string' ? input : input.url;
  if (/\/api\/auth\/session/.test(u)) return new Response(JSON.stringify({ accessToken: 'TESTTOKEN' }), { status: 200, headers: { 'content-type': 'application/json' } });
  if (/\/backend-api\/conversations/.test(u)) return new Response(JSON.stringify({ items: [{ id: 'conv-mode', title: '双模式测试对话', create_time: 1766000000, update_time: 1766000010 }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  if (/\/backend-api\/conversation\//.test(u)) return new Response(JSON.stringify(chatDetail), { status: 200, headers: { 'content-type': 'application/json' } });
  if (u.includes('file-img777')) return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
  if (u.includes('file-ppt888')) return new Response(PPT, { status: 200, headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'content-disposition': 'attachment; filename="deck.pptx"' } });
  return new Response('not found', { status: 404 });
};

function makeShim() {
  const elements = new Map();
  let html = '';
  const downloads = [];
  const shadow = {
    get innerHTML() { return html; }, set innerHTML(v) { html = v; },
    getElementById: id => { if (!elements.has(id)) elements.set(id, new El(id)); return elements.get(id); },
    querySelectorAll: () => []
  };
  class El {
    constructor(tag = '') {
      this.tagName = tag.toUpperCase(); this.id = ''; this.dataset = {};
      this.style = { setProperty() {}, display: '', left: '', top: '', right: '', bottom: '', width: '' };
      const cl = new Set();
      this.classList = {
        add: (...c) => c.forEach(x => cl.add(x)), remove: (...c) => c.forEach(x => cl.delete(x)),
        toggle: (c, on) => { if (on === undefined) { cl.has(c) ? cl.delete(c) : cl.add(c); } else on ? cl.add(c) : cl.delete(c); },
        contains: c => cl.has(c)
      };
      this.firstElementChild = { style: { width: '' } };
      this.value = ''; this.checked = false; this.hidden = false; this.disabled = false;
      this.textContent = ''; this.innerHTML = ''; this.title = ''; this.placeholder = '';
      this.options = []; this.href = ''; this.download = '';
      this.parentNode = null; this.isConnected = false;
    }
    setAttribute() {} getAttribute() { return ''; } removeAttribute() {}
    appendChild(c) { c.parentNode = this; c.isConnected = true; return c; } remove() {} focus() {}
    click() { if (this.download) downloads.push({ name: this.download, href: this.href }); }
    addEventListener() {} closest() { return null; }
    querySelector() { return null; } querySelectorAll() { return []; }
    attachShadow() { return shadow; }
  }
  const body = new El('body');
  const document = {
    body, documentElement: Object.assign(new El('html'), { lang: 'en' }), title: 'Test', activeElement: null,
    createElement: tag => new El(tag), addEventListener() {},
    querySelector: () => null, querySelectorAll: () => []
  };
  const store = new Map();
  const mkStore = () => ({
    getItem: k => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k), key: () => null, get length() { return store.size; }
  });
  const location = { hostname: 'chatgpt.com', origin: 'https://chatgpt.com', href: 'https://chatgpt.com/', pathname: '/' };
  const win = { fetch: cgFetch, addEventListener() {}, open() {}, WIZ_global_data: {} };
  const blobs = new Map();
  let seq = 0;
  const URL2 = Object.assign(function (...a) { return new URL(...a); }, URL, {
    createObjectURL: b => { const k = 'blob:fake:' + (++seq); blobs.set(k, b); return k; },
    revokeObjectURL() {}
  });
  const fn = new Function(
    'window', 'document', 'location', 'localStorage', 'sessionStorage', 'navigator', 'fetch',
    'Blob', 'TextEncoder', 'CompressionStream', 'DecompressionStream', 'Response',
    'URL', 'console', 'setTimeout', 'clearTimeout', 'setInterval', 'Headers', 'XMLHttpRequest',
    src + '\nreturn window.__CBE2__;'
  );
  const api = fn(win, document, location, mkStore(), mkStore(),
    { clipboard: { writeText: async () => {} } }, cgFetch,
    Blob, TextEncoder, CompressionStream, DecompressionStream, Response,
    URL2, console, setTimeout, clearTimeout, () => 0, Headers, undefined);

  const modeBtns = ['conversation', 'files'].map(m => { const e = new El('button'); e.dataset.main = m; return e; });
  const fmtMd = new El('input'); fmtMd.value = 'md'; fmtMd.checked = true;
  shadow.querySelectorAll = sel => {
    if (sel === '#mainMode [data-main]') return modeBtns;
    if (sel === '.fmt:checked') return fmtMd.checked ? [fmtMd] : [];
    if (sel === '.fmt') return [fmtMd];
    return [];
  };
  return { api, elements, html: () => html, downloads, blobs, modeBtns, fmtMd, shadow };
}

(async () => {
  const s = makeShim();
  const h = s.html();
  if (!/<div id="mainMode"[^>]*>[\s\S]*?data-main="conversation"[\s\S]*?data-main="files"/.test(h))
    throw new Error('顶部两个主模式按钮未渲染');
  if (!/id="fmtRow"/.test(h) || !/id="fileOnlyRow"/.test(h)) throw new Error('模式相关配置行缺失');

  // 1) 对话模式（默认，勾选「模型输出文件」）
  if (s.elements.get('start').textContent !== '开始导出') throw new Error('默认不是对话模式');
  s.elements.get('pack').value = 'files';
  s.elements.get('genFiles').checked = true;
  await s.elements.get('scan').onclick();
  await s.api.doExport();
  const z1 = s.api.getZipFiles().map(f => f.name);
  if (!z1.some(n => n.endsWith('.md')) || !z1.includes('index.md'))
    throw new Error('对话模式应包含正文与 index.md: ' + JSON.stringify(z1));
  if (!z1.some(n => n.includes('generated/')))
    throw new Error('对话模式应包含模型输出文件: ' + JSON.stringify(z1));

  // 2) 文件模式
  s.elements.get('start').textContent = '';
  s.api.setMainMode('files');
  s.elements.get('fileModeGen').checked = true;
  if (s.elements.get('start').textContent !== '导出模型文件') throw new Error('文件模式按钮文案未切换');
  if (s.elements.get('fmtRow').hidden !== true || s.elements.get('fileOnlyRow').hidden !== false)
    throw new Error('文件模式应隐藏格式行、显示文件选项行');
  await s.api.doExport();
  const z2 = s.api.getZipFiles().map(f => f.name);
  if (z2.some(n => n.endsWith('.md') && n !== '文件清单.md'))
    throw new Error('文件模式不应包含对话正文: ' + JSON.stringify(z2));
  if (!z2.includes('文件清单.md')) throw new Error('文件清单.md 缺失: ' + JSON.stringify(z2));
  if (!z2.some(n => n.includes('generated/') && n.endsWith('.png')) ||
      !z2.some(n => n.includes('generated/') && n.endsWith('.pptx')))
    throw new Error('文件模式未包含生成图片与 PPT: ' + JSON.stringify(z2));
  const idx = s.api.getZipFiles().find(f => f.name === '文件清单.md').data;
  if (!idx.includes('](<') || !idx.includes('.pptx') || !idx.includes('.png'))
    throw new Error('文件清单缺少相对链接: ' + idx.slice(0, 300));
  const rep = JSON.parse(s.api.getZipFiles().find(f => f.name === '_export-report.json').data);
  if (rep.mode !== 'files' || rep.model_output_files !== 2)
    throw new Error('导出报告模式/文件数异常: ' + JSON.stringify(rep));

  console.log('[双主模式] OK：顶部切换、对话模式正文+文件、文件模式仅生成文件+文件清单与报告');
  console.log('ALL PASS v2.4.4');
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
