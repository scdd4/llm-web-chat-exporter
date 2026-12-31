const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const EXT_DIR = path.join(ROOT, 'extension');
const USERSCRIPT_PATH = path.join(ROOT, 'ChatGPT会话批量导出.user.js');

const PNG_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);

function testManifestAndAssets() {
  const mf = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'manifest.json'), 'utf8'));
  const us = fs.readFileSync(USERSCRIPT_PATH, 'utf8');
  const usVer = us.match(/^\s*\/\/\s*@version\s+([0-9.]+)/m)[1];

  assert.strictEqual(mf.manifest_version, 3, 'manifest_version 必须为 3');
  assert.strictEqual(mf.version, usVer, 'manifest.json 版本必须与主脚本一致');
  assert.strictEqual(mf.default_locale, 'zh_CN', 'default_locale 应为 zh_CN');
  assert.deepStrictEqual(mf.permissions, ['downloads', 'activeTab'], '权限必须最小化为 downloads + activeTab');

  for (const hp of mf.host_permissions) {
    assert(!hp.includes('<all_urls>') && !hp.includes('*://*/*'), '禁止宽泛 host_permissions: ' + hp);
  }

  assert.strictEqual(mf.content_scripts.length, 2, '应包含 ISOLATED 与 MAIN 双世界脚本');
  const worlds = mf.content_scripts.map(c => `${c.world}:${c.js.join(',')}:${c.run_at}`);
  assert(worlds.includes('ISOLATED:bridge.js:document_start'), '缺少 ISOLATED bridge.js');
  assert(worlds.includes('MAIN:core.js:document_start'), '缺少 MAIN core.js');

  for (const loc of ['zh_CN', 'en']) {
    const msgs = JSON.parse(fs.readFileSync(path.join(EXT_DIR, '_locales', loc, 'messages.json'), 'utf8'));
    assert(msgs.extName.message.length > 0, `${loc} extName 不能为空`);
    assert(msgs.extShortName.message.length <= 12, `${loc} extShortName 超过 12 字符`);
    assert(msgs.extDescription.message.length <= 132, `${loc} extDescription 超过 132 字符`);
  }

  for (const rel of ['core.js', 'background.js', 'bridge.js', 'popup.html', 'popup.js', 'icons/icon16.png', 'icons/icon32.png', 'icons/icon48.png', 'icons/icon128.png']) {
    const fp = path.join(EXT_DIR, rel);
    assert(fs.existsSync(fp) && fs.statSync(fp).size > 0, '扩展关键文件缺失或为空：' + rel);
  }

  const coreSrc = fs.readFileSync(path.join(EXT_DIR, 'core.js'), 'utf8');
  assert(coreSrc.includes('const CBE_IS_EXTENSION = true;'), 'core.js 必须开启 CBE_IS_EXTENSION = true');
  assert(coreSrc.includes("const UPDATE_URL = '';"), 'core.js 必须清空 UPDATE_URL');
  assert(!coreSrc.includes('cbe.user.js'), 'core.js 不得包含远程脚本 URL cbe.user.js');
  assert(!coreSrc.includes('==UserScript=='), 'core.js 不得残留 UserScript 头部');

  console.log('[MV3 Manifest/Assets] OK：v' + mf.version + '、双世界注入、最小权限、零远程代码引用');
}

