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
  const fetchImpl = async () => new Response('// @version      3.2.0', { status: 200 });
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
  assert(s.api.CBE_VERSION === '3.2.0', '版本未升级');

  // 1) 双栏宽阔工作区 + 唯一浮层折叠抽屉（不挤压列表）
  assert(/id="workspace"/.test(h) && /id="mainPane"/.test(h), '缺少双栏工作区容器 #workspace/#mainPane');
  assert(/\.fold\{position:absolute;[^}]*bottom:calc\(100% \+ 8px\)/.test(h), '导出选项抽屉应为向上浮层避免挤压列表');
  assert(/:host\(\[data-platform="chatgpt"\]\[data-dock="toolbar"\]\) #fab\{right:68px/.test(h), 'ChatGPT 入口按钮应避开顶栏居中面包屑');
  assert(/id="optPanel"[^>]*\bhidden\b/.test(h), 'optPanel 默认未折叠');
  assert(/id="pause" hidden disabled/.test(h) && /id="cancel" hidden disabled/.test(h), '暂停/取消默认未隐藏');
  for (const removed of ['moreBtn', 'moreMenu', 'dockBtn', 'fontBtn', 'advBtn', 'advPanel', 'listBtn', 'listBar', 'listProj', 'selInv', 'modeHint']) {
    assert(!new RegExp('id="' + removed + '"').test(h), '已移除的冗余控件仍存在 #' + removed);
  }
  assert(!/入口：顶部绿色/.test(src), '首次引导横幅未移除');

  // 2) 视觉层级：唯一主 CTA 为绿色，主模式选中态为蓝色，扫描按钮无 primary 抢焦点
  assert(/<button class="cta" id="start">/.test(h), '主按钮不是 cta');
  assert(/<button id="scan">扫描会话<\/button>/.test(h), '扫描按钮仍有 primary 高亮');
  assert(/<button class="sm ghost" id="quickCur"[^>]*>⚡ 当前对话<\/button>/.test(h), '顶栏快捷按钮未降噪');
  assert(/#mainMode \.tabs button\.on\{background:#2563eb/.test(h), '主模式选中色未统一');

  // 3) 保留全部核心功能控件 ID
  const ids = ['fab', 'panelTitle', 'platBadge', 'quickCur', 'close',
    'mainMode', 'cfgTop', 'scopeTabs', 'workspace', 'projBox', 'projAll', 'projNone', 'refreshProj', 'projList', 'mainPane',
    'gemScope', 'filterRow', 'from', 'to', 'archivedLabel', 'archived', 'drOnlyLabel', 'drOnly',
    'convBox', 'convHint', 'convUrl', 'addConv', 'addCurrent',
    'drBox', 'drDetect', 'drSelect', 'drStatus', 'drMd', 'drPdf', 'drBatchMd', 'drBatchPdf',
    'search', 'searchClear', 'onlyUndone', 'sortBy', 'listMeta', 'stat', 'selAll', 'selNone',
    'list', 'summary', 'actionRow', 'optBtn', 'optPanel', 'optClose', 'fmtRow', 'fileOnlyRow', 'packRow', 'pack',
    'concurrency', 'redownload', 'pause', 'cancel', 'start', 'confirmBar', 'confirmNo', 'confirmYes', 'progRow', 'progText',
    'bar', 'failBox', 'retryFail', 'failClose', 'failList', 'footMeta', 'status', 'footBadge', 'checkUpdate',
    'preview', 'prevBody', 'toast'];
  for (const id of ids) assert(new RegExp('id="' + id + '"').test(h), '缺失控件 #' + id);

  // 4) 唯一折叠交互：点击「导出选项 ▾」切换浮层 hidden、aria-expanded 与箭头文案，点「收起」关闭
  const btn = s.elements.get('optBtn');
  if (!s.elements.has('optPanel')) s.elements.set('optPanel', { hidden: true, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } });
  const panel = s.elements.get('optPanel');
  panel.hidden = true;
  btn.onclick({ stopPropagation() {} });
  assert(panel.hidden === false && btn.attrs['aria-expanded'] === 'true' && btn.textContent === '导出选项 ▴', 'optBtn 展开失败');
  s.elements.get('optClose').onclick();
  assert(panel.hidden === true && btn.attrs['aria-expanded'] === 'false' && btn.textContent === '导出选项 ▾', 'optClose 收起失败');

  // 5) Gemini 下 Deep Research 报告归属「导出模型生成的文件」模式，聊天导出模式下隐藏
  const g = makeShim('gemini.google.com');
  assert(g.elements.get('drBox').hidden === true && g.elements.get('drOnlyLabel').hidden === true, 'Gemini 聊天导出模式应隐藏 Deep Research 区块');
  g.api.setMainMode('files');
  assert(g.elements.get('drBox').hidden === false && g.elements.get('drOnlyLabel').hidden === false, 'Gemini 文件导出模式应显示 Deep Research 区块');
  g.api.setMainMode('conversation');
  assert(g.elements.get('drBox').hidden === true && g.elements.get('drOnlyLabel').hidden === true, '切回聊天导出模式应重新隐藏 Deep Research 区块');

  console.log('[v3.0 双栏 UI] OK：双栏宽阔工作区、浮层选项不挤压列表、防遮挡入口、DR 归属文件模式');
  console.log('ALL PASS v3.2.0');
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
