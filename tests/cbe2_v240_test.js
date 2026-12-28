const fs = require('fs');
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
        querySelectorAll: sel => []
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
  const location = {
    hostname, origin: 'https://' + hostname,
    href: 'https://' + hostname + '/', pathname: '/'
  };
  const win = { fetch: null, addEventListener() {}, WIZ_global_data: { SNlM0e: 'TOK', cfb2h: 'BL', FdrFJe: '999999' } };
  const fn = new Function(
    'window', 'document', 'location', 'localStorage', 'sessionStorage', 'navigator', 'fetch',
    'Blob', 'TextEncoder', 'CompressionStream', 'DecompressionStream', 'Response',
    'URL', 'console', 'setTimeout', 'clearTimeout', 'setInterval', 'Headers', 'XMLHttpRequest',
    src + '\nreturn window.__CBE2__;'
  );
  const load = fetchImpl => {
    win.fetch = fetchImpl;
    return fn(win, document, location, mkStore(), mkStore(),
      { clipboard: { writeText: async () => {} } }, fetchImpl,
      Blob, TextEncoder, CompressionStream, DecompressionStream, Response,
      URL, console, setTimeout, clearTimeout, () => 0, Headers, undefined);
  };
  return { load, elements, location };
}

(async () => {
  // ── 1) ChatGPT：生成图片 + PPT 文件 + sandbox 引用 ──
  const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
  const PPT = new Uint8Array([80, 75, 3, 4, 20, 0, 0, 0, 8, 0]);
  const chatDetail = {
    title: '带图片与PPT的对话',
    current_node: 'a3',
    mapping: {
      a1: { id: 'a1', parent: null, message: {
        author: { role: 'user' }, create_time: 1766000000,
        content: { content_type: 'text', parts: ['画一张图，再做一个 PPT'] },
        metadata: { attachments: [{ id: 'file-userdoc', name: 'input.txt', mime_type: 'text/plain' }] }
      }},
      a2: { id: 'a2', parent: 'a1', message: {
        author: { role: 'assistant' }, create_time: 1766000010,
        content: { content_type: 'multimodal_text', parts: [
          '这是生成的图片：',
          { content_type: 'image_asset_pointer', asset_pointer: 'file-service://file-img123', width: 1024, height: 1024 }
        ]},
        metadata: { model_slug: 'gpt-4o' }
      }},
      a3: { id: 'a3', parent: 'a2', message: {
        author: { role: 'assistant' }, create_time: 1766000020,
        content: { content_type: 'execution_output', parts: ['已生成演示文稿 [下载](sandbox:/mnt/data/report.pptx)'] },
        metadata: { model_slug: 'gpt-5', attachments: [
          { id: 'file-ppt456', name: 'report.pptx', mime_type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }
        ] }
      }}
    }
  };
  const cgFetch = async (input) => {
    const u = typeof input === 'string' ? input : input.url;
    if (/\/api\/auth\/session/.test(u)) return new Response(JSON.stringify({ accessToken: 'TESTTOKEN' }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (/\/backend-api\/conversation\//.test(u)) return new Response(JSON.stringify(chatDetail), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('file-img123')) return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
    if (u.includes('file-ppt456')) return new Response(PPT, { status: 200, headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'content-disposition': 'attachment; filename="report.pptx"' } });
    return new Response('not found', { status: 404 });
  };
  const c = makeShim('chatgpt.com').load(cgFetch);
  const genCands = c.collectGeneratedFiles(chatDetail, c.conversationChain(chatDetail).chain);
  if (genCands.length !== 3) throw new Error('ChatGPT 生成文件候选应为 3（图片+PPT+sandbox），实际 ' + genCands.length + ' ' + JSON.stringify(genCands.map(x => x.kind)));
  if (!genCands.some(x => x.kind === 'image' && x.fileId === 'file-img123')) throw new Error('未识别生成图片');
  if (!genCands.some(x => x.kind === 'file' && x.fileId === 'file-ppt456')) throw new Error('未识别 PPT');

  const res = await c.platformConversation({ id: 'conv-1', title: '带图片与PPT的对话' }, 'attachments/', 1,
    { attachments: false, genFiles: true, genRefPrefix: 'generated/' });
  if (res.genEntries.length !== 2) throw new Error('生成文件下载数应为 2，实际 ' + res.genEntries.length + ' ' + JSON.stringify(c.getFileWarnings()));
  const img = res.genEntries.find(x => x.kind === 'image'), ppt = res.genEntries.find(x => x.kind === 'file');
  if (!img.ref.startsWith('generated/') || !/\.png$/.test(img.ref)) throw new Error('图片文件名异常: ' + img.ref);
  if (!/report\.pptx$/.test(ppt.ref)) throw new Error('PPT 文件名异常: ' + ppt.ref);
  if (img.data[0] !== 137 || ppt.data[0] !== 80) throw new Error('二进制内容不符');
  const md = c.renderFormat(res.conv, 'md', { frontmatter: false, meta: false });
  if (!md.includes(`![图片](<${img.ref}>)`)) throw new Error('Markdown 未插入图片引用: ' + md);
  if (!md.includes('report.pptx') || !md.includes(`<${ppt.ref}>`)) throw new Error('Markdown 未插入 PPT 引用: ' + md);
  if (/sandbox:\/mnt\/data/.test(md)) throw new Error('sandbox 链接未替换为本地文件: ' + md);
  const html = c.renderFormat(res.conv, 'html', { frontmatter: false, meta: false });
  if (!html.includes(`<img alt="图片" src="${img.ref}"`)) throw new Error('HTML 未渲染本地图片: ' + html.slice(-600));
  if (!html.includes(`href="${ppt.ref}"`)) throw new Error('HTML 未渲染本地文件链接');
  console.log('[ChatGPT 输出文件] OK：生成图片 PNG + PPT 下载、相对路径引用、sandbox 替换、HTML 渲染');

  // ── 2) Gemini：JSPB 网页图片/生成图片/视频/音频 + DR 文档 ──
  const rich = [];
  rich[1] = [[[['https://lh3.example.com/web.jpg'], null, null, null, '网页配图说明']]]; // field 1: w[0][0][0]=url, w[0][4]=alt
  rich[7] = [[[[null, null, null, ['img alt', null, null, 'https://lh3.example.com/gen.png']], ['gen-image-id-1']]]]; // field 7: rich[7][0][i][0][3][3]=url
  rich[59] = [[[[[null, null, null, null, null, null, null, ['https://lh3.example.com/thumb.jpg', 'https://lh3.example.com/vid.mp4']]]]]]; // field 59: [0][0][0][0][7]
  rich[60] = { 87: [[null, [null, null, null, null, null, null, null, ['https://lh3.example.com/cover.jpg', 'https://lh3.example.com/audio.mp3']]]] }; // field 86 稀疏包键 87
  const drDoc = ['doc-2', null, '深度研究：新能源', 'task-2', '# 新能源报告\n\n正文内容。'];
  const cand = ['rc_1', ['回答正文 [cite: 1]']];
  cand[12] = rich;
  cand[30] = [drDoc];
  const answers = [[cand]]; answers[3] = 'rc_1';
  const turn = [['c_1234abcd1234abcd', 't1'], [0], [['生成图片和报告']], answers, [1766000300, 0]];
  const gmFetch = async () => { throw new Error('不应发起网络请求'); };
  const g = makeShim('gemini.google.com').load(gmFetch);
  const block = g.gParseGeminiTurn(turn);
  if (!block || !block.media || block.media.length < 4) throw new Error('Gemini media 解析不足: ' + JSON.stringify(block && block.media));
  const kinds = block.media.map(x => x.kind);
  for (const k of ['image', 'video', 'audio']) if (!kinds.includes(k)) throw new Error('缺少媒体类型 ' + k + ': ' + kinds.join(','));
  const genUrl = block.media.find(x => x.fullSize);
  if (!genUrl || genUrl.url !== 'https://lh3.example.com/gen.png') throw new Error('生成图片 URL 解析错误');
  const detail = { id: '1234abcd1234abcd', blocks: [block], drDocs: block.drDocs, turns: [block] };
  const mediaItems = g.collectGeminiMedia(detail);
  if (mediaItems.length !== 5) throw new Error('Gemini 输出文件应为 5（网页图+生成图+视频+音频+DR文档），实际 ' + mediaItems.length);
  const ext = { doc: 'md', video: 'mp4', audio: 'mp3' };
  const genMap = new Map(mediaItems.map((x, i) => [x.keys[0], 'generated/' + (x.kind === 'doc' ? 'report.md' : `f${i}.${ext[x.kind] || (x.fullSize ? 'png' : 'jpg')}`)]));
  const conv = g.geminiToConversation(detail, { id: detail.id, title: '深度研究：新能源' }, genMap, 'generated/');
  const gmd = g.renderFormat(conv, 'md', { frontmatter: false, meta: false });
  if (!gmd.includes('![图片](<generated/f0.jpg>)') || !gmd.includes('![图片](<generated/f1.png>)') || !gmd.includes('[文件：report.md](<generated/report.md>)')) {
    throw new Error('Gemini 正文未追加输出文件引用: ' + gmd);
  }
  console.log('[Gemini 输出文件] OK：field 1/7/59/86 媒体解析 + DR 文档 + 正文引用');

  // ── 3) data URL 解码与文件名推断 ──
  const durl = 'data:image/png;base64,' + Buffer.from(PNG).toString('base64');
  const decoded = await c.fetchBinary(durl);
  if (decoded.mime !== 'image/png' || decoded.bytes[1] !== 80) throw new Error('data URL 解码失败');
  const used = new Set();
  const n1 = c.genFileName({ name: 'report', mime: 'application/pdf' }, 0, used);
  const n2 = c.genFileName({ name: 'report', mime: 'application/pdf' }, 1, used);
  if (n1 !== 'report.pdf' || n2 !== 'report (2).pdf') throw new Error('文件名推断/去重异常: ' + n1 + ', ' + n2);
  console.log('[工具函数] OK：data URL 解码、MIME 扩展名、重名去重');

  console.log('ALL PASS v2.4.0');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
