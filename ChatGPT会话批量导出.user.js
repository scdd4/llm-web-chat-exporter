// ==UserScript==
// @name         ChatGPT 会话批量导出（直连已登录会话）
// @namespace    https://workbuddy.local/chatgpt-export
// @version      1.4.1
// @description  在已登录的 chatgpt.com 页面按项目多选或按对话逐条选择并导出 Markdown / HTML / JSON / TXT 与附件，打包 ZIP；全程本地处理，零外部依赖。
// @author       WorkBuddy
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(() => {
'use strict';

const TAG = '[ChatGPT批量导出]';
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
  zipFiles: [], merged: null, failures: [], doneCount: 0, totalCount: 0,
  fontStep: 0, listLimit: 100, sortBy: 'updated_desc',
  startTime: 0, lastRun: null, retryIds: null, drag: null, dock: 'left'
};
const FONT_SIZES = [15, 17, 19];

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
function dl(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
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
async function createZip(files) {
  const chunks = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const raw = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const comp = await deflateRaw(raw);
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
async function fetchAttachment(fileId) {
  const r = await api(`/backend-api/files/${encodeURIComponent(fileId)}/download`, {}, 2);
  if (!r.ok) return null;
  const ct = r.headers.get('content-type') || '';
  if (ct.includes('json')) {
    const j = await r.json();
    if (!j.download_url) return null;
    const fr = await fetch(j.download_url);
    return fr.ok ? new Uint8Array(await fr.arrayBuffer()) : null;
  }
  return new Uint8Array(await r.arrayBuffer());
}

/* ---------- 对话解析与格式化 ---------- */
function extractContent(content, attMap, attPrefix = 'attachments/') {
  if (!content) return '';
  if (typeof content === 'string') return cleanText(content);
  const ct = content.content_type || content.type || '';
  if (ct === 'thoughts' || ct === 'reasoning_recap' || ct === 'tool_uses' ||
      ct === 'tether_browsing_display' || ct === 'browsing') return '';
  const parts = content.parts;
  if (ct === 'text' && Array.isArray(parts)) return cleanText(parts.map(p => typeof p === 'string' ? p : (p?.text || '')).join(''));
  if (ct === 'multimodal_text' && Array.isArray(parts)) {
    return cleanText(parts.map(p => {
      if (typeof p === 'string') return p;
      if (p?.content_type === 'audio_transcription') return p.text || '';
      if (p?.content_type === 'image_asset_pointer' || p?.asset_pointer) {
        const fid = (p.asset_pointer || '').split('/').pop();
        const hit = attMap?.get(fid);
        return hit ? `![图片](<${attPrefix}${hit}>)` : `[图片: ${fid || 'asset'}]`;
      }
      return p?.text || (p?.content_type ? `[${p.content_type}]` : '');
    }).filter(Boolean).join('\n'));
  }
  if (ct === 'code') return `${FENCE}${content.language || ''}\n${content.text || ''}\n${FENCE}`;
  if (ct === 'execution_output') return `${FENCE}\n${content.text || ''}\n${FENCE}`;
  if (Array.isArray(parts)) return cleanText(parts.map(p => typeof p === 'string' ? p : (p?.text || '')).join(''));
  return cleanText(typeof content.text === 'string' ? content.text : '');
}
function parseDetail(detail, meta, attMap, attPrefix) {
  const mapping = detail.mapping || {};
  const ids = Object.keys(mapping);
  if (!ids.length) return null;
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
  const messages = [];
  let model = '';
  for (const node of chain) {
    const m = node.message;
    if (!m) continue;
    if (m.metadata?.is_visually_hidden_from_conversation) continue;
    const role = m.author?.role || 'unknown';
    if (role !== 'user' && role !== 'assistant') continue;
    if (m.recipient && m.recipient !== 'all' && m.recipient !== 'canvas:' && !String(m.recipient).startsWith('tool_')) continue;
    const text = extractContent(m.content, attMap, attPrefix).trim();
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
function collectAttachments(detail) {
  const list = [], seen = new Set();
  const visit = node => {
    const m = node?.message;
    if (!m) return;
    for (const a of (m.metadata?.attachments || [])) {
      if (a?.id && !seen.has(a.id)) {
        seen.add(a.id);
        list.push({ id: a.id, name: a.name || a.file_name || a.id, mime: a.mime_type || '' });
      }
    }
    for (const p of (m.content?.parts || [])) {
      const fid = p?.asset_pointer ? p.asset_pointer.split('/').pop() : (p?.file_id || p?.id);
      if (fid && !seen.has(fid)) {
        seen.add(fid);
        list.push({ id: fid, name: p?.name || fid, mime: p?.content_type || '' });
      }
    }
  };
  if (detail.mapping) for (const k in detail.mapping) visit(detail.mapping[k]);
  return list;
}
function frontmatter(c) {
  const lines = ['---', `title: ${escYaml(c.title)}`, `source: ${escYaml('https://chatgpt.com/c/' + c.id)}`];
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
    const who = m.role === 'user' ? '用户' : 'ChatGPT';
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
    const who = m.role === 'user' ? 'User' : 'ChatGPT';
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
  const inline = s => s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/!\[([^\]]*)\]\((&lt;[^)]*?&gt;|[^)\s]+)\)/g, (_, alt, src) => `<img alt="${alt}" src="${src.replace(/^&lt;|&gt;$/g, '').replace(/&amp;/g, '&')}" style="max-width:100%">`)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const blocks = []; let buf = [], inList = false, inQuote = false, inTable = false;
  const flush = () => {
    if (inList) { blocks.push('</ul>'); inList = false; }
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
      if (inQuote || inTable) flush();
      if (!inList) { blocks.push('<ul>'); inList = true; }
      blocks.push(`<li>${inline(line.replace(/^\s*[-*+]\s+/, ''))}</li>`); continue;
    }
    if (/^>\s?/.test(line)) {
      if (inList || inTable) flush();
      if (!inQuote) { blocks.push('<blockquote>'); inQuote = true; }
      blocks.push(inline(line.replace(/^>\s?/, ''))); continue;
    }
    if (/^\|.*\|$/.test(line)) {
      if (/^\|[\s:|-]+\|$/.test(line)) continue;
      if (inList || inQuote) flush();
      if (!inTable) { blocks.push('<table><tbody>'); inTable = true; }
      blocks.push('<tr>' + line.split('|').slice(1, -1).map(c => `<td>${inline(c.trim())}</td>`).join('') + '</tr>'); continue;
    }
    if (/^---+$/.test(line.trim())) { flush(); blocks.push('<hr>'); continue; }
    if (inList || inQuote || inTable) flush();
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

/* ---------- Shadow DOM 界面（大字号 / 高对比 / 宽面板） ---------- */
const host = document.createElement('div');
host.id = 'cbe2-host';
host.style.cssText = 'all:initial;position:fixed;z-index:2147483000;top:0;left:0;';
const root = host.attachShadow({ mode: 'closed' });
root.innerHTML = `
<style>
:host{--fs:15px;all:initial;color-scheme:dark;font:var(--fs)/1.6 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:#f2f5fa}
*{box-sizing:border-box}
#fab{position:fixed;background:#10a37f;color:#fff;border:0;border-radius:99px;padding:12px 20px;font:inherit;font-weight:650;font-size:.95em;cursor:pointer;box-shadow:0 6px 24px rgba(0,0,0,.45);transition:padding .12s,border-radius .12s}
#fab:hover{background:#0d8c6d}
#panel{position:fixed;width:min(680px,calc(100vw - 84px));max-width:calc(100vw - 36px);height:min(820px,calc(100vh - 84px));background:#151b26;border:1px solid #3b475c;border-radius:14px;box-shadow:0 18px 60px rgba(0,0,0,.6);display:flex;flex-direction:column;overflow:hidden}
#panel[hidden]{display:none}
/* 悬浮停靠位置：默认左侧贴边细标签，避开对话输入框与发送按钮 */
:host([data-dock="left"]) #fab{left:0;top:50%;right:auto;bottom:auto;transform:translateY(-50%);writing-mode:vertical-rl;text-orientation:upright;letter-spacing:3px;border-radius:0 10px 10px 0;padding:16px 9px;font-size:.86em}
:host([data-dock="left"]) #panel{left:42px;top:64px;right:auto;bottom:auto}
:host([data-dock="topright"]) #fab{right:18px;top:64px;left:auto;bottom:auto}
:host([data-dock="topright"]) #panel{right:18px;top:116px;left:auto;bottom:auto}
:host([data-dock="topleft"]) #fab{left:18px;top:64px;right:auto;bottom:auto}
:host([data-dock="topleft"]) #panel{left:18px;top:116px;right:auto;bottom:auto}
:host([data-dock="bottomleft"]) #fab{left:18px;bottom:18px;right:auto;top:auto}
:host([data-dock="bottomleft"]) #panel{left:18px;bottom:74px;right:auto;top:auto}
header{padding:14px 18px;background:#1d2432;border-bottom:1px solid #3b475c;display:flex;align-items:center;gap:12px}
header b{font-size:1.08em;letter-spacing:.2px}header .sp{flex:1}.hint{color:#a9b6cc;font-size:.82em}
button{font:inherit;font-size:.92em;cursor:pointer;border:1px solid #46536b;background:#283244;color:#f2f5fa;border-radius:8px;padding:8px 13px;transition:.12s}
button:hover:not(:disabled){border-color:#6ca0ff;color:#a9c7ff}button:disabled{opacity:.45;cursor:not-allowed}
button.primary{background:#2563eb;border-color:#2563eb;color:#fff;font-weight:650}button.primary:hover:not(:disabled){background:#1d4ed8;color:#fff}
button.sm{padding:5px 11px;font-size:.84em}button.ghost{background:transparent}
input,select{font:inherit;font-size:.92em;background:#0f141d;color:#f2f5fa;border:1px solid #46536b;border-radius:8px;padding:8px 11px;outline:none}
input:focus,select:focus{border-color:#6ca0ff}
input[type=checkbox]{width:16px;height:16px;accent-color:#4f8cff;cursor:pointer}label{display:inline-flex;align-items:center;gap:6px;cursor:pointer;user-select:none}
#cfg{padding:14px 18px;border-bottom:1px solid #3b475c;display:flex;flex-direction:column;gap:11px;background:#19202c}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.row .lbl{color:#a9b6cc;font-size:.86em;min-width:52px}
#cfg input[type=date]{width:148px}#cfg select{flex:1;min-width:180px}
#cfg .datewrap{display:flex;align-items:center;gap:8px;flex:1;min-width:260px}
.tabs{display:inline-flex;gap:5px;background:#0f141d;padding:4px;border-radius:9px;border:1px solid #46536b}
.tabs button{border:0;background:transparent;padding:7px 15px;font-weight:600;color:#b6c2d6}
.tabs button.on{background:#2563eb;color:#fff}
.tabs button:hover:not(.on){color:#fff;background:#283244}
#projBox,#convBox{display:none;background:#121824;border:1px solid #3b475c;border-radius:9px;padding:10px 12px}
#projBox.show,#convBox.show{display:block}
#projList{max-height:142px;overflow:auto;display:flex;flex-direction:column;gap:5px;margin:8px 0 4px}
#projList label{padding:5px 7px;border-radius:6px;background:#1b2433;cursor:pointer}
#projList label:hover{background:#263348}
#projList .pname{font-weight:600}#projList .pcount{color:#a9b6cc;font-size:.82em;margin-left:8px}
#convUrl{flex:1;min-width:240px}
.pickerHead{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
#tools{padding:11px 18px;border-bottom:1px solid #3b475c;display:flex;gap:10px;align-items:center;flex-wrap:wrap;background:#171e29}
#tools input[type=text]{flex:1;min-width:150px}
#stat{font-size:.84em;color:#b6c2d6;margin-left:auto}
#list{flex:1;overflow:auto;padding:8px 12px}
.item{display:flex;gap:11px;align-items:flex-start;padding:10px 12px;border-radius:9px;cursor:pointer;border:1px solid transparent;margin-bottom:3px}
.item:hover{background:#222c3d}.item.sel{background:rgba(79,140,255,.14);border-color:rgba(108,160,255,.35)}
.item .meta{min-width:0;flex:1}.item .t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;font-size:.96em;line-height:1.45}
.item .i{color:#a9b6cc;font-size:.8em;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tag{display:inline-block;background:#29364c;color:#b9d0ff;border-radius:4px;padding:0 6px;margin-left:6px;font-size:.92em}
#foot{padding:14px 18px;border-top:1px solid #3b475c;background:#19202c;display:flex;flex-direction:column;gap:11px}
#status{font-size:.86em;color:#b6c2d6;min-height:20px;line-height:1.45}#status.err{color:#ff8c8c}#status.ok{color:#6ee7a8}#status.warn{color:#fcd34d}
#bar{height:6px;background:#2b3547;border-radius:99px;overflow:hidden;display:none}#bar>i{display:block;height:100%;width:0;background:#3b82f6;transition:width .2s}
::-webkit-scrollbar{width:9px}::-webkit-scrollbar-thumb{background:#46536b;border-radius:5px}
/* 强制所有原生控件与下拉项使用浅色文字，避免出现黑字 */
#panel,#panel *{color-scheme:dark}
:where(#panel,#fab) :where(div,span,b,strong,label,header,button,input,select,option){color:#f2f5fa}
#panel .hint,#panel .row .lbl,#panel .item .i,#panel #stat,#panel #status{color:#cbd7ea}
#panel .tag{color:#dbe8ff}
#panel button.primary,#panel #fab{color:#fff}
#panel #status.err{color:#ff9b9b}#panel #status.ok{color:#7ef0b4}#panel #status.warn{color:#ffe08a}
option,optgroup{background:#0f141d;color:#f2f5fa}
input::placeholder{color:#b6c2d6;opacity:1}
input[type=date]::-webkit-datetime-edit{color:#f2f5fa}
input[type=date]::-webkit-calendar-picker-indicator{filter:invert(1);opacity:.85;cursor:pointer}
/* WCAG 2.2: 2.4.7 焦点可见 / 2.5.8 目标尺寸 / 1.4.3 对比度 */
:where(#panel,#fab) :where(button,input,select,label,.item):focus-visible{outline:2px solid #8ab4ff;outline-offset:2px;box-shadow:0 0 0 4px rgba(138,180,255,.18)}
button.sm,#fontBtn,#close{min-height:28px}
button:disabled{opacity:.62}
header{cursor:move;user-select:none}
header button{cursor:pointer}
#searchWrap{position:relative;display:flex;align-items:center;flex:1;min-width:150px}
#searchWrap input{width:100%;padding-right:30px}
#searchClear{position:absolute;right:4px;padding:2px 7px;min-height:24px;border:0;background:transparent;color:#cbd7ea}
#searchClear[hidden]{display:none}
#progRow{display:none;align-items:center;gap:10px;font-size:.84em;color:#cbd7ea}
#progRow.show{display:flex}
#bar{flex:1;min-width:120px}
#bar>i{width:0}
#summary{font-size:.82em;color:#cbd7ea;background:#121824;border:1px solid #3b475c;border-radius:7px;padding:7px 10px}
#summary b{color:#f2f5fa}
#confirmBar{display:none;align-items:center;gap:10px;flex-wrap:wrap;background:#2b2318;border:1px solid #8a6a2f;border-radius:8px;padding:9px 12px}
#confirmBar.show{display:flex}
#failBox{display:none;max-height:130px;overflow:auto;background:#2a1c1f;border:1px solid #8f4b50;border-radius:8px;padding:8px 12px}
#failBox.show{display:block}
#failBox .fh{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px}
#failList{font-size:.82em;color:#ffd5d5;line-height:1.55}
#failList div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#moreList{display:block;width:100%;margin-top:8px}
#moreList[hidden]{display:none}
</style>
<button id="fab" title="ChatGPT 会话批量导出">⬇ 批量导出</button>
<div id="panel" hidden role="dialog" aria-modal="false" aria-labelledby="panelTitle">
  <header id="panelHead"><b id="panelTitle">ChatGPT 会话批量导出</b><span class="sp"></span><span class="hint">本地直连 · 不上传</span><button class="sm ghost" id="dockBtn" title="切换悬浮位置" aria-label="切换悬浮位置">⇤ 左侧</button><button class="sm ghost" id="fontBtn" title="切换字号" aria-label="切换字号">A+</button><button class="sm ghost" id="close" title="关闭面板（Esc）" aria-label="关闭面板">✕</button></header>
  <div id="cfg">
    <div class="row"><span class="lbl">范围</span>
      <div class="tabs" id="scopeTabs" role="tablist" aria-label="导出范围模式">
        <button data-mode="project" class="on" role="tab" aria-selected="true">按项目</button>
        <button data-mode="conversation" role="tab" aria-selected="false">按对话</button>
        <button data-mode="all" role="tab" aria-selected="false">全部</button>
      </div>
      <button class="sm ghost" id="refreshProj">刷新项目</button>
    </div>
    <div id="projBox" class="show">
      <div class="pickerHead"><b>勾选要导出的项目</b><span class="hint">可多选，扫描后仍可逐条勾选对话</span><span style="flex:1"></span>
        <button class="sm ghost" id="projAll">全选项目</button><button class="sm ghost" id="projNone">清空项目</button></div>
      <div id="projList"></div>
    </div>
    <div id="convBox">
      <div class="pickerHead"><b>指定单条对话</b><span class="hint">粘贴 chatgpt.com/c/… 链接或对话 ID</span></div>
      <div class="row" style="margin-top:8px"><input type="text" id="convUrl" placeholder="https://chatgpt.com/c/对话ID"><button class="sm" id="addConv">添加对话</button><button class="sm ghost" id="addCurrent">添加当前对话</button></div>
      <div class="hint" style="margin-top:6px">或点击「扫描会话」加载全部对话，在下方按标题搜索并逐条勾选。</div>
    </div>
    <div class="row"><span class="lbl">日期</span><div class="datewrap"><input type="date" id="from"><span class="hint">至</span><input type="date" id="to"></div><label><input type="checkbox" id="archived"> 含归档</label><button class="sm primary" id="scan">扫描会话</button></div>
  </div>
  <div id="tools">
    <div id="searchWrap"><input type="text" id="search" placeholder="按标题筛选…（按 / 快速定位）" aria-label="按标题筛选对话"><button class="sm ghost" id="searchClear" hidden title="清空筛选" aria-label="清空筛选">✕</button></div>
    <select id="listProj" style="flex:0 1 160px;min-width:110px" aria-label="按项目筛选列表"><option value="">全部项目</option></select>
    <select id="sortBy" style="flex:0 0 118px" aria-label="对话排序">
      <option value="updated_desc">最新更新</option><option value="updated_asc">最早更新</option><option value="title_asc">标题 A-Z</option>
    </select>
    <button class="sm ghost" id="selAll">全选</button><button class="sm ghost" id="selNone">清空</button><button class="sm ghost" id="selInv">反选</button>
    <span id="stat">尚未扫描</span>
  </div>
  <div id="list"></div>
  <div id="foot">
    <div class="row">
      <span class="lbl">格式</span>
      <label><input type="checkbox" class="fmt" value="md" checked> Markdown</label>
      <label><input type="checkbox" class="fmt" value="html"> HTML</label>
      <label><input type="checkbox" class="fmt" value="json"> JSON</label>
      <label><input type="checkbox" class="fmt" value="txt"> TXT</label>
      <span style="width:10px"></span>
      <label><input type="checkbox" id="frontmatter" checked> YAML 头</label>
      <label><input type="checkbox" id="attachments" checked> 附件</label>
    </div>
    <div class="row">
      <span class="lbl">打包</span>
      <select id="pack" style="flex:1;min-width:180px"><option value="files">每对话独立文件（ZIP）</option><option value="merged">按格式合并单文件（ZIP）</option></select>
      <span class="lbl" style="min-width:36px">并发</span>
      <select id="concurrency" style="flex:0 0 94px" title="并行请求数，触发 429 时自动降速">
        <option value="1">1 保守</option><option value="2">2</option><option value="4" selected>4 推荐</option><option value="6">6</option><option value="8">8 激进</option>
      </select>
      <button class="sm" id="pause" disabled>暂停</button>
      <button class="sm" id="cancel" disabled>取消</button>
      <button class="primary" id="start">开始导出</button>
    </div>
    <div id="summary">将导出 <b>0</b> 条对话 · Markdown · 4 并发</div>
    <div id="confirmBar" role="alert"><span id="confirmText"></span><span style="flex:1"></span><button class="sm ghost" id="confirmNo">返回调整</button><button class="sm primary" id="confirmYes">确认导出</button></div>
    <div id="progRow"><span id="progText"></span><div id="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div></div>
    <div id="failBox"><div class="fh"><b>部分对话导出失败</b><span id="failSummary"></span><span style="flex:1"></span><button class="sm" id="retryFail">仅重试失败项</button><button class="sm ghost" id="failClose">收起</button></div><div id="failList"></div></div>
    <div id="status" role="status" aria-live="polite" aria-atomic="true">登录 chatgpt.com 后点击「扫描会话」。范围默认包含真实项目与根目录对话。</div>
  </div>
</div>`;
(document.body || document.documentElement).appendChild(host);
const $ = id => root.getElementById(id);
const setStatus = (msg, cls = '') => { const e = $('status'); e.textContent = msg; e.className = cls; };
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
  if (mode === 'project') list = list.filter(c => inChosen(c, chosen));
  for (const c of state.conversations) if (state.pinned.has(c.id) && !list.some(x => x.id === c.id)) list.unshift(c);
  state.conversations = list;
  state.selected = mode === 'conversation'
    ? new Set([...state.pinned].filter(id => list.some(c => c.id === id)))
    : new Set(list.map(c => c.id));
  renderProjectOptions();
  renderList();
}
function scheduleAutoScan() {
  clearTimeout(state.autoScanTimer);
  if (state.running) return;
  state.autoScanTimer = setTimeout(() => { if (state.scopeMode === 'project') doScan(true); }, 350);
}
function renderProjectOptions() {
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
  $('projList').innerHTML = rows.join('') || '<div class="hint">暂无项目，可点「刷新项目」重试</div>';
}
function updateScopeUI() {
  const mode = state.scopeMode;
  $('scopeTabs').querySelectorAll('[role="tab"]').forEach(b => {
    const on = b.dataset.mode === mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });
  $('projBox').classList.toggle('show', mode === 'project');
  $('convBox').classList.toggle('show', mode === 'conversation');
  $('scan').textContent = mode === 'project' ? '扫描所选项目' : mode === 'conversation' ? '扫描可选对话' : '扫描全部会话';
}
function updateSummary() {
  const n = state.scopeMode === 'project'
    ? state.conversations.filter(c => state.selected.has(c.id) && inChosen(c, chosenProjects())).length
    : state.selected.size;
  const fmts = [...root.querySelectorAll('.fmt:checked')].map(e => e.value.toUpperCase()).join('/') || '未选格式';
  const conc = $('concurrency').value || '4';
  const scope = { project: '按项目', conversation: '按对话', all: '全部' }[state.scopeMode];
  $('summary').innerHTML = `将导出 <b>${n}</b> 条对话 · ${scope} · ${esc(fmts)} · ${conc} 并发${$('attachments').checked ? ' · 含附件' : ''}`;
  return n;
}
function updateListProjOptions() {
  const sel = $('listProj'), prev = sel.value;
  const names = [...new Set(state.conversations.map(c => c._projectName).filter(Boolean))];
  sel.innerHTML = '<option value="">全部项目</option>' +
    (state.conversations.some(c => !c._projectName) ? '<option value="__root__">仅根目录对话</option>' : '') +
    names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  sel.value = [...sel.options].some(o => o.value === prev) ? prev : '';
}
function visibleConversations() {
  const q = $('search').value.trim().toLowerCase();
  const pf = $('listProj').value;
  const sort = state.sortBy || $('sortBy').value || 'updated_desc';
  const list = state.conversations.filter(c => {
    if (pf && (pf === '__root__' ? !!c._projectName : c._projectName !== pf)) return false;
    return !q || (c.title || '').toLowerCase().includes(q) || (c._projectName || '').toLowerCase().includes(q);
  });
  const ts = c => tsToMs(c.update_time || c.create_time);
  if (sort === 'updated_asc') list.sort((a, b) => ts(a) - ts(b));
  else if (sort === 'title_asc') list.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'zh-CN'));
  else list.sort((a, b) => ts(b) - ts(a));
  return list;
}
function renderList() {
  updateListProjOptions();
  $('searchClear').hidden = !$('search').value;
  const all = visibleConversations();
  const limit = state.listLimit;
  const list = all.slice(0, limit);
  $('stat').textContent = `${all.length} / ${state.conversations.length} 条 · 已选 ${state.selected.size}`;
  const more = all.length > limit ? `<button class="sm ghost" id="moreList">显示更多（还有 ${all.length - limit} 条）</button>` : '';
  $('list').innerHTML = (list.map(c => `
    <div class="item ${state.selected.has(c.id) ? 'sel' : ''}" data-id="${esc(c.id)}">
      <input type="checkbox" ${state.selected.has(c.id) ? 'checked' : ''} aria-label="选择对话：${esc(c.title || '未命名对话')}">
      <div class="meta"><div class="t">${esc(c.title || '未命名对话')}</div>
      <div class="i">${esc(dayKey(c.update_time) || '无日期')}${c._projectName ? '<span class="tag">' + esc(c._projectName) + '</span>' : '<span class="tag">根目录</span>'}${c.is_archived ? '<span class="tag">已归档</span>' : ''}</div></div>
    </div>`).join('') + more) || '<div style="text-align:center;color:#a9b6cc;padding:36px">无匹配会话</div>';
  updateSummary();
}
function setScope(mode) {
  state.scopeMode = mode;
  updateScopeUI();
  if (state.metaCache.size || state.conversations.length) syncScopeFromCache(mode);
}
function openPanel() {
  const p = $('panel'); p.hidden = false;
  $('search').focus();
  refreshProjects().then(() => { renderProjectOptions(); updateScopeUI(); updateSummary(); });
}
function closePanel() {
  if (state.running) { setStatus('导出进行中，请先暂停或取消后再关闭', 'warn'); return; }
  $('panel').hidden = true;
  $('confirmBar').classList.remove('show');
  $('fab').focus();
}
$('fab').onclick = () => { $('panel').hidden ? openPanel() : closePanel(); };
$('close').onclick = closePanel;
$('fontBtn').onclick = () => {
  state.fontStep = (state.fontStep + 1) % FONT_SIZES.length;
  host.style.setProperty('--fs', FONT_SIZES[state.fontStep] + 'px');
  $('fontBtn').textContent = FONT_SIZES[state.fontStep] >= 19 ? 'A-' : 'A+';
};
/* 悬浮位置切换：默认左侧贴边，避开 ChatGPT 底部输入框与发送按钮 */
const DOCKS = [
  { id: 'left', label: '左侧', title: '左侧贴边（避开对话输入区）' },
  { id: 'topright', label: '右上', title: '右上角' },
  { id: 'topleft', label: '左上', title: '左上角' },
  { id: 'bottomleft', label: '左下', title: '左下角' }
];
function applyDock(id) {
  const d = DOCKS.find(x => x.id === id) || DOCKS[0];
  state.dock = d.id;
  host.setAttribute('data-dock', d.id);
  $('dockBtn').textContent = '⇤ ' + d.label;
  $('dockBtn').title = '悬浮位置：' + d.title + '（点击切换）';
  const p = $('panel');
  p.style.left = p.style.top = p.style.right = p.style.bottom = '';
  try { localStorage.setItem('cbe2:dock', d.id); } catch (e) {}
}
$('dockBtn').onclick = () => {
  const i = DOCKS.findIndex(x => x.id === state.dock);
  const next = DOCKS[(i + 1) % DOCKS.length];
  applyDock(next.id);
  setStatus('悬浮位置已切换至：' + next.title, 'info');
};
let savedDock = 'left';
try { savedDock = localStorage.getItem('cbe2:dock') || 'left'; } catch (e) {}
applyDock(savedDock);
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
$('listProj').onchange = () => { resetPaging(); renderList(); };
$('sortBy').onchange = () => { state.sortBy = $('sortBy').value; resetPaging(); renderList(); };
$('concurrency').onchange = updateSummary;
$('attachments').onchange = updateSummary;
root.querySelectorAll('.fmt').forEach(el => { el.onchange = updateSummary; });
const selectAll = v => { visibleConversations().forEach(c => v ? state.selected.add(c.id) : state.selected.delete(c.id)); renderList(); };
$('selAll').onclick = () => { const n = visibleConversations().length; selectAll(true); setStatus(`已选中当前筛选结果中的全部 ${n} 条对话`); };
$('selNone').onclick = () => selectAll(false);
$('selInv').onclick = () => { visibleConversations().forEach(c => state.selected.has(c.id) ? state.selected.delete(c.id) : state.selected.add(c.id)); renderList(); };
$('list').onclick = e => {
  if (e.target.id === 'moreList') { state.listLimit += 100; renderList(); return; }
  const it = e.target.closest('.item'); if (!it) return;
  const id = it.dataset.id;
  if (e.target.tagName === 'INPUT') e.target.checked ? state.selected.add(id) : state.selected.delete(id);
  else state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
  renderList();
};

