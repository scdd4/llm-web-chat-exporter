const fs = require('fs');
const SRC = require('path').join(__dirname, '..', 'ChatGPT会话批量导出.user.js');
const src = fs.readFileSync(SRC, 'utf8');

function makeShim(hostname, fetchImpl) {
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
      this.parentNode = null; this.isConnected = false;
    }
    setAttribute() {} getAttribute() { return ''; } removeAttribute() {}
    appendChild(c) { c.parentNode = this; c.isConnected = true; return c; } remove() {} focus() {} click() {}
    addEventListener() {} closest() { return null; }
    querySelector() { return null; } querySelectorAll() { return []; }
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
  const opened = [];
  const win = {
    fetch: fetchImpl, addEventListener() {}, open: (...a) => opened.push(a),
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
  return { api, elements, html: () => html, opened };
}

(async () => {
  const fetchNew = async url => {
    if (String(url).includes('cbe.user.js')) {
      return new Response('// ==UserScript==\n// @version      2.5.3\n// ==/UserScript==', { status: 200 });
    }
    return new Response('not found', { status: 404 });
  };
  const s1 = makeShim('chatgpt.com', fetchNew);
  const h = s1.html();
  if (!/<button id="fab"[^>]*><span aria-hidden="true">⇩<\/span><span>导出<\/span><\/button>/.test(h))
    throw new Error('FAB 文案不是「⇩ 导出」');
  if (/<span class="ver">/.test(h)) throw new Error('仍存在 .ver 徽章');
  if (!/<div class="row" id="footMeta">[\s\S]*?<span id="footBadge"[^>]*><span class="fv">v2\.5\.2<\/span><button id="checkUpdate"/.test(h))
    throw new Error('面板右下角版本号/检查更新按钮未正确渲染');
  if (/id="cornerBadge"/.test(h)) throw new Error('仍存在屏幕左下角旧角标');
  if (s1.api.CBE_VERSION !== '2.5.2') throw new Error('CBE_VERSION 不一致');
  if (s1.api.cmpSemver('2.5.3', '2.5.2') !== 1 || s1.api.cmpSemver('2.5.2', '2.5.2') !== 0 || s1.api.cmpSemver('2.5.1', '2.5.2') !== -1)
    throw new Error('版本比较错误');
  await s1.api.checkScriptUpdate();
  const msg1 = s1.elements.get('toast').textContent;
  if (!msg1.includes('发现新版本 v2.5.3')) throw new Error('新版本提示异常: ' + msg1);
  if (!s1.opened.some(a => a[0] === s1.api.UPDATE_URL)) throw new Error('发现新版本时未打开更新地址');
  if (s1.elements.get('checkUpdate').disabled !== false) throw new Error('检查按钮未恢复可用');

  const fetchSame = async () => new Response('// @version      2.5.2', { status: 200 });
  const s2 = makeShim('gemini.google.com', fetchSame);
  await s2.api.checkScriptUpdate();
  if (!s2.elements.get('toast').textContent.includes('当前已是最新版本 v2.5.2'))
    throw new Error('同版本提示异常: ' + s2.elements.get('toast').textContent);
  if (s2.opened.length) throw new Error('同版本不应打开新标签');

  const fetchFail = async () => { throw new Error('CSP blocked'); };
  const s3 = makeShim('gemini.google.com', fetchFail);
  await s3.api.checkScriptUpdate();
  if (!s3.elements.get('toast').textContent.includes('已打开脚本页面'))
    throw new Error('降级提示异常: ' + s3.elements.get('toast').textContent);
  if (!s3.opened.some(a => a[0] === s3.api.UPDATE_URL)) throw new Error('降级时未打开更新地址');

  console.log('[UI 角标/检查更新] OK：按钮「导出」、面板右下角 v2.5.2 + 检查更新、3 种更新分支');
  console.log('ALL PASS v2.5.2');
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
