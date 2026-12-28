const fs = require('fs');
const assert = require('assert');
const SRC = require('path').join(__dirname, '..', 'ChatGPT会话批量导出.user.js');
const src = fs.readFileSync(SRC, 'utf8');

function makeShim(hostname) {
  const elements = new Map();
  let html = '';
  class El {
    constructor(tag = '') {
      this.tagName = tag.toUpperCase(); this.id = ''; this.dataset = {};
      this.style = { setProperty() {}, display: '', left: '', top: '', right: '', bottom: '', width: '' };
      this.classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
      this.firstElementChild = { style: { width: '' } };
      this.value = ''; this.checked = false; this.hidden = false; this.disabled = false;
      this.textContent = ''; this.innerHTML = ''; this.title = ''; this.placeholder = '';
      this.options = []; this.href = ''; this.download = '';
      this.parentNode = null; this.isConnected = false; this.attrs = {};
    }
    setAttribute(k, v) { this.attrs[k] = v; }
    getAttribute(k) { return this.attrs[k] ?? null; }
    removeAttribute(k) { delete this.attrs[k]; }
    appendChild(c) { c.parentNode = this; c.isConnected = true; return c; }
    remove() {} focus() {} click() {}
    addEventListener() {}
    closest() { return null; }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    attachShadow() {
      return {
        get innerHTML() { return html; }, set innerHTML(v) { html = v; },
        getElementById: id => { if (!elements.has(id)) elements.set(id, new El(id)); return elements.get(id); },
        querySelectorAll: () => []
      };
    }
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
  const location = { hostname, origin: 'https://' + hostname, href: 'https://' + hostname + '/', pathname: '/' };
  const fetchImpl = async () => new Response('// @version      2.4.9', { status: 200 });
  const win = {
    fetch: fetchImpl, addEventListener() {}, open() {},
    WIZ_global_data: { SNlM0e: 'TOK', cfb2h: 'BL', FdrFJe: '999999' }
  };
  const fn = new Function(
    'window', 'document', 'location', 'localStorage', 'sessionStorage', 'navigator', 'fetch',
    'Blob', 'TextEncoder', 'CompressionStream', 'DecompressionStream', 'Response',
    'URL', 'console', 'setTimeout', 'clearTimeout', 'setInterval', 'Headers', 'XMLHttpRequest',
    src + '\nreturn window.__CBE2__;'
  );
  const api = fn(win, document, location, mkStore(), mkStore(),
    { clipboard: { writeText: async () => {} } }, fetchImpl,
    Blob, TextEncoder, CompressionStream, DecompressionStream, Response,
    URL, console, setTimeout, clearTimeout, () => 0, Headers, undefined);
  return { api, elements, html: () => html };
}

(async () => {
  const s = makeShim('chatgpt.com');
  const h = s.html();
  assert(s.api.CBE_VERSION === '2.4.9', '版本未升级');

  // 1) 渐进披露：低频区块默认折叠，平时仅显示主流程
  for (const id of ['advPanel', 'listBar', 'optPanel', 'moreMenu']) {
    assert(new RegExp('id="' + id + '"[^>]*\\bhidden\\b').test(h), id + ' 默认未折叠');
  }
  assert(/id="pause" hidden disabled/.test(h) && /id="cancel" hidden disabled/.test(h), '暂停/取消默认未隐藏');
  assert(/#modeHint\{display:none !important\}/.test(h), '冗余模式提示未隐藏');
  assert(!/入口：顶部绿色/.test(src), '首次引导横幅未移除');

  // 2) 视觉层级：唯一主 CTA 为绿色，模式选中态与扫描按钮为蓝色系
  assert(/<button class="cta" id="start">/.test(h), '主按钮不是 cta');
  assert(/<button id="scan">扫描会话<\/button>/.test(h), '扫描按钮仍有 primary 高亮');
  assert(/<button class="sm ghost" id="quickCur"[^>]*>⚡ 当前对话<\/button>/.test(h), '顶栏快捷按钮未降噪');
  assert(/#mainMode \.tabs button\.on\{background:#2563eb/.test(h), '主模式选中色未统一');

  // 3) 保留全部功能控件 ID（渐进披露不删功能）
  const ids = ['fab', 'panelTitle', 'platBadge', 'quickCur', 'moreBtn', 'moreMenu', 'dockBtn', 'fontBtn', 'close',
    'mainMode', 'cfgTop', 'scopeTabs', 'refreshProj', 'projBox', 'projAll', 'projNone', 'projList',
    'gemScope', 'convBox', 'convHint', 'convUrl', 'addConv', 'addCurrent', 'advBtn', 'advPanel', 'from', 'to',
    'archived', 'drOnly', 'drBox', 'drDetect', 'drStatus', 'drMd', 'drPdf', 'drBatchMd', 'drBatchPdf',
    'search', 'searchClear', 'onlyUndone', 'stat', 'listBtn', 'listBar', 'listProj', 'sortBy', 'selAll', 'selNone',
    'selInv', 'list', 'summary', 'actionRow', 'optBtn', 'optPanel', 'fmtRow', 'fileOnlyRow', 'packRow', 'pack',
    'concurrency', 'pause', 'cancel', 'start', 'confirmBar', 'confirmNo', 'confirmYes', 'progRow', 'progText',
    'bar', 'failBox', 'retryFail', 'failClose', 'failList', 'footMeta', 'status', 'footBadge', 'checkUpdate',
    'preview', 'prevBody', 'toast'];
  for (const id of ids) assert(new RegExp('id="' + id + '"').test(h), '缺失控件 #' + id);

  // 4) 折叠交互：点击切换 hidden 与 aria-expanded
  for (const [btnId, panelId] of [['advBtn', 'advPanel'], ['listBtn', 'listBar'], ['optBtn', 'optPanel'], ['moreBtn', 'moreMenu']]) {
    const btn = s.elements.get(btnId);
    if (!s.elements.has(panelId)) s.elements.set(panelId, { hidden: true, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } });
    const panel = s.elements.get(panelId);
    panel.hidden = true;
    btn.onclick({ stopPropagation() {} });
    assert(panel.hidden === false && btn.attrs['aria-expanded'] === 'true', btnId + ' 展开失败');
    btn.onclick({ stopPropagation() {} });
    assert(panel.hidden === true && btn.attrs['aria-expanded'] === 'false', btnId + ' 收起失败');
  }

  console.log('[精简 UI] OK：渐进披露、唯一主 CTA、全功能保留、折叠交互正常');
  console.log('ALL PASS v2.4.9');
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