async function addConversationById() {
  const raw = $('convUrl').value.trim();
  const m = raw.match(/\/c\/([a-zA-Z0-9-]{8,})/) || raw.match(/^([a-zA-Z0-9-]{8,})$/);
  if (!m) { setStatus('请输入有效的 chatgpt.com/c/… 链接或对话 ID', 'err'); return; }
  const id = m[1];
  $('addConv').disabled = true;
  try {
    setStatus('正在读取指定对话…');
    const detail = await fetchDetail(id);
    const meta = {
      id, title: detail.title || '未命名对话',
      create_time: detail.create_time || '', update_time: detail.update_time || '',
      _projectName: '', _pinned: true
    };
    const idx = state.conversations.findIndex(c => c.id === id);
    if (idx >= 0) state.conversations[idx] = { ...state.conversations[idx], ...meta };
    else state.conversations.unshift(meta);
    state.pinned.add(id); state.selected.add(id);
    $('convUrl').value = '';
    renderList(); renderProjectOptions();
    setStatus(`已添加对话「${meta.title}」，可直接开始导出`, 'ok');
  } catch (e) {
    setStatus('添加失败：' + e.message + '（请确认链接/ID 正确且已登录）', 'err');
  } finally { $('addConv').disabled = false; }
}

async function doScan(auto = false) {
  if (state.running) return;
  const mode = state.scopeMode;
  const fromVal = $('from').value, toVal = $('to').value;
  const dateFrom = fromVal ? new Date(fromVal).getTime() : 0;
  const dateTo = toVal ? new Date(toVal + 'T23:59:59').getTime() : Infinity;
  const includeArchived = $('archived').checked;
  const scanKey = `${fromVal}|${toVal}|${includeArchived}`;
  if (state.scanKey && state.scanKey !== scanKey) state.scannedKeys.clear();
  state.scanKey = scanKey;
  $('scan').disabled = true;
  try {
    const ok = await refreshProjects();
    let chosen = chosenProjects();
    if (mode === 'project' && !chosen.size) throw new Error('请至少勾选一个项目（或「根目录对话」）');
    let items = [];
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
    setStatus(`${auto ? '已同步范围' : '扫描完成'}：${state.conversations.length} 条对话${projCount ? `（涉及 ${projCount} 个项目）` : ''}，已选 ${state.selected.size} 条${mode === 'conversation' ? '（请逐条勾选需要导出的对话）' : ''}${ok ? `，共识别 ${state.projects.length} 个项目` : ''}`, 'ok');
  } catch (e) {
    setStatus('扫描失败：' + e.message, 'err');
  } finally { $('scan').disabled = false; setProgress(-1); }
}

