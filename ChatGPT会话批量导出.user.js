// ==UserScript==
// @name         大模型网页端对话导出
// @namespace    https://workbuddy.local/chatgpt-export
// @version      3.2.1
// @description  大模型网页端对话导出：自动识别 ChatGPT / Gemini，全新双栏宽阔工作区布局，彻底消除列表挤压与元素遮挡。顶部集成「导出对话」与「导出模型生成的文件」双主模式（Deep Research 报告导出归入文件模式，精准定位报告面板与 RPC 文档）；左侧独立项目栏 + 右侧大视野对话列表 + 浮层式「导出选项 ▾」单层折叠抽屉 + 面板右下角版本号与检查更新。兼容暴力猴与篡改猴，全程本地处理，零外部依赖。
// @author       Sine
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @match        https://gemini.google.com/*
// @updateURL    https://sine.yn.cn/userscript/cbe.user.js
// @downloadURL  https://sine.yn.cn/userscript/cbe.user.js
// @grant        none
// @run-at       document-start
// ==/UserScript==

(() => {
'use strict';

const PLATFORM = /gemini\.google\.com/i.test(location.hostname) ? 'gemini' : 'chatgpt';
const PLATFORM_LABEL = PLATFORM === 'gemini' ? 'Gemini' : 'ChatGPT';
const TAG = '[大模型网页端对话导出]';
const CBE_VERSION = '3.2.1';
const CBE_IS_EXTENSION = false;
const UPDATE_URL = 'https://sine.yn.cn/userscript/cbe.user.js';
const FENCE = String.fromCharCode(96).repeat(3);
const STORE_PREFIX = 'cbe2:detail:';
const state = {
  token: null, accountId: null, backoff: 1, streak: 0,
  projects: [], conversations: [], selected: new Set(),
  scopeMode: 'project', selectedProjects: null, // null = 全选项目；Set 存放勾选的项目 ID（含 __root__）
  pinned: new Set(), // 按对话模式手动添加的对话 ID，扫描时不丢失
  metaCache: new Map(), // 累积所有已扫描会话元数据，切换项目范围时无需重复请求
  autoScanTimer: null, concurrencyCap: 99, scannedKeys: new Set(), scanKey: '',
  running: false, paused: false, cancelled: false,
  zipFiles: [], merged: null, failures: [], doneCount: 0, totalCount: 0, lastZip: null,
  listLimit: 100, sortBy: 'updated_desc',
  startTime: 0, lastRun: null, retryIds: null, drag: null, dock: 'toolbar',
  drReport: null, drReports: [], drSelectedByUser: false, lastChatId: null, onlyUndone: false, doneIds: new Set(), scannedOnce: false, previewId: null,
  genFileCount: 0, fileWarnings: [], mainMode: 'conversation', fileModeGen: true, fileModeAtt: false,
  fileItems: [], fileSelected: new Set(), fileCatalogByConv: new Map(), fileKindFilter: 'all', fileScanning: false, panelOpened: false
};

/* ---------- 尽早捕获页面请求中的 Authorization / account-id ---------- */
(function hookFetch() {
  const orig = window.fetch;
  if (typeof orig !== 'function') return;
  window.fetch = function (input, init) {
    const h = init && init.headers;
    let auth = null, acct = null;
    if (h instanceof Headers) {
      auth = h.get('authorization'); acct = h.get('chatgpt-account-id');
    } else if (Array.isArray(h)) {
      for (const [k, v] of h) {
        if (/^authorization$/i.test(k)) auth = v;
        if (/^chatgpt-account-id$/i.test(k)) acct = v;
      }
    } else if (h && typeof h === 'object') {
      for (const k of Object.keys(h)) {
        if (/^authorization$/i.test(k)) auth = h[k];
        if (/^chatgpt-account-id$/i.test(k)) acct = h[k];
      }
    }
    if (auth && /^Bearer\s+/i.test(auth)) state.token = auth.replace(/^Bearer\s+/i, '').trim();
    if (acct) state.accountId = acct;
    return orig.apply(this, arguments);
  };
})();

/* ---------- Gemini batchexecute observe-replay 拦截器（document-start） ---------- */
const GEMINI = {
  rpcList: 'MaZiqc', rpcContent: 'hNvQHb',
  templates: new Map(), maxReqid: 0, origFetch: null, at: null,
  bl: '', fsid: '', lastTemplate: null
};
(function hookGeminiBatch() {
  if (PLATFORM !== 'gemini') return;
  const win = (typeof unsafeWindow !== 'undefined' && unsafeWindow) ? unsafeWindow : window;
  GEMINI.origFetch = typeof win.fetch === 'function' ? win.fetch.bind(win) : null;
  const bodyStr = b => {
    if (typeof b === 'string') return b;
    try { if (b instanceof URLSearchParams) return b.toString(); } catch {}
    return null;
  };
  const record = (url, headers, body) => {
    let u; try { u = new URL(url, location.origin); } catch { return; }
    if (!/\/batchexecute/.test(u.pathname)) return;
    const rid = u.searchParams.get('rpcids');
    const n = Number(u.searchParams.get('_reqid'));
    if (Number.isFinite(n) && n > GEMINI.maxReqid) GEMINI.maxReqid = n;
    const blP = u.searchParams.get('bl'); if (blP) GEMINI.bl = blP;
    const fsidP = u.searchParams.get('f.sid'); if (fsidP) GEMINI.fsid = fsidP;
    body = bodyStr(body);
    if (body == null) return;
    const atM = body.match(/(?:^|&)at=([^&]+)/);
    if (atM) { try { GEMINI.at = decodeURIComponent(atM[1]); } catch {} }
    if (!rid) return;
    const h = {};
    if (headers instanceof Headers) headers.forEach((v, k) => { h[k] = v; });
    else if (Array.isArray(headers)) for (const [k, v] of headers) h[k] = v;
    else if (headers && typeof headers === 'object') Object.assign(h, headers);
    for (const id of rid.split(',')) {
      if (id.trim()) GEMINI.templates.set(id.trim(), { url: u.toString(), headers: h, body });
    }
    GEMINI.lastTemplate = { url: u.toString(), headers: h, body };
  };
  if (typeof win.fetch === 'function') {
    win.fetch = function (input, init) {
      let url = typeof input === 'string' ? input : (input && input.url) || '';
      if (url && init && init.body != null) record(url, init.headers, init.body);
      return GEMINI.origFetch.apply(win, arguments);
    };
  }
  const XHR = win.XMLHttpRequest;
  if (XHR && XHR.prototype) {
    const proto = XHR.prototype, open = proto.open, send = proto.send, setH = proto.setRequestHeader;
    proto.open = function (m, u) { this.__cbeUrl = typeof u === 'string' ? u : (u && u.href) || ''; this.__cbeH = {}; return open.apply(this, arguments); };
    proto.setRequestHeader = function (k, v) { if (this.__cbeH) this.__cbeH[k] = v; return setH.apply(this, arguments); };
    proto.send = function (b) { if (this.__cbeUrl) record(this.__cbeUrl, this.__cbeH, b); return send.apply(this, arguments); };
  }
})();

/* ---------- 基础工具 ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const enc = new TextEncoder();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const escYaml = s => '"' + String(s ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';
const safeName = s => String(s || 'untitled').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80) || 'untitled';
const fmtDate = ts => {
  if (!ts) return '';
  const d = new Date(ts > 1e11 ? ts : ts * 1000);
  return isNaN(d) ? '' : d.toISOString().replace('T', ' ').slice(0, 19);
};
const dayKey = ts => fmtDate(ts).slice(0, 10);
const tsToMs = ts => !ts ? 0 : (typeof ts === 'number' ? (ts > 1e11 ? ts : ts * 1000) : (new Date(ts).getTime() || 0));
const cleanText = s => String(s || '')
  .replace(/[\uE000-\uF8FF]/g, '')              // ChatGPT 引用标记私有区字符
  .replace(/citeturn[0-9A-Za-z_-]*/g, '')       // citeturnNsearchM 残留
  .replace(/[ \t]{3,}/g, '  ');
function uniquePath(name, used) {
  let n = name, i = 2;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  while (used.has(n.toLowerCase())) n = `${stem} (${i++})${ext}`;
  used.add(n.toLowerCase());
  return n;
}
/* ---------- MV3 浏览器扩展桥接（仅扩展版启用，油猴脚本模式零开销） ---------- */
let extSeq = 0;
const extPending = new Map();
if (CBE_IS_EXTENSION && typeof window.addEventListener === 'function') {
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.__cbe2Ext !== 'res') return;
    const p = extPending.get(e.data.id);
    if (!p) return;
    extPending.delete(e.data.id);
    clearTimeout(p.timer);
    if (e.data.ok) p.resolve(e.data.result);
    else p.reject(new Error(e.data.error || '扩展桥接调用失败'));
  });
}
function extBridgeCall(action, payload, timeoutMs = 30000) {
  if (!CBE_IS_EXTENSION || typeof window.postMessage !== 'function') return Promise.reject(new Error('非扩展模式'));
  return new Promise((resolve, reject) => {
    const id = 'cbe2_' + (++extSeq) + '_' + Date.now();
    const timer = setTimeout(() => { extPending.delete(id); reject(new Error('扩展后台响应超时')); }, timeoutMs);
    extPending.set(id, { resolve, reject, timer });
    window.postMessage({ __cbe2Ext: 'req', id, action, payload }, location.origin);
  });
}
function b64ToBytes(b64) {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
async function extFetchResponse(url, credentials = 'omit') {
  const res = await extBridgeCall('fetchBinary', { url, credentials }, 45000);
  const bytes = res && res.base64 ? b64ToBytes(res.base64) : new Uint8Array(0);
  const hdrs = {
    'content-type': (res && res.contentType) || '',
    'content-disposition': (res && res.contentDisposition) || ''
  };
  return {
    ok: !!(res && res.ok),
    status: (res && res.status) || 0,
    headers: { get: k => hdrs[String(k || '').toLowerCase()] || '' },
    arrayBuffer: async () => bytes.buffer,
    text: async () => new TextDecoder().decode(bytes),
    json: async () => JSON.parse(new TextDecoder().decode(bytes))
  };
}
function dl(blob, name) {
  const triggerAnchor = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  /* 扩展模式：25 MB 以内优先走 chrome.downloads API（不受页面手势超时限制），超大包无缝回退锚点+保存按钮 */
  if (CBE_IS_EXTENSION && blob && blob.size <= 25 * 1024 * 1024 && typeof FileReader !== 'undefined') {
    try {
      const fr = new FileReader();
      fr.onload = () => {
        extBridgeCall('download', { filename: name, dataUrl: String(fr.result || '') }, 20000)
          .catch(() => triggerAnchor());
      };
      fr.onerror = triggerAnchor;
      fr.readAsDataURL(blob);
      return;
    } catch {}
  }
  triggerAnchor();
}
/* ---------- 模型输出文件通用工具 ---------- */
const MIME_EXT = {
  'image/png': '.png', 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/gif': '.gif',
  'image/webp': '.webp', 'image/svg+xml': '.svg', 'image/bmp': '.bmp', 'image/avif': '.avif',
  'application/pdf': '.pdf', 'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'application/msword': '.doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'text/csv': '.csv', 'text/plain': '.txt', 'text/markdown': '.md', 'application/json': '.json',
  'application/zip': '.zip', 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/wav': '.wav',
  'audio/webm': '.webm', 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov'
};
const extFromMime = (mime, name = '') => {
  const m = String(mime || '').split(';')[0].trim().toLowerCase();
  if (MIME_EXT[m]) return MIME_EXT[m];
  const dot = String(name || '').lastIndexOf('.');
  if (dot > 0 && /^\.[a-z0-9]{1,8}$/i.test(String(name).slice(dot))) return String(name).slice(dot);
  if (m.startsWith('image/')) return '.' + (m.slice(6).replace(/[^a-z0-9]/g, '') || 'png');
  if (m.startsWith('audio/')) return '.' + (m.slice(6).replace(/[^a-z0-9]/g, '') || 'mp3');
  if (m.startsWith('video/')) return '.' + (m.slice(6).replace(/[^a-z0-9]/g, '') || 'mp4');
  return '';
};
const isImageExt = name => /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(String(name || ''));
const mdFileRef = (name, dir) => {
  const p = dir ? `${dir.replace(/\/$/, '')}/${name}` : name;
  return isImageExt(name) ? `![图片](<${p}>)` : `[文件：${name}](<${p}>)`;
};
function fileNameFromDisposition(cd) {
  if (!cd) return '';
  const u = cd.match(/filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/i);
  if (u) { try { return decodeURIComponent(u[1].trim().replace(/^["']|["']$/g, '')); } catch {} }
  const m = cd.match(/filename\s*=\s*("[^"]+"|[^;]+)/i);
  return m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
}
function decodeDataUrl(u) {
  const m = String(u || '').match(/^data:([^;,]*)(;base64)?,([\s\S]*)$/);
  if (!m) return null;
  const mime = m[1] || '', data = m[3];
  try {
    const str = m[2] ? atob(data.replace(/\s+/g, '')) : decodeURIComponent(data);
    const bytes = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i);
    return { bytes, mime };
  } catch { return null; }
}
/* 跨源签名下载链接（oaiusercontent / Azure Blob / S3 / GCS）通常返回 ACAO: *，
   携带 credentials:'include' 会触发浏览器 CORS 强制拦截；因此跨源先用 omit，仅 401/403 时回退 include；
   扩展模式下若仍遇 CORS，自动走 background Service Worker 无 CORS 限制拉取 */
async function fetchSignedOrDirect(url, doFetch) {
  let crossOrigin = false;
  try { crossOrigin = new URL(url, location.href).origin !== location.origin; } catch {}
  if (!crossOrigin) return doFetch(url, { credentials: 'include' });
  try {
    const r = await doFetch(url, { credentials: 'omit' });
    if (r.status === 401 || r.status === 403) {
      try { const r2 = await doFetch(url, { credentials: 'include' }); if (r2.ok) return r2; } catch {}
      if (CBE_IS_EXTENSION) {
        try { const r3 = await extFetchResponse(url, 'include'); if (r3.ok) return r3; } catch {}
      }
    }
    return r;
  } catch (e) {
    if (CBE_IS_EXTENSION) {
      try {
        const rExt = await extFetchResponse(url, 'omit');
        if (rExt.ok) return rExt;
        const rExt2 = await extFetchResponse(url, 'include');
        if (rExt2.ok) return rExt2;
      } catch {}
    }
    return doFetch(url, { credentials: 'include' });
  }
}
async function fetchBinary(url, hint = {}) {
  const d = decodeDataUrl(url);
  if (d) return { ...d, name: hint.name || '' };
  const doFetch = (GEMINI.origFetch || fetch);
  let resp = await fetchSignedOrDirect(url, doFetch);
  if (!resp.ok) {
    /* Gemini 生成图片默认给 1024px 预览，可尝试请求 2048px 原图 */
    if (resp.status === 400 && !/=s2048-rj/.test(url)) {
      const u2 = /(=s\d+-rj)/.test(url) ? url.replace(/=s\d+-rj/, '=s2048-rj') : url + '=s2048-rj';
      const r2 = await fetchSignedOrDirect(u2, doFetch);
      if (r2.ok) resp = r2;
    }
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  }
  const ct = resp.headers.get('content-type') || '';
  if (/application\/json/i.test(ct)) {
    const j = await resp.json();
    const next = j.download_url || j.url;
    if (typeof next === 'string' && /^https?:\/\//i.test(next)) {
      const fr = await fetchSignedOrDirect(next, doFetch);
      if (!fr.ok) throw new Error(`下载链接 HTTP ${fr.status}`);
      const bytes = new Uint8Array(await fr.arrayBuffer());
      if (!bytes.length) throw new Error('下载文件为空');
      return { bytes, mime: fr.headers.get('content-type') || hint.mime || '', name: fileNameFromDisposition(fr.headers.get('content-disposition')) || hint.name || '' };
    }
    throw new Error('下载接口未返回有效文件地址');
  }
  if (/text\/html/i.test(ct)) throw new Error('响应为 HTML 页面（链接可能已过期）');
  const bytes = new Uint8Array(await resp.arrayBuffer());
  if (!bytes.length) throw new Error('下载文件为空');
  return { bytes, mime: ct || hint.mime || '', name: fileNameFromDisposition(resp.headers.get('content-disposition')) || hint.name || '' };
}
function genFileName(item, idx, used) {
  const raw = safeName(item.name || `output_${idx + 1}`);
  const ext = extFromMime(item.mime, raw);
  let name = ext && !new RegExp(ext.replace('.', '\\.') + '$', 'i').test(raw) ? raw + ext : raw;
  if (!name || name === 'untitled') name = `output_${idx + 1}${ext || '.bin'}`;
  return uniquePath(name, used);
}
/* ---------- Trusted Types 兼容（Gemini 强制 require-trusted-types-for 'script'） ---------- */
let ttPolicy = null;
try {
  if (window.trustedTypes && typeof trustedTypes.createPolicy === 'function') {
    try { ttPolicy = trustedTypes.createPolicy('cbe2-html', { createHTML: s => String(s) }); }
    catch { try { ttPolicy = trustedTypes.getPolicy('cbe2-html'); } catch {} }
  }
} catch {}
const safeHTML = html => ttPolicy ? ttPolicy.createHTML(html) : html;
const setHTML = (el, html) => { el.innerHTML = safeHTML(html); };
/* ---------- 本地偏好、增量记录与导出质量自检 ---------- */
const storeGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const storeSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const PREF_KEY = 'cbe2:prefs';
const DONE_KEY = 'cbe2:done:' + PLATFORM;
function loadDone() {
  try { state.doneIds = new Set(JSON.parse(storeGet(DONE_KEY) || '[]')); } catch { state.doneIds = new Set(); }
}
function markExported(ids) {
  for (const id of ids) state.doneIds.add(id);
  const arr = [...state.doneIds].slice(-5000);
  state.doneIds = new Set(arr);
  storeSet(DONE_KEY, JSON.stringify(arr));
}
function qualityCheck(md) {
  const issues = [];
  const s = String(md || '');
  if (s.length < 20) issues.push('内容过短');
  if (/citeturn\d/i.test(s)) issues.push('残留 citeturn 标记');
  if (/[\uE000-\uF8FF]/.test(s)) issues.push('残留私有区引用字符');
  if (/\[\d+\]\(https?:/.test(s) === false && /^\s*\[\d+\]\s*$/m.test(s)) issues.push('可能存在孤立引用编号');
  return issues;
}
function buildIndexMd(records, stamp) {
  const ok = records.filter(r => r.ok), bad = records.filter(r => !r.ok);
  const groups = new Map();
  for (const r of ok) {
    const k = r.project || (PLATFORM === 'gemini' ? 'Gemini' : '_No Project');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const lines = [
    `# ${PLATFORM_LABEL} 导出索引`,
    '',
    `- 导出日期：${stamp}`,
    `- 对话总数：${records.length}（成功 ${ok.length} · 失败 ${bad.length}）`,
    ''
  ];
  for (const [proj, arr] of [...groups].sort((a, b) => a[0].localeCompare(b[0], 'zh-CN'))) {
    lines.push(`## ${proj}`, '');
    for (const r of arr) {
      const title = (r.title || '未命名对话').replace(/[\[\]]/g, '');
      lines.push(r.file ? `- [${title}](<${r.file}>)` : `- ${title}`);
    }
    lines.push('');
  }
  if (bad.length) {
    lines.push('## 失败清单', '');
    for (const r of bad) lines.push(`- ${r.title || r.id}：${r.reason || '未知原因'}`);
    lines.push('');
  }
  return lines.join('\n');
}

/* ---------- ZIP 写入（原生 CompressionStream，零依赖） ---------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(u8) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
async function deflateRaw(bytes) {
  if (typeof CompressionStream === 'undefined' || bytes.length < 256) return null;
  try {
    const cs = new CompressionStream('deflate-raw');
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(cs)).arrayBuffer());
  } catch { return null; }
}
/* 已压缩的二进制媒体/文档直接 STORE（不重复 deflate），大体积导出提速 5–10x 且降内存 */
const SKIP_DEFLATE_RE = /\.(png|jpe?g|gif|webp|avif|mp4|webm|mov|mp3|m4a|ogg|zip|gz|7z|rar|pdf|pptx|docx|xlsx)$/i;
async function createZip(files) {
  const chunks = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const raw = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const comp = SKIP_DEFLATE_RE.test(f.name) ? null : await deflateRaw(raw);
    const method = comp ? 8 : 0, data = comp || raw;
    const crc = crc32(raw);
    const lh = new Uint8Array(30 + name.length), lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, method, true); lv.setUint16(10, 0, true); lv.setUint16(12, 0x0021, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true); lh.set(name, 30);
    chunks.push(lh, data);
    const cd = new Uint8Array(46 + name.length), cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); cv.setUint16(10, method, true);
    cv.setUint16(12, 0, true); cv.setUint16(14, 0x0021, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true); cd.set(name, 46);
    central.push(cd); offset += lh.length + data.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22), ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true); ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, eocd], { type: 'application/zip' });
}

/* ---------- ChatGPT 已登录会话接口 ---------- */
async function getToken() {
  if (state.token) return state.token;
  const r = await fetch('/api/auth/session', { credentials: 'same-origin' });
  if (!r.ok) throw new Error(`获取会话凭据失败（HTTP ${r.status}），请确认已登录 chatgpt.com 并打开一个对话后重试`);
  const j = await r.json();
  if (!j.accessToken) throw new Error('未获取到 accessToken，请刷新 chatgpt.com 并先打开任意对话再试');
  state.token = j.accessToken;
  return state.token;
}
function smartDelay(kind) {
  const d = { LIST: [400, 900], DETAIL: [500, 1200], FILE: [180, 420] }[kind] || [500, 1200];
  return sleep(Math.round((d[0] + Math.random() * (d[1] - d[0])) * state.backoff));
}
async function api(path, opts = {}, retries = 3) {
  const token = await getToken();
  const headers = { Authorization: `Bearer ${token}`, 'X-Authorization': `Bearer ${token}` };
  if (state.accountId) headers['chatgpt-account-id'] = state.accountId;
  if (opts.headers) Object.assign(headers, opts.headers);
  const r = await fetch(path, { ...opts, headers, credentials: 'same-origin' });
  if (r.status === 401 && retries > 0) {
    state.token = null; await sleep(800); return api(path, opts, retries - 1);
  }
  if (r.status === 429 && retries > 0) {
    state.backoff = Math.min(state.backoff * 2, 8);
    state.concurrencyCap = Math.min(state.concurrencyCap, 2);
    const wait = Math.max(3, parseInt(r.headers.get('retry-after') || '10', 10) || 10);
    setStatus(`触发限流 429，等待 ${wait}s 后自动继续（退避 ${state.backoff}x）`, 'warn');
    await sleep(wait * 1000);
    return api(path, opts, retries - 1);
  }
  if (r.ok) {
    state.streak++;
    if (state.streak >= 10 && state.backoff > 1) { state.backoff = Math.max(state.backoff * 0.7, 1); state.streak = 0; }
  }
  return r;
}
async function checkPause() {
  while (state.paused && !state.cancelled) await sleep(200);
  if (state.cancelled) throw new Error('__CANCELLED__');
}
function currentChatId() {
  if (PLATFORM === 'gemini') {
    const segs = location.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
    const i = (segs[0] === 'u' && /^\d+$/.test(segs[1] || '')) ? 2 : 0;
    if (segs[i] === 'app' && segs[i + 1]) return segs[i + 1];
    if (segs[i] === 'gem' && segs[i + 2]) return segs[i + 2];
    return null;
  }
  const m = location.pathname.match(/\/c\/([a-zA-Z0-9-]{8,})/);
  return m ? m[1] : null;
}
async function refreshProjects() {
  // 与 pionxzh/chatgpt-exporter 一致：/gizmos/snorlax/sidebar 的响应为 items[i].gizmo.gizmo（双层嵌套），需按 cursor 分页
  let apiCount = 0, lastErr = '';
  try {
    const out = [], seen = new Set(), seenCursors = new Set();
    let cursor = null;
    for (let page = 0; page < 20; page++) {
      const url = '/backend-api/gizmos/snorlax/sidebar?conversations_per_gizmo=0' +
        (cursor !== null ? '&cursor=' + encodeURIComponent(cursor) : '');
      const r = await api(url);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      const items = Array.isArray(j.items) ? j.items : (Array.isArray(j.gizmos) ? j.gizmos : []);
      apiCount += items.length;
      for (const it of items) {
        // 兼容双层嵌套 items[i].gizmo.gizmo 与单层字段
        const g = it?.gizmo?.gizmo || it?.gizmo || it;
        const name = g?.display?.name || g?.name || g?.title;
        if (g?.id && name && !seen.has(g.id)) { seen.add(g.id); out.push({ id: g.id, name }); }
      }
      cursor = j.cursor ?? null;
      if (cursor === null || seenCursors.has(cursor)) break;
      seenCursors.add(cursor);
      await smartDelay('LIST');
    }
    if (out.length) {
      state.projects = out;
      console.log(TAG, '项目列表已加载', out.length, '个');
      return true;
    }
    console.warn(TAG, '项目接口返回 0 个可用项目，原始条目数：', apiCount, '；尝试 DOM 兜底');
  } catch (e) { lastErr = e.message; console.warn(TAG, '项目列表接口不可用', e); }
  // 严格 DOM 兜底：仅匹配项目自身链接 /g/<id>，排除项目内对话 /g/<id>/c/...
  const out = [], seen = new Set();
  document.querySelectorAll('a[href^="/g/"]').forEach(a => {
    const href = a.getAttribute('href') || '';
    if (href.includes('/c/')) return;
    const m = href.match(/^\/g\/([^/?#]+)/);
    const name = (a.textContent || '').trim();
    if (m && name && !seen.has(m[1])) { seen.add(m[1]); out.push({ id: m[1], name }); }
  });
  state.projects = out;
  state.projectErr = out.length ? '' : (lastErr || `项目接口返回 ${apiCount} 条但无有效项目`);
  return out.length > 0;
}
async function fetchAllList(dateFrom, dateTo, archived = false) {
  const all = []; let offset = 0, total = Infinity;
  while (offset < total) {
    await checkPause();
    const url = `/backend-api/conversations?offset=${offset}&limit=100&order=updated${archived ? '&is_archived=true' : ''}`;
    const r = await api(url);
    if (!r.ok) throw new Error(`会话列表请求失败：HTTP ${r.status}`);
    const data = await r.json();
    total = data.total || 0;
    const items = data.items || [];
    if (!items.length) break;
    let stop = false;
    for (const c of items) {
      const u = tsToMs(c.update_time);
      if (dateFrom && u < dateFrom) { stop = true; break; }
      if (!dateTo || u <= dateTo) all.push(c);
    }
    offset += items.length;
    setStatus(`扫描${archived ? '归档' : '全部'}会话：${all.length} / ${total || '?'}`, 'info');
    if (stop || offset >= total) break;
    await smartDelay('LIST');
  }
  return all;
}
async function fetchProjectList(projectId, dateFrom, dateTo) {
  const all = []; let cursor = '0';
  const seenCursors = new Set();
  while (cursor !== null && cursor !== undefined && cursor !== '') {
    await checkPause();
    const r = await api(`/backend-api/gizmos/${encodeURIComponent(projectId)}/conversations?cursor=${encodeURIComponent(cursor)}&limit=50`);
    if (!r.ok) throw new Error(`项目会话请求失败：HTTP ${r.status}`);
    const data = await r.json();
    const items = Array.isArray(data.items) ? data.items : [];
    if (!items.length) break;
    let stop = false;
    for (const c of items) {
      const u = tsToMs(c.update_time);
      if (dateFrom && u < dateFrom) { stop = true; break; }
      if (!dateTo || u <= dateTo) all.push(c);
    }
    setStatus(`扫描项目会话：${all.length} 条`, 'info');
    const next = data.cursor ?? null;
    if (stop || next === null || seenCursors.has(next)) break;
    seenCursors.add(next);
    cursor = next;
    await smartDelay('LIST');
  }
  return all;
}
async function fetchDetail(id) {
  const ck = STORE_PREFIX + id;
  try {
    const cached = sessionStorage.getItem(ck);
    if (cached) return JSON.parse(cached);
  } catch {}
  const r = await api(`/backend-api/conversation/${encodeURIComponent(id)}`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  try {
    const keys = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(STORE_PREFIX)) keys.push(k);
    }
    if (keys.length > 500) keys.slice(0, keys.length - 400).forEach(k => sessionStorage.removeItem(k));
    sessionStorage.setItem(ck, JSON.stringify(j));
  } catch {}
  return j;
}
const isChatGptFileId = id => /^file[-_][A-Za-z0-9_-]{6,}$/.test(String(id || '').trim());
async function fetchAttachment(fileId) {
  const cleanId = String(fileId || '').replace(/^(?:file-service|sediment):\/\//i, '').split('/')[0].trim();
  if (!isChatGptFileId(cleanId)) throw new Error('无效的文件 ID：' + cleanId);
  let r = await api(`/backend-api/files/${encodeURIComponent(cleanId)}/download`, {}, 2);
  if (r.status === 404 && cleanId.startsWith('file_')) {
    const r2 = await api(`/backend-api/files/download/${encodeURIComponent(cleanId)}?postprocess=false`, {}, 1);
    if (r2.ok) r = r2;
  }
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const ct = r.headers.get('content-type') || '';
  const cd = r.headers.get('content-disposition') || '';
  if (/application\/json/i.test(ct)) {
    const j = await r.json();
    const next = j.download_url || j.url;
    if (!next || !/^https?:\/\//i.test(next)) throw new Error('下载接口未返回有效文件地址');
    const fr = await fetchSignedOrDirect(next, GEMINI.origFetch || fetch);
    if (!fr.ok) throw new Error(`下载链接 HTTP ${fr.status}`);
    const bytes = new Uint8Array(await fr.arrayBuffer());
    if (!bytes.length) throw new Error('下载文件为空');
    return { bytes, mime: fr.headers.get('content-type') || '', name: fileNameFromDisposition(fr.headers.get('content-disposition')) };
  }
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (!bytes.length) throw new Error('下载文件为空');
  return { bytes, mime: ct, name: fileNameFromDisposition(cd) };
}
/* ChatGPT 代码解释器沙箱文件下载：GET /backend-api/conversation/{convId}/interpreter/download */
async function fetchSandboxFile(convId, messageId, sandboxPath) {
  if (!convId || !sandboxPath) throw new Error('缺少沙箱文件会话或路径信息');
  const sp = String(sandboxPath).startsWith('/mnt/data/') ? String(sandboxPath) : ('/mnt/data/' + String(sandboxPath).replace(/^\/+/, ''));
  const qs = `sandbox_path=${encodeURIComponent(sp)}` + (messageId ? `&message_id=${encodeURIComponent(messageId)}` : '');
  const r = await api(`/backend-api/conversation/${encodeURIComponent(convId)}/interpreter/download?${qs}`, {}, 2);
  if (!r.ok) throw new Error(`沙箱下载接口 HTTP ${r.status}`);
  const ct = r.headers.get('content-type') || '';
  if (/application\/json/i.test(ct)) {
    const j = await r.json();
    const next = j.download_url || j.url;
    if (!next || !/^https?:\/\//i.test(next)) throw new Error('沙箱文件已过期或未返回有效地址');
    const fr = await fetchSignedOrDirect(next, GEMINI.origFetch || fetch);
    if (!fr.ok) throw new Error(`沙箱下载链接 HTTP ${fr.status}`);
    const bytes = new Uint8Array(await fr.arrayBuffer());
    if (!bytes.length) throw new Error('沙箱文件为空');
    return { bytes, mime: fr.headers.get('content-type') || '', name: fileNameFromDisposition(fr.headers.get('content-disposition')) || sp.split('/').pop() };
  }
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (!bytes.length) throw new Error('沙箱文件为空');
  return { bytes, mime: ct, name: fileNameFromDisposition(r.headers.get('content-disposition')) || sp.split('/').pop() };
}

/* ---------- 对话解析与格式化 ---------- */
const fidOfPart = p => {
  const ptr = p?.image_asset_pointer?.asset_pointer || p?.asset_pointer || '';
  const s = String(ptr || '').trim();
  if (/^(?:file-service|sediment):\/\/file[-_][A-Za-z0-9_-]{6,}/i.test(s)) {
    return s.replace(/^(?:file-service|sediment):\/\//i, '').split('/')[0];
  }
  if (isChatGptFileId(s)) return s;
  if (p?.file_id && isChatGptFileId(p.file_id)) return String(p.file_id).trim();
  return '';
};
function applyGenRefs(text, genMap, genDir, sandboxMap) {
  if (!text || (!genMap?.size && !sandboxMap?.size)) return text;
  let out = String(text);
  const lookup = name => {
    const k = String(name || '').toLowerCase();
    if (sandboxMap?.has(k)) return sandboxMap.get(k);
    for (const v of (genMap?.values() || [])) {
      const vn = v.toLowerCase().replace(/^.*\//, '');
      if (vn === k) return v;
      try { if (decodeURIComponent(vn) === k) return v; } catch {}
    }
    return '';
  };
  out = out.replace(/\[([^\]]*)\]\(sandbox:[^)]*\/([^/)]+)\)/g, (m, label, raw) => {
    let fn = raw; try { fn = decodeURIComponent(raw); } catch {}
    const ref = lookup(fn);
    return ref ? `[文件：${fn}](${ref.includes(' ') ? '<' + ref + '>' : ref})` : m;
  });
  out = out.replace(/sandbox:\/mnt\/data\/([^)\s"']+)/g, (m, raw) => {
    let fn = raw; try { fn = decodeURIComponent(raw); } catch {}
    const ref = lookup(fn);
    if (!ref) return m;
    const dir = genDir ? genDir.replace(/\/$/, '') : '';
    const rel = ref.slice(dir.length).replace(/^\//, '');
    return mdFileRef(rel, dir);
  });
  return out;
}
function extractContent(content, attMap, attPrefix = 'attachments/', genMap = null, genDir = '', sandboxMap = null) {
  if (!content) return '';
  if (typeof content === 'string') return applyGenRefs(cleanText(content), genMap, genDir, sandboxMap);
  const ct = content.content_type || content.type || '';
  if (ct === 'thoughts' || ct === 'reasoning_recap' || ct === 'tool_uses' ||
      ct === 'tether_browsing_display' || ct === 'browsing') return '';
  const parts = content.parts;
  if (ct === 'text' && Array.isArray(parts)) return applyGenRefs(cleanText(parts.map(p => typeof p === 'string' ? p : (p?.text || '')).join('')), genMap, genDir, sandboxMap);
  if (ct === 'multimodal_text' && Array.isArray(parts)) {
    return cleanText(parts.map(p => {
      if (typeof p === 'string') return applyGenRefs(p, genMap, genDir, sandboxMap);
      if (p?.content_type === 'audio_transcription') return p.text || '';
      if (p?.content_type === 'image_asset_pointer' || p?.asset_pointer || p?.image_asset_pointer) {
        const fid = fidOfPart(p);
        const gHit = genMap?.get(fid);
        if (gHit) return mdFileRef(gHit.slice((genDir || '').length).replace(/^\//, ''), genDir);
        const hit = attMap?.get(fid);
        return hit ? `![图片](<${attPrefix}${hit}>)` : `[图片: ${fid || 'asset'}]`;
      }
      return applyGenRefs(p?.text || (p?.content_type ? `[${p.content_type}]` : ''), genMap, genDir, sandboxMap);
    }).filter(Boolean).join('\n'));
  }
  if (ct === 'code') return `${FENCE}${content.language || ''}\n${content.text || ''}\n${FENCE}`;
  if (ct === 'execution_output') return applyGenRefs(`${FENCE}\n${content.text || ''}\n${FENCE}`, genMap, genDir, sandboxMap);
  if (Array.isArray(parts)) return applyGenRefs(cleanText(parts.map(p => typeof p === 'string' ? p : (p?.text || '')).join('')), genMap, genDir, sandboxMap);
  return applyGenRefs(cleanText(typeof content.text === 'string' ? content.text : ''), genMap, genDir, sandboxMap);
}
/* 主线节点链（current_node 回溯；缺失时按叶子时间与深度推断） */
function conversationChain(detail) {
  const mapping = detail.mapping || {};
  const ids = Object.keys(mapping);
  if (!ids.length) return { chain: [], branchInferred: false };
  let start = detail.current_node, branchInferred = false;
  if (!start || !mapping[start]) {
    branchInferred = true;
    const hasChild = new Set();
    for (const id of ids) for (const c of (mapping[id]?.children || [])) hasChild.add(c);
    const leaves = ids.filter(id => !hasChild.has(id));
    const rank = id => {
      const n = mapping[id];
      const t = n?.created_at || n?.message?.create_time || 0;
      let depth = 0, cur = n;
      while (cur?.parent && mapping[cur.parent] && depth < 500) { cur = mapping[cur.parent]; depth++; }
      return [t, depth];
    };
    start = leaves.length
      ? leaves.sort((a, b) => { const [ta, da] = rank(a), [tb, db] = rank(b); return tb - ta || db - da || (a < b ? -1 : 1); })[0]
      : ids.sort((a, b) => (mapping[b]?.created_at || 0) - (mapping[a]?.created_at || 0))[0];
  }
  const chain = [], seen = new Set();
  let cur = start;
  while (cur && mapping[cur] && !seen.has(cur)) { seen.add(cur); chain.push(mapping[cur]); cur = mapping[cur].parent; }
  chain.reverse();
  return { chain, branchInferred };
}
function parseDetail(detail, meta, attMap, attPrefix, genMap = null, genDir = '', sandboxMap = null, chainArg = null, nodeGenRefs = null) {
  const { chain: inferredChain, branchInferred } = chainArg || conversationChain(detail);
  const chain = inferredChain;
  const messages = [];
  let model = '';
  for (const node of chain) {
    const m = node.message;
    if (!m) continue;
    if (m.metadata?.is_visually_hidden_from_conversation) continue;
    const role = m.author?.role || 'unknown';
    if (role !== 'user' && role !== 'assistant') continue;
    if (m.recipient && m.recipient !== 'all' && m.recipient !== 'canvas:' && !String(m.recipient).startsWith('tool_')) continue;
    let text = extractContent(m.content, attMap, attPrefix, genMap, genDir, sandboxMap).trim();
    if (role === 'assistant' && nodeGenRefs) {
      const dir = (genDir || '').replace(/\/$/, '');
      const refs = (nodeGenRefs.get(node.id) || []).filter(r => !text.includes(mdFileRef(r.slice(dir.length).replace(/^\//, ''), dir)));
      if (refs.length) text = [text, ...refs.map(r => mdFileRef(r.slice(dir.length).replace(/^\//, ''), dir))].filter(Boolean).join('\n\n');
    }
    if (!text) continue;
    const md = m.metadata?.model_slug || m.metadata?.default_model_slug || '';
    if (!model && md) model = md;
    messages.push({ role, text, time: m.create_time || node.created_at || '', model: md });
  }
  if (!messages.length) return null;
  return {
    id: meta.id, title: (meta.title || detail.title || messages[0].text.slice(0, 60) || '未命名对话').trim(),
    create_time: meta.create_time || detail.create_time || '',
    update_time: meta.update_time || detail.update_time || '',
    model: model || '', project: meta._projectName || '', messages, branchInferred
  };
}
/* 模型输出文件（主线 assistant + 受控 tool 输出节点）：生成图片、PPT/PDF/沙箱文件、Canvas 画布文档、ChatGPT Deep Research 报告 */
const CG_OUTPUT_TOOLS = new Set(['python', 'dalle.text2im', 'image_gen', 'canmore', 'myfiles_browser', 't2uay3k.sj1i4kz']);
const CG_SKIP_TOOLS = new Set(['tether_browsing_display', 'browsing', 'web', 'browser', 'search', 'file_search', 'thoughts', 'reasoning_recap', 'tool_uses']);
function cgResolveContentRefs(text, refs) {
  let out = String(text || '');
  const sources = [], seenUrl = new Set();
  if (Array.isArray(refs)) {
    for (const r of refs) {
      if (!r || typeof r !== 'object') continue;
      const items = Array.isArray(r.items) ? r.items : (r.url ? [r] : []);
      for (const it of items) {
        const u = it && (it.url || it.href);
        if (typeof u === 'string' && /^https?:\/\//i.test(u) && !seenUrl.has(u)) {
          seenUrl.add(u);
          sources.push({ n: sources.length + 1, url: u, title: it.title || it.attribution || u });
        }
      }
      if (typeof r.matched_text === 'string' && r.matched_text && items[0] && items[0].url) {
        const idx = sources.findIndex(s => s.url === items[0].url);
        if (idx >= 0) out = out.split(r.matched_text).join(`[${idx + 1}](${items[0].url})`);
      }
    }
  }
  out = cleanText(out);
  if (sources.length && !/(^|\n)##\s*参考来源/.test(out)) {
    out += '\n\n## 参考来源\n\n' + sources.map(s => `${s.n}. [${String(s.title).replace(/[\[\]]/g, '')}](${s.url})`).join('\n');
  }
  return { markdown: out, sources };
}
function collectChatGptDeepResearch(detail, chain, convId = '') {
  const reports = [], seen = new Set();
  const cid = convId || detail?.conversation_id || '';
  const srcUrl = cid ? `https://chatgpt.com/c/${cid}` : location.href;
  let sawResearchContext = false;
  for (const node of (chain || [])) {
    const m = node?.message;
    if (!m) continue;
    const role = m.author?.role || '';
    const slug = String(m.metadata?.model_slug || m.metadata?.default_model_slug || '');
    const ct = m.content?.content_type || '';
    if (m.metadata?.is_deep_research || /deep.?research/i.test(slug) || ct === 'sonic_webpage' || m.metadata?.deep_research_report ||
        /research/i.test(String(m.author?.name || '')) || /research_kickoff/i.test(String(m.metadata?.message_type || ''))) {
      sawResearchContext = true;
    }
    if (role !== 'assistant' || m.metadata?.is_visually_hidden_from_conversation) continue;
    if (m.recipient && m.recipient !== 'all') continue;
    const isDrMsg = !!(m.metadata?.is_deep_research || /deep.?research/i.test(slug) || ct === 'sonic_webpage' || m.metadata?.deep_research_report || sawResearchContext);
    if (!isDrMsg) continue;
    const raw = extractContent(m.content, null, '', null, '', null).trim();
    const headings = (raw.match(/^#{1,3}\s+/gm) || []).length;
    if (raw.length < 1200 || headings < 2 || drLooksLikePlan(raw)) continue;
    const resolved = cgResolveContentRefs(raw, m.metadata?.content_references);
    const h1 = resolved.markdown.match(/^#\s+(.+)$/m);
    const title = drNorm((h1 && h1[1]) || detail?.title || 'ChatGPT Deep Research 报告');
    const rep = drBuildReport(resolved.markdown, title, srcUrl, 'RPC', { cites: (resolved.markdown.match(/\[\d+\]\(https?:/g) || []).length, sources: resolved.sources.length });
    if (!rep) continue;
    rep.chatId = cid;
    const k = rep.title + '|' + rep.markdown.length;
    if (seen.has(k)) continue;
    seen.add(k);
    reports.push({ rep, nodeId: node.id || '', messageId: m.id || '' });
  }
  return reports;
}
function collectGeneratedFiles(detail, chain, convId = '') {
  const list = [], seen = new Set();
  const cid = convId || detail?.conversation_id || '';
  const add = item => {
    const key = item.fileId ? 'id:' + item.fileId
      : item.url ? 'url:' + item.url.replace(/=s\d+-rj$/, '')
      : item.kind === 'dr' ? 'dr:' + (item.name || '')
      : item.kind === 'canvas' ? 'canvas:' + (item.name || '')
      : 'sb:' + String(item.sandboxName || item.name || '').toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key); list.push(item);
  };
  const canvasDocs = new Map();
  const knownNames = new Set();
  const sandboxPending = [];
  for (const node of (chain || [])) {
    const addNode = item => {
      if (item.name) knownNames.add(String(item.name).toLowerCase());
      add({ ...item, nodeId: node.id || '', messageId: node.message?.id || node.id || '' });
    };
    const m = node?.message;
    if (!m) continue;
    const role = m.author?.role || '';
    const authorName = String(m.author?.name || '').toLowerCase();
    const ct = m.content?.content_type || '';
    if (role !== 'assistant' && role !== 'tool') continue;
    if (role === 'tool' && CG_SKIP_TOOLS.has(authorName)) continue;
    if (role === 'tool' && !CG_OUTPUT_TOOLS.has(authorName) && ct !== 'multimodal_text' && ct !== 'execution_output') continue;
    if (role === 'assistant' && m.metadata?.is_visually_hidden_from_conversation && !String(m.recipient || '').startsWith('canmore.')) continue;

    // 1) Canvas 画布文档（canmore.create_textdoc / canmore.update_textdoc 增量合并）
    if (role === 'assistant' && /^canmore\.(?:create|update)_textdoc/i.test(String(m.recipient || ''))) {
      const rawTxt = typeof m.content?.text === 'string' ? m.content.text : (Array.isArray(m.content?.parts) ? m.content.parts.filter(x => typeof x === 'string').join('') : '');
      try {
        const j = JSON.parse(rawTxt);
        const isUpdate = /update_textdoc/i.test(String(m.recipient || ''));
        if (isUpdate && Array.isArray(j.updates) && canvasDocs.size) {
          const targetKey = j.name ? String(j.name).trim().toLowerCase() : [...canvasDocs.keys()].pop();
          const prev = canvasDocs.get(targetKey);
          if (prev) {
            let nextBody = prev.body;
            for (const u of j.updates) {
              if (!u || typeof u.pattern !== 'string' || typeof u.replacement !== 'string') continue;
              try { nextBody = nextBody.replace(new RegExp(u.pattern, u.multiple ? 'g' : ''), u.replacement); }
              catch { nextBody = nextBody.split(u.pattern).join(u.replacement); }
            }
            prev.body = nextBody;
            prev.nodeId = node.id || prev.nodeId;
          }
        } else {
          const docName = String(j.name || j.title || 'canvas_document').trim();
          const docType = String(j.type || 'document').toLowerCase();
          const body = typeof j.content === 'string' ? j.content : '';
          if (body.length >= 20) {
            const ext = /\.[a-z0-9]{1,6}$/i.test(docName) ? '' : (docType.includes('python') ? '.py' : docType.includes('html') ? '.html' : docType.includes('javascript') ? '.js' : '.md');
            canvasDocs.set(docName.toLowerCase(), { name: safeName(docName) + ext, body, mime: ext === '.md' ? 'text/markdown' : 'text/plain', nodeId: node.id || '' });
          }
        }
      } catch {}
    }

    // 2) metadata.attachments（仅合法 fileId 或有效 URL）
    for (const a of (m.metadata?.attachments || [])) {
      const rawId = a?.id && !/^https?:/i.test(a.id) ? String(a.id).replace(/^(?:file-service|sediment):\/\//i, '').split('/')[0].trim() : '';
      if (isChatGptFileId(rawId)) addNode({ fileId: rawId, keys: [a.id, rawId], name: a.name || a.file_name || '', mime: a.mime_type || '', kind: /^image\//i.test(a.mime_type || '') ? 'image' : 'file' });
      else if (a?.name && (a.url || a.download_url)) addNode({ url: a.url || a.download_url, name: a.name, mime: a.mime_type || '', kind: /^image\//i.test(a.mime_type || '') ? 'image' : 'file' });
    }

    // 3) metadata.content_references 中的文件/沙箱引用
    for (const r of (m.metadata?.content_references || [])) {
      if (!r || typeof r !== 'object') continue;
      const items = Array.isArray(r.items) ? r.items : [r];
      for (const it of items) {
        if (!it || typeof it !== 'object') continue;
        const fid = fidOfPart(it) || (it.file_id && isChatGptFileId(it.file_id) ? String(it.file_id).trim() : '');
        if (fid) {
          addNode({ fileId: fid, keys: [it.asset_pointer, it.file_id, fid].filter(Boolean), name: it.name || it.title || '', mime: it.mime_type || '', kind: /^image\//i.test(it.mime_type || '') ? 'image' : 'file' });
        } else if (typeof it.sandbox_path === 'string' && it.sandbox_path.startsWith('/mnt/data/')) {
          const sn = it.sandbox_path.slice('/mnt/data/'.length);
          if (sn) sandboxPending.push({ sandboxName: sn, sandboxPath: it.sandbox_path, convId: cid, messageId: m.id || node.id || '', nodeId: node.id || '', name: it.name || sn, kind: 'sandbox' });
        }
      }
    }

    // 4) Python 代码解释器 aggregate_result.messages 生成图表
    for (const jm of (m.metadata?.aggregate_result?.messages || [])) {
      const iu = jm && (jm.image_url || jm.file_id || jm.asset_pointer);
      if (typeof iu !== 'string' || !iu) continue;
      const fid = fidOfPart({ asset_pointer: iu });
      if (fid) addNode({ fileId: fid, keys: [iu, fid], name: jm.name || '', mime: 'image/png', kind: 'image' });
      else if (/^https?:\/\//i.test(iu)) addNode({ url: iu, name: jm.name || '', mime: 'image/png', kind: 'image' });
    }

    // 5) content.parts（图片指针 / 文件指针）
    const content = m.content;
    for (const p of (content?.parts || [])) {
      if (typeof p === 'string') continue;
      const fid = fidOfPart(p);
      if (fid) {
        const isImg = p?.content_type === 'image_asset_pointer' || !!p?.image_asset_pointer || /^image\//i.test(p?.mime_type || '');
        addNode({ fileId: fid, keys: [p?.asset_pointer, p?.image_asset_pointer?.asset_pointer, p?.file_id, fid].filter(Boolean),
          name: p?.name || p?.metadata?.name || '', mime: isImg ? (p?.mime_type || 'image/png') : (p?.mime_type || ''),
          kind: isImg ? 'image' : 'file' });
      } else if (p?.content_type === 'image_asset_pointer' && p?.image_asset_pointer) {
        const u = p.image_asset_pointer.download_url || p.image_asset_pointer.url;
        if (u) addNode({ url: u, name: '', mime: 'image/png', kind: 'image' });
      }
    }

    // 6) sandbox:/mnt/data/... 链接（稍后与已知 fileId 去重，未命中则走 /interpreter/download）
    const txt = (content?.content_type === 'execution_output' || content?.content_type === 'text' || content?.content_type === 'multimodal_text')
      ? (Array.isArray(content.parts) ? content.parts.filter(x => typeof x === 'string').join('') : (content.text || '')) : '';
    for (const mm of txt.matchAll(/sandbox:\/mnt\/data\/([^)\s"'<>]+)/g)) {
      let name = mm[1]; try { name = decodeURIComponent(name); } catch {}
      if (name) sandboxPending.push({ sandboxName: name, sandboxPath: '/mnt/data/' + name, convId: cid, messageId: m.id || node.id || '', nodeId: node.id || '', name, kind: 'sandbox' });
    }
  }
  for (const sb of sandboxPending) {
    add(sb);
  }
  for (const cv of canvasDocs.values()) {
    add({ name: cv.name, data: new TextEncoder().encode(cv.body), mime: cv.mime, kind: 'canvas', nodeId: cv.nodeId });
  }
  for (const { rep, nodeId, messageId } of collectChatGptDeepResearch(detail, chain, cid)) {
    add({ name: safeName(rep.title) + '.md', data: new TextEncoder().encode(rep.markdown), mime: 'text/markdown', kind: 'dr', drReport: rep, nodeId, messageId });
  }
  return list;
}
/* 仅从主线可见消息中提取合法可下载的 ChatGPT 附件 ID（杜绝遍历隐藏搜索/引用/工具节点与误抓 p.id 导致上千个假文件 404） */
function collectAttachments(detail, chainArg = null, opts = {}) {
  const list = [], seen = new Set();
  const chain = Array.isArray(chainArg) ? chainArg : conversationChain(detail).chain;
  const skipTypes = new Set(['thoughts', 'reasoning_recap', 'tool_uses', 'tether_browsing_display', 'browsing']);
  for (const node of chain) {
    const m = node?.message;
    if (!m || m.metadata?.is_visually_hidden_from_conversation) continue;
    const role = m.author?.role || '';
    if (role !== 'user' && role !== 'assistant') continue;
    if (opts.excludeAssistant && role === 'assistant') continue;
    const ct = m.content?.content_type || m.content?.type || '';
    if (skipTypes.has(ct)) continue;
    for (const a of (m.metadata?.attachments || [])) {
      const id = a?.id ? String(a.id).replace(/^(?:file-service|sediment):\/\//i, '').split('/')[0].trim() : '';
      if (isChatGptFileId(id) && !seen.has(id)) {
        seen.add(id);
        list.push({ id, name: a.name || a.file_name || id, mime: a.mime_type || '' });
      }
    }
    for (const p of (m.content?.parts || [])) {
      if (!p || typeof p === 'string') continue;
      const fid = fidOfPart(p);
      if (isChatGptFileId(fid) && !seen.has(fid)) {
        seen.add(fid);
        list.push({ id: fid, name: p?.name || p?.metadata?.name || fid, mime: p?.mime_type || '' });
      }
    }
  }
  return list;
}
function frontmatter(c) {
  const src = PLATFORM === 'gemini' ? 'https://gemini.google.com/app/' + c.id : 'https://chatgpt.com/c/' + c.id;
  const lines = ['---', `title: ${escYaml(c.title)}`, `source: ${escYaml(src)}`];
  if (c.create_time) lines.push(`created: ${fmtDate(c.create_time)}`);
  if (c.update_time) lines.push(`updated: ${fmtDate(c.update_time)}`);
  if (c.model) lines.push(`model: ${escYaml(c.model)}`);
  if (c.project) lines.push(`project: ${escYaml(c.project)}`);
  lines.push(`messages: ${c.messages.length}`);
  if (c.branchInferred) lines.push('branch: inferred');
  return lines.join('\n') + '\n---\n\n';
}
function toMarkdown(c, opt) {
  let out = opt.frontmatter ? frontmatter(c) : '';
  out += `# ${c.title}\n\n`;
  for (const m of c.messages) {
    const who = m.role === 'user' ? '用户' : m.role === 'thought' ? '思考过程' : PLATFORM_LABEL;
    let head = `## ${who}`;
    if (opt.meta) {
      const bits = [m.time ? fmtDate(m.time) : '', m.model].filter(Boolean);
      if (bits.length) head += `  \n*${bits.join(' · ')}*`;
    }
    out += `${head}\n\n${m.text}\n\n---\n\n`;
  }
  return out.trimEnd() + '\n';
}
function toTxt(c, opt) {
  let out = `${c.title}\n${'='.repeat(Math.min(60, c.title.length))}\n\n`;
  for (const m of c.messages) {
    const who = m.role === 'user' ? 'User' : m.role === 'thought' ? 'Thinking' : PLATFORM_LABEL;
    out += `${who}${opt.meta && m.time ? ' (' + fmtDate(m.time) + ')' : ''}:\n${m.text}\n\n`;
  }
  return out;
}
function toJson(c) {
  return JSON.stringify({
    id: c.id, title: c.title, create_time: c.create_time, update_time: c.update_time,
    model: c.model, project: c.project, branch_inferred: c.branchInferred,
    messages: c.messages.map(m => ({ role: m.role, content: m.text, create_time: m.time, model: m.model }))
  }, null, 2) + '\n';
}
function mdToHtml(md) {
  const ph = [];
  let text = esc(md).replace(new RegExp(FENCE + '([a-zA-Z0-9_+-]*)\\n([\\s\\S]*?)\\n' + FENCE, 'g'), (_, lang, code) => {
    ph.push(`<pre><code class="language-${lang}">${code}</code></pre>`);
    return `\u0000B${ph.length - 1}\u0000`;
  });
  const inline = s => {
    const codes = [];
    const saved = s.replace(/`([^`]+)`/g, (_, c) => { codes.push(`<code>${c}</code>`); return `\u0000C${codes.length - 1}\u0000`; });
    return saved
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/!\[([^\]]*)\]\((&lt;[^)]*?&gt;|[^)\s]+)\)/g, (_, alt, src) => `<img alt="${alt}" src="${src.replace(/^&lt;|&gt;$/g, '').replace(/&amp;/g, '&')}" style="max-width:100%">`)
      .replace(/\[([^\]]+)\]\((&lt;[^)]*?&gt;|https?:\/\/[^)\s]+|(?:generated|attachments)\/[^)\s]+)\)/g, (_, label, href) => {
        const h = href.replace(/^&lt;|&gt;$/g, '').replace(/&amp;/g, '&');
        return `<a href="${esc(h)}"${/^https?:\/\//i.test(h) ? ' target="_blank" rel="noopener"' : ''}>${label}</a>`;
      })
      .replace(/\u0000C(\d+)\u0000/g, (_, i) => codes[+i]);
  };
  const blocks = []; let buf = [], inList = false, inOl = false, inQuote = false, inTable = false;
  const flush = () => {
    if (inList) { blocks.push('</ul>'); inList = false; }
    if (inOl) { blocks.push('</ol>'); inOl = false; }
    if (inQuote) { blocks.push('</blockquote>'); inQuote = false; }
    if (inTable) { blocks.push('</tbody></table>'); inTable = false; }
    if (buf.length) { blocks.push(`<p>${buf.map(inline).join('<br>')}</p>`); buf = []; }
  };
  for (const line of text.split('\n')) {
    if (/^\u0000B\d+\u0000$/.test(line)) { flush(); blocks.push(ph[+line.match(/\d+/)[0]]); continue; }
    if (/^\s*$/.test(line)) { flush(); continue; }
    let m;
    if ((m = line.match(/^(#{1,6})\s+(.*)$/))) { flush(); blocks.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); continue; }
    if (/^\s*[-*+]\s+/.test(line)) {
      if (inOl || inQuote || inTable) flush();
      if (!inList) { blocks.push('<ul>'); inList = true; }
      blocks.push(`<li>${inline(line.replace(/^\s*[-*+]\s+/, ''))}</li>`); continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      if (inList || inQuote || inTable) flush();
      if (!inOl) { blocks.push('<ol>'); inOl = true; }
      blocks.push(`<li>${inline(line.replace(/^\s*\d+\.\s+/, ''))}</li>`); continue;
    }
    if (/^>\s?/.test(line)) {
      if (inList || inOl || inTable) flush();
      if (!inQuote) { blocks.push('<blockquote>'); inQuote = true; }
      blocks.push(inline(line.replace(/^>\s?/, ''))); continue;
    }
    if (/^\|.*\|$/.test(line)) {
      if (/^\|[\s:|-]+\|$/.test(line)) continue;
      if (inList || inOl || inQuote) flush();
      if (!inTable) { blocks.push('<table><tbody>'); inTable = true; }
      blocks.push('<tr>' + line.split('|').slice(1, -1).map(c => `<td>${inline(c.trim())}</td>`).join('') + '</tr>'); continue;
    }
    if (/^---+$/.test(line.trim())) { flush(); blocks.push('<hr>'); continue; }
    if (inList || inOl || inQuote || inTable) flush();
    buf.push(line);
  }
  flush();
  return blocks.join('\n');
}
const HTML_STYLE = `body{max-width:860px;margin:40px auto;padding:0 24px;font:15px/1.75 -apple-system,"Segoe UI","PingFang SC",sans-serif;color:#1c2431;background:#fff}
h1{font-size:24px;border-bottom:2px solid #e5eaf2;padding-bottom:10px}h2{font-size:18px;margin-top:28px;color:#1d4ed8}
pre{background:#1e2532;color:#e6eaf2;padding:14px;border-radius:8px;overflow:auto;font-size:13px}
code{background:#f1f5f9;padding:2px 5px;border-radius:4px;font-family:ui-monospace,Consolas,monospace}pre code{background:none;padding:0}
blockquote{border-left:3px solid #cbd5e1;margin:0;padding:2px 14px;color:#647084}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #e2e8f0;padding:6px 10px}
hr{border:0;border-top:1px solid #e5eaf2;margin:24px 0}img{max-width:100%}
@media(prefers-color-scheme:dark){body{background:#12161d;color:#e6eaf2}h2{color:#7aa7ff}code{background:#232b38}blockquote{color:#9aa7bb}td{border-color:#2a313d}hr{border-color:#2a313d}h1{border-color:#2a313d}}`;
const htmlDoc = (title, body) => `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>${esc(title)}</title><style>${HTML_STYLE}</style></head><body>${body}</body></html>`;
function renderFormat(c, fmt, opt) {
  if (fmt === 'md') return toMarkdown(c, opt);
  if (fmt === 'txt') return toTxt(c, opt);
  if (fmt === 'json') return toJson(c);
  if (fmt === 'html') return htmlDoc(c.title, mdToHtml(toMarkdown(c, { ...opt, frontmatter: false })));
  return '';
}

/* ---------- Gemini batchexecute 客户端 ---------- */
function geminiPrefix() {
  const m = location.pathname.match(/^\/u\/(\d+)(?=\/|$)/);
  return m ? '/u/' + m[1] : '';
}
function geminiAt(refresh = false) {
  /* 优先用页面自身最近一次 batchexecute 请求携带的 at（服务端已验证可用）；
     WIZ_global_data.SNlM0e / 隐藏 input / HTML 正则依次兜底 */
  if (!refresh && GEMINI.at) return GEMINI.at;
  try {
    const w = window.WIZ_global_data;
    if (w && typeof w.SNlM0e === 'string' && w.SNlM0e) return (GEMINI.at = w.SNlM0e);
  } catch {}
  const inp = document.querySelector('input[name="at"]');
  if (inp && inp.value) return (GEMINI.at = inp.value);
  try {
    const html = document.documentElement.innerHTML || '';
    const m = html.match(/"SNlM0e":"([^"]+)"/);
    if (m) return (GEMINI.at = m[1]);
  } catch {}
  return GEMINI.at || '';
}
/* bl（构建标签，WIZ_global_data.cfb2h）与 f.sid（FdrFJe）：手工构造请求缺失会被服务端以 HTTP 400 拒绝 */
function geminiBl() {
  try {
    const w = window.WIZ_global_data;
    if (w && typeof w.cfb2h === 'string' && w.cfb2h) return w.cfb2h;
  } catch {}
  if (GEMINI.bl) return GEMINI.bl;
  try {
    const m = (document.documentElement.innerHTML || '').match(/"cfb2h":"([^"]+)"/);
    if (m) return m[1];
  } catch {}
  return '';
}
function geminiFsid() {
  try {
    const w = window.WIZ_global_data;
    const v = w && w.FdrFJe;
    if (v != null && String(v)) return String(v);
  } catch {}
  return GEMINI.fsid || '';
}
function geminiReqid() {
  GEMINI.maxReqid = Math.max(GEMINI.maxReqid + 1, 100001);
  return String(GEMINI.maxReqid);
}
function geminiDecode(text, rpcid) {
  const body = String(text || '').replace(/^\)\]\}'\s*/, '');
  for (const line of body.split('\n')) {
    const s = line.trim();
    if (s[0] !== '[') continue;
    let arr; try { arr = JSON.parse(s); } catch { continue; }
    if (!Array.isArray(arr)) continue;
    for (const row of arr) {
      if (Array.isArray(row) && row[0] === 'wrb.fr' && row[1] === rpcid && typeof row[2] === 'string') {
        try { return JSON.parse(row[2]); } catch { return null; }
      }
    }
  }
  return null;
}
/* 2026-12 协议修复（HTTP 400 根因）：
   1) 优先回放页面自身发出的 batchexecute 请求（仅替换 rpcids/f.req/at/_reqid），保证 bl、source-path 等必需参数齐全；
   2) 手工构造兜底时必须携带 bl（WIZ_global_data.cfb2h）、f.sid 与 x-goog-ext-* 请求头，缺失会被服务端 400 拒绝；
   3) 支持多组参数变体，遇 400 或结构变化自动降级重试。
   URL:  /_/BardChatUi/data/batchexecute?rpcids=..&bl=..&hl=..&_reqid=..&rt=c&source-path=/app[&f.sid=..]
   Body: at=<SNlM0e>&f.req=[[[rpcid, JSON.stringify(args), null, "generic"]]]            */
function geminiFromTemplate(tpl, rpcid, args) {
  const u = new URL(tpl.url, location.origin);
  u.searchParams.set('rpcids', rpcid);
  u.searchParams.set('_reqid', geminiReqid());
  let body;
  try { body = new URLSearchParams(tpl.body); } catch { body = new URLSearchParams(); }
  const at = geminiAt(false);
  if (at) body.set('at', at);
  body.set('f.req', JSON.stringify([[[rpcid, JSON.stringify(args), null, 'generic']]]));
  const headers = Object.assign({}, tpl.headers);
  let hasCt = false;
  for (const k of Object.keys(headers)) if (/^content-type$/i.test(k)) hasCt = true;
  if (!hasCt) headers['Content-Type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
  if (!headers['X-Same-Domain']) headers['X-Same-Domain'] = '1';
  return { url: u.toString(), headers, body: body.toString() };
}
function geminiManual(rpcid, args) {
  const pre = geminiPrefix();
  const q = new URLSearchParams({
    rpcids: rpcid, 'source-path': pre + '/app',
    hl: document.documentElement.lang || 'en',
    _reqid: geminiReqid(), rt: 'c'
  });
  const bl = geminiBl(); if (bl) q.set('bl', bl);
  const fsid = geminiFsid(); if (fsid) q.set('f.sid', fsid);
  const url = `${location.origin}${pre}/_/BardChatUi/data/batchexecute?${q.toString()}`;
  const body = new URLSearchParams({
    at: geminiAt(false), 'f.req': JSON.stringify([[[rpcid, JSON.stringify(args), null, 'generic']]])
  }).toString();
  const headers = {
    'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
    'X-Same-Domain': '1', 'Accept': '*/*',
    'x-goog-ext-525001261-jspb': '[1,null,null,null,null,null,null,null,[4,5,6,8],null,null,null,null,null,null,null]',
    'x-goog-ext-73010989-jspb': '[0]'
  };
  return { url, headers, body };
}
async function geminiCall(rpcid, args, variants) {
  const vs = (Array.isArray(variants) && variants.length && Array.isArray(variants[0])) ? variants : [args];
  const tpl = GEMINI.templates.get(rpcid) || GEMINI.lastTemplate;
  if (!tpl && !geminiAt(false)) throw new Error('未获取到 Gemini 会话令牌（SNlM0e），请刷新 gemini.google.com 并确认已登录后重试');
  let lastErr = '';
  for (const v of vs) {
    const builders = [];
    if (tpl) builders.push(() => geminiFromTemplate(tpl, rpcid, v));
    builders.push(() => geminiManual(rpcid, v));
    for (const build of builders) {
      let req;
      try { req = build(); } catch (e) { lastErr = 'Gemini 请求构造失败：' + ((e && e.message) || e); continue; }
      let rateLimited = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        let resp;
        try {
          resp = await (GEMINI.origFetch || fetch)(req.url, { method: 'POST', headers: req.headers, body: req.body, credentials: 'include' });
        } catch (e) { lastErr = 'Gemini 网络请求失败：' + ((e && e.message) || e); await sleep(500); continue; }
        if (resp.status === 429) {
          const ra = parseInt(resp.headers.get('retry-after') || '', 10);
          const wait = Math.min(15, Number.isFinite(ra) && ra > 0 ? ra : 3 * (attempt + 1));
          setStatus(`Gemini 触发限流（HTTP 429），等待 ${wait}s 后重试…`, 'warn');
          lastErr = 'Gemini 请求被限流（HTTP 429）';
          rateLimited = true;
          await sleep(wait * 1000);
          continue;
        }
        if (resp.ok) {
          const payload = geminiDecode(await resp.text(), rpcid);
          if (payload != null) return payload;
          lastErr = `Gemini 响应中未找到 ${rpcid} 数据（接口结构可能已变更）`;
          break;
        }
        let snip = '';
        try { snip = (await resp.text()).replace(/\s+/g, ' ').trim().slice(0, 160); } catch {}
        lastErr = `Gemini 请求失败：HTTP ${resp.status}${snip ? `（${snip}）` : ''}`;
        if ([400, 401, 403].includes(resp.status)) break;
        await sleep(400);
        break;
      }
      if (rateLimited) throw new Error(lastErr);
    }
  }
  throw new Error(lastErr || 'Gemini 请求失败');
}
/* 解析 hNvQHb 响应中的用户提问、回答与思考过程（兼容最小 turn 容器与顺序遍历） */
const gStrings = (n, out = []) => {
  if (typeof n === 'string') out.push(n);
  else if (Array.isArray(n)) for (const c of n) gStrings(c, out);
  return out;
};
const gClean = n => gStrings(n).map(s => s.trim()).filter(Boolean);
const gIsId = s => /^(?:c_|rc_|r_)[A-Za-z0-9_-]{6,}$/.test(String(s || '').trim());
const gIsUser = (n, loose) => Array.isArray(n) && n.length >= 2 && Array.isArray(n[0]) && typeof n[1] === 'number' &&
  (loose ? (n[1] >= 0 && n[1] <= 9) : (n[1] === 1 || n[1] === 2)) && gClean(n[0]).some(Boolean);
const gIsAssistant = n => {
  if (!Array.isArray(n) || n.length < 2 || typeof n[0] !== 'string' || !Array.isArray(n[1])) return false;
  if (n[0].startsWith('rc_') || n[0].startsWith('r_') || /^response[_-]/i.test(n[0])) return true;
  const d = typeof n[1][0] === 'string' ? n[1][0].trim() : '';
  return d.length > 20 && /[\s\n.,!?`*_#]/.test(d) && !gIsId(n[0]) && !n[0].startsWith('c_');
};
const gUserText = n => gClean(n[0]).filter(s => !gIsId(s)).join('\n').trim();
const gAssistantText = n => {
  const p = n[1] && n[1][0];
  if (typeof p === 'string') return p;
  if (Array.isArray(p)) { const s = gClean(p).filter(x => !gIsId(x)).join('\n\n').trim(); if (s) return s; }
  return gClean(n[1] || []).filter(x => !gIsId(x)).join('\n\n').trim();
};
function gThoughtCandidate(n) {
  if (!Array.isArray(n)) return null;
  if (n.length >= 2 && Array.isArray(n[1]) && Array.isArray(n[1][0]) && n[1][0].length && n[1][0].every(x => typeof x === 'string')) {
    const t = n[1][0].join('\n\n').trim(); if (t) return t;
  }
  if (Array.isArray(n[0]) && n[0].length && n[0].every(x => typeof x === 'string')) {
    const t = n[0].join('\n\n').trim(); if (t) return t;
  }
  for (let i = n.length - 1; i >= 0; i--) { const t = gThoughtCandidate(n[i]); if (t) return t; }
  return null;
}
function gReasoning(n, ans = '') {
  if (!Array.isArray(n)) return null;
  const norm = s => String(s || '').replace(/\r\n/g, '\n').trim();
  for (let k = n.length - 1; k >= 2; k--) {
    const t = gThoughtCandidate(n[k]);
    if (t && norm(t) !== norm(ans)) return t;
  }
  return null;
}
const gTsPair = a => Array.isArray(a) && a.length === 2 && typeof a[0] === 'number' && typeof a[1] === 'number' && a[0] > 1600000000;
function gMaxTs(root) {
  let best = null;
  (function walk(n) {
    if (!Array.isArray(n)) return;
    if (gTsPair(n) && (!best || n[0] > best[0] || (n[0] === best[0] && n[1] > best[1]))) best = n;
    for (const c of n) walk(c);
  })(root);
  return best;
}
function gFindAll(root, pred, out = []) {
  if (!Array.isArray(root)) return out;
  if (pred(root)) out.push(root);
  for (const c of root) gFindAll(c, pred, out);
  return out;
}
function gBlock(scope, order, loose) {
  const users = gFindAll(scope, n => gIsUser(n, loose));
  const assistants = gFindAll(scope, gIsAssistant);
  if (!users.length || !assistants.length) return null;
  const u = users[0];
  let a = assistants.find(x => gAssistantText(x).trim()) || assistants.find(x => gReasoning(x)) || assistants[0];
  const ut = gUserText(u), at = gAssistantText(a), rt = gReasoning(a, at);
  if (!ut && !at && !rt) return null;
  return { userText: ut, assistantText: at, thoughtsText: rt || null, tsPair: gMaxTs(scope), _order: order };
}
function gContainers(root, loose) {
  const out = [];
  (function scan(n) {
    if (!Array.isArray(n)) return { u: false, a: false, both: false };
    const su = gIsUser(n, loose), sa = gIsAssistant(n);
    let u = su, a = sa, childBoth = false;
    for (const c of n) { const f = scan(c); u = u || f.u; a = a || f.a; childBoth = childBoth || f.both; }
    const both = u && a;
    if (both && !childBoth && !su && !sa) out.push(n);
    return { u, a, both };
  })(root);
  return out.map((s, i) => gBlock(s, i, loose)).filter(Boolean);
}
function gSequential(root, loose) {
  const ordered = [];
  (function walk(n) {
    if (!Array.isArray(n)) return;
    if (gIsUser(n, loose)) ordered.push({ kind: 'user', node: n });
    else if (gIsAssistant(n)) ordered.push({ kind: 'assistant', node: n });
    for (const c of n) walk(c);
  })(root);
  const blocks = []; let cu = null, order = 0;
  for (const it of ordered) {
    if (it.kind === 'user') { cu = it.node; continue; }
    if (it.kind === 'assistant' && cu) {
      const ut = gUserText(cu), at = gAssistantText(it.node), rt = gReasoning(it.node, at);
      if (ut || at || rt) { blocks.push({ userText: ut, assistantText: at, thoughtsText: rt || null, tsPair: null, _order: order++ }); cu = null; }
    }
  }
  return blocks;
}
function geminiExtractBlocks(payload) {
  if (!Array.isArray(payload)) return [];
  let blocks = [];
  for (const loose of [false, true]) {
    const c = gContainers(payload, loose), s = gSequential(payload, loose);
    blocks = (c.length && !(c.length === 1 && s.length > 1)) ? c : s;
    if (blocks.length) break;
  }
  const seen = new Set();
  return blocks.filter(b => {
    const k = JSON.stringify([b.userText || '', b.assistantText || '', b.thoughtsText || '']);
    if (seen.has(k)) return false;
    seen.add(k); return true;
  }).sort((a, b) => {
    if (!a.tsPair && !b.tsPair) return a._order - b._order;
    if (!a.tsPair) return -1;
    if (!b.tsPair) return 1;
    return a.tsPair[0] - b.tsPair[0] || a.tsPair[1] - b.tsPair[1];
  });
}
/* ---------- Gemini 2026-12 协议解析（MaZiqc 列表 / hNvQHb 分页轮次 / DR 文档） ---------- */
const gNested = (v, path) => { let x = v; for (const i of path) { if (x == null) return undefined; x = x[i]; } return x; };
/* JSPB 字段读取（与 gemini_webapi get_field 一致）：字段 N 在位置索引 N，或收集在末位稀疏 dict 的 "N+1" 键下；
   位置槽为 dict/空值时改查稀疏包；另兼容普通对象容器（键 "N"/"N+1"） */
const gField = (arr, n) => {
  if (arr == null) return undefined;
  const isDict = v => v && typeof v === 'object' && !Array.isArray(v);
  const missing = v => v == null || (Array.isArray(v) && !v.length);
  if (Array.isArray(arr)) {
    if (!arr.length) return undefined;
    let value = (n >= 0 && n < arr.length) ? arr[n] : undefined;
    if (missing(value) || isDict(value)) {
      const last = arr[arr.length - 1];
      value = isDict(last) ? last[String(n + 1)] : undefined;
    }
    return missing(value) ? undefined : value;
  }
  if (typeof arr === 'object') {
    const v = arr[String(n)] !== undefined ? arr[String(n)] : arr[String(n + 1)];
    return missing(v) ? undefined : v;
  }
  return undefined;
};
/* 轮次结构判定：t[0]=[chatId,turnId]，t[2]=提问容器，t[3]=候选容器 */
const gIsTurn = t => Array.isArray(t) && t.length > 2 && Array.isArray(t[0]) && (Array.isArray(t[2]) || Array.isArray(t[3]));
/* 宽容定位 turns：正常在 payload[0]，结构变化时扫描前几个顶层槽位 */
const gFindTurns = p => {
  if (!Array.isArray(p)) return [];
  if (Array.isArray(p[0]) && p[0].some(gIsTurn)) return p[0];
  for (let i = 1; i < Math.min(p.length, 5); i++) {
    const c = p[i];
    if (Array.isArray(c) && c.some(gIsTurn)) return c;
  }
  return Array.isArray(p[0]) ? p[0] : [];
};
const DR_TITLE_RE = /deep\s*research|深度研究|研究报告|调研报告|研究简报|研究综述|research\s+(?:report|brief)|literature\s+review|白皮书/i;
const isDRTitle = s => DR_TITLE_RE.test(String(s || ''));
function gCiteMap(groups) {
  const out = new Map();
  if (!Array.isArray(groups)) return out;
  for (const g of groups) {
    const marker = gNested(g, [0, 0]);
    const entries = gNested(g, [1]);
    if (typeof marker !== 'string' || !Array.isArray(entries)) continue;
    const mm = marker.match(/\[cite:\s*([\d,\s]+)\]/i);
    const nums = (mm ? mm[1] : marker).match(/\d+/g) || [];
    nums.forEach((num, i) => {
      const n = parseInt(num, 10);
      if (!Number.isFinite(n) || out.has(n)) return;
      const e = entries[i];
      const url = gNested(e, [3, 0, 1]);
      const title = gNested(e, [3, 0, 2]);
      if (typeof url === 'string' && /^https?:\/\//i.test(url)) out.set(n, { n, url, title: typeof title === 'string' ? title : '' });
    });
  }
  return out;
}
function gResolveDoc(md, sources) {
  let text = String(md || '');
  const map = new Map();
  if (Array.isArray(sources)) for (const s of sources) if (s && typeof s.url === 'string') {
    const n = typeof s.n === 'number' ? s.n : map.size + 1;
    map.set(n, { n, url: s.url, title: s.title || '' });
  }
  let cites = 0;
  text = text.replace(/\[cite:\s*([\d,\s]+)\]/gi, (m, nums) => {
    const list = (String(nums).match(/\d+/g) || []).map(x => parseInt(x, 10));
    if (!list.length) return '';
    cites++;
    return list.map(n => { const s = map.get(n); return s ? `[${n}](${s.url})` : `[${n}]`; }).join(' ');
  });
  text = text.replace(/\u200b/g, '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (map.size) {
    const refs = [...map.values()].sort((a, b) => a.n - b.n)
      .map(s => `${s.n}. [${(s.title || s.url).replace(/[\[\]]/g, '')}](${s.url})`).join('\n');
    if (refs && !/(^|\n)##\s*参考来源/.test(text)) text += `\n\n## 参考来源\n\n${refs}`;
  }
  return { markdown: text, cites, sources: map.size };
}
/* DR 占位链接识别：Gemini 有时只返回 googleusercontent.com/deep_research_confirmation_content/N，
   而非报告正文；此类内容不能作为报告导出 */
const drIsPlaceholder = s => {
  const t = drNorm(s);
  if (!t) return true;
  if (/^https?:\/\/(?:www\.)?googleusercontent\.com\/deep_research/i.test(t) && t.length < 500) return true;
  return /^https?:\/\/\S+$/i.test(t) && t.length < 300;
};
/* 判定文本是否仅为研究计划 / 确认卡片（避免把研究方案当成报告正文） */
const drLooksLikePlan = s => {
  const t = drNorm(s);
  if (!t || t.length > 3500) return false;
  const planSignal = /这是主要的研究方案|如果你需要更新，请告诉我|Start research|Edit plan|Before answering your request,\s*I'm starting by constructing a comprehensive research plan|研究方案如下|以下是研究计划/i.test(t);
  if (!planSignal) return false;
  const headingCount = (String(s || '').match(/^#{1,3}\s+/gm) || []).length;
  return headingCount < 4 || t.length < 1800;
};
/* 在 DR 文档结构内递归寻找真正的 Markdown 正文（兼容 [4] 以外槽位与无 # 号多段报告） */
function drFindMarkdownInDoc(d) {
  const cands = [];
  const walk = (v, depth) => {
    if (depth > 7 || v == null) return;
    if (typeof v === 'string') {
      const t = v.trim();
      if (t.length > 200 && !drIsPlaceholder(t) && !drLooksLikePlan(t)) {
        const hasHeading = /^#{1,6}\s+/.test(t) || /^#{1,6}\s+/m.test(t);
        const multiPara = t.length >= 500 && (t.match(/\n\n/g) || []).length >= 3;
        if (hasHeading || multiPara) cands.push(t);
      }
      return;
    }
    if (Array.isArray(v)) for (let i = 0; i < Math.min(v.length, 50); i++) walk(v[i], depth + 1);
  };
  walk(d, 0);
  return cands.sort((a, b) => b.length - a.length)[0] || '';
}
/* 兼容 Gemini 多层嵌套包裹的 DR 文档列表（[doc]、[[doc]]、[[[doc]]]、[null, [doc]]） */
function drUnpackDocList(raw) {
  const out = [];
  const looksLikeDoc = x => Array.isArray(x) && (
    typeof x[4] === 'string' || typeof x[2] === 'string' ||
    (Array.isArray(x[17]) && typeof x[17][0] === 'string')
  );
  const walk = (v, depth) => {
    if (!Array.isArray(v) || depth > 4) return;
    if (looksLikeDoc(v)) { out.push(v); return; }
    for (const item of v) if (Array.isArray(item)) walk(item, depth + 1);
  };
  walk(raw, 0);
  return out;
}
/* 一条轮次：t[0]=[chatId,turnId]，t[2][0][0]=提问，t[3][0]=候选列表，t[3][3]=选中候选 ID，t[4]=[秒,纳秒]
   候选：c[0]=id，c[1][0]=回答文本，c[37][0][0]=思考，c[30]=深度研究报告文档列表（[0]id [2]标题 [3]任务id [4]正文） */
function gParseGeminiTurn(t) {
  if (!Array.isArray(t)) return null;
  const prompt = gNested(t, [2, 0, 0]);
  const answers = t[3];
  const candidates = Array.isArray(answers?.[0]) ? answers[0].filter(Array.isArray) : [];
  const chosen = candidates.find(c => c[0] === answers?.[3]) || candidates[0] || null;
  let text = '';
  if (chosen) {
    const a1 = gNested(chosen, [1, 0]);
    if (typeof a1 === 'string') text = a1;
    else if (Array.isArray(chosen[1])) text = gClean(chosen[1]).filter(x => !gIsId(x)).join('\n\n').trim();
  }
  let thought = '';
  const rt = gNested(chosen, [37, 0, 0]);
  if (typeof rt === 'string') thought = rt;
  else if (Array.isArray(gNested(chosen, [37, 0]))) thought = gClean(gNested(chosen, [37, 0])).join('\n\n').trim();
  const drDocs = [];
  const drCandOrder = chosen ? [chosen, ...candidates.filter(c => c !== chosen)] : candidates;
  const seenDocKey = new Set();
  for (const cand of drCandOrder) {
    /* 兼容 JSPB 位置槽、末位稀疏包与多层数组嵌套，遍历全部候选中的 DR 文档条目 */
    const rawDocs = gField(cand, 30);
    const docList = drUnpackDocList(rawDocs);
    for (const d of docList) {
      if (!Array.isArray(d) || !(d[3] || d[2] || d[4] || d[17])) continue;
      const raw4 = typeof d[4] === 'string' ? d[4] : '';
      const raw17 = Array.isArray(d[17]) && typeof d[17][0] === 'string' ? d[17][0] : '';
      const content = drFindMarkdownInDoc(d) || (!drIsPlaceholder(raw4) ? raw4 : (!drIsPlaceholder(raw17) ? raw17 : (raw4 || raw17)));
      const groups = gField(gNested(d, [17, 1]), 43) || gField(gNested(d, [5]), 43) || [];
      const sources = [...gCiteMap(groups).values()];
      const title = typeof d[2] === 'string' ? d[2] : '';
      const isPh = drIsPlaceholder(content) || drLooksLikePlan(content);
      const dk = (typeof d[0] === 'string' ? d[0] : '') + '|' + title + '|' + (content || '').slice(0, 60);
      if (seenDocKey.has(dk)) continue;
      if (content || title || sources.length) {
        seenDocKey.add(dk);
        drDocs.push({
          id: typeof d[0] === 'string' ? d[0] : '',
          title, content, sources, placeholder: isPh,
          placeholderUrl: drIsPlaceholder(raw4) ? raw4 : ''
        });
      }
    }
    if (drDocs.some(d => !d.placeholder && d.content)) break;
  }
  const bestTurnDoc = drDocs.filter(d => d.content && !d.placeholder).sort((a, b) => b.content.length - a.content.length)[0] || null;
  /* 普通回答的 [cite: N] 标记：引用组位于候选 rich content 块 [12] 的字段 43（JSPB 双形态） */
  let cites = null;
  if (chosen) {
    const cg = gField(gNested(chosen, [12]), 43) || gField(chosen, 43);
    if (Array.isArray(cg) && cg.length) { const m = gCiteMap(cg); if (m.size) cites = [...m.values()]; }
  }
  /* 模型输出媒体：与 gemini_webapi constants.Field 一致（rich content = candidate[12]）
     field 1 网页图片、7 生成图片、59 视频、86 音频 */
  const media = [];
  if (chosen) {
    const rich = gNested(chosen, [12]);
    for (const w of (gField(rich, 1) || [])) {
      const url = gNested(w, [0, 0, 0]);
      if (typeof url === 'string' && /^https?:\/\//i.test(url))
        media.push({ url, alt: typeof gNested(w, [0, 4]) === 'string' ? gNested(w, [0, 4]) : '', kind: 'image', fullSize: false });
    }
    const genImgs = gNested(gField(rich, 7), [0]);
    if (Array.isArray(genImgs)) for (const g of genImgs) {
      const url = gNested(g, [0, 3, 3]);
      if (typeof url === 'string' && /^https?:\/\//i.test(url))
        media.push({ url, alt: typeof gNested(g, [0, 3, 2]) === 'string' ? gNested(g, [0, 3, 2]) : '',
          imageId: gNested(g, [1, 0]) || '', kind: 'image', fullSize: true });
    }
    const vUrls = gNested(gField(rich, 59), [0, 0, 0, 0, 7]);
    if (Array.isArray(vUrls) && typeof vUrls[1] === 'string' && /^https?:\/\//i.test(vUrls[1]))
      media.push({ url: vUrls[1], thumb: typeof vUrls[0] === 'string' ? vUrls[0] : '', kind: 'video', mime: 'video/mp4' });
    const md = gField(rich, 86);
    const mp3 = gNested(md, [0, 1, 7]), mp4 = gNested(md, [1, 1, 7]);
    const au = (Array.isArray(mp3) && typeof mp3[1] === 'string') ? mp3[1]
      : (Array.isArray(mp4) && typeof mp4[1] === 'string' ? mp4[1] : '');
    if (/^https?:\/\//i.test(au)) media.push({ url: au, kind: 'audio', mime: Array.isArray(mp3) && mp3[1] === au ? 'audio/mpeg' : 'video/mp4' });
  }
  const tsPair = Array.isArray(t[4]) && t[4].length >= 2 && typeof t[4][0] === 'number' ? t[4] : null;
  const block = {
    userText: typeof prompt === 'string' ? prompt : '',
    assistantText: bestTurnDoc ? bestTurnDoc.content : text,
    noticeText: text, thoughtsText: thought || null, tsPair,
    drDocs, cites, media
  };
  if (!block.userText && !block.assistantText && !block.thoughtsText && !media.length && !drDocs.length) return null;
  return block;
}
async function geminiFetchConversation(id, forceFresh = false) {
  const cid = String(id).replace(/^c_/, '');
  const ck = 'cbe2:gv4:' + cid;
  if (!forceFresh) {
    try {
      const cached = sessionStorage.getItem(ck);
      if (cached) {
        const parsed = JSON.parse(cached);
        /* 若缓存中存在占位 DR 文档，自动绕过缓存重新拉取最新数据 */
        if (!(parsed && Array.isArray(parsed.drDocs) && parsed.drDocs.some(d => d && d.placeholder))) return parsed;
      }
    } catch {}
  }
  let cursor = null; const seenCur = new Set(), seenTurns = new Set();
  const blocksNewestFirst = [], docs = [];
  for (let page = 0; page < 50; page++) {
    await checkPause();
    /* 2026-12 实测 payload：[convKey, 条数, cursor, 1, [1], [4], null, 1]；1000 条通常一次取全 */
    const key = 'c_' + cid;
    const variants = cursor == null
      ? [[key, 1000, null, 1, [1], [4], null, 1], [key, 1000, null, 1, null, null, null, 1]]
      : [[key, 1000, cursor, 1, [1], [4], null, 1], [key, 1000, cursor, 1, null, null, null, 1]];
    let payload;
    try {
      payload = await geminiCall(GEMINI.rpcContent, variants[0], variants);
    } catch (e) {
      if (page === 0) throw e; /* 首页失败 = 对话不可读 */
      break;                    /* 翻页失败：保留已取内容，不整体报废 */
    }
    if (!payload) throw new Error('Gemini 对话内容响应为空');
    const turns = gFindTurns(payload);
    let parsed = 0;
    for (const t of turns) {
      const tid = gNested(t, [0, 1]);
      if (typeof tid === 'string' && tid) { if (seenTurns.has(tid)) continue; seenTurns.add(tid); }
      const b = gParseGeminiTurn(t);
      if (b) { blocksNewestFirst.push(b); parsed++; for (const d of b.drDocs) docs.push(d); }
    }
    if (turns.length && !parsed) {
      const fb = geminiExtractBlocks(payload);
      for (const b of fb) { blocksNewestFirst.push(b); parsed++; }
    }
    const next = typeof payload[1] === 'string' && payload[1].length > 4 && !/^(c_|rc_|r_)/.test(payload[1]) ? payload[1] : null;
    if (!next || seenCur.has(next) || !turns.length) break;
    seenCur.add(next); cursor = next;
    await sleep(150);
  }
  const blocks = blocksNewestFirst.reverse();
  if (!blocks.length) throw new Error('未解析出对话消息（Gemini 接口结构可能已变更）');
  const uniqDocs = [], docSeen = new Set();
  for (const d of docs) {
    const k = (d.id || '') + '|' + (d.content || '').length + '|' + (d.title || '');
    if (docSeen.has(k)) continue; docSeen.add(k); uniqDocs.push(d);
  }
  const out = { id: cid, blocks, turns: blocks, drDocs: uniqDocs, truncated: false };
  try { sessionStorage.setItem(ck, JSON.stringify(out)); } catch {}
  return out;
}
function geminiToConversation(detail, meta = {}, genMap = null, genDir = '') {
  const docs = detail.drDocs || [];
  const validDocs = docs.filter(d => d && d.content && !d.placeholder);
  const bestDoc = (validDocs.length ? validDocs : docs).slice().sort((a, b) => (b.content || '').length - (a.content || '').length)[0];
  let title = meta.title || '';
  const isGenericTitle = !title || /^(Gemini 对话|未命名对话|当前对话)$/.test(title) || title === detail.id || /^[0-9a-f]{8,64}$/i.test(title);
  if (isGenericTitle && bestDoc?.title) title = bestDoc.title;
  if (!title || title === detail.id || /^[0-9a-f]{8,64}$/i.test(title)) {
    const dt = String(document.title || '').replace(/^\u200e?\s*Gemini\s*[-–|]\s*/i, '').replace(/\s*[-–|]\s*Gemini\s*$/i, '').trim();
    if (dt && !/^(Gemini|About:Blank)$/i.test(dt) && currentChatId() === detail.id) title = dt;
  }
  title = title || (bestDoc?.title || 'Gemini 对话');
  const messages = [];
  const getGenRef = key => {
    const hit = genMap?.get(key);
    return hit ? mdFileRef(hit.slice((genDir || '').length).replace(/^\//, ''), genDir) : '';
  };
  (detail.blocks || []).forEach((b, bi) => {
    const ts = b.tsPair ? tsToMs(b.tsPair[0]) : (meta.update_time || 0);
    if (b.userText) messages.push({ role: 'user', text: cleanText(b.userText), time: ts, model: '' });
    if (b.thoughtsText) messages.push({ role: 'thought', text: cleanText(b.thoughtsText), time: ts, model: '' });
    if (b.assistantText || (genMap && ((b.media && b.media.length) || (b.drDocs && b.drDocs.length)))) {
      let at = b.assistantText || '';
      if (b.drDocs && b.drDocs.length) {
        const d = b.drDocs.slice().sort((x, y) => (y.content || '').length - (x.content || '').length)[0];
        if (d && d.content && !d.placeholder) at = gResolveDoc(d.content, d.sources).markdown;
      } else if (b.cites && b.cites.length && /\[cite:\s*[\d,\s]+\]/i.test(at)) {
        at = gResolveDoc(at, b.cites).markdown;
      }
      const refs = [];
      if (genMap) {
        for (const f of (b.media || [])) {
          const ref = getGenRef(f.url) || getGenRef(String(f.url || '').replace(/=s\d+-rj$/, ''));
          if (ref) refs.push(ref);
        }
        for (let di = 0; di < (b.drDocs || []).length; di++) {
          const ref = getGenRef(`doc:${bi}:${di}`);
          if (ref) refs.push(ref);
        }
      }
      const body = [cleanText(at), ...refs].filter(Boolean).join('\n\n');
      if (body) messages.push({ role: 'assistant', text: body, time: ts, model: 'Gemini' });
    }
  });
  return {
    id: detail.id || meta.id, title,
    create_time: meta.create_time || 0, update_time: meta.update_time || 0,
    model: 'Gemini', project: '', branchInferred: false, messages,
    _drDocs: docs, _dr: !!docs.length || isDRTitle(title)
  };
}
/* 置顶 + 非置顶两个列表都分页拉全（2026-12 实测：首参为条数 13/200，次参为分页游标，三参为 [置顶桶, null, 1]） */
async function geminiListConversations(dateFrom, dateTo) {
  const byId = new Map();
  let lastErr = '';
  const put = (e, pinned) => {
    if (!Array.isArray(e) || typeof e[0] !== 'string') return;
    const id = e[0].replace(/^c_/, '');
    if (!/^[0-9a-f]{8,64}$/i.test(id)) return;
    const title = String(e[1] || '未命名对话').trim();
    const sec = Array.isArray(e[5]) && typeof e[5][0] === 'number' ? e[5][0] : 0;
    const ts = sec ? tsToMs(sec) : 0;
    if (dateFrom && ts && ts < dateFrom) return;
    if (dateTo && ts && ts > dateTo) return;
    const old = byId.get(id);
    byId.set(id, { id, title, create_time: ts, update_time: ts, _projectName: '', _dr: isDRTitle(title), _pinned: !!(pinned || e[2]), _probed: !!(old && old._probed) });
  };
  for (const pinned of [1, 0]) {
    let cursor = null; const seen = new Set();
    for (let page = 1; page <= 300; page++) {
      await checkPause();
      const variants = cursor == null
        ? [[13, null, [pinned, null, 1]], [200, null, [pinned, null, 1]], [0, null, 2]]
        : [[200, cursor, [pinned, null, 1]], [13, cursor, [pinned, null, 1]]];
      let payload;
      try {
        payload = await geminiCall(GEMINI.rpcList, variants[0], variants);
      } catch (e) {
        lastErr = e.message;
        if (/HTTP 429/.test(e.message)) throw e;
        break;
      }
      const entries = Array.isArray(payload?.[2]) ? payload[2] : [];
      for (const e of entries) put(e, pinned);
      setStatus(`扫描 Gemini 会话：${byId.size} 条（${pinned ? '置顶' : '全部'}第 ${page} 页）`, 'info');
      const next = typeof payload?.[1] === 'string' && payload[1] ? payload[1] : null;
      if (!next || seen.has(next) || !entries.length) break;
      seen.add(next); cursor = next;
      await sleep(160);
    }
  }
  if (!byId.size) {
    const dom = geminiListFromDOM();
    if (dom.length) {
      state.geminiWarn = '会话列表 RPC 不可用，已用侧栏 DOM 兜底（可能不含全部历史对话）';
      return dom;
    }
    throw new Error((lastErr || 'Gemini 会话列表响应为空') + '。请确认已登录、已展开左侧边栏后刷新页面重试');
  }
  if (lastErr && byId.size) state.geminiWarn = '部分 Gemini 列表请求未成功（' + lastErr.replace(/^Gemini 请求失败：/, '').slice(0, 90) + '），已列出可用对话';
  return [...byId.values()].sort((a, b) => (Number(b._pinned) - Number(a._pinned)) || (b.update_time - a.update_time));
}
function geminiListFromDOM() {
  const byId = new Map();
  document.querySelectorAll('a[href]').forEach(a => {
    const href = a.getAttribute('href') || '';
    const m = href.match(/(?:^|\/)(?:app|gem\/[^/]+)\/([0-9a-f]{8,64})(?:[/?#]|$)/i);
    if (!m) return;
    const title = String(a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim();
    if (!title || title.length > 160) return;
    const id = m[1];
    if (!byId.has(id)) byId.set(id, { id, title, create_time: 0, update_time: 0, _projectName: '', _dr: isDRTitle(title), _domOnly: true });
  });
  return [...byId.values()];
}
/* 逐个读取对话内容识别 Deep Research（candidate[30][0] 文档），并发 4 */
async function probeDrFlags(onProgress, filterFn) {
  const metas = [...state.metaCache.values()].filter(c => !c._probed && !c._dr && c.id && (!filterFn || filterFn(c)));
  let done = 0, found = 0, cur = 0;
  const worker = async () => {
    while (cur < metas.length) {
      const m = metas[cur++];
      try {
        const d = await geminiFetchConversation(m.id);
        m._probed = true;
        if (d.drDocs && d.drDocs.length) {
          m._dr = true; found++;
          const best = d.drDocs.slice().sort((a, b) => (b.content || '').length - (a.content || '').length)[0];
          if (best && best.title && (!m.title || /^未命名对话$/.test(m.title))) m.title = best.title;
        }
      } catch (e) { m._probed = false; console.warn(TAG, 'DR 探测失败', m.id, e); }
      done++;
      if (onProgress && (done % 3 === 0 || done === metas.length)) onProgress(done, metas.length, found);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, metas.length) }, () => worker()));
  return found;
}
async function geminiScanItems(dateFrom, dateTo) {
  state.geminiWarn = '';
  const scope = $('gemScope') ? $('gemScope').value : 'all';
  if (scope === 'current') {
    const cid = currentChatId();
    if (!cid) throw new Error('当前页面不是 Gemini 对话页，请打开任意对话');
    const detail = await geminiFetchConversation(cid);
    const title = (state.metaCache.get(cid) || {}).title ||
      ((detail.blocks || []).find(b => b.userText)?.userText || '').split('\n')[0].slice(0, 80) || '当前对话';
    return [{ id: cid, title, create_time: 0, update_time: 0, _projectName: '', _dr: !!(detail.drDocs && detail.drDocs.length) || isDRTitle(title) || isDRTitle(document.title) }];
  }
  return geminiListConversations(dateFrom, dateTo);
}

/* ---------- Gemini Deep Research 报告提取（DOM + RPC，精准定位报告而非最新聊天输出）与 PDF 打印 ---------- */
/* Tier 1：专用 Deep Research / Immersive / Canvas 报告容器（明确区分于普通聊天消息） */
const DR_PANEL_SELECTORS = [
  'deep-research-immersive-panel .markdown-main-panel',
  'deep-research-immersive-panel .markdown',
  'deep-research-immersive-panel',
  '[data-test-id="deep-research-immersive-panel"] .markdown-main-panel',
  '[data-test-id="deep-research-immersive-panel"]',
  'deep-research-report .markdown-main-panel',
  'deep-research-report .markdown',
  'deep-research-report',
  'structured-content-container[data-test-id="deep-research-block"] .markdown-main-panel',
  '[data-test-id="deep-research-block"] .markdown-main-panel',
  '[data-test-id="deep-research-block"] .markdown',
  'extended-response-panel .markdown-main-panel',
  'extended-response-panel .markdown',
  'extended-response-panel',
  'immersive-panel .markdown-main-panel',
  'immersive-panel .markdown',
  'immersive-panel .ProseMirror',
  'immersive-panel',
  '[data-test-id="immersive-panel"] .markdown-main-panel',
  '[data-test-id="immersive-panel"]',
  'artifact-panel .markdown-main-panel',
  'artifact-panel .markdown',
  '[data-test-id="artifact-panel"] .markdown-main-panel',
  '[data-test-id="artifact-panel"]',
  '[data-test-id="canvas-content"] .markdown-main-panel',
  '[data-test-id="canvas-content"] .ProseMirror',
  '[data-test-id="canvas-content"]',
  'doc-viewer .markdown-main-panel',
  'doc-viewer .markdown',
  'doc-viewer',
  'immersive-editor .ProseMirror',
  'immersive-editor .markdown-main-panel',
  'markdown-viewer .markdown-main-panel',
  'markdown-viewer .markdown',
  'response-container[data-test-id*="research"] .markdown-main-panel',
  'structured-content-container[data-test-id="deep-research-block"]',
  '[data-test-id="deep-research-block"]',
  'markdown-viewer'
];
/* Tier 2：仅在无任何专用报告面板时兜底，绝不覆盖有效 RPC 报告，且要求严格报告形态 */
const DR_GENERIC_SELECTORS = ['.markdown-main-panel'];
/* 仅排除左侧导航栏与研究计划/思考/用户提问；严禁排除 aside（Gemini 右侧沉浸式报告抽屉常位于 aside 内） */
const DR_EXCLUDE_ANCESTOR = 'deep-research-confirmation-widget, [data-test-id="research-plan"], [data-test-id="thought-process"], model-thoughts, user-query, mat-sidenav, nav, [role="navigation"], side-navigation, bard-sidenav';
/* 支持穿透开放 Shadow DOM 查找报告节点（自动跳过本工具自身的 #cbe2-host） */
function queryAllDeep(sel, scope = document) {
  const out = [], seen = new Set();
  const visit = rootNode => {
    if (!rootNode || typeof rootNode.querySelectorAll !== 'function') return;
    let found = [];
    try { found = rootNode.querySelectorAll(sel) || []; } catch { found = []; }
    for (const el of found) {
      if (el && !seen.has(el)) { seen.add(el); out.push(el); }
    }
    let all = [];
    try { all = rootNode.querySelectorAll('*') || []; } catch { all = []; }
    for (const el of all) {
      if (el && el.id !== 'cbe2-host' && el.shadowRoot) visit(el.shadowRoot);
    }
  };
  visit(scope);
  return out;
}
const DR_GENERIC_TITLES = new Set(['', 'Gemini Deep Research 报告', 'Gemini 对话', '未命名对话', '当前对话', 'Gemini', 'About:Blank']);
const drTitleScore = (el, expectedTitle) => {
  if (!expectedTitle || DR_GENERIC_TITLES.has(expectedTitle)) return 0;
  const h1 = el.querySelector && el.querySelector('h1');
  const hText = drNorm((h1 && h1.textContent) || '').toLowerCase();
  const exp = drNorm(expectedTitle).toLowerCase();
  if (!exp) return 0;
  if (hText && (hText === exp || hText.includes(exp) || exp.includes(hText))) return 25000;
  const head = drNorm((el.textContent || '').slice(0, 400)).toLowerCase();
  if (head.includes(exp)) return 15000;
  return 0;
};
function drReportRootInfo(expectedTitle = '') {
  const scanTier = (selectors, tier) => {
    const seen = new Set(); let best = null, bestScore = -1;
    for (let si = 0; si < selectors.length; si++) {
      let els; try { els = queryAllDeep(selectors[si]); } catch { continue; }
      for (const el of els) {
        if (seen.has(el) || !drVisible(el)) continue;
        seen.add(el);
        if (el.closest && el.closest(DR_EXCLUDE_ANCESTOR)) continue;
        const txt = String(el.textContent || '').trim();
        if (txt.length < 200 || drIsPlaceholder(txt) || drLooksLikePlan(txt)) continue;
        const headings = el.querySelectorAll ? el.querySelectorAll('h1,h2,h3').length : 0;
        const hasH1 = !!(el.querySelector && el.querySelector('h1'));
        const tBonus = drTitleScore(el, expectedTitle);
        /* Tier 2（普通聊天流中的 .markdown-main-panel）必须符合长报告形态或命中目标标题，防止误抓最新普通聊天回复 */
        if (tier === 'generic') {
          const looksReport = (txt.length >= 1200 && (hasH1 || headings >= 2)) || (tBonus > 0 && txt.length >= 400);
          if (!looksReport) continue;
        }
        const score = (selectors.length - si) * 1000 + tBonus + (hasH1 ? 400 : 0) + headings * 120 + Math.min(txt.length, 30000) / 100;
        if (score > bestScore) { bestScore = score; best = el; }
      }
    }
    return best ? { el: best, tier } : null;
  };
  return scanTier(DR_PANEL_SELECTORS, 'panel') || scanTier(DR_GENERIC_SELECTORS, 'generic');
}
function drReportRoot(expectedTitle = '') {
  const info = drReportRootInfo(expectedTitle);
  return info ? info.el : null;
}
const drNorm = s => String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const drAbs = h => { try { return new URL(h, location.href).href; } catch { return ''; } };
const drVisible = el => {
  if (!el || typeof getComputedStyle !== 'function') return true;
  const s = getComputedStyle(el);
  return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) !== 0;
};
/* 去掉提问 / 研究计划等非报告章节与「报告正文」外层包裹标题 */
function drStripNoiseSections(md) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const noise = /^(?:研究问题|研究思考过程|生成研究计划|研究计划|研究方案|报告方案|用户提问|提问|Prompt|Your prompt|Research plan(?:ning)?|Thought process|Research process)\s*$/i;
  const out = []; let skipLevel = 0;
  for (const line of lines) {
    const m = line.match(/^(#{1,6})\s+(.*)$/);
    if (m) {
      const level = m[1].length, heading = m[2].trim();
      if (/^报告正文\s*$/.test(heading)) { skipLevel = 0; continue; }
      if (skipLevel && level > skipLevel) continue;
      skipLevel = 0;
      if (noise.test(heading) && level >= 2) { skipLevel = level; continue; }
    }
    if (!skipLevel) out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
/* 报告正文自带 H1 且与标题一致时去重，避免 PDF / MD 出现两个大标题 */
function drStripLeadingTitle(md, title) {
  const lines = String(md || '').replace(/^\uFEFF/, '').trim().split('\n');
  if (lines.length && /^#\s+\S/.test(lines[0])) {
    const h = lines[0].replace(/^#\s+/, '').trim();
    if (!title || h === title || h.includes(title) || title.includes(h)) return lines.slice(1).join('\n').trim();
  }
  return lines.join('\n').trim();
}
function drInline(n) {
  if (n.nodeType === 3) return String(n.textContent || '').replace(/\s+/g, ' ');
  if (!n.matches || !drVisible(n)) return '';
  if (n.matches('source-footnote, sources-carousel-inline, sources-carousel, button, mat-icon, svg, style, script')) return '';
  if (n.matches('.math-inline[data-math]')) { const m = n.getAttribute('data-math'); return m ? `$${m}$` : drNorm(n.textContent); }
  const tag = n.tagName.toLowerCase();
  if (tag === 'sup' && n.hasAttribute('data-turn-source-index')) return `[${drNorm(n.getAttribute('data-turn-source-index'))}]`;
  if (tag === 'br') return '  \n';
  if (tag === 'code' && n.parentElement && n.parentElement.tagName.toLowerCase() !== 'pre') return '`' + drNorm(n.textContent) + '`';
  if (tag === 'strong' || tag === 'b') return '**' + [...n.childNodes].map(drInline).join('').trim() + '**';
  if (tag === 'em' || tag === 'i') return '*' + [...n.childNodes].map(drInline).join('').trim() + '*';
  if (tag === 's' || tag === 'del') return '~~' + [...n.childNodes].map(drInline).join('').trim() + '~~';
  if (tag === 'a') {
    const h = drAbs(n.getAttribute('href'));
    const t = [...n.childNodes].map(drInline).join('').trim() || h;
    return (!h || h.startsWith('#') || /gemini\.google\.com/i.test(h)) ? t : `[${t}](${h})`;
  }
  if (tag === 'img') { const s = drAbs(n.getAttribute('src')); return s ? `![${drNorm(n.getAttribute('alt') || 'image')}](${s})` : ''; }
  return [...n.childNodes].map(drInline).join('');
}
async function drParagraphSources(p) {
  const box = p.querySelector('sources-carousel-inline');
  const btn = box && box.querySelector('button[aria-label], button');
  const label = btn ? (btn.getAttribute('aria-label') || btn.textContent || '') : '';
  if (!box || !btn || !/了解详情|显示详情|查看来源|来源|详情|show details|details|sources?/i.test(label)) return [];
  if (btn.getAttribute('aria-expanded') !== 'true') { btn.click(); await sleep(450); }
  const carousel = box.querySelector('sources-carousel');
  if (!carousel) return [];
  const seen = new Set(), out = [];
  for (const a of carousel.querySelectorAll('a[href]')) {
    const u = drAbs(a.getAttribute('href'));
    if (!u || /gemini\.google\.com/i.test(u) || seen.has(u)) continue;
    seen.add(u); out.push(u);
  }
  return out;
}
const DR_SKIP_BLOCK_SEL = 'source-footnote, sources-carousel-inline, sources-carousel, button, mat-icon, svg, style, script, deep-research-confirmation-widget, [data-test-id="research-plan"], [data-test-id="thought-process"], model-thoughts, user-query';
const DR_LEAF_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'pre', 'table', 'ul', 'ol', 'blockquote', 'hr']);
/* 递归遍历报告容器块节点，避免 div / section / table-block / code-block 嵌套导致标题/表格/列表丢失 */
async function drWalkBlocks(container, parts, ctx, depth = 0) {
  if (!container || depth > 8) return;
  for (const el of [...(container.children || [])]) {
    if (!drVisible(el)) continue;
    if (el.matches && el.matches(DR_SKIP_BLOCK_SEL)) continue;
    const tag = (el.tagName || '').toLowerCase();
    const math = (el.matches && el.matches('.math-block[data-math]')) ? el : (el.querySelector && el.querySelector(':scope > .math-block[data-math]'));
    if (math) { const m = math.getAttribute('data-math'); if (m) parts.push(`\n\n$$${m}$$\n\n`); continue; }
    if (/^h[1-6]$/.test(tag)) {
      const t = [...el.childNodes].map(drInline).join('').trim();
      if (t) parts.push(`\n\n${'#'.repeat(Math.min(Math.max(+tag[1], 1), 6))} ${t}\n\n`);
      continue;
    }
    if (tag === 'pre') { const code = el.querySelector && el.querySelector('code'); const lang = ((code && code.className) || '').match(/language-([a-z0-9_-]+)/i); parts.push(`\n\n\`\`\`${lang ? lang[1] : ''}\n${((code || el).textContent || '').replace(/\n+$/, '')}\n\`\`\`\n\n`); continue; }
    if (tag === 'table') {
      const rows = [...el.querySelectorAll('tr')].map(r => [...r.children].filter(c => /^(td|th)$/i.test(c.tagName)).map(c => drNorm(c.textContent).replace(/\|/g, '\\|'))).filter(r => r.length);
      if (rows.length) { const w = Math.max(...rows.map(r => r.length)); const norm = rows.map(r => [...r, ...Array(w - r.length).fill('')]); parts.push(`\n\n| ${norm[0].join(' | ')} |\n| ${norm[0].map(() => '---').join(' | ')} |\n${norm.slice(1).map(r => `| ${r.join(' | ')} |`).join('\n')}\n\n`); }
      continue;
    }
    if (tag === 'ul' || tag === 'ol') {
      const lines = [...el.children].filter(c => c.tagName && c.tagName.toLowerCase() === 'li').map((c, i) => `${tag === 'ol' ? (i + 1) + '. ' : '- '}${[...c.childNodes].map(drInline).join('').trim()}`);
      if (lines.length) parts.push(`\n\n${lines.join('\n')}\n\n`);
      continue;
    }
    if (tag === 'blockquote') { const t = [...el.childNodes].map(drInline).join('').trim(); if (t) parts.push(`\n\n${t.split('\n').map(x => '> ' + x).join('\n')}\n\n`); continue; }
    if (tag === 'hr') { parts.push('\n\n---\n\n'); continue; }
    /* 容器型包装节点（div / section / article / code-block / table-block 等）：包含子块则递归 */
    const kids = [...(el.children || [])];
    const hasBlockChild = tag !== 'p' && kids.some(c => {
      const ct = (c.tagName || '').toLowerCase();
      return DR_LEAF_TAGS.has(ct) || ct === 'div' || ct === 'section' || ct === 'article' || ct === 'code-block' || ct === 'table-block';
    });
    if (hasBlockChild) {
      await drWalkBlocks(el, parts, ctx, depth + 1);
      continue;
    }
    const body = [...el.childNodes].map(drInline).join('').trim();
    const urls = tag === 'p' ? await drParagraphSources(el) : [];
    const refs = urls.map((u, i) => { ctx.sources.add(u); return `[${i + 1}](${u})`; }).join(' ');
    ctx.citations += refs ? 1 : 0;
    if (body || refs) parts.push(`\n\n${body}${refs ? ' ' + refs : ''}\n\n`);
  }
}
async function drExtractDOM(expectedTitle = '') {
  const info = drReportRootInfo(expectedTitle);
  if (!info) return null;
  const outer = info.el;
  /* 优先收敛到最内层正文容器，避免把外层提示词 / 研究计划一起抓进来 */
  let root = outer;
  for (const sel of ['.markdown-main-panel', '.markdown', '.ProseMirror', 'markdown-viewer']) {
    const inner = outer.querySelector && outer.querySelector(sel);
    if (inner && drVisible(inner) && String(inner.textContent || '').trim().length >= 200
        && String(inner.textContent || '').trim().length < String(root.textContent || '').trim().length) { root = inner; break; }
  }
  const h1 = (root.querySelector && root.querySelector('h1')) || (outer.querySelector && outer.querySelector('h1'));
  let title = drNorm((h1 && h1.textContent) || expectedTitle || String(document.title || '')
    .replace(/^\u200e?\s*Gemini\s*[-–|]\s*/i, '').replace(/\s*[-–|]\s*Gemini\s*$/i, '')) || 'Gemini Deep Research 报告';
  if (/^About:Blank$/i.test(title)) title = expectedTitle || 'Gemini Deep Research 报告';
  const parts = [], ctx = { citations: 0, sources: new Set() };
  await drWalkBlocks(root, parts, ctx, 0);
  const cleaned = drStripNoiseSections(parts.join('').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim());
  if (drIsPlaceholder(cleaned) || drLooksLikePlan(cleaned) || cleaned.length < 120) return null;
  const markdown = `---\ntitle: "${title.replace(/"/g, '\\"')}"\nsource: "${location.href}"\nexported_at: "${new Date().toISOString()}"\n---\n\n` +
    drStripLeadingTitle(cleaned, title) + '\n';
  /* 同步统计正文中已存在的外部引用链接，避免引用/来源计数误报为 0 */
  for (const m of markdown.matchAll(/\[[^\]]+\]\((https?:\/\/[^)\s]+)\)/g)) {
    if (!/gemini\.google\.com/i.test(m[1])) ctx.sources.add(m[1]);
  }
  const inlineCites = (markdown.match(/\[\d+\]\(https?:|\[\d+\]/g) || []).length;
  return { title, markdown, citations: Math.max(ctx.citations, inlineCites), sources: ctx.sources.size, from: 'DOM', domTier: info.tier, chatId: currentChatId() };
}
function drIsReportConv(conv) {
  if (!conv) return false;
  if (conv._drDocs && conv._drDocs.length) return true;
  if (isDRTitle(conv.title)) return true;
  const ans = (conv.messages || []).filter(m => m.role === 'assistant').map(m => m.text || '');
  const longest = ans.sort((a, b) => b.length - a.length)[0] || '';
  return longest.length >= 2500 && (longest.match(/^#{1,3}\s+/gm) || []).length >= 2 && /\[\d+\]|https?:\/\//.test(longest);
}
/* 占位链接兜底：尝试直接读取 Google 文档内容地址（受跨域限制时静默跳过） */
async function drResolvePlaceholder(conv) {
  const docs = (conv && conv._drDocs) || [];
  for (const d of docs) {
    if (!d || !drIsPlaceholder(d.content)) continue;
    const url = drAbs(d.content);
    if (!url) continue;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      let resp;
      try { resp = await fetch(url, { credentials: 'include', signal: ctrl.signal }); }
      catch (fe) {
        if (CBE_IS_EXTENSION) resp = await extFetchResponse(url, 'include').catch(() => null);
        else throw fe;
      }
      finally { clearTimeout(timer); }
      if (!resp || !resp.ok) continue;
      const text = await resp.text();
      if (text.length < 400 || drIsPlaceholder(text)) continue;
      const isHtml = /<(?:h1|h2|article|main|html)\b/i.test(text);
      let md = text;
      if (isHtml) {
        const parse = new DOMParser().parseFromString(text, 'text/html');
        const root = parse.querySelector('article, main, .markdown-main-panel, .markdown, body');
        md = root ? [...root.querySelectorAll('h1,h2,h3,h4,p,li')].map(el => {
          const tag = el.tagName.toLowerCase();
          const t = drNorm(el.textContent);
          if (!t) return '';
          return /^h[1-6]$/.test(tag) ? `${'#'.repeat(+tag[1])} ${t}` : (tag === 'li' ? `- ${t}` : t);
        }).filter(Boolean).join('\n\n') : '';
      }
      if (md.length >= 400 && !drIsPlaceholder(md)) { d.content = md; d.placeholder = false; return true; }
    } catch (e) { console.warn(TAG, 'DR 占位内容解析跳过', e); }
  }
  return false;
}
/* 跨标签页报告缓存与协同：某标签页打开报告页时缓存正文，其它标签页可按需索取 */
const DR_CACHE_KEY = 'cbe2:dr-report-cache';
const DR_REQ_PREFIX = 'cbe2:dr-req:';
const DR_RESP_PREFIX = 'cbe2:dr-resp:';
function drCacheSave(rep, cid) {
  try {
    if (!rep || !rep.markdown || rep.from !== 'DOM' || rep.domTier === 'generic') return;
    const all = JSON.parse(localStorage.getItem(DR_CACHE_KEY) || '{}');
    const entry = { title: rep.title, markdown: rep.markdown, citations: rep.citations, sources: rep.sources, domTier: rep.domTier || 'panel', ts: Date.now() };
    if (cid) all['id:' + cid] = entry;
    if (rep.title && !DR_GENERIC_TITLES.has(rep.title)) all['title:' + rep.title] = entry;
    let s = JSON.stringify(all);
    if (s.length > 2500000) {
      for (const k of Object.keys(all).sort((a, b) => (all[a].ts || 0) - (all[b].ts || 0))) {
        delete all[k]; s = JSON.stringify(all); if (s.length < 2000000) break;
      }
    }
    localStorage.setItem(DR_CACHE_KEY, s);
  } catch (e) { console.warn(TAG, 'DR 缓存写入跳过', e); }
}
function drCacheLookup(cid, title) {
  try {
    const all = JSON.parse(localStorage.getItem(DR_CACHE_KEY) || '{}');
    const byId = cid ? all['id:' + cid] : null;
    if (byId) return byId;
    if (title && !DR_GENERIC_TITLES.has(title)) return all['title:' + title] || null;
    return null;
  } catch { return null; }
}
function drRequestFromTabs(cid, title, timeout = 4000) {
  return new Promise(resolve => {
    if (!cid && !title) return resolve(null);
    try {
      const key = DR_REQ_PREFIX + (cid || title);
      localStorage.setItem(key, JSON.stringify({ cid, title, ts: Date.now() }));
      const start = Date.now();
      const timer = setInterval(() => {
        let raw = null;
        try { raw = localStorage.getItem(DR_RESP_PREFIX + (cid || title)); } catch {}
        if (raw || Date.now() - start > timeout) {
          clearInterval(timer);
          try { localStorage.removeItem(key); if (raw) localStorage.removeItem(DR_RESP_PREFIX + (cid || title)); } catch {}
          if (raw) { try { return resolve(JSON.parse(raw)); } catch {} }
          resolve(null);
        }
      }, 180);
    } catch { resolve(null); }
  });
}
window.addEventListener('storage', async e => {
  if (!e.key || !e.key.startsWith(DR_REQ_PREFIX)) return;
  let req; try { req = JSON.parse(e.newValue || 'null'); } catch { return; }
  if (!req || Date.now() - (req.ts || 0) > 8000) return;
  const cid = currentChatId();
  const title = (state.metaCache.get(cid) || {}).title || '';
  if ((req.cid && cid !== req.cid) || (!req.cid && req.title !== title)) return;
  const dom = await drExtractDOM().catch(() => null);
  const rep = dom ? drFromConversation(null, dom) : null;
  if (rep) {
    drCacheSave(rep, cid);
    try { localStorage.setItem(DR_RESP_PREFIX + (req.cid || req.title), JSON.stringify({ title: rep.title, markdown: rep.markdown, citations: rep.citations, sources: rep.sources })); } catch {}
  }
});
/* 构造单篇纯净 DR 报告对象 */
function drBuildReport(rawMd, title, srcUrl, from, sourcesObj = null, domTier = '') {
  const raw = drStripNoiseSections(rawMd);
  if (drIsPlaceholder(raw) || drLooksLikePlan(raw)) return null;
  if (raw.replace(/^#.*$/gm, '').replace(/\[\d+\]\([^)]+\)/g, '').replace(/\s+/g, '').length < 120) return null;
  const cleanTitle = drNorm(title).replace(/^\u200e/, '') || 'Gemini Deep Research 报告';
  const body = drStripLeadingTitle(raw, cleanTitle);
  const front = `---\ntitle: "${cleanTitle.replace(/"/g, '\\"')}"\nsource: "${srcUrl}"\nexported_at: "${new Date().toISOString()}"\n---\n\n`;
  const markdown = front + `# ${cleanTitle}\n\n${body}\n`;
  return {
    title: cleanTitle, markdown,
    citations: sourcesObj ? sourcesObj.cites : (markdown.match(/\[\d+\]\(https?:/g) || []).length,
    sources: sourcesObj ? sourcesObj.sources : new Set((markdown.match(/https?:\/\/[^\s)]+/g) || [])).size,
    from, ...(domTier ? { domTier } : {})
  };
}
/* 列出对话中所有有效 RPC DR 报告（供多报告对话精确选择） */
function drListFromConversation(conv) {
  if (!conv || !Array.isArray(conv._drDocs)) return [];
  const srcUrl = `https://gemini.google.com/app/${conv.id}`;
  const out = [], seen = new Set();
  for (const d of conv._drDocs) {
    if (!d || d.placeholder || drIsPlaceholder(d.content) || drLooksLikePlan(d.content) || String(d.content || '').trim().length < 120) continue;
    const resolved = gResolveDoc(d.content, d.sources);
    const rep = drBuildReport(resolved.markdown, d.title || conv.title || 'Gemini Deep Research 报告', srcUrl, 'RPC', resolved);
    if (!rep) continue;
    const k = rep.title + '|' + rep.markdown.length;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(rep);
  }
  return out;
}
/* 只产出纯净报告：精准定位 Deep Research 报告本身，绝不把对话后续普通输出误当报告导出 */
function drFromConversation(conv, domReport = null, targetIdx = -1) {
  if (!conv && !domReport) return null;
  const srcUrl = domReport ? location.href : `https://gemini.google.com/app/${conv.id}`;
  const convTitle = (conv && conv.title) || '';
  const docs = (conv && Array.isArray(conv._drDocs)) ? conv._drDocs : [];
  const rpcReports = conv ? drListFromConversation(conv) : [];
  const isPanelDom = !!(domReport && domReport.markdown && domReport.domTier !== 'generic');
  const isGenericDom = !!(domReport && domReport.markdown && domReport.domTier === 'generic');

  /* 1) 若用户在多报告下拉框明确指定了某篇 RPC 报告，严格按所选索引导出 */
  if (targetIdx >= 0 && rpcReports[targetIdx]) return rpcReports[targetIdx];

  /* 2) 若当前页面明确打开了专用 DR/Canvas 报告面板（Tier 1 DOM），优先导出正在阅读的这一篇报告 */
  if (isPanelDom) {
    const rep = drBuildReport(drStripFrontmatter(domReport.markdown), domReport.title || convTitle, srcUrl, 'DOM', null, domReport.domTier || 'panel');
    if (rep) return rep;
  }

  /* 3) 其次使用 RPC 返回的真实 DR 报告文档（优先级高于聊天流中的普通 .markdown-main-panel，防止误抓最新聊天输出） */
  if (rpcReports.length) {
    const normT = drNorm(convTitle).toLowerCase();
    const matched = (normT && !DR_GENERIC_TITLES.has(convTitle))
      ? rpcReports.find(r => { const rt = r.title.toLowerCase(); return rt === normT || rt.includes(normT) || normT.includes(rt); })
      : null;
    return matched || rpcReports.slice().sort((a, b) => b.markdown.length - a.markdown.length)[0];
  }

  /* 4) 关键保护：若对话已包含 DR 文档元数据（docs.length > 0）但全为占位链接，
        绝不回退抓取普通后续聊天回答（否则就会把最新普通输出误导出为报告） */
  if (docs.length > 0) return null;

  /* 5) 仅在完全无 DR 文档元数据的旧/纯文本对话中，才允许 Tier-2 DOM 或严格长报告形态兜底 */
  if (isGenericDom) {
    const rep = drBuildReport(drStripFrontmatter(domReport.markdown), domReport.title || convTitle, srcUrl, 'DOM', null, 'generic');
    if (rep) return rep;
  }
  const ans = conv ? (conv.messages || []).filter(m => m.role === 'assistant').map(m => m.text || '') : [];
  const candidates = ans.filter(t => t.length >= 1500 && !drIsPlaceholder(t) && !drLooksLikePlan(t) && (t.match(/^#{1,6}\s+/gm) || []).length >= 2);
  const fallback = candidates.sort((a, b) => b.length - a.length)[0] || '';
  if (fallback) return drBuildReport(fallback, convTitle, srcUrl, 'RPC');
  return null;
}
function drStripFrontmatter(md) { return String(md || '').replace(/^\uFEFF?---\n[\s\S]*?\n---\n+/, ''); }
function drDownloadMd(report) {
  dl(new Blob([report.markdown], { type: 'text/markdown;charset=utf-8' }), safeName(report.title) + '.md');
}
function drPrintReports(reports) {
  const w = window.open('', '_blank');
  if (!w) { setStatus('浏览器拦截了新窗口，请允许弹出窗口后重试 PDF 导出', 'err'); return false; }
  const articles = reports.map(r => {
    const html = mdToHtml(drStripFrontmatter(r.markdown));
    return `<article>${/^\s*<h1[\s>]/i.test(html) ? '' : `<h1>${esc(r.title)}</h1>`}${html}</article>`;
  }).join('<div class="cbe-break"></div>');
  const style = `@page{size:A4;margin:18mm 16mm}body{font:11pt/1.7 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:#111;background:#fff;max-width:none;margin:0;padding:0}
article h1{font-size:20pt;border-bottom:2px solid #1d4ed8;padding-bottom:8px;margin:0 0 18px}
h2{font-size:14pt;margin-top:22px;color:#1d4ed8}h3{font-size:12pt}p,li{orphans:3;widows:3}
pre{background:#f4f6f9;color:#111;border:1px solid #d5dce6;padding:10px;border-radius:6px;white-space:pre-wrap;word-break:break-word;font-size:9pt}
code{font-family:ui-monospace,Consolas,monospace;background:#f1f5f9;padding:1px 4px}pre code{background:none;padding:0}
table{border-collapse:collapse;width:100%;font-size:9.5pt}td,th{border:1px solid #cbd5e1;padding:5px 8px;vertical-align:top}
blockquote{border-left:3px solid #94a3b8;margin:0;padding:2px 12px;color:#475569}a{color:#1d4ed8;word-break:break-all}
img{max-width:100%}.cbe-break{break-after:page;page-break-after:always}
@media screen{body{max-width:860px;margin:30px auto;padding:0 24px}}`;
  const docHtml = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>${esc(reports[0].title)}${reports.length > 1 ? ' 等 ' + reports.length + ' 篇' : ''}</title><style>${style}</style></head><body>${articles}</body></html>`;
  w.document.open();
  try { w.document.write(safeHTML(docHtml)); }
  catch { w.document.write(docHtml); }
  w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch (e) { console.warn(TAG, '打印调用失败', e); } }, 350);
  return true;
}
async function drCollectSelected() {
  /* 文件导出模式下优先尊重用户在文件列表中勾选的深度研究条目 */
  if (state.mainMode === 'files' && state.fileItems.length > 0) {
    const drItems = state.fileItems.filter(it => it.kind === 'dr' && state.fileSelected.has(it.uid));
    if (drItems.length) {
      state.failures = []; state.drUnresolved = [];
      const reports = [];
      for (const it of drItems) {
        try {
          const bin = await resolveFileItemBytes(it);
          const rep = it.drReport || drBuildReport(new TextDecoder().decode(bin.bytes), it.drTitle || it.convTitle, it.convUrl, 'RPC');
          if (rep) reports.push(rep);
          else state.drUnresolved.push({ id: it.convId, title: it.drTitle || it.convTitle });
        } catch (e) {
          state.drUnresolved.push({ id: it.convId, title: it.drTitle || it.convTitle, reason: e.message });
        }
      }
      if (!reports.length) throw new Error('所选深度研究报告均未获取到正文：请先在页面中打开目标报告面板后重试');
      return reports;
    }
  }
  const sel = state.conversations.filter(c => state.selected.has(c.id));
  if (!sel.length) throw new Error('请先扫描并勾选要导出的对话');
  const flagged = sel.filter(c => c._dr || drIsReportConv(c));
  /* 若已识别出 DR 标记的对话就直接处理；否则逐个读取选中对话，自动识别其中的研究报告 */
  const list = flagged.length ? flagged : sel;
  const out = new Array(list.length); let cursor = 0;
  state.failures = []; state.drUnresolved = [];
  const curId = currentChatId();
  const curTitle = (state.metaCache.get(curId) || {}).title || '';
  const domReport = curId ? await drExtractDOM(curTitle).catch(() => null) : null;
  const worker = async () => {
    while (cursor < list.length) {
      const i = cursor++, meta = list[i];
      try {
        const { conv } = await platformConversation(meta, 'attachments/', 1, { attachments: false, genFiles: false, forceFresh: curId === meta.id });
        const domForThis = (curId === meta.id && domReport && domReport.domTier !== 'generic') ? domReport : null;
        let r = drFromConversation(conv, domForThis);
        if (!r) { await drResolvePlaceholder(conv); r = drFromConversation(conv, domForThis); }
        if (!r) {
          const cached = drCacheLookup(meta.id, meta.title) || await drRequestFromTabs(meta.id, meta.title, 3500);
          if (cached) r = drFromConversation(null, cached);
        }
        if (!r) { state.drUnresolved.push({ id: meta.id, title: meta.title }); continue; }
        if (r.from === 'DOM') drCacheSave(r, meta.id);
        out[i] = r;
        meta._dr = true;
      } catch (e) {
        if (flagged.length) state.failures.push({ id: meta.id, title: meta.title, reason: e.message });
        else console.warn(TAG, 'DR 提取跳过', meta.id, e);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, () => worker()));
  const reports = out.filter(Boolean);
  if (!reports.length) throw new Error('未获取到报告正文：Gemini 可能仅返回占位链接，请打开该报告页面后使用「检测当前报告 / 报告导出 MD」');
  return reports;
}

/* ---------- Shadow DOM 界面（v3.0 双栏宽阔工作区 · 浮层选项 · 零遮挡） ---------- */
const host = document.createElement('div');
host.id = 'cbe2-host';
host.dataset.platform = PLATFORM;
host.style.cssText = 'all:initial;position:fixed;z-index:2147483000;top:0;left:0;';
const root = host.attachShadow({ mode: 'closed' });
setHTML(root, `
<style>
:host{--fs:14px;all:initial;color-scheme:dark;font:var(--fs)/1.5 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:#f1f5f9}
*{box-sizing:border-box}
#fab{position:fixed;background:linear-gradient(155deg,#10b981,#059669);color:#fff;border:1px solid rgba(110,231,183,.55);border-radius:999px;padding:6px 16px;min-height:34px;font:inherit;font-weight:700;font-size:.88em;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;box-shadow:0 4px 16px rgba(0,0,0,.35),0 0 0 2px rgba(16,185,129,.22);transition:filter .14s}
#fab:hover{filter:brightness(1.1)}
/* 按平台避开原生顶栏元素：ChatGPT 避开居中项目面包屑放右上空区，Gemini 放顶栏居中 */
:host([data-platform="chatgpt"][data-dock="toolbar"]) #fab{right:68px;top:11px;left:auto;bottom:auto;transform:none}
:host([data-platform="gemini"][data-dock="toolbar"]) #fab{left:50%;top:11px;right:auto;bottom:auto;transform:translateX(-50%)}
:host([data-dock="toolbar"]) #panel{left:50%;top:56px;right:auto;bottom:auto;transform:translateX(-50%)}
:host([data-dock="toolbar"][data-dragged="1"]) #panel{transform:none}
#panel{position:fixed;width:min(820px,calc(100vw - 36px));max-width:calc(100vw - 20px);height:min(740px,calc(100vh - 84px));background:#131a26;border:1px solid #2b384d;border-radius:16px;box-shadow:0 28px 80px rgba(0,0,0,.68),0 0 0 1px rgba(255,255,255,.04) inset;display:flex;flex-direction:column;overflow:hidden}
#panel[hidden]{display:none}
#optPanel[hidden],#pause[hidden],#cancel[hidden],#redownload[hidden],#checkUpdate[hidden]{display:none !important}
/* 区域 1：统一顶栏（标题 + 主模式切换 + 快捷操作，单排 50px） */
header{position:relative;padding:9px 14px;background:#182131;border-bottom:1px solid #283548;display:flex;align-items:center;gap:10px;cursor:move;user-select:none;flex:0 0 auto}
header b{font-size:.98em;font-weight:700;letter-spacing:.2px;white-space:nowrap}
header .sp{flex:1;min-width:6px}
header button{cursor:pointer}
.plat{background:rgba(37,99,235,.22);border:1px solid rgba(96,165,250,.45);color:#dbeafe;border-radius:999px;padding:1px 8px;font-size:.73em;font-weight:700;white-space:nowrap}
.hint{color:#9fb0c9;font-size:.82em}
.icon{padding:4px 8px;min-width:28px;line-height:1.2}
#quickCur{white-space:nowrap;border-color:#33445e;background:rgba(255,255,255,.03)}
#quickCur:hover:not(:disabled){border-color:#60a5fa;background:rgba(59,130,246,.14);color:#e0edff}
/* 分段控件：顶部主模式（蓝）与范围模式（蓝灰） */
.tabs{display:inline-flex;align-items:center;gap:2px;padding:3px;background:#0d121b;border:1px solid #263347;border-radius:9px;flex:0 0 auto}
.tabs button{border:0;background:transparent;color:#b6c5dc;padding:4px 11px;border-radius:6px;font-size:.84em;font-weight:550;white-space:nowrap}
.tabs button:hover:not(:disabled){background:rgba(148,163,184,.1);color:#f1f5f9}
#mainMode{display:inline-flex;align-items:center}
#mainMode .tabs button.on{background:#2563eb;color:#fff;box-shadow:0 2px 8px rgba(37,99,235,.38)}
#scopeTabs button.on{background:#23324a;color:#dbeafe;box-shadow:0 0 0 1px rgba(96,165,250,.42) inset}
/* 按钮与输入统一规范 */
button{font:inherit;font-size:.88em;cursor:pointer;border:1px solid #38475e;background:#202b3d;color:#f1f5f9;border-radius:8px;padding:6px 12px;transition:background .12s,border-color .12s,color .12s}
button:hover:not(:disabled){border-color:#60a5fa;background:#29374e;color:#e0edff}
button:disabled{opacity:.52;cursor:not-allowed}
button.primary{background:#2563eb;border-color:#2563eb;color:#fff;font-weight:650}
button.primary:hover:not(:disabled){background:#1d4ed8;border-color:#1d4ed8;color:#fff}
button.sm{padding:4px 10px;font-size:.82em;min-height:28px;border-radius:7px}
button.ghost{background:transparent;border-color:transparent}
button.ghost:hover:not(:disabled){background:rgba(148,163,184,.12);border-color:#38475e}
button.linkbtn{background:transparent;border:0;padding:2px 6px;min-height:24px;font-size:.8em;color:#93c5fd;border-radius:5px;white-space:nowrap}
button.linkbtn:hover:not(:disabled){background:rgba(59,130,246,.14);color:#dbeafe}
button.cta{background:linear-gradient(155deg,#10b981,#059669);border-color:rgba(110,231,183,.55);color:#fff;font-weight:700;padding:7px 18px;white-space:nowrap;box-shadow:0 4px 14px rgba(5,150,105,.3)}
button.cta:hover:not(:disabled){background:linear-gradient(155deg,#14ca8e,#07a976);color:#fff}
#scan{border-color:#3b82f6;background:rgba(59,130,246,.16);color:#dbeafe;font-weight:650;white-space:nowrap;padding:5px 12px;font-size:.84em}
#scan:hover:not(:disabled){background:rgba(59,130,246,.28);border-color:#60a5fa;color:#fff}
input,select{font:inherit;font-size:.86em;background:#0d121b;color:#f1f5f9;border:1px solid #303f55;border-radius:8px;padding:5px 10px;outline:none;transition:border-color .12s}
input:focus,select:focus{border-color:#60a5fa}
input[type=checkbox]{width:15px;height:15px;accent-color:#3b82f6;cursor:pointer;margin:0;flex:0 0 auto}
label{display:inline-flex;align-items:center;gap:6px;cursor:pointer;user-select:none;font-size:.85em}
/* 区域 2：单排操作栏（范围 + 搜索 + 仅未导出 + 扫描，绝不折行成孤立按钮） */
#cfg{padding:8px 14px;border-bottom:1px solid #283548;background:#151d2b;flex:0 0 auto}
#cfgTop{display:flex;align-items:center;gap:8px;flex-wrap:nowrap}
#searchWrap{position:relative;display:flex;align-items:center;flex:1;min-width:140px}
#searchWrap input{width:100%;padding:5px 26px 5px 10px;min-height:30px}
#searchClear{position:absolute;right:3px;padding:2px 6px;min-height:22px;border:0;background:transparent;color:#b8c7dc}
#searchClear[hidden]{display:none}
#onlyUndone{white-space:nowrap}
#gemScope{width:156px;flex:0 0 auto;min-height:30px;padding:4px 8px}
/* 区域 3：双栏宽阔主工作区（flex:1，保证对话列表始终 450px+ 高度，永不被挤压） */
#workspace{flex:1;min-height:0;display:flex;overflow:hidden;background:#101621}
#projBox{display:none;width:232px;flex:0 0 232px;border-right:1px solid #283548;background:#121926;flex-direction:column;min-height:0}
#projBox.show{display:flex}
.pickerHead{padding:8px 11px;border-bottom:1px solid #222e40;display:flex;align-items:center;gap:4px;font-size:.83em;flex:0 0 auto}
.pickerHead b{font-weight:650;color:#dbeafe}
#projList{flex:1;min-height:0;overflow:auto;padding:6px 8px;display:flex;flex-direction:column;gap:3px}
#projList label{padding:6px 8px;border-radius:7px;background:transparent;cursor:pointer;transition:background .1s;width:100%;overflow:hidden}
#projList label:hover{background:#1c2638}
#projList .pname{font-weight:550;font-size:.85em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}
#projList .pcount{color:#94a3b8;font-size:.76em;flex:0 0 auto;margin-left:4px}
#mainPane{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;overflow:hidden}
#convBox{display:none;padding:8px 14px;border-bottom:1px solid #283548;background:#141c2a;flex:0 0 auto}
#convBox.show{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
#convUrl{flex:1;min-width:200px}
#drBox{flex:0 0 auto;margin:10px 12px 4px;display:flex;flex-direction:column;gap:6px;background:#0e201b;border:1px solid #255a49;border-radius:10px;padding:9px 12px}
#drBox .drt{color:#6ee7b7;font-weight:700;font-size:.86em}
#drSelect{width:100%;padding:4px 8px;font-size:.82em}
#drSelect[hidden]{display:none}
#drStatus{font-size:.8em;color:#b8c7dc;line-height:1.4}
#drBtns{display:flex;gap:6px;flex-wrap:wrap}
#fileFilterBar{padding:6px 14px;border-bottom:1px solid #222e40;background:#121926;display:flex;align-items:center;gap:6px;flex-wrap:wrap;flex:0 0 auto}
#fileFilterBar[hidden]{display:none !important}
#fileFilterBar .fpill{padding:2px 9px;min-height:24px;font-size:.78em;border-radius:999px;border:1px solid #2d3c54;background:#182234;color:#cbd5e1}
#fileFilterBar .fpill.on{background:#2563eb;border-color:#3b82f6;color:#fff;font-weight:650}
#listMeta{padding:6px 14px;border-bottom:1px solid #222e40;background:#131a26;display:flex;align-items:center;gap:6px;flex:0 0 auto}
#stat{font-size:.8em;color:#9fb0c9;white-space:nowrap}
#sortBy{flex:0 0 auto;padding:3px 7px;font-size:.8em;min-height:24px;border-radius:6px}
#list{flex:1;min-height:0;overflow:auto;padding:8px 10px;background:#101621}
.item{display:flex;gap:10px;align-items:center;padding:8px 11px;border-radius:8px;cursor:pointer;border:1px solid transparent;margin-bottom:2px;transition:background .1s,border-color .1s}
.item:hover{background:#192233}.item.sel{background:rgba(37,99,235,.13);border-color:rgba(96,165,250,.3)}
.item .meta{min-width:0;flex:1}.item .t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;font-size:.9em;line-height:1.35}
.item .i{color:#94a3b8;font-size:.77em;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.item .srcConv{color:#93c5fd;font-weight:500}
.item .fbtns{display:inline-flex;align-items:center;gap:4px;flex:0 0 auto}
.item .fbtns button{min-height:24px;padding:2px 8px;font-size:.75em;border-color:#38475e}
.tag{display:inline-block;background:#222f44;color:#bfdbfe;border-radius:4px;padding:0 6px;margin-left:6px;font-size:.92em}
#panel .tag.f-dr{background:#123d2e;color:#6ee7b7}
#panel .tag.f-image{background:#1e3a5f;color:#93c5fd}
#panel .tag.f-file,#panel .tag.f-sandbox{background:#272e52;color:#c7d2fe}
#panel .tag.f-canvas{background:#3b2654;color:#e9d5ff}
#panel .tag.f-video,#panel .tag.f-audio{background:#3b2d18;color:#fde68a}
#panel .tag.f-attachment{background:#263244;color:#cbd5e1}
#panel .tag.f-warn{background:#4a2b17;color:#fdba74}
/* 区域 4：紧凑底栏 + 向上弹出的唯一浮层选项抽屉（永不挤压列表） */
#foot{position:relative;padding:9px 14px;border-top:1px solid #283548;background:#182131;display:flex;flex-direction:column;gap:7px;flex:0 0 auto}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.row .lbl{color:#9fb0c9;font-size:.82em;min-width:34px;font-weight:500}
#actionRow{flex-wrap:nowrap;gap:8px}
#summary{flex:1;min-width:0;font-size:.82em;color:#b8c7dc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#summary b{color:#f8fafc}
#optBtn{border-color:#334155;background:#1e293b;color:#cbd5e1;white-space:nowrap;flex:0 0 auto}
#optBtn[aria-expanded="true"]{border-color:#60a5fa;background:rgba(59,130,246,.16);color:#dbeafe}
.fold{position:absolute;left:14px;right:14px;bottom:calc(100% + 8px);z-index:20;background:#162030;border:1px solid #3b4f6e;border-radius:12px;padding:12px 14px;box-shadow:0 -14px 40px rgba(0,0,0,.62);display:flex;flex-direction:column;gap:9px}
#optPanel .optHead{display:flex;align-items:center;justify-content:space-between;padding-bottom:6px;border-bottom:1px solid #28364c;font-size:.84em;font-weight:650;color:#dbeafe}
#fmtRow[hidden],#fileOnlyRow[hidden]{display:none}
#filterRow{padding-top:6px;border-top:1px solid #28364c;gap:8px}
#filterRow input[type=date]{width:130px;padding:4px 8px;font-size:.82em;border-radius:7px}
.datewrap{display:inline-flex;align-items:center;gap:6px}
#confirmBar{display:none;align-items:center;gap:10px;flex-wrap:wrap;background:#292014;border:1px solid #8a6a2f;border-radius:9px;padding:7px 11px;font-size:.84em}
#confirmBar.show{display:flex}
#progRow{display:none;align-items:center;gap:10px;font-size:.81em;color:#cbd5e1}
#progRow.show{display:flex}
#bar{flex:1;min-width:120px;height:5px;background:#263245;border-radius:99px;overflow:hidden;display:none}
#bar>i{display:block;height:100%;width:0;background:linear-gradient(90deg,#3b82f6,#10b981);transition:width .2s}
#failBox{display:none;max-height:110px;overflow:auto;background:#2a181c;border:1px solid #8f4b50;border-radius:9px;padding:7px 11px}
#failBox.show{display:block}
#failBox .fh{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px;font-size:.84em}
#failList{font-size:.8em;color:#fecaca;line-height:1.5}
#failList div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#footMeta{display:flex;align-items:center;gap:10px;flex-wrap:nowrap}
#status{flex:1;min-width:0;font-size:.8em;color:#9fb0c9;min-height:18px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#status.err{color:#fca5a5}#status.ok{color:#6ee7b7}#status.warn{color:#fde68a}
#footBadge{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;margin-left:auto;color:#9fb0c9;font-size:.75em;white-space:nowrap}
#footBadge .fv{font-weight:700;color:#6ee7b7}
#footBadge button{border:1px solid #334155;background:transparent;color:#bfdbfe;padding:2px 8px;font-size:1em;min-height:22px;border-radius:6px;white-space:nowrap}
#footBadge button:hover:not(:disabled){border-color:#60a5fa;background:rgba(59,130,246,.16);color:#fff}
#footBadge button:disabled{opacity:.55;cursor:wait}
#moreList{display:block;width:100%;margin-top:8px}
#moreList[hidden]{display:none}
::-webkit-scrollbar{width:7px;height:7px}::-webkit-scrollbar-thumb{background:#374760;border-radius:99px}::-webkit-scrollbar-thumb:hover{background:#4c607f}
/* 强制深色高对比浅色文字，杜绝深底黑字 */
#panel,#panel *{color-scheme:dark}
:where(#panel,#fab) :where(div,span,b,strong,label,header,button,input,select,option){color:#f1f5f9}
#panel .hint,#panel .row .lbl,#panel .item .i,#panel #stat,#panel #status{color:#b6c5dc}
#panel button.linkbtn{color:#93c5fd}
#panel .tag{color:#dbeafe}
#panel button.primary,#panel button.cta,#panel #fab{color:#fff}
#panel #status.err{color:#fca5a5}#panel #status.ok{color:#6ee7b7}#panel #status.warn{color:#fde68a}
option,optgroup{background:#0d121b;color:#f1f5f9}
input::placeholder{color:#8da1be;opacity:1}
input[type=date]::-webkit-datetime-edit{color:#f1f5f9}
input[type=date]::-webkit-calendar-picker-indicator{opacity:.85;cursor:pointer}
:where(#panel,#fab) :where(button,input,select,label,.item):focus-visible{outline:2px solid #93c5fd;outline-offset:2px;box-shadow:0 0 0 4px rgba(147,197,253,.18)}
/* 平台与模式显隐隔离 */
:host([data-platform="gemini"]) #chatgptOnly,
:host([data-platform="gemini"]) #projBox,
:host([data-platform="gemini"]) #archivedLabel,
:host([data-platform="gemini"]) #attLabel,
:host([data-platform="chatgpt"]) #geminiOnly,
:host([data-platform="chatgpt"]) #drBox,
:host([data-platform="chatgpt"]) #drOnlyLabel,
:host([data-main-mode="conversation"]) #drBox,
:host([data-main-mode="conversation"]) #drOnlyLabel{display:none !important}
#drOnlyLabel[hidden],#drBox[hidden]{display:none !important}
/* 增量标记与行内预览 */
#panel .tag.done{background:#123d2e;color:#6ee7b7}
#panel .tag.undone{background:#453418;color:#fde68a}
.item .pv{flex:0 0 auto;min-height:24px;padding:2px 9px;font-size:.76em;opacity:0;transition:opacity .12s;border-color:#38475e}
.item:hover .pv,.item:focus-within .pv{opacity:1}
button.onFilter{background:#2563eb;border-color:#2563eb;color:#fff}
button.onFilter:hover:not(:disabled){background:#1d4ed8;border-color:#1d4ed8;color:#fff}
/* 窄屏自适应：自动切换上下堆叠避免横向溢出 */
@media (max-width:680px){
  header{flex-wrap:wrap}
  #cfgTop{flex-wrap:wrap}
  #workspace{flex-direction:column}
  #projBox{width:100%;flex:0 0 auto;max-height:150px;border-right:0;border-bottom:1px solid #283548}
}
/* 通知与预览弹层 */
#toast{position:fixed;z-index:2147483200;left:50%;top:58px;transform:translateX(-50%);background:#1d4ed8;color:#fff;border:1px solid #93c5fd;border-radius:10px;padding:9px 16px;font-size:.85em;font-weight:600;box-shadow:0 10px 34px rgba(0,0,0,.5);max-width:min(560px,calc(100vw - 40px));pointer-events:none;opacity:0;transition:opacity .25s,top .25s}
#toast.show{opacity:1;top:62px}
#preview{position:fixed;inset:0;z-index:2147483100;background:rgba(7,11,18,.74);display:flex;align-items:center;justify-content:center;padding:24px}
#preview[hidden]{display:none}
#prevCard{width:min(860px,100%);max-height:calc(100vh - 48px);background:#131a26;border:1px solid #2b384d;border-radius:14px;box-shadow:0 24px 72px rgba(0,0,0,.68);display:flex;flex-direction:column;overflow:hidden;color:#f1f5f9}
#prevHead{display:flex;align-items:center;gap:10px;padding:12px 16px;background:#182131;border-bottom:1px solid #283548;color:#f1f5f9}
#prevHead b{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#prevBody{flex:1;overflow:auto;margin:0;padding:18px 22px;white-space:pre-wrap;word-break:break-word;font:13.5px/1.7 ui-monospace,Consolas,"Microsoft YaHei",monospace;color:#e2e8f0;background:#0d121b}
</style>
<button id="fab" title="大模型网页端对话导出（Alt+Shift+E）" aria-label="打开大模型网页端对话导出面板"><span aria-hidden="true">⇩</span><span>导出</span></button>
<div id="panel" hidden role="dialog" aria-modal="false" aria-labelledby="panelTitle">
  <header id="panelHead">
    <b id="panelTitle">大模型网页端对话导出</b><span class="plat" id="platBadge"></span>
    <span class="sp"></span>
    <div id="mainMode" role="tablist" aria-label="导出主模式">
      <div class="tabs">
        <button data-main="conversation" class="on" role="tab" aria-selected="true">💬 导出对话</button>
        <button data-main="files" role="tab" aria-selected="false">📁 模型文件</button>
      </div>
    </div>
    <button class="sm ghost" id="quickCur" title="无需扫描，直接导出当前打开的对话">⚡ 当前对话</button>
    <button class="sm ghost icon" id="close" title="关闭面板（Esc）" aria-label="关闭面板">✕</button>
  </header>
  <div id="cfg">
    <div id="cfgTop">
      <div id="chatgptOnly" style="display:contents">
        <div class="tabs" id="scopeTabs" role="tablist" aria-label="导出范围模式">
          <button data-mode="project" class="on" role="tab" aria-selected="true">按项目</button>
          <button data-mode="conversation" role="tab" aria-selected="false">按对话</button>
          <button data-mode="all" role="tab" aria-selected="false">全部</button>
        </div>
      </div>
      <div id="geminiOnly" style="display:contents">
        <select id="gemScope" aria-label="Gemini 导出范围"><option value="all">全部对话</option><option value="current">仅当前对话</option></select>
      </div>
      <div id="searchWrap"><input type="text" id="search" placeholder="筛选标题或项目…（/ 聚焦）" aria-label="按标题或项目筛选对话"><button class="sm ghost" id="searchClear" hidden title="清空筛选" aria-label="清空筛选">✕</button></div>
      <button class="sm ghost" id="onlyUndone" title="仅显示尚未导出过的对话（增量导出）">仅未导出</button>
      <button id="scan">扫描会话</button>
    </div>
  </div>
  <div id="workspace">
    <aside id="projBox" class="show" aria-label="项目筛选栏">
      <div class="pickerHead"><b>项目</b><span style="flex:1"></span><button class="linkbtn" id="projAll">全选</button><button class="linkbtn" id="projNone">清空</button><button class="linkbtn" id="refreshProj" title="刷新项目列表">↻</button></div>
      <div id="projList"></div>
    </aside>
    <section id="mainPane">
      <div id="convBox">
        <input type="text" id="convUrl" placeholder="粘贴 https://chatgpt.com/c/对话ID 或 ID" aria-label="指定单条对话链接">
        <button class="sm" id="addConv">添加</button>
        <button class="sm ghost" id="addCurrent">添加当前对话</button>
        <span class="hint" id="convHint" hidden>粘贴 chatgpt.com/c/… 链接或对话 ID</span>
      </div>
      <div id="drBox" hidden>
        <div class="row"><span class="drt">Deep Research 报告（文件导出）</span><span style="flex:1"></span><label id="drOnlyLabel" hidden><input type="checkbox" id="drOnly"> 仅深度研究报告</label><button class="sm ghost" id="drDetect">检测当前报告</button></div>
        <select id="drSelect" hidden aria-label="选择要导出的 Deep Research 报告"></select>
        <div id="drStatus">未检测到当前页报告；请打开目标 Gemini 深度研究报告面板后点击「检测当前报告」，或扫描后批量导出。</div>
        <div id="drBtns">
          <button class="sm" id="drMd">导出 MD</button>
          <button class="sm" id="drPdf">导出 PDF</button>
          <button class="sm ghost" id="drBatchMd" title="批量导出所有检测到的报告为 MD（ZIP）">批量 MD</button>
          <button class="sm ghost" id="drBatchPdf" title="批量导出所有检测到的报告为 PDF（合并打印）">批量 PDF</button>
        </div>
      </div>
      <div id="fileFilterBar" hidden></div>
      <div id="listMeta">
        <span id="stat">尚未扫描</span>
        <span style="flex:1"></span>
        <select id="sortBy" aria-label="对话排序">
          <option value="updated_desc">最新更新</option><option value="updated_asc">最早更新</option><option value="title_asc">标题 A-Z</option>
        </select>
        <button class="linkbtn" id="selAll">全选</button>
        <button class="linkbtn" id="selNone">清空</button>
      </div>
      <div id="list"></div>
    </section>
  </div>
  <div id="foot">
    <div id="optPanel" class="fold" hidden>
      <div class="optHead"><span>导出选项与高级筛选</span><button class="linkbtn" id="optClose" type="button">收起 ✕</button></div>
      <div class="row" id="fmtRow">
        <span class="lbl">格式</span>
        <label><input type="checkbox" class="fmt" value="md" checked> Markdown</label>
        <label><input type="checkbox" class="fmt" value="html"> HTML</label>
        <label><input type="checkbox" class="fmt" value="json"> JSON</label>
        <label><input type="checkbox" class="fmt" value="txt"> TXT</label>
        <span style="width:6px"></span>
        <label><input type="checkbox" id="frontmatter" checked> YAML 头</label>
        <label id="attLabel"><input type="checkbox" id="attachments" checked> 附件</label>
        <label id="genLabel" title="导出模型生成的图片、PPT/PDF/文档、音视频等输出文件"><input type="checkbox" id="genFiles" checked> 模型输出文件</label>
      </div>
      <div class="row" id="fileOnlyRow" hidden>
        <span class="lbl">内容</span>
        <label><input type="checkbox" id="fileModeGen" checked> 模型生成文件（图片 / PPT / PDF / 音视频 / 纯净 DR 报告）</label>
        <label><input type="checkbox" id="fileModeAtt"> 同时包含上传附件</label>
      </div>
      <div class="row" id="packRow">
        <span class="lbl">打包</span>
        <select id="pack" style="flex:1;min-width:170px"><option value="files">每对话独立文件（ZIP）</option><option value="merged">按格式合并单文件（ZIP）</option></select>
        <span class="lbl" style="min-width:34px">并发</span>
        <select id="concurrency" style="flex:0 0 92px" title="并行请求数，触发 429 时自动降速">
          <option value="1">1 保守</option><option value="2">2</option><option value="4" selected>4 推荐</option><option value="6">6</option><option value="8">8 激进</option>
        </select>
      </div>
      <div class="row" id="filterRow">
        <span class="lbl">日期</span>
        <div class="datewrap"><input type="date" id="from" aria-label="起始日期"><span class="hint">—</span><input type="date" id="to" aria-label="截止日期"></div>
        <label id="archivedLabel"><input type="checkbox" id="archived"> 含归档</label>
      </div>
    </div>
    <div class="row" id="actionRow">
      <button class="sm" id="optBtn" aria-expanded="false" title="展开或收起格式、打包与日期筛选">导出选项 ▾</button>
      <div id="summary">将导出 <b>0</b> 条 · MD · 4 并发</div>
      <button class="sm" id="redownload" hidden title="浏览器拦截自动下载时，点此立即保存刚才生成的 ZIP">⬇ 保存 ZIP</button>
      <button class="sm" id="pause" hidden disabled>暂停</button>
      <button class="sm" id="cancel" hidden disabled>取消</button>
      <button class="cta" id="start">开始导出</button>
    </div>
    <div id="confirmBar" role="alert"><span id="confirmText"></span><span style="flex:1"></span><button class="sm ghost" id="confirmNo">返回调整</button><button class="sm primary" id="confirmYes">确认导出</button></div>
    <div id="progRow"><span id="progText"></span><div id="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div></div>
    <div id="failBox"><div class="fh"><b>部分对话导出失败</b><span id="failSummary"></span><span style="flex:1"></span><button class="sm" id="retryFail">仅重试失败项</button><button class="sm ghost" id="failClose">收起</button></div><div id="failList"></div></div>
    <div class="row" id="footMeta"><div id="status" role="status" aria-live="polite" aria-atomic="true">已识别当前站点，点击「扫描」加载对话列表。</div><span id="footBadge" title="大模型网页端对话导出 v${CBE_VERSION}"><span class="fv">v${CBE_VERSION}</span><button id="checkUpdate" title="从更新地址检查是否有新版本" aria-label="检查脚本更新">检查更新</button></span></div>
  </div>
</div>
<div id="preview" hidden role="dialog" aria-modal="true" aria-labelledby="prevTitle">
  <div id="prevCard">
    <div id="prevHead"><b id="prevTitle">内容预览</b><button class="sm" id="prevCopy">复制 Markdown</button><button class="sm" id="prevDl">下载 MD</button><button class="sm ghost" id="prevClose" aria-label="关闭预览">✕</button></div>
    <pre id="prevBody"></pre>
  </div>
</div>
<div id="toast" role="status" aria-live="polite"></div>`);
/* 挂载加固：document-start 时 body 尚未创建，且站点首屏渲染可能替换容器 */
function ensureMounted() {
  const parent = document.body || document.documentElement;
  if (parent && host.parentNode !== parent) parent.appendChild(host);
  return host.isConnected;
}
ensureMounted();
document.addEventListener('DOMContentLoaded', ensureMounted, { once: true });
window.addEventListener('load', ensureMounted, { once: true });
setInterval(() => {
  if (!host.isConnected) ensureMounted();
  const cid = currentChatId();
  if (cid !== state.lastChatId) {
    state.lastChatId = cid;
    state.drReport = null;
    state.drReports = [];
    state.drSelectedByUser = false;
    if ($('drSelect')) $('drSelect').hidden = true;
    if (PLATFORM === 'gemini' && state.mainMode === 'files' && !$('panel').hidden) drDetect(true).then(updateSummary);
  }
}, 1500);
window.__CBE2_MOUNTED__ = () => host.isConnected;
const $ = id => root.getElementById(id);
const setStatus = (msg, cls = '') => { const e = $('status'); e.textContent = msg; e.className = cls; };
let toastTimer = null;
function toast(msg, ms = 3600) {
  const el = $('toast'); if (!el) return;
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}
function showHintOnce() { /* 精简界面：不再弹出首次引导横幅 */ }
const setProgress = (p, text = '') => {
  const on = p >= 0;
  $('progRow').classList.toggle('show', on);
  $('bar').style.display = on ? 'block' : 'none';
  const v = Math.max(0, Math.min(100, p));
  $('bar').firstElementChild.style.width = v + '%';
  $('bar').setAttribute('aria-valuenow', String(Math.round(v)));
  $('progText').textContent = text || (on ? `已完成 ${Math.round(v)}%` : '');
};

/* ---------- 界面逻辑 ---------- */
const allProjectIds = () => ['__root__', ...state.projects.map(p => p.id)];
function chosenProjects() {
  const all = allProjectIds();
  return state.selectedProjects === null ? new Set(all) : new Set([...state.selectedProjects].filter(id => all.includes(id)));
}
function projectIdOf(c) {
  if (c._projectId) return c._projectId;
  if (!c._projectName) return '__root__';
  const p = state.projects.find(x => x.name === c._projectName);
  return p ? p.id : '__other__';
}
function inChosen(c, chosen) {
  return chosen.has(projectIdOf(c)) || (!c._projectName && chosen.has('__root__'));
}
// 项目勾选即导出范围：从累积缓存重建列表与选中集合，避免残留旧选中项
function syncScopeFromCache(mode = state.scopeMode) {
  const chosen = chosenProjects();
  let list = [...state.metaCache.values()];
  if (PLATFORM === 'gemini') {
    if (state.mainMode === 'files' && $('drOnly') && $('drOnly').checked) list = list.filter(c => c._dr || drIsReportConv(c));
  } else if (mode === 'project') list = list.filter(c => inChosen(c, chosen));
  for (const c of state.conversations) if (state.pinned.has(c.id) && !list.some(x => x.id === c.id)) list.unshift(c);
  state.conversations = list;
  state.selected = (mode === 'conversation' && PLATFORM === 'chatgpt')
    ? new Set([...state.pinned].filter(id => list.some(c => c.id === id)))
    : new Set(list.map(c => c.id));
  if (state.mainMode === 'files' && state.fileCatalogByConv.size) rebuildFileItems({ preserveSelection: true });
  renderProjectOptions();
  renderList();
}
function scheduleAutoScan() {
  clearTimeout(state.autoScanTimer);
  if (state.running) return;
  state.autoScanTimer = setTimeout(() => { if (state.scopeMode === 'project') doScan(true); }, 350);
}
function renderProjectOptions() {
  if (PLATFORM === 'gemini') return;
  const chosen = chosenProjects();
  const counts = new Map();
  for (const c of state.conversations) {
    const k = c._projectName || '__root__';
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const rootN = counts.get('__root__') || 0;
  const rows = [`<label><input type="checkbox" class="pchk" value="__root__" ${chosen.has('__root__') ? 'checked' : ''}><span class="pname">根目录对话（无项目）</span>${rootN ? `<span class="pcount">${rootN} 条</span>` : ''}</label>`];
  for (const p of state.projects) {
    const n = counts.get(p.name) || 0;
    rows.push(`<label><input type="checkbox" class="pchk" value="${esc(p.id)}" ${chosen.has(p.id) ? 'checked' : ''}><span class="pname">${esc(p.name)}</span>${n ? `<span class="pcount">${n} 条</span>` : ''}</label>`);
  }
  setHTML($('projList'), rows.join('') || '<div class="hint">暂无项目，可点「刷新项目」重试</div>');
}
function updateScopeUI() {
  $('platBadge').textContent = PLATFORM_LABEL;
  $('fab').title = '大模型网页端对话导出（' + PLATFORM_LABEL + ' · Alt+Shift+E）';
  $('convHint').textContent = PLATFORM === 'gemini' ? '粘贴 gemini.google.com/app/… 链接或对话 ID' : '粘贴 chatgpt.com/c/… 链接或对话 ID';
  $('convUrl').placeholder = PLATFORM === 'gemini' ? 'https://gemini.google.com/app/对话ID' : 'https://chatgpt.com/c/对话ID';
  const showDr = PLATFORM === 'gemini' && state.mainMode === 'files';
  $('drOnlyLabel').hidden = !showDr;
  if ($('drBox')) $('drBox').hidden = !showDr;
  if ($('fileFilterBar')) $('fileFilterBar').hidden = state.mainMode !== 'files';
  if ($('search')) $('search').placeholder = state.mainMode === 'files' ? '筛选文件名、类型或来源对话…（/ 聚焦）' : '筛选标题或项目…（/ 聚焦）';
  if (PLATFORM === 'gemini') {
    $('scan').textContent = state.mainMode === 'files' ? '扫描文件' : '扫描';
    setStatus(showDr
      ? '文件导出模式：点击「扫描文件」列出所有模型文件与 Deep Research 报告及其来源对话，或在上方直接导出当前报告。'
      : '已识别 Gemini：点击「扫描」加载对话；如需导出 Deep Research 报告或模型文件，请切至顶部「模型文件」。', 'info');
    return;
  }
  const mode = state.scopeMode;
  $('scopeTabs').querySelectorAll('[role="tab"]').forEach(b => {
    const on = b.dataset.mode === mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });
  $('projBox').classList.toggle('show', mode === 'project');
  $('convBox').classList.toggle('show', mode === 'conversation');
  $('scan').textContent = state.mainMode === 'files' ? '扫描文件' : '扫描';
  setStatus(state.mainMode === 'files'
    ? '文件导出模式：勾选项目后点「扫描文件」，即可列出全部模型文件、画布文档、深度研究报告及来源对话。'
    : '已识别 ChatGPT：在左侧勾选项目后点「扫描」，或在右侧勾选对话开始导出。', 'info');
}
function updateSummary() {
  const n = (PLATFORM === 'chatgpt' && state.scopeMode === 'project')
    ? state.conversations.filter(c => state.selected.has(c.id) && inChosen(c, chosenProjects())).length
    : state.selected.size;
  const isFiles = state.mainMode === 'files';
  const fmts = [...root.querySelectorAll('.fmt:checked')].map(e => e.value.toUpperCase()).join('/') || '未选格式';
  const conc = $('concurrency').value || '4';
  if (isFiles) {
    if (state.fileItems.length || state.fileCatalogByConv.size) {
      const selItems = state.fileItems.filter(it => state.fileSelected.has(it.uid));
      const convCnt = new Set(selItems.map(it => it.convId)).size;
      setHTML($('summary'), `已选 <b>${selItems.length}</b> 个文件（来自 <b>${convCnt}</b> 条对话）· ${conc}并发`);
      return selItems.length;
    }
    const what = [$('fileModeGen').checked ? '生成文件' : '', $('fileModeAtt').checked ? '附件' : ''].filter(Boolean).join('+') || '未选内容';
    const drTag = (PLATFORM === 'gemini' && $('drOnly').checked) ? ' · 仅DR' : '';
    setHTML($('summary'), `已选 <b>${n}</b> 条对话 · ${esc(what)}${drTag} · ${conc}并发`);
  } else {
    const extras = [
      $('attachments').checked ? '附件' : '',
      $('genFiles').checked ? '文件' : ''
    ].filter(Boolean).join('+');
    setHTML($('summary'), `已选 <b>${n}</b> 条 · ${esc(fmts)} · ${conc}并发${extras ? ' · ' + esc(extras) : ''}`);
  }
  return n;
}
/* ---------- 文件清单引擎（文件导出模式：列出每个可导出文件 + 类型 + 来源对话） ---------- */
const FILE_KIND_META = {
  dr: { label: '深度研究', group: 'dr', icon: '📑' },
  image: { label: '生成图片', group: 'gen', icon: '🖼' },
  file: { label: '模型文件', group: 'gen', icon: '📄' },
  sandbox: { label: '沙箱文件', group: 'gen', icon: '📦' },
  canvas: { label: '画布文档', group: 'gen', icon: '📝' },
  video: { label: '生成视频', group: 'gen', icon: '🎬' },
  audio: { label: '生成音频', group: 'gen', icon: '🎵' },
  attachment: { label: '上传附件', group: 'att', icon: '📎' }
};
function inferDisplayFileName(rawName, mime, kind, idx) {
  const base = String(rawName || '').trim();
  if (base && /\.[a-z0-9]{1,8}$/i.test(base)) return safeName(base);
  const ext = extFromMime(mime) || (kind === 'dr' ? 'md' : kind === 'canvas' ? 'md' : kind === 'image' ? 'png' : kind === 'video' ? 'mp4' : kind === 'audio' ? 'mp3' : 'bin');
  const stem = base ? safeName(base) : (kind === 'dr' ? `deep_research_${idx + 1}` : kind === 'image' ? `generated_image_${idx + 1}` : kind === 'video' ? `video_${idx + 1}` : kind === 'audio' ? `audio_${idx + 1}` : `file_${idx + 1}`);
  return `${stem}.${ext}`;
}
function extractConvFileEntries(meta, detail) {
  const convId = meta.id;
  const convTitle = (meta.title || detail?.title || '未命名对话').trim();
  const projectName = PLATFORM === 'gemini' ? 'Gemini' : (meta._projectName || '根目录');
  const convUrl = PLATFORM === 'gemini' ? `https://gemini.google.com/app/${convId}` : `https://chatgpt.com/c/${convId}`;
  const updateTime = meta.update_time || detail?.update_time || meta.create_time || detail?.create_time || 0;
  const entries = [];
  const baseFields = { convId, convTitle, convUrl, projectName, updateTime };

  if (PLATFORM === 'gemini') {
    const seen = new Set();
    let idx = 0;
    (detail.blocks || []).forEach((b, bi) => {
      for (const f of (b.media || [])) {
        const k = 'u:' + String(f.url || '').replace(/=s\d+-rj$/, '');
        if (!f.url || seen.has(k)) continue;
        seen.add(k);
        const kind = f.kind === 'video' ? 'video' : f.kind === 'audio' ? 'audio' : 'image';
        const km = FILE_KIND_META[kind];
        const name = inferDisplayFileName(f.name || f.alt || '', f.mime || '', kind, idx++);
        entries.push({
          ...baseFields, uid: `${convId}|${kind}|${idx}`, kind, kindLabel: km.label, group: km.group,
          name, mime: f.mime || '', url: f.url, keys: [f.url, k]
        });
      }
      (b.drDocs || []).forEach((d, di) => {
        if (!d) return;
        const title = drNorm(d.title || convTitle || 'Gemini Deep Research 报告');
        const dk = `dr:${title}|${di}`;
        if (seen.has(dk)) return;
        seen.add(dk);
        let rep = null, placeholder = false;
        if (!d.placeholder && d.content && !drIsPlaceholder(d.content) && !drLooksLikePlan(d.content)) {
          const resolved = gResolveDoc(d.content, d.sources);
          rep = drBuildReport(resolved.markdown, title, convUrl, 'RPC', resolved);
        } else {
          const hit = drCacheLookup(convId, title);
          if (hit && hit.markdown && !drIsPlaceholder(hit.markdown)) {
            rep = drBuildReport(drStripFrontmatter(hit.markdown), hit.title || title, convUrl, 'DOM');
          } else {
            placeholder = true;
          }
        }
        if (rep) rep.chatId = convId;
        const finalTitle = (rep && rep.title) || title;
        entries.push({
          ...baseFields, uid: `${convId}|dr|${bi}_${di}`, kind: 'dr', kindLabel: FILE_KIND_META.dr.label, group: 'dr',
          name: safeName(finalTitle) + '.md', mime: 'text/markdown',
          data: rep ? new TextEncoder().encode(rep.markdown) : null,
          drReport: rep, placeholder, placeholderUrl: d.placeholderUrl || (placeholder ? d.content : ''),
          drTitle: finalTitle
        });
      });
    });
    return entries;
  }

  // ChatGPT：提取模型生成文件 / 沙箱文件 / 画布文档 / Deep Research 报告 + 用户上传附件
  const chainInfo = conversationChain(detail);
  const gen = collectGeneratedFiles(detail, chainInfo.chain, convId);
  const genFileIds = new Set();
  const genKnownNames = new Set(gen.filter(x => x.kind !== 'sandbox' && x.name).map(x => String(x.name).toLowerCase()));
  gen.forEach((it, idx) => {
    if (it.kind === 'sandbox' && genKnownNames.has(String(it.sandboxName || it.name || '').toLowerCase())) return;
    if (it.fileId) genFileIds.add(it.fileId);
    const kind = FILE_KIND_META[it.kind] ? it.kind : 'file';
    const km = FILE_KIND_META[kind];
    const name = inferDisplayFileName(it.name || it.sandboxName || '', it.mime || '', kind, idx);
    entries.push({
      ...baseFields,
      uid: `${convId}|${kind}|${it.fileId || it.sandboxName || idx}_${idx}`,
      kind, kindLabel: km.label, group: km.group, name, mime: it.mime || '',
      fileId: it.fileId || '', url: it.url || '',
      sandboxPath: it.sandboxPath || (it.sandboxName ? '/mnt/data/' + it.sandboxName : ''),
      sandboxName: it.sandboxName || '', messageId: it.messageId || it.nodeId || '',
      data: it.data || null, drReport: it.drReport || null, placeholder: false
    });
  });
  const atts = collectAttachments(detail, chainInfo.chain, { excludeAssistant: true });
  atts.forEach((a, idx) => {
    if (genFileIds.has(a.id)) return;
    const km = FILE_KIND_META.attachment;
    const name = inferDisplayFileName(a.name || a.id, a.mime || '', 'attachment', idx);
    entries.push({
      ...baseFields,
      uid: `${convId}|att|${a.id}`, kind: 'attachment', kindLabel: km.label, group: km.group,
      name, mime: a.mime || '', fileId: a.id, placeholder: false
    });
  });
  return entries;
}
function rebuildFileItems({ preserveSelection = false } = {}) {
  const prevSel = new Set(state.fileSelected);
  const hadPrev = preserveSelection && state.fileItems.length > 0;
  const wantGen = !!($('fileModeGen') && $('fileModeGen').checked);
  const wantAtt = !!($('fileModeAtt') && $('fileModeAtt').checked);
  const convIds = new Set(state.conversations.map(c => c.id));
  const out = [];
  for (const c of state.conversations) {
    if (!convIds.has(c.id)) continue;
    const cached = state.fileCatalogByConv.get(c.id);
    if (!cached) continue;
    for (const it of cached) {
      if (it.group === 'att' && !wantAtt) continue;
      if ((it.group === 'gen' || it.group === 'dr') && !wantGen) continue;
      out.push(it);
    }
  }
  state.fileItems = out;
  if (hadPrev) {
    state.fileSelected = new Set(out.filter(it => prevSel.has(it.uid)).map(it => it.uid));
  } else {
    state.fileSelected = new Set(out.map(it => it.uid));
  }
}
function visibleFileItems() {
  const q = ($('search') ? $('search').value : '').trim().toLowerCase();
  const sort = state.sortBy || ($('sortBy') && $('sortBy').value) || 'updated_desc';
  const kf = state.fileKindFilter || 'all';
  const list = state.fileItems.filter(it => {
    if (kf !== 'all' && it.group !== kf) return false;
    if (state.onlyUndone && state.doneIds.has(it.convId)) return false;
    if (!q) return true;
    return (it.name || '').toLowerCase().includes(q)
      || (it.convTitle || '').toLowerCase().includes(q)
      || (it.projectName || '').toLowerCase().includes(q)
      || (it.kindLabel || '').toLowerCase().includes(q);
  });
  const ts = it => tsToMs(it.updateTime);
  if (sort === 'updated_asc') list.sort((a, b) => ts(a) - ts(b));
  else if (sort === 'title_asc') list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh-CN'));
  else list.sort((a, b) => ts(b) - ts(a));
  return list;
}
function renderFileFilterBar() {
  const bar = $('fileFilterBar');
  if (!bar) return;
  const isFiles = state.mainMode === 'files';
  bar.hidden = !isFiles;
  if (!isFiles) return;
  const all = state.fileItems;
  const cGen = all.filter(x => x.group === 'gen').length;
  const cDr = all.filter(x => x.group === 'dr').length;
  const cAtt = all.filter(x => x.group === 'att').length;
  const cur = state.fileKindFilter || 'all';
  const pills = [
    ['all', `全部 (${all.length})`],
    ['gen', `模型文件 (${cGen})`],
    ['dr', `深度研究 (${cDr})`],
    ['att', `上传附件 (${cAtt})`]
  ];
  setHTML(bar, pills.map(([k, lbl]) =>
    `<button type="button" class="fpill ${cur === k ? 'on' : ''}" data-fk="${k}">${esc(lbl)}</button>`
  ).join('') + `<span style="flex:1"></span><span class="hint" style="font-size:.76em">勾选下方文件即可按需打包或单文件下载</span>`);
}
async function scanFileCatalog({ force = false, auto = false } = {}) {
  if (state.fileScanning || state.running) return state.fileItems;
  const targets = state.conversations.slice();
  if (!targets.length) {
    state.fileItems = []; state.fileSelected = new Set();
    renderList();
    return [];
  }
  const toFetch = force ? targets : targets.filter(c => !state.fileCatalogByConv.has(c.id));
  if (!toFetch.length) {
    rebuildFileItems({ preserveSelection: false });
    renderList();
    const convWithFiles = new Set(state.fileItems.map(x => x.convId)).size;
    setStatus(`文件清单已就绪：共 ${state.fileItems.length} 个文件（来自 ${convWithFiles}/${targets.length} 条对话）`, state.fileItems.length ? 'ok' : 'warn');
    return state.fileItems;
  }
  state.fileScanning = true;
  state.cancelled = false;
  state.cancelArmed = false;
  $('scan').disabled = true;
  const showCancel = toFetch.length > 5;
  if (showCancel) { $('cancel').hidden = false; $('cancel').disabled = false; $('cancel').textContent = '取消'; }
  const conc = Math.max(1, Math.min(6, parseInt($('concurrency').value, 10) || 4));
  let done = 0, found = 0, cursor = 0, failed = 0;
  setProgress(0, `正在扫描文件清单 0/${toFetch.length}`);
  try {
    const worker = async () => {
      while (cursor < toFetch.length) {
        if (state.cancelled) return;
        const meta = toFetch[cursor++];
        try {
          const detail = PLATFORM === 'gemini'
            ? await geminiFetchConversation(meta.id, force && currentChatId() === meta.id)
            : await fetchDetail(meta.id);
          const entries = extractConvFileEntries(meta, detail);
          state.fileCatalogByConv.set(meta.id, entries);
          if (entries.some(e => e.kind === 'dr')) meta._dr = true;
          found += entries.length;
        } catch (e) {
          failed++;
          console.warn(TAG, '文件清单扫描跳过', meta.id, e);
        }
        done++;
        if (done % 2 === 0 || done === toFetch.length) {
          setProgress(done / toFetch.length * 100, `扫描文件 ${done}/${toFetch.length} · 已发现 ${found} 个`);
          setStatus(`正在解析文件清单与来源对话：${done}/${toFetch.length}（已发现 ${found} 个文件）…`, 'info');
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(conc, toFetch.length) }, () => worker()));
    const wasCancelled = state.cancelled;
    rebuildFileItems({ preserveSelection: false });
    renderList();
    const convWithFiles = new Set(state.fileItems.map(x => x.convId)).size;
    const fWarn = failed ? `（${failed} 条对话读取失败）` : '';
    const cancelNote = wasCancelled ? `（已中途停止，已解析 ${done}/${toFetch.length} 条）` : '';
    setStatus(
      state.fileItems.length
        ? `${auto ? '已同步文件清单' : '文件扫描完成'}：共发现 ${state.fileItems.length} 个可导出文件（来自 ${convWithFiles}/${targets.length} 条对话）${cancelNote}${fWarn}`
        : `扫描完成：当前范围 ${targets.length} 条对话中未发现可导出文件${$('fileModeAtt').checked ? '' : '（如需上传附件请在「导出选项」勾选包含上传附件）'}${cancelNote}${fWarn}`,
      (state.fileItems.length && !wasCancelled) ? 'ok' : 'warn'
    );
    return state.fileItems;
  } finally {
    state.fileScanning = false;
    state.cancelled = false;
    state.cancelArmed = false;
    $('scan').disabled = false;
    if (showCancel) { $('cancel').hidden = true; $('cancel').disabled = true; $('cancel').textContent = '取消'; }
    setProgress(-1);
  }
}
async function resolveFileItemBytes(it) {
  if (it.data != null) return { bytes: it.data, mime: it.mime || '', name: it.name };
  if (it.kind === 'dr' && it.placeholder) {
    // 尝试 4 级恢复：当前报告面板 DOM -> 占位直链 -> 缓存 -> 跨标签页
    let rep = null;
    if (currentChatId() === it.convId) {
      const dom = await drExtractDOM(it.drTitle || it.convTitle).catch(() => null);
      if (dom && dom.domTier !== 'generic') {
        rep = drBuildReport(drStripFrontmatter(dom.markdown), dom.title || it.drTitle, it.convUrl, 'DOM');
        if (rep) drCacheSave(dom, it.convId);
      }
    }
    if (!rep && it.placeholderUrl) {
      const tmp = { _drDocs: [{ content: it.placeholderUrl, title: it.drTitle, placeholder: true }] };
      if (await drResolvePlaceholder(tmp)) {
        rep = drBuildReport(tmp._drDocs[0].content, it.drTitle || it.convTitle, it.convUrl, 'RPC');
      }
    }
    if (!rep) {
      const hit = drCacheLookup(it.convId, it.drTitle) || await drRequestFromTabs(it.convId, it.drTitle, 2500);
      if (hit && hit.markdown) rep = drBuildReport(drStripFrontmatter(hit.markdown), hit.title || it.drTitle, it.convUrl, 'DOM');
    }
    if (!rep) throw new Error('Gemini 仅返回占位链接，请先打开该来源对话的报告面板后再导出');
    it.drReport = rep; it.placeholder = false;
    it.data = new TextEncoder().encode(rep.markdown);
    return { bytes: it.data, mime: 'text/markdown', name: safeName(rep.title) + '.md' };
  }
  if (it.fileId) return fetchAttachment(it.fileId);
  if (it.kind === 'sandbox' && it.sandboxPath) return fetchSandboxFile(it.convId, it.messageId, it.sandboxPath);
  if (it.url) return fetchBinary(it.url, { mime: it.mime || '', name: it.name });
  throw new Error('缺少可下载的文件源地址');
}
async function downloadSingleFileItem(uid, format = 'raw') {
  const it = state.fileItems.find(x => x.uid === uid);
  if (!it) return;
  try {
    setStatus(`正在准备「${it.name}」（来源：${it.convTitle}）…`, 'info');
    if (format === 'pdf' && it.kind === 'dr') {
      const bin = await resolveFileItemBytes(it);
      const rep = it.drReport || drBuildReport(new TextDecoder().decode(bin.bytes), it.drTitle || it.convTitle, it.convUrl, 'RPC');
      if (!rep) throw new Error('无法构建 PDF 报告');
      if (drPrintReports([rep])) setStatus(`已打开「${rep.title}」PDF 打印窗口（来源对话：${it.convTitle}）`, 'ok');
      return;
    }
    if (format === 'prev' && (it.kind === 'dr' || it.kind === 'canvas')) {
      const bin = await resolveFileItemBytes(it);
      prevMd = new TextDecoder().decode(bin.bytes);
      prevTitle = it.drTitle || it.name.replace(/\.[^.]+$/, '');
      $('preview').hidden = false;
      $('prevTitle').textContent = `预览：${it.name}（来源：${it.convTitle}）`;
      $('prevBody').textContent = prevMd;
      return;
    }
    const bin = await resolveFileItemBytes(it);
    const fname = inferDisplayFileName(bin.name || it.name, bin.mime || it.mime, it.kind, 0);
    dl(new Blob([bin.bytes], { type: bin.mime || it.mime || 'application/octet-stream' }), fname);
    setStatus(`已下载：${fname}（来源对话：${it.convTitle}）`, 'ok');
  } catch (e) {
    setStatus(`下载「${it.name}」失败：${e.message}`, 'err');
  }
}
function buildFileManifestMd(rows, stamp) {
  const convCount = new Set(rows.map(r => r.convId)).size;
  const lines = [
    `# 模型生成文件清单（${PLATFORM_LABEL}）`, '',
    `生成日期：${stamp}`,
    `涉及来源对话：${convCount} 条`,
    `文件总数：${rows.length} 个`, '',
    '| 文件名 | 类型 | 来源对话 | 所属项目 |',
    '| --- | --- | --- | --- |'
  ];
  for (const r of rows) {
    const fn = r.path.split('/').pop();
    const fileLink = `[${fn.replace(/\|/g, '\\|')}](<${r.path}>)`;
    const convLink = r.convUrl ? `[${String(r.convTitle || '未命名对话').replace(/[\[\]|]/g, ' ')}](${r.convUrl})` : String(r.convTitle || '未命名对话').replace(/\|/g, '\\|');
    lines.push(`| ${fileLink} | ${r.kindLabel} | ${convLink} | ${String(r.project || '-').replace(/\|/g, '\\|')} |`);
  }
  lines.push('');
  return lines.join('\n');
}
function visibleConversations() {
  const q = $('search').value.trim().toLowerCase();
  const sort = state.sortBy || $('sortBy').value || 'updated_desc';
  const list = state.conversations.filter(c => {
    if (state.onlyUndone && state.doneIds.has(c.id)) return false;
    return !q || (c.title || '').toLowerCase().includes(q) || (c._projectName || '').toLowerCase().includes(q);
  });
  const ts = c => tsToMs(c.update_time || c.create_time);
  if (sort === 'updated_asc') list.sort((a, b) => ts(a) - ts(b));
  else if (sort === 'title_asc') list.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'zh-CN'));
  else list.sort((a, b) => ts(b) - ts(a));
  return list;
}
function renderList() {
  $('searchClear').hidden = !$('search').value;
  renderFileFilterBar();
  if (state.mainMode === 'files') {
    const allF = visibleFileItems();
    const convTotal = new Set(allF.map(it => it.convId)).size;
    const limit = state.listLimit;
    const slice = allF.slice(0, limit);
    if (!state.fileCatalogByConv.size && !state.fileItems.length) {
      $('stat').textContent = state.conversations.length
        ? `已发现 ${state.conversations.length} 条对话 · 尚未解析文件清单`
        : '尚未扫描文件';
      setHTML($('list'), `<div style="text-align:center;color:#a9b6cc;padding:42px 16px;display:flex;flex-direction:column;align-items:center;gap:12px">
        <div>点击下方按钮扫描当前范围，列出全部模型文件、深度研究报告及对应来源对话</div>
        <button class="primary sm" id="scanFilesNow" type="button">扫描文件与来源对话</button>
      </div>`);
      updateSummary();
      return;
    }
    $('stat').textContent = `${allF.length} 个文件（来自 ${convTotal} 条对话）· 已选 ${state.fileSelected.size}`;
    const more = allF.length > limit ? `<button class="sm ghost" id="moreList">显示更多（还有 ${allF.length - limit} 个文件）</button>` : '';
    setHTML($('list'), (slice.map(it => {
      const km = FILE_KIND_META[it.kind] || FILE_KIND_META.file;
      const checked = state.fileSelected.has(it.uid);
      const btns = it.kind === 'dr'
        ? `<span class="fbtns"><button class="sm ghost" data-fprev="${esc(it.uid)}" title="预览报告">预览</button><button class="sm" data-fdl="${esc(it.uid)}" title="单独导出 Markdown">MD</button><button class="sm" data-fpdf="${esc(it.uid)}" title="单独导出 PDF">PDF</button></span>`
        : it.kind === 'canvas'
        ? `<span class="fbtns"><button class="sm ghost" data-fprev="${esc(it.uid)}" title="预览画布文档">预览</button><button class="sm" data-fdl="${esc(it.uid)}" title="单独下载此文件">下载</button></span>`
        : `<span class="fbtns"><button class="sm" data-fdl="${esc(it.uid)}" title="单独下载此文件">下载</button></span>`;
      const warnTag = it.placeholder ? '<span class="tag f-warn" title="Gemini 接口仅返回占位链接，需先打开该对话中的报告面板">需打开报告页</span>' : '';
      return `
      <div class="item file-item ${checked ? 'sel' : ''}" data-fuid="${esc(it.uid)}">
        <input type="checkbox" ${checked ? 'checked' : ''} aria-label="选择文件：${esc(it.name)}">
        <div class="meta">
          <div class="t">${km.icon} ${esc(it.name)}<span class="tag f-${esc(it.kind)}">${esc(it.kindLabel)}</span>${warnTag}</div>
          <div class="i">来源对话：<span class="srcConv" title="${esc(it.convTitle)}">${esc(it.convTitle)}</span><span class="tag">${esc(it.projectName)}</span>${it.updateTime ? ' · ' + esc(dayKey(it.updateTime)) : ''}</div>
        </div>
        ${btns}
      </div>`;
    }).join('') + more) || '<div style="text-align:center;color:#a9b6cc;padding:36px">当前筛选下无可导出文件</div>');
    updateSummary();
    return;
  }
  const all = visibleConversations();
  const limit = state.listLimit;
  const list = all.slice(0, limit);
  $('stat').textContent = `${all.length} / ${state.conversations.length} 条 · 已选 ${state.selected.size}`;
  const more = all.length > limit ? `<button class="sm ghost" id="moreList">显示更多（还有 ${all.length - limit} 条）</button>` : '';
  setHTML($('list'), (list.map(c => `
    <div class="item ${state.selected.has(c.id) ? 'sel' : ''}" data-id="${esc(c.id)}">
      <input type="checkbox" ${state.selected.has(c.id) ? 'checked' : ''} aria-label="选择对话：${esc(c.title || '未命名对话')}">
      <div class="meta"><div class="t">${esc(c.title || '未命名对话')}</div>
      <div class="i">${esc(dayKey(c.update_time) || '无日期')}${PLATFORM === 'chatgpt' ? (c._projectName ? '<span class="tag">' + esc(c._projectName) + '</span>' : '<span class="tag">根目录</span>') : (c._dr ? '<span class="tag">深度研究</span>' : '<span class="tag">Gemini</span>')}${c.is_archived ? '<span class="tag">已归档</span>' : ''}${state.doneIds.has(c.id) ? '<span class="tag done">已导出</span>' : ''}</div></div>
      <button class="sm ghost pv" data-prev="${esc(c.id)}" title="预览此对话内容">预览</button>
    </div>`).join('') + more) || '<div style="text-align:center;color:#a9b6cc;padding:36px">无匹配会话</div>');
  updateSummary();
}
function setScope(mode) {
  state.scopeMode = mode;
  updateScopeUI();
  if (state.metaCache.size || state.conversations.length) syncScopeFromCache(mode);
}
function openPanel() {
  state.panelOpened = true;
  const p = $('panel'); p.hidden = false;
  $('search').focus();
  showHintOnce();
  state.lastChatId = currentChatId();
  if (PLATFORM === 'gemini') {
    if (state.mainMode === 'files') drDetect(true).then(updateSummary);
    else updateSummary();
  }
  else refreshProjects().then(() => { renderProjectOptions(); updateScopeUI(); updateSummary(); });
  if (!state.scannedOnce && !state.running && !state.conversations.length) doScan(true);
}
function closePanel() {
  if (state.running) { setStatus('导出进行中，请先暂停或取消后再关闭', 'warn'); return; }
  state.panelOpened = false;
  setOptOpen(false);
  $('panel').hidden = true;
  $('confirmBar').classList.remove('show');
  $('fab').focus();
}
$('fab').onclick = () => { $('panel').hidden ? openPanel() : closePanel(); };
$('close').onclick = closePanel;
/* 面板右下角「检查更新」：先读更新地址 @version 比对，受 CSP/CORS 限制时退回打开脚本页由暴力猴处理 */
function cmpSemver(a, b) {
  const pa = (String(a || '').match(/\d+(?:\.\d+)*/) || ['0'])[0].split('.').map(Number);
  const pb = (String(b || '').match(/\d+(?:\.\d+)*/) || ['0'])[0].split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}
async function checkScriptUpdate() {
  if (CBE_IS_EXTENSION || !UPDATE_URL) return;
  const btn = $('checkUpdate');
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = '检查中…';
  const openUpdate = () => { try { window.open(UPDATE_URL, '_blank', 'noopener'); } catch {} };
  try {
    const r = await (GEMINI.origFetch || fetch)(UPDATE_URL, { cache: 'no-store', credentials: 'omit' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const m = (await r.text()).match(/^\s*\/\/\s*@version\s+(\S+)/m);
    if (!m) throw new Error('未找到版本号');
    const remote = m[1].trim();
    $('footBadge').title = `大模型网页端对话导出 v${CBE_VERSION}（线上 v${remote}）`;
    if (cmpSemver(remote, CBE_VERSION) > 0) {
      toast(`发现新版本 v${remote}（当前 v${CBE_VERSION}），已打开更新地址，请在油猴管理器中确认安装`, 6000);
      openUpdate();
    } else toast(`当前已是最新版本 v${CBE_VERSION}`, 3600);
  } catch {
    toast('无法直接读取更新地址，已打开脚本页面，请在油猴管理器中检查更新', 5000);
    openUpdate();
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}
$('checkUpdate').onclick = checkScriptUpdate;
if (CBE_IS_EXTENSION && $('checkUpdate')) $('checkUpdate').hidden = true;
if (CBE_IS_EXTENSION && typeof window.addEventListener === 'function') {
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.__cbe2Ext !== 'cmd') return;
    if (e.data.action === 'togglePanel') { $('panel').hidden ? openPanel() : closePanel(); }
    else if (e.data.action === 'openPanel') { openPanel(); }
  });
}
/* 单层浮层折叠：仅保留「导出选项 ▾」，向上浮出不挤压对话列表，点空白处自动收起 */
function setOptOpen(open) {
  const btn = $('optBtn'), panel = $('optPanel');
  panel.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  btn.textContent = open ? '导出选项 ▴' : '导出选项 ▾';
}
$('optBtn').onclick = e => { if (e && e.stopPropagation) e.stopPropagation(); setOptOpen($('optPanel').hidden); };
if ($('optClose')) $('optClose').onclick = () => setOptOpen(false);
$('panel').addEventListener('click', e => {
  if (!$('optPanel').hidden && e.target && e.target.closest && !e.target.closest('#optPanel,#optBtn')) setOptOpen(false);
});
/* 面板复位：固定顶栏居中入口，双击标题栏可复位拖动后的面板位置 */
function applyDock() {
  state.dock = 'toolbar';
  host.setAttribute('data-dock', 'toolbar');
  host.removeAttribute('data-dragged');
  const p = $('panel');
  p.style.left = p.style.top = p.style.right = p.style.bottom = '';
}
function savePrefs() {
  storeSet(PREF_KEY, JSON.stringify({
    fmts: [...root.querySelectorAll('.fmt:checked')].map(e => e.value),
    pack: $('pack').value, concurrency: $('concurrency').value,
    frontmatter: $('frontmatter').checked, attachments: $('attachments').checked,
    genFiles: $('genFiles').checked,
    mainMode: state.mainMode, fileModeGen: state.fileModeGen, fileModeAtt: state.fileModeAtt,
    sortBy: $('sortBy').value
  }));
}
function loadPrefs() {
  let p = {};
  try { p = JSON.parse(storeGet(PREF_KEY) || '{}') || {}; } catch { p = {}; }
  if (Array.isArray(p.fmts)) root.querySelectorAll('.fmt').forEach(el => { el.checked = p.fmts.includes(el.value); });
  if (p.pack) $('pack').value = p.pack;
  if (p.concurrency) $('concurrency').value = p.concurrency;
  if (typeof p.frontmatter === 'boolean') $('frontmatter').checked = p.frontmatter;
  if (typeof p.attachments === 'boolean') $('attachments').checked = p.attachments;
  if (typeof p.genFiles === 'boolean') $('genFiles').checked = p.genFiles;
  if (typeof p.fileModeGen === 'boolean') { state.fileModeGen = p.fileModeGen; $('fileModeGen').checked = p.fileModeGen; }
  if (typeof p.fileModeAtt === 'boolean') { state.fileModeAtt = p.fileModeAtt; $('fileModeAtt').checked = p.fileModeAtt; }
  if (p.sortBy) { $('sortBy').value = p.sortBy; state.sortBy = p.sortBy; }
  applyDock();
  root.querySelectorAll('.fmt,#pack,#concurrency,#frontmatter,#attachments,#genFiles,#fileModeGen,#fileModeAtt,#sortBy')
    .forEach(el => el.addEventListener('change', savePrefs));
  setMainMode(p.mainMode === 'files' ? 'files' : 'conversation');
}
function setMainMode(mode) {
  const prev = state.mainMode;
  state.mainMode = mode === 'files' ? 'files' : 'conversation';
  const isFiles = state.mainMode === 'files';
  host.setAttribute('data-main-mode', state.mainMode);
  root.querySelectorAll('#mainMode [data-main]').forEach(b => {
    const on = b.dataset.main === state.mainMode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });
  $('fmtRow').hidden = isFiles;
  $('fileOnlyRow').hidden = !isFiles;
  $('start').textContent = isFiles ? '导出模型文件' : '开始导出';
  const showDr = PLATFORM === 'gemini' && isFiles;
  if ($('drBox')) $('drBox').hidden = !showDr;
  if ($('drOnlyLabel')) $('drOnlyLabel').hidden = !showDr;
  if ($('fileFilterBar')) $('fileFilterBar').hidden = !isFiles;
  if ($('scan')) $('scan').textContent = isFiles ? '扫描文件' : '扫描';
  if ($('search')) $('search').placeholder = isFiles ? '筛选文件名、类型或来源对话…（/ 聚焦）' : '筛选标题或项目…（/ 聚焦）';
  if (PLATFORM === 'gemini' && prev !== state.mainMode) {
    if ($('drOnly') && $('drOnly').checked && (state.metaCache.size || state.conversations.length)) syncScopeFromCache('all');
    if (isFiles && !$('panel').hidden) drDetect(true).then(updateSummary);
  }
  if (isFiles && state.fileCatalogByConv.size) rebuildFileItems({ preserveSelection: true });
  renderList();
  if (isFiles && state.panelOpened && !$('panel').hidden && state.conversations.length && !state.fileCatalogByConv.size && !state.fileScanning && !state.running) {
    scanFileCatalog({ auto: true });
  }
  updateSummary();
  savePrefs();
}
root.querySelectorAll('#mainMode [data-main]').forEach(b => b.onclick = () => setMainMode(b.dataset.main));
$('fileModeGen').onchange = () => { state.fileModeGen = $('fileModeGen').checked; if (state.fileCatalogByConv.size) rebuildFileItems({ preserveSelection: false }); renderList(); };
$('fileModeAtt').onchange = () => { state.fileModeAtt = $('fileModeAtt').checked; if (state.fileCatalogByConv.size) rebuildFileItems({ preserveSelection: false }); renderList(); };
if ($('fileFilterBar')) {
  $('fileFilterBar').onclick = e => {
    const b = e.target.closest('button[data-fk]');
    if (!b) return;
    state.fileKindFilter = b.dataset.fk || 'all';
    resetPaging();
    renderList();
  };
}
$('refreshProj').onclick = async () => {
  const ok = await refreshProjects();
  renderProjectOptions();
  setStatus(ok ? `已获取 ${state.projects.length} 个真实项目（来自项目接口）` : '未获取到项目列表：' + (state.projectErr || '接口返回空') + '；仍可导出根目录对话与指定对话', ok ? 'ok' : 'warn');
};
$('scopeTabs').onclick = e => {
  const b = e.target.closest('button[data-mode]');
  if (b) setScope(b.dataset.mode);
};
$('projList').onchange = e => {
  if (!e.target.classList.contains('pchk')) return;
  const chosen = chosenProjects();
  e.target.checked ? chosen.add(e.target.value) : chosen.delete(e.target.value);
  state.selectedProjects = chosen;
  syncScopeFromCache('project');
  scheduleAutoScan();
};
$('projAll').onclick = () => { state.selectedProjects = null; syncScopeFromCache('project'); scheduleAutoScan(); };
$('projNone').onclick = () => { state.selectedProjects = new Set(); syncScopeFromCache('project'); };
const resetPaging = () => { state.listLimit = 100; };
$('search').oninput = () => { resetPaging(); renderList(); };
$('searchClear').onclick = () => { $('search').value = ''; resetPaging(); renderList(); $('search').focus(); };
$('sortBy').onchange = () => { state.sortBy = $('sortBy').value; resetPaging(); renderList(); };
$('concurrency').onchange = updateSummary;
$('attachments').onchange = updateSummary;
$('genFiles').onchange = updateSummary;
root.querySelectorAll('.fmt').forEach(el => { el.onchange = updateSummary; });
const selectAll = v => {
  if (state.mainMode === 'files' && (state.fileItems.length || state.fileCatalogByConv.size)) {
    visibleFileItems().forEach(it => v ? state.fileSelected.add(it.uid) : state.fileSelected.delete(it.uid));
  } else {
    visibleConversations().forEach(c => v ? state.selected.add(c.id) : state.selected.delete(c.id));
  }
  renderList();
};
$('selAll').onclick = () => {
  if (state.mainMode === 'files' && (state.fileItems.length || state.fileCatalogByConv.size)) {
    const n = visibleFileItems().length; selectAll(true); setStatus(`已选中当前筛选结果中的全部 ${n} 个文件`);
  } else {
    const n = visibleConversations().length; selectAll(true); setStatus(`已选中当前筛选结果中的全部 ${n} 条对话`);
  }
};
$('selNone').onclick = () => selectAll(false);
$('onlyUndone').onclick = () => {
  state.onlyUndone = !state.onlyUndone;
  $('onlyUndone').classList.toggle('onFilter', state.onlyUndone);
  $('onlyUndone').textContent = state.onlyUndone ? '显示全部' : '仅未导出';
  resetPaging();
  renderList();
  setStatus(state.onlyUndone ? '已过滤掉导出过的对话（增量模式）' : '已显示全部对话');
};
$('list').onclick = e => {
  if (e.target.id === 'moreList') { state.listLimit += 100; renderList(); return; }
  if (e.target.id === 'scanFilesNow') {
    if (state.conversations.length) scanFileCatalog({ force: false });
    else doScan(false);
    return;
  }
  const fprev = e.target.closest('[data-fprev]');
  if (fprev) { downloadSingleFileItem(fprev.dataset.fprev, 'prev'); return; }
  const fdl = e.target.closest('[data-fdl]');
  if (fdl) { downloadSingleFileItem(fdl.dataset.fdl, 'raw'); return; }
  const fpdf = e.target.closest('[data-fpdf]');
  if (fpdf) { downloadSingleFileItem(fpdf.dataset.fpdf, 'pdf'); return; }
  const fit = e.target.closest('.file-item');
  if (fit) {
    const uid = fit.dataset.fuid;
    if (e.target.tagName === 'INPUT') e.target.checked ? state.fileSelected.add(uid) : state.fileSelected.delete(uid);
    else state.fileSelected.has(uid) ? state.fileSelected.delete(uid) : state.fileSelected.add(uid);
    renderList();
    return;
  }
  const pv = e.target.closest('[data-prev]');
  if (pv) { previewConversation(pv.dataset.prev); return; }
  const it = e.target.closest('.item'); if (!it) return;
  const id = it.dataset.id;
  if (e.target.tagName === 'INPUT') e.target.checked ? state.selected.add(id) : state.selected.delete(id);
  else state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
  renderList();
};

/* ---------- 单条预览与当前对话一键导出 ---------- */
let prevMd = '', prevTitle = '';
async function previewConversation(id) {
  const meta = state.metaCache.get(id) || state.conversations.find(c => c.id === id) || { id, title: '' };
  state.previewId = id;
  $('preview').hidden = false;
  $('prevTitle').textContent = '预览：' + (meta.title || '读取中…');
  $('prevBody').textContent = '正在读取对话内容…';
  try {
    const { conv } = await platformConversation(meta, 'attachments/', 1, { attachments: false, genFiles: false, forceFresh: id === currentChatId() });
    prevMd = renderFormat(conv, 'md', { frontmatter: $('frontmatter').checked, meta: true });
    prevTitle = conv.title || meta.title || id;
    $('prevTitle').textContent = '预览：' + prevTitle;
    $('prevBody').textContent = prevMd;
  } catch (e) {
    prevMd = '';
    $('prevBody').textContent = '预览失败：' + e.message;
  }
}
const closePreview = () => { $('preview').hidden = true; state.previewId = null; };
$('prevClose').onclick = closePreview;
$('preview').onclick = e => { if (e.target === $('preview')) closePreview(); };
$('prevCopy').onclick = async () => {
  if (!prevMd) return;
  try { await navigator.clipboard.writeText(prevMd); toast('已复制 Markdown 到剪贴板'); }
  catch { toast('剪贴板不可用，请手动选择文本复制'); }
};
$('prevDl').onclick = () => {
  if (!prevMd) return;
  dl(new Blob([prevMd], { type: 'text/markdown;charset=utf-8' }), safeName(prevTitle) + '.md');
};
$('quickCur').onclick = () => {
  if (state.running) { toast('正在导出中，请等待完成或先取消'); return; }
  const cid = currentChatId();
  if (!cid) { setStatus('当前页面不是对话页，无法一键导出', 'warn'); toast('当前页面不是对话页'); return; }
  setStatus('正在导出当前对话…', 'info');
  doExport({ ids: [cid], confirmed: true });
};

async function addConversationById() {
  const raw = $('convUrl').value.trim();
  const m = PLATFORM === 'gemini'
    ? (raw.match(/\/(?:app|gem\/[^/]+)\/([0-9a-f]{8,64})/i) || raw.match(/^c?_?([0-9a-f]{8,64})$/i))
    : (raw.match(/\/c\/([a-zA-Z0-9-]{8,})/) || raw.match(/^([a-zA-Z0-9-]{8,})$/));
  if (!m) { setStatus(PLATFORM === 'gemini' ? '请输入有效的 gemini.google.com/app/… 链接或对话 ID' : '请输入有效的 chatgpt.com/c/… 链接或对话 ID', 'err'); return; }
  const id = m[1].replace(/^c_/, '');
  $('addConv').disabled = true;
  try {
    setStatus('正在读取指定对话…');
    const detail = await platformDetail(id);
    const meta = {
      id, title: detail.title || '未命名对话',
      create_time: detail.create_time || '', update_time: detail.update_time || '',
      _projectName: '', _pinned: true, _dr: PLATFORM === 'gemini' ? isDRTitle(detail.title) : false
    };
    const idx = state.conversations.findIndex(c => c.id === id);
    if (idx >= 0) state.conversations[idx] = { ...state.conversations[idx], ...meta };
    else state.conversations.unshift(meta);
    state.metaCache.set(id, meta);
    state.pinned.add(id); state.selected.add(id);
    /* 同步提取该对话文件到文件清单，确保「按对话 + 模型文件」添加后立即可见文件与来源对话 */
    const entries = extractConvFileEntries(meta, detail);
    state.fileCatalogByConv.set(id, entries);
    if (entries.some(e => e.kind === 'dr')) meta._dr = true;
    if (state.mainMode === 'files') rebuildFileItems({ preserveSelection: false });
    $('convUrl').value = '';
    renderList(); renderProjectOptions();
    setStatus(state.mainMode === 'files'
      ? `已添加对话「${meta.title}」，识别到 ${entries.length} 个可导出文件`
      : `已添加对话「${meta.title}」，可直接开始导出`, 'ok');
  } catch (e) {
    setStatus('添加失败：' + e.message + '（请确认链接/ID 正确且已登录）', 'err');
  } finally { $('addConv').disabled = false; }
}

async function platformDetail(id) {
  if (PLATFORM === 'gemini') {
    const d = await geminiFetchConversation(id);
    return { ...d, title: (state.metaCache.get(id) || {}).title || 'Gemini 对话' };
  }
  return fetchDetail(id);
}
function collectGeminiMedia(detail, fallbackDr = null) {
  const list = [], seen = new Set();
  const keyOf = f => String(f.url || '').replace(/=s\d+-rj$/, '');
  const srcUrl = detail.id ? `https://gemini.google.com/app/${detail.id}` : location.href;
  (detail.blocks || []).forEach((b, bi) => {
    for (const f of (b.media || [])) {
      const k = keyOf(f);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      list.push({ ...f, keys: [f.url, k] });
    }
    (b.drDocs || []).forEach((d, di) => {
      if (!d) return;
      let md = '';
      let title = d.title || 'deep-research-report';
      if (!d.placeholder && d.content && !drIsPlaceholder(d.content) && !drLooksLikePlan(d.content)) {
        const resolved = gResolveDoc(d.content, d.sources);
        const built = drBuildReport(resolved.markdown, title, srcUrl, 'RPC', resolved);
        md = built ? built.markdown : drStripNoiseSections(resolved.markdown);
        if (built && built.title) title = built.title;
      } else {
        const hit = fallbackDr || drCacheLookup(detail.id, d.title);
        if (hit && hit.markdown && !drIsPlaceholder(hit.markdown)) {
          const built = drBuildReport(drStripFrontmatter(hit.markdown), hit.title || title, srcUrl, 'DOM');
          md = built ? built.markdown : hit.markdown;
          title = (built && built.title) || hit.title || title;
        }
      }
      if (!md) return;
      const k = `doc:${bi}:${di}`;
      if (seen.has(k)) return;
      seen.add(k);
      list.push({ keys: [k], data: new TextEncoder().encode(md),
        name: safeName(title) + '.md', mime: 'text/markdown', kind: 'doc' });
    });
  });
  return list;
}
async function platformConversation(meta, attPrefix, concurrency = 1, opt = {}) {
  const wantAtt = opt.attachments !== undefined ? opt.attachments : !!($('attachments') && $('attachments').checked);
  const wantGen = opt.genFiles !== undefined ? opt.genFiles : !!($('genFiles') && $('genFiles').checked);
  const genPrefix = opt.genRefPrefix || 'generated/';
  const attEntries = [], genEntries = [], attMap = new Map(), genMap = new Map(), sandboxMap = new Map();
  const attUsed = new Set(), genUsed = new Set(), nodeGenRefs = new Map();
  if (PLATFORM === 'gemini') {
    const d = await geminiFetchConversation(meta.id, !!opt.forceFresh);
    if (wantGen) {
      let curDomDr = null;
      const hasPh = Array.isArray(d.drDocs) && d.drDocs.some(x => x && x.placeholder);
      if (hasPh) {
        /* 依次尝试：当前已打开报告面板 DOM → 占位直链解析 → 本地缓存 → 跨标签页协同 */
        if (currentChatId() === meta.id) {
          const phTitle = (d.drDocs.find(x => x && x.placeholder && x.title) || {}).title || meta.title || '';
          const dom = await drExtractDOM(phTitle).catch(() => null);
          if (dom && dom.domTier !== 'generic') {
            curDomDr = dom;
            drCacheSave(dom, meta.id);
          }
        }
        if (!curDomDr) {
          await drResolvePlaceholder({ _drDocs: d.drDocs });
          const stillPh = d.drDocs.some(x => x && x.placeholder);
          if (stillPh) {
            const phTitle = (d.drDocs.find(x => x && x.placeholder && x.title) || {}).title || meta.title || '';
            const hit = drCacheLookup(meta.id, phTitle) || await drRequestFromTabs(meta.id, phTitle, 2500);
            if (hit && hit.markdown) curDomDr = hit;
            else state.fileWarnings.push({ id: meta.id, title: meta.title, name: phTitle || 'Deep Research 报告', reason: '接口仅返回占位链接，请打开该报告面板后再导出' });
          }
        }
      }
      const items = collectGeminiMedia(d, curDomDr);
      for (let i = 0; i < items.length; i++) {
        await checkPause();
        const it = items[i];
        try {
          const bin = it.data != null
            ? { bytes: it.data, mime: it.mime || '', name: it.name || '' }
            : await fetchBinary(it.url, { mime: it.mime || '', name: (it.name || it.alt || '').slice(0, 40) });
          const hint = bin.name || it.name || (it.kind === 'video' ? `video_${i + 1}.mp4`
            : it.kind === 'audio' ? `audio_${i + 1}.mp3` : `${it.fullSize ? 'generated' : 'web'}_image_${i + 1}.png`);
          const fname = genFileName({ name: hint, mime: bin.mime || it.mime }, i, genUsed);
          const ref = genPrefix + fname;
          genEntries.push({ name: fname, ref, data: bin.bytes, kind: it.kind });
          for (const k of (it.keys || [])) genMap.set(k, ref);
        } catch (e) {
          state.fileWarnings.push({ id: meta.id, title: meta.title, name: it.name || it.url, reason: e.message });
        }
        if (concurrency > 1) await sleep((40 + Math.random() * 80) * state.backoff);
        else await smartDelay('FILE');
      }
    }
    return { conv: geminiToConversation(d, meta, wantGen ? genMap : null, genPrefix), attEntries, genEntries };
  }
  const detail = await fetchDetail(meta.id);
  const chainInfo = conversationChain(detail);
  const downloadedIds = new Set();
  /* 若同时勾选附件与模型输出文件，附件只取用户上传，避免将模型生成文件重复下载两遍 */
  const atts = wantAtt ? collectAttachments(detail, chainInfo.chain, { excludeAssistant: wantGen }) : [];
  for (const a of atts) {
    await checkPause();
    downloadedIds.add(a.id);
    const fname = uniquePath(safeName(a.name), attUsed);
    try {
      const r = await fetchAttachment(a.id);
      if (r && r.bytes) { attMap.set(a.id, fname); attEntries.push({ name: fname, ref: attPrefix + fname, data: r.bytes }); }
    } catch (e) {
      state.fileWarnings.push({ id: meta.id, title: meta.title, name: a.name || a.id, reason: e.message });
    }
    if (concurrency > 1) await sleep((40 + Math.random() * 80) * state.backoff);
    else await smartDelay('FILE');
  }
  if (wantGen) {
    const items = collectGeneratedFiles(detail, chainInfo.chain, meta.id);
    const knownGenNames = new Set(items.filter(x => x.kind !== 'sandbox' && x.name).map(x => String(x.name).toLowerCase()));
    for (let i = 0; i < items.length; i++) {
      await checkPause();
      const it = items[i];
      if (it.kind === 'sandbox' && knownGenNames.has(String(it.sandboxName || it.name || '').toLowerCase())) continue;
      if (!it.fileId && !it.url && it.data == null && !(it.kind === 'sandbox' && it.sandboxPath)) continue;
      if (it.fileId && downloadedIds.has(it.fileId)) continue;
      if (it.fileId) downloadedIds.add(it.fileId);
      try {
        const bin = it.data != null
          ? { bytes: it.data, mime: it.mime || '', name: it.name || '' }
          : it.fileId ? await fetchAttachment(it.fileId)
          : (it.kind === 'sandbox' && it.sandboxPath) ? await fetchSandboxFile(meta.id, it.messageId, it.sandboxPath)
          : await fetchBinary(it.url, { mime: it.mime || '', name: (it.name || it.alt || '').slice(0, 40) });
        const hint = bin.name || it.name || (it.kind === 'image' ? `generated_image_${i + 1}.png` : `output_${i + 1}`);
        const fname = genFileName({ name: hint, mime: bin.mime || it.mime }, i, genUsed);
        const ref = genPrefix + fname;
        genEntries.push({ name: fname, ref, data: bin.bytes, kind: it.kind });
        for (const k of (it.keys || [])) genMap.set(k, ref);
        if (it.sandboxName) sandboxMap.set(String(it.sandboxName).toLowerCase(), ref);
        if (it.nodeId) {
          if (!nodeGenRefs.has(it.nodeId)) nodeGenRefs.set(it.nodeId, []);
          nodeGenRefs.get(it.nodeId).push(ref);
        }
      } catch (e) {
        state.fileWarnings.push({ id: meta.id, title: meta.title, name: it.name || it.fileId || it.url, reason: e.message });
      }
      if (concurrency > 1) await sleep((40 + Math.random() * 80) * state.backoff);
      else await smartDelay('FILE');
    }
  }
  const conv = parseDetail(detail, meta, attMap, attPrefix, genMap, genPrefix, sandboxMap, chainInfo, nodeGenRefs);
  return { conv, attEntries, genEntries };
}

async function doScan(auto = false) {
  if (state.running) return;
  const mode = state.scopeMode;
  const fromVal = $('from').value, toVal = $('to').value;
  const dateFrom = fromVal ? new Date(fromVal).getTime() : 0;
  const dateTo = toVal ? new Date(toVal + 'T23:59:59').getTime() : Infinity;
  const includeArchived = PLATFORM === 'chatgpt' && $('archived').checked;
  const scanKey = `${fromVal}|${toVal}|${includeArchived}|${PLATFORM === 'gemini' ? $('gemScope').value : ''}`;
  if (state.scanKey && state.scanKey !== scanKey) state.scannedKeys.clear();
  state.scanKey = scanKey;
  $('scan').disabled = true;
  try {
    const ok = PLATFORM === 'gemini' ? true : await refreshProjects();
    let chosen = chosenProjects();
    if (PLATFORM === 'chatgpt' && mode === 'project' && !chosen.size) throw new Error('请至少勾选一个项目（或「根目录对话」）');
    let items = [];
    if (PLATFORM === 'gemini') {
      items = await geminiScanItems(dateFrom, dateTo);
      for (const c of items) if (c && c.id) state.metaCache.set(c.id, c);
      syncScopeFromCache('all');
      const drN = state.selected.size && [...state.selected].filter(id => (state.metaCache.get(id) || {})._dr).length;
      state.scannedOnce = true;
      const warnText = state.geminiWarn ? ' · ' + state.geminiWarn : '';
      setStatus(`${auto ? '已同步范围' : '扫描完成'}：${state.conversations.length} 条 Gemini 对话，已选 ${state.selected.size} 条${drN ? `（其中 ${drN} 条深度研究）` : ''}${warnText}`, state.geminiWarn ? 'warn' : 'ok');
      if (state.mainMode === 'files' && (!auto || state.conversations.length <= 30)) {
        await scanFileCatalog({ force: !auto, auto });
        return;
      }
      /* 后台识别候选 DR 对话（置顶或标题疑似研究/报告），不阻塞界面 */
      const cands = [...state.metaCache.values()].filter(c => !c._probed && !c._dr && (c._pinned || /研究|报告|调研|分析|research|report|study|review|brief|survey|论文|文献|白皮书/i.test(c.title || '')));
      if (cands.length) {
        const idSet = new Set(cands.map(c => c.id));
        setTimeout(async () => {
          try {
            const found = await probeDrFlags((done, total, hit) => {
              if (done % 5 === 0) setStatus(`后台识别深度研究报告：${done}/${total}，已发现 ${hit} 篇…`, 'info');
            }, c => idSet.has(c.id));
            if (found) {
              if ($('drOnly') && $('drOnly').checked) syncScopeFromCache('all');
              else { renderList(); updateSummary(); }
              const n = [...state.metaCache.values()].filter(c => c._dr).length;
              setStatus(`深度研究报告识别完成：共发现 ${n} 篇`, 'ok');
            }
          } catch (e) { console.warn(TAG, '后台 DR 识别失败', e); }
        }, 600);
      }
      return;
    }
    const projNameById = new Map(state.projects.map(p => [p.id, p.name]));
    const tagRoot = arr => arr.forEach(c => {
      if (!c._projectName && c.gizmo_id && projNameById.has(c.gizmo_id)) {
        c._projectName = projNameById.get(c.gizmo_id);
        c._projectId = c.gizmo_id;
      }
    });
    const fetchRoot = async () => {
      const r = await fetchAllList(dateFrom, dateTo, false);
      if (includeArchived) r.push(...await fetchAllList(dateFrom, dateTo, true));
      tagRoot(r);
      return r;
    };
    if (mode === 'project') {
      if (chosen.has('__root__')) { items.push(...await fetchRoot()); state.scannedKeys.add('__root__'); }
      for (const p of state.projects) {
        if (!chosen.has(p.id)) continue;
        try {
          const pItems = await fetchProjectList(p.id, dateFrom, dateTo);
          pItems.forEach(c => { c._projectName = p.name; c._projectId = p.id; });
          items.push(...pItems);
          state.scannedKeys.add(p.id);
        } catch (e) { console.warn(TAG, '项目扫描失败', p.name, e); state.failures.push({ id: p.id, title: '项目：' + p.name, reason: e.message }); }
      }
    } else {
      // 按对话 / 全部：先加载根目录与全部项目作为候选
      items.push(...await fetchRoot());
      for (const p of state.projects) {
        try {
          const pItems = await fetchProjectList(p.id, dateFrom, dateTo);
          pItems.forEach(c => { c._projectName = p.name; c._projectId = p.id; });
          items.push(...pItems);
          state.scannedKeys.add(p.id);
        } catch (e) { console.warn(TAG, '项目扫描失败', p.name, e); state.failures.push({ id: p.id, title: '项目：' + p.name, reason: e.message }); }
      }
      state.scannedKeys.add('__root__');
    }
    for (const c of items) if (c && c.id) state.metaCache.set(c.id, c);
    syncScopeFromCache(mode);
    const projCount = new Set(state.conversations.map(c => c._projectName).filter(Boolean)).size;
    state.scannedOnce = true;
    setStatus(`${auto ? '已同步范围' : '扫描完成'}：${state.conversations.length} 条对话${projCount ? `（涉及 ${projCount} 个项目）` : ''}，已选 ${state.selected.size} 条${mode === 'conversation' ? '（请逐条勾选需要导出的对话）' : ''}${ok ? `，共识别 ${state.projects.length} 个项目` : ''}`, 'ok');
    if (state.mainMode === 'files' && (!auto || state.conversations.length <= 30)) {
      await scanFileCatalog({ force: !auto, auto });
    }
  } catch (e) {
    setStatus('扫描失败：' + e.message, 'err');
  } finally { $('scan').disabled = false; setProgress(-1); }
}

/* 文件导出模式（已扫描文件清单时）：仅下载勾选的文件，保留完整来源对话映射 */
async function exportSelectedFileItems() {
  const chosenItems = state.fileItems.filter(it => state.fileSelected.has(it.uid));
  if (!chosenItems.length) { setStatus('请至少勾选一个要导出的文件', 'err'); return; }
  const concurrency = Math.max(1, Math.min(8, parseInt($('concurrency').value, 10) || 4));
  state.running = true; state.paused = false; state.cancelled = false; state.cancelArmed = false;
  state.backoff = 1; state.startTime = Date.now();
  state.zipFiles = []; state.failures = []; state.fileWarnings = [];
  state.genFileCount = 0; state.doneCount = 0; state.totalCount = chosenItems.length;
  state.lastZip = null;
  if ($('redownload')) $('redownload').hidden = true;
  $('start').disabled = true; $('pause').disabled = false; $('cancel').disabled = false;
  $('pause').hidden = false; $('cancel').hidden = false;
  $('cancel').textContent = '取消';
  setProgress(0, `正在下载文件 0/${chosenItems.length}`);
  try {
    const results = new Array(chosenItems.length);
    let cursor = 0;
    const worker = async () => {
      while (cursor < chosenItems.length) {
        if (state.cancelled) return;
        await checkPause();
        const i = cursor++, it = chosenItems[i];
        try {
          if (concurrency > 1 && it.data == null) await sleep((40 + Math.random() * 80) * state.backoff);
          const bin = await resolveFileItemBytes(it);
          const fname = inferDisplayFileName(bin.name || it.name, bin.mime || it.mime, it.kind, i);
          results[i] = { ok: true, it, fname, data: bin.bytes };
        } catch (e) {
          if (e.message === '__CANCELLED__') throw e;
          results[i] = { ok: false };
          state.fileWarnings.push({ id: it.convId, title: it.convTitle, name: it.name, reason: e.message });
        }
        state.doneCount++;
        setProgress(state.doneCount / state.totalCount * 100, `已下载 ${state.doneCount}/${state.totalCount} 个文件`);
        setStatus(`正在导出所选文件：${state.doneCount}/${state.totalCount}${state.fileWarnings.length ? ` · 跳过 ${state.fileWarnings.length} 个` : '…'}`);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, chosenItems.length) }, () => worker()));
    if (state.cancelled) throw new Error('__CANCELLED__');

    const used = new Set(), manifestRows = [];
    for (const r of results) {
      if (!r || !r.ok) continue;
      const it = r.it;
      const proj = PLATFORM === 'gemini' ? 'Gemini 对话' : (it.projectName && it.projectName !== '根目录' ? safeName(it.projectName) : '_No Project');
      const subDir = it.kind === 'attachment' ? 'attachments' : it.kind === 'dr' ? 'deep-research' : 'generated';
      const relPath = uniquePath(`${proj}/${safeName(it.convTitle || 'untitled')}_${it.convId.slice(0, 8)}/${subDir}/${r.fname}`, used);
      state.zipFiles.push({ name: relPath, data: r.data });
      if (it.kind !== 'attachment') state.genFileCount++;
      manifestRows.push({
        name: r.fname, path: relPath, kind: it.kind, kindLabel: it.kindLabel,
        convId: it.convId, convTitle: it.convTitle, convUrl: it.convUrl, project: it.projectName
      });
    }
    const stamp = new Date().toISOString().slice(0, 10);
    state.zipFiles.push({ name: '文件清单.md', data: buildFileManifestMd(manifestRows, stamp) });
    const durationSec = Math.round((Date.now() - state.startTime) / 1000);
    state.zipFiles.push({
      name: '_export-report.json',
      data: JSON.stringify({
        exported_at: new Date().toISOString(), duration_sec: durationSec,
        mode: 'files', total_files: chosenItems.length, succeeded_files: manifestRows.length,
        failed_files: state.fileWarnings.length, model_output_files: state.genFileCount,
        files: manifestRows, file_warnings: state.fileWarnings
      }, null, 2)
    });
    const blob = await createZip(state.zipFiles);
    const zipName = `${PLATFORM}-files-${stamp}.zip`;
    state.lastZip = { blob, name: zipName };
    if ($('redownload')) {
      $('redownload').textContent = `⬇ 保存 ZIP (${(blob.size / 1048576).toFixed(1)}MB)`;
      $('redownload').hidden = false;
    }
    dl(blob, zipName);
    markExported([...new Set(manifestRows.map(r => r.convId))]);
    renderList();
    const wTxt = state.fileWarnings.length ? `，${state.fileWarnings.length} 个跳过（如 ${state.fileWarnings[0]?.reason || '下载失败'}）` : '';
    setStatus(`文件导出完成：${manifestRows.length}/${chosenItems.length} 个文件 · ${durationSec} 秒 · ZIP ${(blob.size / 1048576).toFixed(2)} MB${wTxt}（含来源对话清单）`, state.fileWarnings.length ? 'warn' : 'ok');
  } catch (e) {
    setStatus(e.message === '__CANCELLED__' ? '已取消导出' : '文件导出失败：' + e.message, 'err');
  } finally {
    state.running = false; state.cancelArmed = false;
    setProgress(-1);
    $('start').disabled = false; $('pause').disabled = true; $('cancel').disabled = true;
    $('pause').hidden = true; $('cancel').hidden = true;
    $('pause').textContent = '暂停'; $('cancel').textContent = '取消';
    updateSummary();
  }
}

async function doExport({ retry = false, confirmed = false, ids = null } = {}) {
  if (state.running) return;
  clearTimeout(state.autoScanTimer);
  const isFiles = state.mainMode === 'files';
  if (isFiles && !retry && !ids && (state.fileItems.length > 0 || state.fileCatalogByConv.size > 0)) {
    return exportSelectedFileItems();
  }
  const fmts = isFiles ? [] : [...root.querySelectorAll('.fmt:checked')].map(e => e.value);
  if (!isFiles && !fmts.length) { setStatus('请至少选择一种导出格式', 'err'); return; }
  if (isFiles && !$('fileModeGen').checked && !$('fileModeAtt').checked) { setStatus('请至少勾选「模型生成文件」或「上传附件」', 'err'); return; }
  let list;
  if (retry) {
    list = (state.retryIds || []).map(id => state.metaCache.get(id)).filter(Boolean);
    if (!list.length) { setStatus('没有可重试的失败对话', 'warn'); return; }
  } else if (ids && ids.length) {
    list = ids.map(id => state.metaCache.get(id) || state.conversations.find(c => c.id === id) || { id, title: '', _projectName: '' });
  } else {
    // 按项目模式：导出前强制以当前勾选项目为准，未扫描过的项目自动补扫
    if (PLATFORM === 'chatgpt' && state.scopeMode === 'project') {
      const chosen = chosenProjects();
      if (!chosen.size) { setStatus('请至少勾选一个项目（或「根目录对话」）', 'err'); return; }
      if ([...chosen].some(id => !state.scannedKeys.has(id))) {
        setStatus('正在补扫新勾选的项目…', 'info');
        await doScan(true);
      }
      syncScopeFromCache('project');
    }
    const chosen = chosenProjects();
    list = state.conversations.filter(c => state.selected.has(c.id) &&
      (PLATFORM === 'gemini' || state.scopeMode !== 'project' || inChosen(c, chosen)));
    if (!list.length) { setStatus('没有选中的对话（当前项目范围内无已勾选对话）', 'err'); return; }
    // 批量确认门槛（Nielsen #5 错误预防）：大批量时明确条数与影响范围
    if (!confirmed && list.length > 50) {
      $('confirmText').textContent = isFiles
        ? `将导出 ${list.length} 条对话中的模型文件（${$('concurrency').value} 并发）`
        : `将导出 ${list.length} 条对话（${fmts.map(x => x.toUpperCase()).join('/')} · ${$('concurrency').value} 并发）`;
      $('confirmBar').classList.add('show');
      setStatus('请确认导出范围后再开始', 'warn');
      return;
    }
  }
  $('confirmBar').classList.remove('show');
  $('confirmText').textContent = '';
  $('failBox').classList.remove('show');
  const opt = { frontmatter: $('frontmatter').checked, meta: true,
    attachments: isFiles ? $('fileModeAtt').checked : $('attachments').checked,
    genFiles: isFiles ? $('fileModeGen').checked : $('genFiles').checked };
  const pack = $('pack').value;
  const concurrency = Math.max(1, Math.min(8, parseInt($('concurrency').value, 10) || 4));
  state.lastRun = { list, opt, pack, fmts };
  state.running = true; state.paused = false; state.cancelled = false; state.cancelArmed = false;
  state.backoff = 1; state.concurrencyCap = 99; state.startTime = Date.now();
  state.zipFiles = []; state.merged = []; state.failures = []; state.qualityWarnings = [];
  state.genFileCount = 0; state.fileWarnings = []; state.doneCount = 0; state.totalCount = list.length;
  state.lastZip = null;
  if ($('redownload')) $('redownload').hidden = true;
  $('start').disabled = true; $('pause').disabled = false; $('cancel').disabled = false;
  $('pause').hidden = false; $('cancel').hidden = false;
  $('cancel').textContent = '取消';
  setProgress(0, `已处理 0/${list.length} · 准备中`);
  try {
    const results = new Array(list.length);
    let cursor = 0;
    const worker = async () => {
      while (cursor < list.length) {
        if (state.cancelled) return;
        await checkPause();
        const i = cursor++, meta = list[i];
        try {
          if (concurrency > 1) await sleep((60 + Math.random() * 140) * state.backoff);
          const proj = PLATFORM === 'gemini' ? 'Gemini 对话'
            : ((meta._projectName || '') ? safeName(meta._projectName) : '_No Project');
          const base = `${proj}/${safeName(meta.title || 'untitled')}_${meta.id.slice(0, 8)}`;
          const attPrefix = pack === 'files' ? 'attachments/' : `attachments/${base}/`;
          const genRefPrefix = pack === 'files' ? 'generated/' : `generated/${base}/`;
          const { conv, attEntries, genEntries } = await platformConversation(meta, attPrefix, concurrency,
            { genRefPrefix, attachments: opt.attachments, genFiles: opt.genFiles });
          if (!conv || !conv.messages.length) throw new Error('无可导出的消息节点');
          const files = [];
          if (!isFiles && pack === 'files') {
            for (const f of fmts) {
              const ext = f === 'md' ? 'md' : f === 'html' ? 'html' : f === 'json' ? 'json' : 'txt';
              files.push({ name: `${base}.${ext}`, data: renderFormat(conv, f, opt) });
            }
          }
          if (!isFiles) {
            const mdOut = files.find(f => f.name.endsWith('.md')) || { data: renderFormat(conv, 'md', opt) };
            const qw = qualityCheck(mdOut.data);
            if (qw.length) state.qualityWarnings.push({ id: meta.id, title: meta.title, issues: qw });
          }
          results[i] = { ok: true, conv, files, attEntries, genEntries, proj, base };
        } catch (e) {
          if (e.message === '__CANCELLED__') throw e;
          results[i] = { ok: false };
          state.failures.push({ id: meta.id, title: meta.title, reason: e.message });
          console.warn(TAG, '单条导出失败', meta.id, e);
        }
        state.doneCount++;
        const elapsed = Math.max((Date.now() - state.startTime) / 1000, 0.2);
        const rate = state.doneCount / elapsed;
        const etaSec = Math.ceil((state.totalCount - state.doneCount) / Math.max(rate, 0.01));
        const eta = etaSec >= 60 ? `${Math.floor(etaSec / 60)} 分 ${etaSec % 60} 秒` : `${etaSec} 秒`;
        setProgress(state.doneCount / state.totalCount * 100, `${state.doneCount}/${state.totalCount} · 约剩 ${eta}`);
        setStatus(`正在导出（${concurrency} 并发）${state.failures.length ? ` · 已失败 ${state.failures.length} 条` : '…'}`);
        if (concurrency === 1) await smartDelay('DETAIL');
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, () => worker()));
    if (state.cancelled) throw new Error('__CANCELLED__');
    // 按原始顺序汇总，避免并发文件名去重竞态
    const used = new Set(), records = [], fileIndex = [];
    for (const r of results) {
      if (!r || !r.ok) continue;
      const paths = [];
      if (pack === 'files') {
        for (const f of r.files) {
          const actual = uniquePath(f.name, used);
          state.zipFiles.push({ name: actual, data: f.data });
          if (f.name.endsWith('.md')) r.mdFile = actual;
        }
        for (const a of r.attEntries) {
          const actual = uniquePath(`${r.base}/${a.ref}`, used);
          state.zipFiles.push({ name: actual, data: a.data });
          paths.push(actual);
        }
        for (const a of (r.genEntries || [])) {
          const actual = uniquePath(`${r.base}/${a.ref}`, used);
          state.zipFiles.push({ name: actual, data: a.data });
          state.genFileCount++;
          paths.push(actual);
        }
      } else {
        state.merged.push({ conv: r.conv, attEntries: r.attEntries, genEntries: r.genEntries || [], proj: r.proj, base: r.base });
        for (const a of r.attEntries) paths.push(a.ref);
        for (const a of (r.genEntries || [])) paths.push(a.ref);
      }
      if (isFiles) fileIndex.push({
        convId: r.conv.id, title: r.conv.title,
        convUrl: PLATFORM === 'gemini' ? `https://gemini.google.com/app/${r.conv.id}` : `https://chatgpt.com/c/${r.conv.id}`,
        project: r.proj, paths
      });
      records.push({ ok: true, id: r.conv.id, title: r.conv.title, project: r.proj, file: r.mdFile || '' });
    }
    for (const f of state.failures) records.push({ ok: false, id: f.id, title: f.title, reason: f.reason });
    const stamp = new Date().toISOString().slice(0, 10);
    setStatus('正在生成 ZIP…');
    if (pack === 'merged') {
      const usedM = new Set(), items = state.merged.map(x => x.conv);
      for (const f of fmts) {
        const ext = f === 'md' ? 'md' : f === 'html' ? 'html' : f === 'json' ? 'json' : 'txt';
        let content;
        if (f === 'json') content = JSON.stringify(items.map(c => JSON.parse(toJson(c))), null, 2) + '\n';
        else if (f === 'html') {
          const nav = items.map((c, i) => `<a href="#c${i}">${esc(c.title)}</a>`).join('');
          const body = `<nav style="border-bottom:1px solid #e5eaf2;padding-bottom:14px;margin-bottom:30px"><strong>共 ${items.length} 条对话</strong><br>${nav}</nav>` +
            items.map((c, i) => `<section id="c${i}">${mdToHtml(toMarkdown(c, { ...opt, frontmatter: false }))}</section><hr>`).join('\n');
          content = htmlDoc(`${PLATFORM_LABEL} 对话合集 (${items.length})`, body);
        } else content = items.map(c => renderFormat(c, f, opt)).join('\n\n' + '='.repeat(60) + '\n\n');
        state.zipFiles.push({ name: uniquePath(`${PLATFORM}-export-${stamp}.${ext}`, usedM), data: content });
      }
      if (opt.attachments) for (const { attEntries } of state.merged) {
        for (const a of attEntries) state.zipFiles.push({ name: uniquePath(a.ref, usedM), data: a.data });
      }
      if (opt.genFiles) for (const { genEntries } of state.merged) {
        for (const a of genEntries) {
          state.zipFiles.push({ name: uniquePath(a.ref, usedM), data: a.data });
          state.genFileCount++;
        }
      }
    }
    if (pack === 'merged' && fmts.includes('md')) {
      const mergedMd = `${PLATFORM}-export-${stamp}.md`;
      records.forEach(r => { if (r.ok) r.file = mergedMd; });
    }
    if (isFiles) {
      const rows = [];
      for (const g of fileIndex) {
        for (const p of g.paths) {
          const kindLabel = p.includes('/attachments/') ? '上传附件' : p.endsWith('.md') ? '深度研究/文档' : '模型文件';
          rows.push({ path: p, kindLabel, convId: g.convId || '', convTitle: g.title, convUrl: g.convUrl || '', project: g.project });
        }
      }
      state.zipFiles.push({ name: '文件清单.md', data: buildFileManifestMd(rows, stamp) });
    } else state.zipFiles.push({ name: 'index.md', data: buildIndexMd(records, stamp) });
    const durationSec = Math.round((Date.now() - state.startTime) / 1000);
    state.zipFiles.push({
      name: '_export-report.json',
      data: JSON.stringify({
        exported_at: new Date().toISOString(), duration_sec: durationSec, total: state.totalCount,
        succeeded: state.totalCount - state.failures.length, failed: state.failures.length,
        mode: isFiles ? 'files' : 'conversation',
        formats: fmts, projects: state.projects, failures: state.failures,
        quality_warnings: state.qualityWarnings,
        model_output_files: state.genFileCount, file_warnings: state.fileWarnings
      }, null, 2)
    });
    const blob = await createZip(state.zipFiles);
    const zipName = `${PLATFORM}-${isFiles ? 'files' : 'export'}-${stamp}.zip`;
    state.lastZip = { blob, name: zipName };
    if ($('redownload')) {
      $('redownload').textContent = `⬇ 保存 ZIP (${(blob.size / 1048576).toFixed(1)}MB)`;
      $('redownload').hidden = false;
    }
    dl(blob, zipName);
    markExported(records.filter(r => r.ok).map(r => r.id));
    renderList();
    if (state.failures.length) {
      state.retryIds = state.failures.map(f => f.id);
      $('failSummary').textContent = `${state.failures.length} 条未导出`;
      setHTML($('failList'), state.failures.slice(0, 20).map(f => `<div title="${esc(f.reason)}">${esc(f.title || f.id)} — ${esc(f.reason)}</div>`).join('') +
        (state.failures.length > 20 ? `<div>… 其余 ${state.failures.length - 20} 条详见 ZIP 内 _export-report.json</div>` : ''));
      $('failBox').classList.add('show');
    } else { state.retryIds = null; $('failBox').classList.remove('show'); }
    const qTxt = state.qualityWarnings.length ? `，${state.qualityWarnings.length} 条内容有质量提示` : '';
    const fTxt = state.genFileCount ? `，含 ${state.genFileCount} 个模型输出文件` : '';
    let wTxt = '';
    if (state.fileWarnings.length) {
      const topReason = state.fileWarnings[0]?.reason || '下载失败';
      wTxt = `，${state.fileWarnings.length} 个文件跳过（如 ${topReason}，详见 _export-report.json）`;
    }
    const prefix = isFiles ? '模型文件导出完成' : '导出完成';
    setStatus(`${prefix}：${state.totalCount - state.failures.length}/${state.totalCount} 条 · ${durationSec} 秒 · ZIP ${(blob.size / 1048576).toFixed(2)} MB${fTxt}${wTxt}（若未自动保存请点「⬇ 保存 ZIP」）${qTxt}`, (state.failures.length || state.fileWarnings.length) ? 'warn' : 'ok');
  } catch (e) {
    setStatus(e.message === '__CANCELLED__' ? '已取消导出（未生成 ZIP，已完成的对话未打包）' : '导出失败：' + e.message, 'err');
  } finally {
    state.running = false; state.merged = null; state.cancelArmed = false;
    setProgress(-1);
    $('start').disabled = false; $('pause').disabled = true; $('cancel').disabled = true;
    $('pause').hidden = true; $('cancel').hidden = true;
    $('pause').textContent = '暂停'; $('cancel').textContent = '取消';
    updateSummary();
  }
}
$('addConv').onclick = addConversationById;
$('convUrl').onkeydown = e => { if (e.key === 'Enter') addConversationById(); };
$('addCurrent').onclick = () => {
  const cid = currentChatId();
  if (!cid) { setStatus('当前页面不是对话页', 'warn'); return; }
  $('convUrl').value = cid;
  addConversationById();
};
/* ---------- Deep Research 报告操作（仅 Gemini） ---------- */
function renderDrSelector(reports, activeTitle = '') {
  const sel = $('drSelect');
  if (!sel) return;
  if (!reports || reports.length <= 1) { sel.hidden = true; return; }
  setHTML(sel, reports.map((r, i) => `<option value="${i}">${esc(r.title)}（${(r.markdown.length / 1024).toFixed(1)} KB · ${r.from === 'DOM' ? '面板' : 'RPC'}）</option>`).join(''));
  const hit = activeTitle ? reports.findIndex(r => r.title === activeTitle) : 0;
  sel.value = String(hit >= 0 ? hit : 0);
  sel.hidden = false;
}
async function drDetect(quiet = false, forceFresh = false) {
  if (PLATFORM !== 'gemini') return null;
  const cid = currentChatId();
  const metaTitle = (state.metaCache.get(cid) || {}).title || '';
  /* 1) 先读取 RPC 数据，掌握本对话是否含 DR 报告及目标报告标题 */
  let conv = null, rpcReports = [], placeholderTitles = [];
  if (cid) {
    try {
      const res = await platformConversation({ id: cid, title: metaTitle },
        'attachments/', 1, { attachments: false, genFiles: false, forceFresh });
      conv = res.conv;
      rpcReports = drListFromConversation(conv);
      placeholderTitles = (conv._drDocs || []).filter(d => d && d.placeholder).map(d => d.title).filter(Boolean);
    } catch (e) { console.warn(TAG, '报告 RPC 检测失败', e); }
  }
  /* 2) 按目标标题（DR 文档标题 > 会话标题）在 DOM 中精准定位专用报告面板 */
  const expectedTitle = placeholderTitles[0] || (rpcReports[0] && rpcReports[0].title) || metaTitle;
  let domRep = null;
  try { domRep = await drExtractDOM(expectedTitle); } catch (e) { console.warn(TAG, '报告 DOM 提取失败', e); }

  /* 3) 汇总全部可选报告，优先用户已选报告 / 专用报告面板 DOM / RPC 报告文档，绝不误用普通聊天输出 */
  const selEl = $('drSelect');
  const prevIdx = (selEl && !selEl.hidden && selEl.value !== '') ? parseInt(selEl.value, 10) : -1;
  const prevTitle = (prevIdx >= 0 && state.drReports[prevIdx]) ? state.drReports[prevIdx].title : '';
  const chosenRpcIdx = prevTitle ? rpcReports.findIndex(r => r.title === prevTitle) : -1;
  let rep = null;
  if (conv) {
    if (drIsReportConv(conv) || (domRep && domRep.domTier !== 'generic')) {
      rep = drFromConversation(conv, domRep, chosenRpcIdx);
      if (!rep) {
        await drResolvePlaceholder(conv);
        rpcReports = drListFromConversation(conv);
        const retryIdx = prevTitle ? rpcReports.findIndex(r => r.title === prevTitle) : -1;
        rep = drFromConversation(conv, domRep, retryIdx);
      }
    }
    const cached = state.metaCache.get(cid);
    if (cached && rep) cached._dr = true;
  }
  if (!rep && domRep && (domRep.domTier !== 'generic' || !placeholderTitles.length)) {
    rep = drFromConversation(null, domRep);
  }
  if (rep && rep.from === 'DOM') drCacheSave(rep, cid);
  if (!rep) {
    const convTitle = expectedTitle || String(document.title || '').replace(/^\u200e?\s*Gemini\s*[-–|]\s*/i, '');
    const cached = drCacheLookup(cid, convTitle) || await drRequestFromTabs(cid, convTitle, 3500);
    if (cached) rep = drFromConversation(null, cached);
  }

  /* 合并多报告候选（若有多个 DR 报告则展示选择器） */
  const allReports = [...rpcReports];
  if (rep && rep.from === 'DOM' && !allReports.some(r => r.title === rep.title)) allReports.unshift(rep);
  allReports.forEach(r => { if (r) r.chatId = cid; });
  if (rep) rep.chatId = cid;
  state.drReports = allReports;
  renderDrSelector(allReports, rep ? rep.title : '');
  state.drReport = rep;

  if (rep) {
    const src = rep.from === 'DOM' ? '报告面板 DOM' : 'RPC 报告文档';
    const multi = allReports.length > 1 ? `（共检测到 ${allReports.length} 篇，可在上方切换）` : '';
    $('drStatus').textContent = `已定位报告「${rep.title}」：${rep.markdown.length} 字符，引用 ${rep.citations} 处、来源 ${rep.sources} 个（${src}，仅报告正文）${multi}`;
    if (!quiet) setStatus(`已精准定位 Deep Research 报告「${rep.title}」，可直接导出 MD / PDF`, 'ok');
  } else if (placeholderTitles.length || (conv && conv._drDocs && conv._drDocs.length)) {
    const tName = placeholderTitles[0] ? `「${placeholderTitles[0]}」` : '';
    $('drStatus').textContent = `检测到本对话含 Deep Research 报告${tName}，但接口仅返回占位链接；请在页面中点开该篇报告的正文面板后再点「检测当前报告 / 导出 MD / PDF」（已拦截普通聊天输出，避免误导出）。`;
    if (!quiet) setStatus(`请先在 Gemini 页面中打开报告${tName}正文面板后再导出`, 'warn');
  } else {
    $('drStatus').textContent = '未检测到当前页 Deep Research 报告；请打开目标报告页面后点击「检测当前报告」，或扫描后批量导出。';
    if (!quiet) setStatus('当前页未检测到可导出的 Deep Research 报告', 'warn');
  }
  return rep;
}
if ($('drSelect')) {
  $('drSelect').onchange = () => {
    const idx = parseInt($('drSelect').value, 10);
    const r = state.drReports[idx];
    if (r) {
      state.drReport = r;
      state.drSelectedByUser = true;
      const src = r.from === 'DOM' ? '报告面板 DOM' : 'RPC 报告文档';
      $('drStatus').textContent = `已选择报告「${r.title}」：${r.markdown.length} 字符，引用 ${r.citations} 处、来源 ${r.sources} 个（${src}，仅报告正文）`;
    }
  };
}
$('drDetect').onclick = () => { state.drSelectedByUser = false; drDetect(false, true); };
$('drMd').onclick = async () => {
  try {
    setStatus('正在定位并提取 Deep Research 报告…', 'info');
    const keepChosen = state.drReport && state.drReport.chatId === currentChatId() && (state.drSelectedByUser || state.drReports.length > 1);
    const r = keepChosen ? state.drReport : await drDetect(true, true);
    if (!r) { setStatus('未定位到可导出的报告正文；请先在页面中打开目标报告面板后重试', 'err'); return; }
    drDownloadMd(r);
    setStatus(`已导出报告 MD：${r.title}（${(r.markdown.length / 1024).toFixed(1)} KB）`, 'ok');
  } catch (e) { setStatus('报告 MD 导出失败：' + e.message, 'err'); }
};
$('drPdf').onclick = async () => {
  try {
    setStatus('正在定位并准备报告 PDF…', 'info');
    const keepChosen = state.drReport && state.drReport.chatId === currentChatId() && (state.drSelectedByUser || state.drReports.length > 1);
    const r = keepChosen ? state.drReport : await drDetect(true, true);
    if (!r) { setStatus('未定位到可导出的报告正文；请先在页面中打开目标报告面板后重试', 'err'); return; }
    if (drPrintReports([r])) setStatus(`已在打印窗口打开报告「${r.title}」，请选择「另存为 PDF」保存`, 'ok');
  } catch (e) { setStatus('报告 PDF 导出失败：' + e.message, 'err'); }
};
$('drBatchMd').onclick = async () => {
  if (state.running) return;
  try {
    setStatus('正在批量提取 Deep Research 报告…', 'info');
    const reports = await drCollectSelected();
    const used = new Set(), files = [];
    for (const r of reports) files.push({ name: uniquePath(safeName(r.title) + '.md', used), data: r.markdown });
    files.push({ name: '_dr-report.json', data: JSON.stringify({ exported_at: new Date().toISOString(), count: reports.length, failures: state.failures, unresolved: state.drUnresolved || [] }, null, 2) });
    const blob = await createZip(files);
    const zipName = `gemini-deep-research-${new Date().toISOString().slice(0, 10)}.zip`;
    state.lastZip = { blob, name: zipName };
    if ($('redownload')) {
      $('redownload').textContent = `⬇ 保存 ZIP (${(blob.size / 1048576).toFixed(1)}MB)`;
      $('redownload').hidden = false;
    }
    dl(blob, zipName);
    const extra = (state.failures.length ? `，失败 ${state.failures.length} 条` : '') + (state.drUnresolved?.length ? `，占位未取到正文 ${state.drUnresolved.length} 篇` : '');
    setStatus(`批量报告 MD 完成：${reports.length} 篇，ZIP ${(blob.size / 1048576).toFixed(2)} MB${extra}`, (state.failures.length || state.drUnresolved?.length) ? 'warn' : 'ok');
  } catch (e) { setStatus('批量报告 MD 导出失败：' + e.message, 'err'); }
};
$('drBatchPdf').onclick = async () => {
  if (state.running) return;
  try {
    setStatus('正在批量准备 Deep Research 报告 PDF…', 'info');
    const reports = await drCollectSelected();
    if (drPrintReports(reports)) setStatus(`已打开 ${reports.length} 篇纯净报告的合并打印窗口，请选择「另存为 PDF」${state.drUnresolved?.length ? `（另有 ${state.drUnresolved.length} 篇仅返回占位链接，需打开对应报告页导出）` : ''}`, state.drUnresolved?.length ? 'warn' : 'ok');
  } catch (e) { setStatus('批量报告 PDF 导出失败：' + e.message, 'err'); }
};
$('gemScope').onchange = () => {
  if (state.panelOpened && !state.running && !state.fileScanning) doScan(true);
  else updateSummary();
};
$('drOnly').onchange = async () => {
  if ($('drOnly').checked) {
    setStatus('正在识别深度研究报告（逐个读取对话内容）…', 'info');
    try {
      const found = await probeDrFlags((done, total, hit) => setStatus(`正在识别深度研究报告：${done}/${total}，已发现 ${hit} 篇…`, 'info'));
      setStatus(`深度研究报告识别完成：发现 ${found} 篇（含标题匹配）`, found ? 'ok' : 'warn');
    } catch (e) { console.warn(TAG, 'DR 识别失败', e); }
  }
  if (state.mainMode === 'files') state.fileKindFilter = $('drOnly').checked ? 'dr' : 'all';
  syncScopeFromCache('all');
};

loadDone();
loadPrefs();
updateScopeUI();
renderProjectOptions();
updateSummary();
if (PLATFORM === 'gemini' && state.mainMode === 'files') drDetect(true);
$('scan').onclick = () => doScan(false);
$('start').onclick = () => doExport();
if ($('redownload')) $('redownload').onclick = () => {
  if (!state.lastZip) return;
  dl(state.lastZip.blob, state.lastZip.name);
  toast('已重新触发保存：' + state.lastZip.name);
};
$('confirmYes').onclick = () => doExport({ confirmed: true });
$('confirmNo').onclick = () => { $('confirmBar').classList.remove('show'); $('confirmText').textContent = ''; setStatus('已返回，可调整范围或选项后重新开始'); };
$('retryFail').onclick = () => doExport({ retry: true });
$('failClose').onclick = () => $('failBox').classList.remove('show');
$('pause').onclick = () => {
  state.paused = !state.paused;
  $('pause').textContent = state.paused ? '继续' : '暂停';
  setStatus(state.paused ? '已暂停，点击「继续」恢复' : '继续导出…');
};
let cancelTimer = null;
$('cancel').onclick = () => {
  if (!state.cancelArmed) {
    state.cancelArmed = true;
    $('cancel').textContent = '确认取消?';
    setStatus(`取消将停止剩余任务且不生成 ZIP（已完成 ${state.doneCount}/${state.totalCount} 条），再次点击确认`, 'warn');
    clearTimeout(cancelTimer);
    cancelTimer = setTimeout(() => { state.cancelArmed = false; $('cancel').textContent = '取消'; }, 5000);
    return;
  }
  clearTimeout(cancelTimer);
  state.cancelled = true; state.paused = false;
};
/* 键盘快捷键：Alt+Shift+E 开关面板、Esc 关闭预览/面板、/ 聚焦搜索（Nielsen #7 / WCAG 2.1.1） */
document.addEventListener('keydown', e => {
  if (e.altKey && e.shiftKey && (e.key === 'E' || e.key === 'e')) {
    e.preventDefault();
    $('panel').hidden ? openPanel() : closePanel();
    return;
  }
  if (!$('preview').hidden && e.key === 'Escape') { e.preventDefault(); closePreview(); return; }
  if (!$('panel').hidden && e.key === 'Escape') {
    if (!$('optPanel').hidden) { e.preventDefault(); setOptOpen(false); return; }
    if (state.running) { setStatus('导出进行中，请先暂停或取消后再关闭', 'warn'); return; }
    e.preventDefault(); closePanel();
  } else if (!$('panel').hidden && e.key === '/' && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) {
    e.preventDefault(); $('search').focus();
  }
});
/* 面板拖动：避免遮挡 ChatGPT 内容（WCAG 2.4.11） */
(function enableDrag() {
  const head = $('panelHead'), panel = $('panel');
  head.addEventListener('mousedown', e => {
    if (e.target.closest('button') || e.button !== 0) return;
    const r = panel.getBoundingClientRect();
    host.setAttribute('data-dragged', '1');
    panel.style.left = r.left + 'px'; panel.style.top = r.top + 'px';
    panel.style.right = 'auto'; panel.style.bottom = 'auto';
    state.drag = { x: e.clientX, y: e.clientY, l: r.left, t: r.top };
    e.preventDefault();
  });
  document.addEventListener('mousemove', e => {
    if (!state.drag) return;
    const d = state.drag, r = panel.getBoundingClientRect();
    panel.style.left = Math.max(0, Math.min(innerWidth - r.width, d.l + e.clientX - d.x)) + 'px';
    panel.style.top = Math.max(0, Math.min(innerHeight - 44, d.t + e.clientY - d.y)) + 'px';
  });
  document.addEventListener('mouseup', () => { state.drag = null; });
  head.addEventListener('dblclick', e => {
    if (e.target.closest('button')) return;
    applyDock();
  });
})();

window.__CBE2__ = {
  PLATFORM, parseDetail, renderFormat, createZip, collectAttachments, isChatGptFileId, fidOfPart, fetchSignedOrDirect, extractContent, cleanText,
  conversationChain, collectGeneratedFiles, collectChatGptDeepResearch, collectGeminiMedia, fetchAttachment, fetchSandboxFile, fetchBinary,
  genFileName, mdFileRef, applyGenRefs, extFromMime, decodeDataUrl, platformConversation,
  extractConvFileEntries, scanFileCatalog, rebuildFileItems, visibleFileItems, downloadSingleFileItem, buildFileManifestMd,
  geminiDecode, geminiExtractBlocks, geminiToConversation, geminiFetchConversation, geminiListConversations, geminiCall, gResolveDoc,
  gField, gFindTurns, gParseGeminiTurn, geminiBl, geminiFsid,
  drReportRoot, drReportRootInfo, drExtractDOM, drFromConversation, drListFromConversation, drIsReportConv, drPrintReports, drDownloadMd,
  drIsPlaceholder, drLooksLikePlan, drStripFrontmatter, drStripNoiseSections, drStripLeadingTitle, drResolvePlaceholder, drFindMarkdownInDoc, drUnpackDocList, queryAllDeep, drCollectSelected, drDetect,
  drCacheSave, drCacheLookup, drRequestFromTabs, mdToHtml,
  qualityCheck, buildIndexMd, markExported, cmpSemver, checkScriptUpdate, dl, CBE_VERSION, CBE_IS_EXTENSION, UPDATE_URL,
  setMainMode, doExport,
  getFailures: () => state.failures,
  getFileWarnings: () => state.fileWarnings,
  getFileItems: () => state.fileItems,
  getFileSelected: () => [...state.fileSelected],
  getZipFiles: () => state.zipFiles,
  getDoneIds: () => [...state.doneIds]
};
})();