async function testBackgroundAndEndToEndBridge() {
  const bgSrc = fs.readFileSync(path.join(EXT_DIR, 'background.js'), 'utf8');
  const bridgeSrc = fs.readFileSync(path.join(EXT_DIR, 'bridge.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(EXT_DIR, 'core.js'), 'utf8');

  // 1. 构建 background.js 沙箱与模拟 chrome API
  const bgListeners = [];
  const bgDownloads = [];
  const bgFetched = [];
  const bgChrome = {
    runtime: {
      lastError: null,
      onMessage: { addListener: fn => bgListeners.push(fn) }
    },
    downloads: {
      download: (opts, cb) => {
        bgDownloads.push(opts);
        cb(1001);
      }
    }
  };
  const bgFetch = async (url, init = {}) => {
    bgFetched.push({ url, credentials: init.credentials });
    if (url.startsWith('https://files.oaiusercontent.com/')) {
      return new Response(PNG_BYTES, {
        status: 200,
        headers: { 'content-type': 'image/png', 'content-disposition': 'attachment; filename="chart.png"' }
      });
    }
    return new Response('nope', { status: 404 });
  };
  vm.runInNewContext(bgSrc, { chrome: bgChrome, fetch: bgFetch, URL, Uint8Array, btoa, Promise, Error, Set, RegExp, String, console });
  assert.strictEqual(bgListeners.length, 1, 'background.js 应注册 1 个 onMessage 监听');

  const dispatchBg = (msg, sender) => new Promise(resolve => {
    const listener = bgListeners[0];
    let done = false;
    const sendResponse = r => { if (!done) { done = true; resolve(r); } };
    const asyncRet = listener(msg, sender, sendResponse);
    if (!asyncRet && !done) resolve(null);
  });

  // 安全边界校验 1：拒绝未授权来源页面
  const rBadSender = await dispatchBg(
    { __cbe2Bg: true, action: 'fetchBinary', payload: { url: 'https://files.oaiusercontent.com/a.png' } },
    { tab: { url: 'https://evil.example/phish' } }
  );
  assert.strictEqual(rBadSender.ok, false, '必须拒绝非 ChatGPT/Gemini 来源消息');

  // 安全边界校验 2：拒绝非白名单抓取域名
  const rBadHost = await dispatchBg(
    { __cbe2Bg: true, action: 'fetchBinary', payload: { url: 'https://evil.example/secret.bin' } },
    { tab: { url: 'https://chatgpt.com/c/123' } }
  );
  assert.strictEqual(rBadHost.ok, false, '必须拒绝白名单外下载域名');

  // 安全边界校验 3：拒绝非 data: URL 下载
  const rBadDl = await dispatchBg(
    { __cbe2Bg: true, action: 'download', payload: { dataUrl: 'https://evil.example/drop.exe', filename: 'x.exe' } },
    { tab: { url: 'https://chatgpt.com/c/123' } }
  );
  assert.strictEqual(rBadDl.ok, false, '必须拒绝非 data: URL 下载');

  // 安全边界校验 4：路径穿越文件名清洗
  const rGoodDl = await dispatchBg(
    { __cbe2Bg: true, action: 'download', payload: { dataUrl: 'data:application/zip;base64,UEsFBgAAAAAAAAAAAAAAAAAAAAAAAA==', filename: '../../evil:bad?.zip' } },
    { tab: { url: 'https://chatgpt.com/c/123' } }
  );
  assert.strictEqual(rGoodDl.ok, true, '合法 dataUrl 下载应成功');
  assert.strictEqual(rGoodDl.result.filename, 'evil_bad_.zip', '文件名路径穿越与非法字符应被清洗');
  assert.strictEqual(bgDownloads[0].filename, 'evil_bad_.zip');
  console.log('[MV3 Background 安全门禁] OK：来源校验、域名白名单、dataUrl 校验、文件名清洗均通过');

  // 2. 端到端串联 MAIN(core.js) <-> ISOLATED(bridge.js) <-> background.js
  const msgListeners = [];
  const popupListeners = [];
  const location = {
    hostname: 'chatgpt.com',
    origin: 'https://chatgpt.com',
    href: 'https://chatgpt.com/c/11111111-1111-1111-1111-111111111111',
    pathname: '/c/11111111-1111-1111-1111-111111111111'
  };
  const sharedWin = {
    addEventListener(ev, fn) { if (ev === 'message') msgListeners.push(fn); },
    postMessage(data, _origin) {
      setTimeout(() => {
        for (const fn of msgListeners.slice()) fn({ source: sharedWin, data });
      }, 0);
    },
    open() {},
    WIZ_global_data: {}
  };

  // 加载 ISOLATED 世界 bridge.js
  const bridgeChrome = {
    runtime: {
      lastError: null,
      sendMessage: (msg, cb) => {
        dispatchBg(msg, { tab: { url: location.href } }).then(resp => cb(resp));
      },
      onMessage: { addListener: fn => popupListeners.push(fn) }
    }
  };
  vm.runInNewContext(bridgeSrc, { window: sharedWin, location, chrome: bridgeChrome, Set, String, console });
  assert.strictEqual(popupListeners.length, 1, 'bridge.js 应监听 popup 消息');

  // 加载 MAIN 世界 core.js（直接 fetch 模拟 CORS 报错，验证自动回退扩展通道）
  const elements = new Map();
  let shadowHtml = '';
  class El {
    constructor(tag = '') {
      this.tagName = tag.toUpperCase(); this.id = ''; this.dataset = {};
      this.style = { setProperty() {}, display: '', left: '', top: '', right: '', bottom: '', width: '' };
      this.classList = {
        _s: new Set(),
        add(...a) { a.forEach(x => this._s.add(x)); },
        remove(...a) { a.forEach(x => this._s.delete(x)); },
        toggle(x, f) { if (f === undefined ? !this._s.has(x) : f) this._s.add(x); else this._s.delete(x); },
        contains(x) { return this._s.has(x); }
      };
      this.firstElementChild = { style: { width: '' } };
      this.value = ''; this.checked = false; this.hidden = false; this.disabled = false;
      this.textContent = ''; this.innerHTML = ''; this.title = ''; this.placeholder = '';
      this.options = []; this.href = ''; this.download = '';
      this.parentNode = null; this.isConnected = false;
    }
    setAttribute() {} getAttribute() { return ''; } removeAttribute() {}
    appendChild(c) { c.parentNode = this; c.isConnected = true; return c; } remove() {} focus() {}
    click() {} addEventListener() {} closest() { return null; }
    querySelector() { return null; } querySelectorAll() { return []; }
    attachShadow() {
      return {
        get innerHTML() { return shadowHtml; }, set innerHTML(v) { shadowHtml = v; },
        getElementById: id => { if (!elements.has(id)) elements.set(id, new El(id)); return elements.get(id); },
        querySelectorAll: () => []
      };
    }
  }
  let pageFetchCalls = 0;
  const corsFailingFetch = async u => {
    pageFetchCalls++;
    if (String(u).includes('files.oaiusercontent.com')) throw new TypeError('CORS blocked');
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  sharedWin.fetch = corsFailingFetch;

  const doc = {
    body: new El('body'), documentElement: Object.assign(new El('html'), { lang: 'zh-CN' }), title: 'ChatGPT',
    activeElement: null, createElement: tag => new El(tag), addEventListener() {},
    querySelector: () => null, querySelectorAll: () => []
  };
  const store = new Map();
  const mkStore = () => ({
    getItem: k => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k), key: () => null, get length() { return store.size; }
  });
  const URL2 = Object.assign(function (...a) { return new URL(...a); }, URL, {
    createObjectURL: () => 'blob:ext:test', revokeObjectURL() {}
  });
  // Node 下提供简化版 FileReader 以测试 dl() 的扩展下载通道
  class MockFileReader {
    readAsDataURL(blob) {
      blob.arrayBuffer().then(ab => {
        const b64 = Buffer.from(ab).toString('base64');
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
        if (this.onload) this.onload();
      });
    }
  }

  const fn = new Function(
    'window', 'document', 'location', 'localStorage', 'sessionStorage', 'navigator', 'fetch',
    'Blob', 'FileReader', 'TextEncoder', 'CompressionStream', 'DecompressionStream', 'Response',
    'URL', 'console', 'setTimeout', 'clearTimeout', 'setInterval', 'Headers', 'XMLHttpRequest', 'atob',
    coreSrc + '\nreturn window.__CBE2__;'
  );
  const api = fn(sharedWin, doc, location, mkStore(), mkStore(),
    { clipboard: { writeText: async () => {} } }, corsFailingFetch,
    Blob, MockFileReader, TextEncoder, CompressionStream, DecompressionStream, Response,
    URL2, console, setTimeout, clearTimeout, () => 0, Headers, undefined, atob);

  assert.strictEqual(api.CBE_IS_EXTENSION, true, '运行时 CBE_IS_EXTENSION 应为 true');
  assert.strictEqual(elements.get('checkUpdate').hidden, true, '扩展模式下 #checkUpdate 必须隐藏');

  // checkScriptUpdate 必须是安全空操作（0 网络请求）
  const beforeCalls = pageFetchCalls;
  await api.checkScriptUpdate();
  assert.strictEqual(pageFetchCalls, beforeCalls, '扩展模式下 checkScriptUpdate 不得发起网络请求');

  // 端到端测试 1：页面直接 fetch 遇 CORS 报错 -> 自动经 bridge -> background.js 抓取并还原字节
  const resp = await api.fetchSignedOrDirect('https://files.oaiusercontent.com/chart-1.png', corsFailingFetch);
  assert.strictEqual(resp.ok, true, 'CORS 回退扩展通道抓取应成功');
  assert.strictEqual(resp.headers.get('content-type'), 'image/png');
  const gotBytes = new Uint8Array(await resp.arrayBuffer());
  assert.deepStrictEqual(Array.from(gotBytes), Array.from(PNG_BYTES), '扩展通道还原的二进制字节必须完全一致');
  assert(bgFetched.some(x => x.url === 'https://files.oaiusercontent.com/chart-1.png'), 'background.js 应收到抓取请求');

  // 端到端测试 2：dl(blob, name) 经 bridge -> background.js -> chrome.downloads.download
  const dlCountBefore = bgDownloads.length;
  api.dl(new Blob([PNG_BYTES], { type: 'application/zip' }), '导出测试.zip');
  await new Promise(r => setTimeout(r, 80));
  assert.strictEqual(bgDownloads.length, dlCountBefore + 1, '扩展模式 dl() 应调用 chrome.downloads.download');
  assert.strictEqual(bgDownloads[bgDownloads.length - 1].filename, '导出测试.zip');
  assert(bgDownloads[bgDownloads.length - 1].url.startsWith('data:application/zip;base64,'));

  // 端到端测试 3：Popup togglePanel 指令经 bridge -> core.js 切换面板显示（panel 使用 hidden 属性）
  const panel = elements.get('panel');
  panel.hidden = true;
  popupListeners[0]({ __cbe2Popup: true, action: 'togglePanel' }, {}, () => {});
  await new Promise(r => setTimeout(r, 40));
  assert.strictEqual(panel.hidden, false, 'Popup togglePanel 应打开面板（panel.hidden === false）');
  popupListeners[0]({ __cbe2Popup: true, action: 'togglePanel' }, {}, () => {});
  await new Promise(r => setTimeout(r, 40));
  assert.strictEqual(panel.hidden, true, '再次 togglePanel 应关闭面板（panel.hidden === true）');

  console.log('[MV3 端到端桥接] OK：CORS 跨源回退、chrome.downloads 通道、Popup 开关面板、隐藏检查更新全部通过');
}

(async () => {
  testManifestAndAssets();
  await testBackgroundAndEndToEndBridge();
  const mf = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'manifest.json'), 'utf8'));
  console.log('ALL PASS MV3 v' + mf.version);
})().catch(e => {
  console.error('FAIL:', e && e.stack || e);
  process.exit(1);
});