async function doExport({ retry = false, confirmed = false } = {}) {
  if (state.running) return;
  clearTimeout(state.autoScanTimer);
  const fmts = [...root.querySelectorAll('.fmt:checked')].map(e => e.value);
  if (!fmts.length) { setStatus('请至少选择一种导出格式', 'err'); return; }
  let list;
  if (retry) {
    list = (state.retryIds || []).map(id => state.metaCache.get(id)).filter(Boolean);
    if (!list.length) { setStatus('没有可重试的失败对话', 'warn'); return; }
  } else {
    // 按项目模式：导出前强制以当前勾选项目为准，未扫描过的项目自动补扫
    if (state.scopeMode === 'project') {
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
      (state.scopeMode !== 'project' || inChosen(c, chosen)));
    if (!list.length) { setStatus('没有选中的对话（当前项目范围内无已勾选对话）', 'err'); return; }
    // 批量确认门槛（Nielsen #5 错误预防）：大批量时明确条数与影响范围
    if (!confirmed && list.length > 50) {
      $('confirmText').textContent = `将导出 ${list.length} 条对话（${fmts.map(x => x.toUpperCase()).join('/')} · ${$('concurrency').value} 并发）`;
      $('confirmBar').classList.add('show');
      setStatus('请确认导出范围后再开始', 'warn');
      return;
    }
  }
  $('confirmBar').classList.remove('show');
  $('confirmText').textContent = '';
  $('failBox').classList.remove('show');
  const opt = { frontmatter: $('frontmatter').checked, meta: true, attachments: $('attachments').checked };
  const pack = $('pack').value;
  const concurrency = Math.max(1, Math.min(8, parseInt($('concurrency').value, 10) || 4));
  state.lastRun = { list, opt, pack, fmts };
  state.running = true; state.paused = false; state.cancelled = false; state.cancelArmed = false;
  state.backoff = 1; state.concurrencyCap = 99; state.startTime = Date.now();
  state.zipFiles = []; state.merged = []; state.failures = []; state.doneCount = 0; state.totalCount = list.length;
  $('start').disabled = true; $('pause').disabled = false; $('cancel').disabled = false;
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
          const detail = await fetchDetail(meta.id);
          const atts = opt.attachments ? collectAttachments(detail) : [];
          const attMap = new Map(), attEntries = [], attUsed = new Set();
          for (const a of atts) {
            await checkPause();
            const fname = uniquePath(safeName(a.name), attUsed);
            const bytes = await fetchAttachment(a.id);
            if (bytes) { attMap.set(a.id, fname); attEntries.push({ name: fname, data: bytes }); }
            if (concurrency > 1) await sleep((40 + Math.random() * 80) * state.backoff);
            else await smartDelay('FILE');
          }
          const proj = (meta._projectName || '') ? safeName(meta._projectName) : '_No Project';
          const base = `${proj}/${safeName(meta.title || 'untitled')}_${meta.id.slice(0, 8)}`;
          const conv = parseDetail(detail, meta, attMap, pack === 'files' ? `${base}/attachments/` : `${proj}/attachments/`);
          if (!conv) throw new Error('无可导出的消息节点');
          const files = [];
          if (pack === 'files') {
            for (const f of fmts) {
              const ext = f === 'md' ? 'md' : f === 'html' ? 'html' : f === 'json' ? 'json' : 'txt';
              files.push({ name: `${base}.${ext}`, data: renderFormat(conv, f, opt) });
            }
          }
          results[i] = { ok: true, conv, files, attEntries, proj, base };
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
        setProgress(state.doneCount / state.totalCount * 100, `已处理 ${state.doneCount}/${state.totalCount} · 约剩 ${eta}`);
        if (state.doneCount % 5 === 0 || state.doneCount === state.totalCount)
          setStatus(`导出中 ${state.doneCount}/${state.totalCount}（${concurrency} 并发）${state.failures.length ? `，失败 ${state.failures.length}` : ''}`);
        if (concurrency === 1) await smartDelay('DETAIL');
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, () => worker()));
    if (state.cancelled) throw new Error('__CANCELLED__');
    // 按原始顺序汇总，避免并发文件名去重竞态
    const used = new Set();
    for (const r of results) {
      if (!r || !r.ok) continue;
      if (pack === 'files') {
        for (const f of r.files) state.zipFiles.push({ name: uniquePath(f.name, used), data: f.data });
        for (const a of r.attEntries) state.zipFiles.push({ name: uniquePath(`${r.base}/attachments/${a.name}`, used), data: a.data });
      } else state.merged.push({ conv: r.conv, attEntries: r.attEntries, proj: r.proj });
    }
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
          content = htmlDoc(`ChatGPT 对话合集 (${items.length})`, body);
        } else content = items.map(c => renderFormat(c, f, opt)).join('\n\n' + '='.repeat(60) + '\n\n');
        state.zipFiles.push({ name: uniquePath(`chatgpt-export-${stamp}.${ext}`, usedM), data: content });
      }
      if (opt.attachments) for (const { attEntries, proj } of state.merged) {
        for (const a of attEntries) state.zipFiles.push({ name: uniquePath(`${proj}/attachments/${a.name}`, usedM), data: a.data });
      }
    }
    state.zipFiles.push({
      name: '_export-report.json',
      data: JSON.stringify({
        exported_at: new Date().toISOString(), total: state.totalCount,
        succeeded: state.totalCount - state.failures.length, failed: state.failures.length,
        formats: fmts, projects: state.projects, failures: state.failures
      }, null, 2)
    });
    const blob = await createZip(state.zipFiles);
    dl(blob, `chatgpt-export-${stamp}.zip`);
    if (state.failures.length) {
      state.retryIds = state.failures.map(f => f.id);
      $('failSummary').textContent = `${state.failures.length} 条未导出`;
      $('failList').innerHTML = state.failures.slice(0, 20).map(f => `<div title="${esc(f.reason)}">${esc(f.title || f.id)} — ${esc(f.reason)}</div>`).join('') +
        (state.failures.length > 20 ? `<div>… 其余 ${state.failures.length - 20} 条详见 ZIP 内 _export-report.json</div>` : '');
      $('failBox').classList.add('show');
    } else { state.retryIds = null; $('failBox').classList.remove('show'); }
    setStatus(`导出完成：${state.totalCount - state.failures.length}/${state.totalCount} 条，ZIP ${(blob.size / 1048576).toFixed(2)} MB${state.failures.length ? `，${state.failures.length} 条失败可点「仅重试失败项」` : ''}`, state.failures.length ? 'warn' : 'ok');
  } catch (e) {
    setStatus(e.message === '__CANCELLED__' ? '已取消导出（未生成 ZIP，已完成的对话未打包）' : '导出失败：' + e.message, 'err');
  } finally {
    state.running = false; state.merged = null; state.cancelArmed = false;
    setProgress(-1);
    $('start').disabled = false; $('pause').disabled = true; $('cancel').disabled = true;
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
updateScopeUI();
renderProjectOptions();
updateSummary();
$('scan').onclick = () => doScan(false);
$('start').onclick = () => doExport();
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
/* 键盘快捷键：Esc 关闭面板、/ 聚焦搜索（Nielsen #7 / WCAG 2.1.1） */
document.addEventListener('keydown', e => {
  if (!$('panel').hidden && e.key === 'Escape') {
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
    applyDock(state.dock);
  });
})();

window.__CBE2__ = { parseDetail, renderFormat, createZip, collectAttachments, extractContent, cleanText };
})();
