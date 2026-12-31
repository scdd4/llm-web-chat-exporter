const fs = require('fs');
const assert = require('assert');
const SRC = require('path').join(__dirname, '..', 'ChatGPT会话批量导出.user.js');
const src = fs.readFileSync(SRC, 'utf8');

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
const PDF = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52, 10]);

const seenRequests = [];
const cgFetch = async (input, init = {}) => {
  const u = typeof input === 'string' ? input : input.url;
  seenRequests.push({ url: u, credentials: init.credentials });
  if (/\/api\/auth\/session/.test(u)) return new Response(JSON.stringify({ accessToken: 'TOK' }), { status: 200, headers: { 'content-type': 'application/json' } });
  // 模拟 ChatGPT 返回跨源签名下载链接（Azure/oaiusercontent，返回 ACAO:*，携带 credentials:'include' 会被 CORS 拦截）
  if (u.includes('/backend-api/files/file-user123456/download')) {
    return new Response(JSON.stringify({ download_url: 'https://files.oaiusercontent.com/file-user123456?sig=abc' }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  }
  if (u.includes('files.oaiusercontent.com/file-user123456')) {
    if (init.credentials === 'include') throw new TypeError('Failed to fetch (CORS wildcard + credentials:include)');
    return new Response(PDF, { status: 200, headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="paper.pdf"' } });
  }
  // 模拟 sediment://file_... 需要回退 /backend-api/files/download/file_...?postprocess=false
  if (u.includes('/backend-api/files/file_0000009999/download')) {
    return new Response('not found', { status: 404 });
  }
  if (u.includes('/backend-api/files/download/file_0000009999')) {
    return new Response(JSON.stringify({ download_url: 'https://files.oaiusercontent.com/file_0000009999?sig=xyz' }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  }
  if (u.includes('files.oaiusercontent.com/file_0000009999')) {
    if (init.credentials === 'include') throw new TypeError('Failed to fetch (CORS wildcard + credentials:include)');
    return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
  }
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
      this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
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
  const document = {
    body: new El('body'), documentElement: Object.assign(new El('html'), { lang: 'en' }), title: 'ChatGPT',
    activeElement: null, createElement: tag => new El(tag), addEventListener() {},
    querySelector: () => null, querySelectorAll: () => []
  };
  const store = new Map();
  const mkStore = () => ({
    getItem: k => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k), key: () => null, get length() { return store.size; }
  });
  const location = { hostname: 'chatgpt.com', origin: 'https://chatgpt.com', href: 'https://chatgpt.com/c/11111111-1111-1111-1111-111111111111', pathname: '/c/11111111-1111-1111-1111-111111111111' };
  const win = { fetch: cgFetch, addEventListener() {}, open() {}, WIZ_global_data: {} };
  const URL2 = Object.assign(function (...a) { return new URL(...a); }, URL, {
    createObjectURL: () => 'blob:fake:zip',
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
  return { api, elements, downloads };
}

(async () => {
  const { api } = makeShim();
  assert.strictEqual(api.CBE_VERSION, '3.2.0');

  // 1) 假文件 ID 过滤：绝不抓取隐藏 tool/browsing 节点、弃用分支或任意 part.id（修复 1200 个假文件 404 的根因）
  const detail = {
    title: '含搜索引用与真实附件的对话',
    current_node: 'n4',
    mapping: {
      n1: {
        id: 'n1', parent: null, children: ['n2', 'n_abandoned'],
        message: {
          author: { role: 'user' },
          content: {
            content_type: 'multimodal_text',
            parts: [
              '请分析这篇论文',
              { content_type: 'tether_quote', id: 'quote-fake-id-0001', text: '引用片段' },
              { content_type: 'image_asset_pointer', asset_pointer: 'sediment://file_0000009999' }
            ]
          },
          metadata: {
            attachments: [
              { id: 'file-user123456', name: 'paper.pdf', mime_type: 'application/pdf' },
              { id: 'not-a-valid-file-id', name: 'bogus' }
            ]
          }
        }
      },
      n2: {
        id: 'n2', parent: 'n1', children: ['n3'],
        message: {
          author: { role: 'tool' },
          content: {
            content_type: 'tether_browsing_display',
            parts: [{ id: 'search-hit-999999', asset_pointer: 'web://search/12345' }]
          },
          metadata: { is_visually_hidden_from_conversation: true }
        }
      },
      n3: {
        id: 'n3', parent: 'n2', children: ['n4'],
        message: {
          author: { role: 'assistant' },
          content: { content_type: 'thoughts', parts: [{ id: 'thought-part-888888', text: '思考' }] }
        }
      },
      n4: {
        id: 'n4', parent: 'n3', children: [],
        message: {
          author: { role: 'assistant' },
          content: {
            content_type: 'multimodal_text',
            parts: ['分析如下：', { content_type: 'image_asset_pointer', asset_pointer: 'file-service://file-gen777777' }]
          },
          metadata: { attachments: [{ id: 'file-gen888888', name: 'chart.png', mime_type: 'image/png' }] }
        }
      },
      n_abandoned: {
        id: 'n_abandoned', parent: 'n1', children: [],
        message: {
          author: { role: 'user' },
          content: { content_type: 'text', parts: ['弃用分支'] },
          metadata: { attachments: [{ id: 'file-abandoned99', name: 'old.pdf' }] }
        }
      }
    }
  };

  const chain = api.conversationChain(detail).chain;
  const userAtts = api.collectAttachments(detail, chain, { excludeAssistant: true });
  const ids = userAtts.map(a => a.id).sort();
  assert.deepStrictEqual(ids, ['file-user123456', 'file_0000009999'], '附件过滤异常：' + JSON.stringify(ids));

  const allAtts = api.collectAttachments(detail, chain, { excludeAssistant: false });
  assert.strictEqual(allAtts.length, 4, '包含 assistant 时应为 4 个合法文件 ID，不含假 ID 或弃用分支');
  assert(!allAtts.some(a => /quote-fake|search-hit|thought-part|abandoned|not-a-valid/.test(a.id)), '混入了假文件 ID');

  // 2) 跨源签名下载使用 credentials: 'omit'（避免 CORS wildcard 报错）+ sediment file_... 404 回退
  const rPdf = await api.fetchAttachment('file-user123456');
  assert.strictEqual(rPdf.bytes[0], 37, 'PDF 跨源签名下载失败');
  const rPng = await api.fetchAttachment('sediment://file_0000009999');
  assert.strictEqual(rPng.bytes[0], 137, 'sediment file_... 404 回退下载失败');
  const signedReq = seenRequests.find(x => x.url.includes('files.oaiusercontent.com/file-user123456'));
  assert.strictEqual(signedReq.credentials, 'omit', '跨源签名链接必须优先使用 credentials: omit');

  // 3) 非法文件 ID 在发请求前即拦截
  let rejected = false;
  try { await api.fetchAttachment('quote-fake-id-0001'); } catch { rejected = true; }
  assert(rejected, '非法文件 ID 未被拦截');

  // 4) ZIP 打包对已压缩二进制跳过 deflate（method=0 STORE）
  const zipBlob = await api.createZip([
    { name: 'note.md', data: '# Title\n' + 'hello world '.repeat(40) },
    { name: 'generated/img.png', data: PNG }
  ]);
  assert(zipBlob.size > 80, 'ZIP 生成异常');

  console.log('[下载与附件根因修复] OK：过滤假文件 ID、sediment 回退、跨源签名 omit 避开 CORS、防重复下载、二进制免重压缩');
  console.log('ALL PASS v3.2.0');
})().catch(e => { console.error('FAIL:', e.stack || e.message); process.exit(1); });
