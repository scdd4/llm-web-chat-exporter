// ==UserScript==
// @name         ChatGPT 会话批量导出（直连已登录会话）
// @namespace    https://workbuddy.local/chatgpt-export
// @version      1.0.0
// @description  在已登录的 chatgpt.com 页面批量拉取全部/指定项目对话，导出 Markdown / HTML / JSON / TXT 与附件，打包 ZIP；全程本地处理，零外部依赖。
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
  projects: [], conversations: [], selected: new Set(), activeId: null,
  running: false, paused: false, cancelled: false,
  zipFiles: [], failures: [], doneCount: 0, totalCount: 0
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

/* ---------- 基础工具 ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dec = new TextDecoder('utf-8');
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
  const d = { LIST: [500, 1100], DETAIL: [600, 1400], FILE: [200, 500] }[kind] || [600, 1400];
  return sleep(Math.round((d[0] + Math.random() * (d[1] - d[0])) * state.backoff));
}
async function api(path, opts = {}, retries = 3) {
  const token = await getToken();
  const headers = { Authorization: `Bearer ${token}` };
  if (state.accountId) headers['chatgpt-account-id'] = state.accountId;
  if (opts.headers) Object.assign(headers, opts.headers);
  const r = await fetch(path, { ...opts, headers, credentials: 'same-origin' });
  if (r.status === 401 && retries > 0) {
    state.token = null; await sleep(800); return api(path, opts, retries - 1);
  }
  if (r.status === 429 && retries > 0) {
    state.backoff = Math.min(state.backoff * 2, 8);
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
async function refreshProjects() {
  const links = document.querySelectorAll('nav a[href*="/g/g-p-"]');
  const seen = new Set(); state.projects = [];
  links.forEach(a => {
    const m = (a.getAttribute('href') || '').match(/\/g\/(g-p-[a-f0-9]+)/);
    const name = (a.textContent || '').trim();
    if (m && name && !seen.has(m[1])) { seen.add(m[1]); state.projects.push({ id: m[1], name }); }
  });
  // 兼容旧版 /project/ 前缀
  document.querySelectorAll('nav a[href*="/project/"]').forEach(a => {
    const m = (a.getAttribute('href') || '').match(/\/project\/([^/?#]+)/);
    const name = (a.textContent || '').trim();
    if (m && name && !seen.has(m[1])) { seen.add(m[1]); state.projects.push({ id: m[1], name }); }
  });
}
async function fetchAllList(dateFrom, dateTo) {
  const all = []; let offset = 0, total = Infinity;
  while (offset < total) {
    await checkPause();
    const r = await api(`/backend-api/conversations?offset=${offset}&limit=100&order=updated`);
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
    setStatus(`扫描全部会话：${all.length} / ${total || '?'}`, 'info');
    if (stop || offset >= total) break;
    await smartDelay('LIST');
  }
  return all;
}
async function fetchProjectList(projectId, dateFrom, dateTo) {
  const all = []; let cursor = '0';
  while (cursor) {
    await checkPause();
    const r = await api(`/backend-api/gizmos/${encodeURIComponent(projectId)}/conversations?cursor=${encodeURIComponent(cursor)}`);
    if (!r.ok) throw new Error(`项目会话请求失败：HTTP ${r.status}`);
    const data = await r.json();
    const items = data.items || [];
    if (!items.length) break;
    let stop = false;
    for (const c of items) {
      const u = tsToMs(c.update_time);
      if (dateFrom && u < dateFrom) { stop = true; break; }
      if (!dateTo || u <= dateTo) all.push(c);
    }
    setStatus(`扫描项目会话：${all.length} 条`, 'info');
    if (stop || !data.cursor || data.cursor === cursor) break;
    cursor = data.cursor;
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

/* ---------- 对话解析与格式化（与离线版一致） ---------- */
function extractContent(content, attMap, attPrefix = 'attachments/') {
  if (!content) return '';
  if (typeof content === 'string') return content;
  const ct = content.content_type || content.type || '';
  const parts = content.parts;
  if (ct === 'text' && Array.isArray(parts)) return parts.map(p => typeof p === 'string' ? p : (p?.text || '')).join('');
  if (ct === 'multimodal_text' && Array.isArray(parts)) {
    return parts.map(p => {
      if (typeof p === 'string') return p;
      if (p?.content_type === 'image_asset_pointer' || p?.asset_pointer) {
        const fid = (p.asset_pointer || '').split('/').pop();
        const hit = attMap?.get(fid);
        return hit ? `![图片](<${attPrefix}${hit}>)` : `[图片: ${fid || 'asset'}]`;
      }
      return p?.text || (p?.content_type ? `[${p.content_type}]` : '');
    }).filter(Boolean).join('\n');
  }
  if (ct === 'code') return `${FENCE}${content.language || ''}\n${content.text || ''}\n${FENCE}`;
  if (ct === 'execution_output') return `${FENCE}\n${content.text || ''}\n${FENCE}`;
  if (ct === 'tool_uses' || ct === 'tether_browsing_display' || ct === 'browsing') return '';
  if (Array.isArray(parts)) return parts.map(p => typeof p === 'string' ? p : (p?.text || '')).join('');
  return typeof content.text === 'string' ? content.text : '';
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
    const role = m.author?.role || 'unknown';
    if (role === 'system' || role === 'tool') continue;
    if (m.recipient && m.recipient !== 'all' && m.recipient !== 'canvas:' && !String(m.recipient).startsWith('tool_')) continue;
    const text = extractContent(m.content, attMap, attPrefix).trim();
    if (!text) continue;
    const md = m.metadata?.model_slug || m.metadata?.default_model_slug || '';
    if (!model && md) model = md;
    messages.push({ role, text, time: m.create_time || node.created_at || '', model: md });
  }
  if (!messages.length) return null;
  return {
    id: meta.id, title: (meta.title || messages[0].text.slice(0, 60) || '未命名对话').trim(),
    create_time: meta.create_time || '', update_time: meta.update_time || '',
    model: model || '', project: meta._projectName || '', messages, branchInferred
  };
}
function collectAttachments(detail) {
  const list = [];
  const seen = new Set();
  const visit = node => {
    const m = node?.message;
    if (!m) return;
    for (const a of (m.metadata?.attachments || [])) {
      if (a?.id && !seen.has(a.id)) {
        seen.add(a.id);
        list.push({ id: a.id, name: a.name || a.file_name || a.id, mime: a.mime_type || '' });
      }
    }
    const parts = m.content?.parts || [];
    for (const p of parts) {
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
    const who = m.role === 'user' ? '用户' : m.role === 'assistant' ? 'ChatGPT' : m.role;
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
    const who = m.role === 'user' ? 'User' : m.role === 'assistant' ? 'ChatGPT' : m.role;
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

/* ---------- Shadow DOM 界面 ---------- */
const host = document.createElement('div');
host.id = 'cbe2-host';
host.style.cssText = 'all:initial;position:fixed;z-index:2147483000;top:0;left:0;';
const root = host.attachShadow({ mode: 'closed' });
root.innerHTML = `
<style>
:host{all:initial;font:13px/1.5 -apple-system,"Segoe UI","PingFang SC",sans-serif;color:#e6eaf2}
*{box-sizing:border-box}
#fab{position:fixed;right:20px;bottom:20px;background:#10a37f;color:#fff;border:0;border-radius:99px;padding:10px 17px;font-weight:650;font-size:13px;cursor:pointer;box-shadow:0 6px 22px rgba(0,0,0,.35);display:flex;align-items:center;gap:7px}
#fab:hover{background:#0d8c6d}
#panel{position:fixed;right:20px;bottom:68px;width:560px;max-width:calc(100vw - 32px);height:min(780px,calc(100vh - 96px));background:#151922;border:1px solid #2c3442;border-radius:14px;box-shadow:0 16px 50px rgba(0,0,0,.55);display:flex;flex-direction:column;overflow:hidden}
#panel[hidden]{display:none}
header{padding:12px 15px;background:#1b212c;border-bottom:1px solid #2c3442;display:flex;align-items:center;gap:10px}
header b{font-size:14px}header .sp{flex:1}
button{font:inherit;cursor:pointer;border:1px solid #354052;background:#232b38;color:#e6eaf2;border-radius:7px;padding:6px 10px}
button:hover:not(:disabled){border-color:#4f8cff;color:#8ab4ff}button:disabled{opacity:.45;cursor:not-allowed}
button.primary{background:#2563eb;border-color:#2563eb;color:#fff;font-weight:600}button.primary:hover:not(:disabled){background:#1d4ed8;color:#fff}
button.sm{padding:3px 8px;font-size:12px}button.ghost{background:transparent}
input,select{font:inherit;background:#0f131a;color:#e6eaf2;border:1px solid #354052;border-radius:7px;padding:6px 9px;outline:none}
input:focus,select:focus{border-color:#4f8cff}
input[type=checkbox]{accent-color:#4f8cff;cursor:pointer}label{display:inline-flex;align-items:center;gap:5px;cursor:pointer;user-select:none}
#cfg{padding:11px 15px;border-bottom:1px solid #2c3442;display:flex;flex-direction:column;gap:8px;background:#181d27}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.row .lbl{color:#8e99ad;font-size:12px;min-width:38px}
#cfg input[type=date]{width:132px}#cfg select{flex:1;min-width:120px}
#tools{padding:8px 15px;border-bottom:1px solid #2c3442;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#tools input[type=text]{flex:1;min-width:120px}
#stat{font-size:11.5px;color:#8e99ad}
#list{flex:1;overflow:auto;padding:6px 10px}
.item{display:flex;gap:8px;align-items:flex-start;padding:7px 8px;border-radius:7px;cursor:pointer;border:1px solid transparent}
.item:hover{background:#1e2532}.item.sel{background:rgba(79,140,255,.12);border-color:rgba(79,140,255,.3)}
.item .meta{min-width:0;flex:1}.item .t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:550;font-size:12.5px}
.item .i{color:#8e99ad;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#foot{padding:11px 15px;border-top:1px solid #2c3442;background:#181d27;display:flex;flex-direction:column;gap:9px}
#status{font-size:12px;color:#8e99ad;min-height:17px}#status.err{color:#f87171}#status.ok{color:#4ade80}#status.warn{color:#fbbf24}
#bar{height:5px;background:#2a313d;border-radius:99px;overflow:hidden;display:none}#bar>i{display:block;height:100%;width:0;background:#2563eb;transition:width .2s}
::-webkit-scrollbar{width:8px}::-webkit-scrollbar-thumb{background:#354052;border-radius:4px}
</style>
<button id="fab" title="ChatGPT 会话批量导出">⬇ 批量导出</button>
<div id="panel" hidden>
  <header><b>ChatGPT 会话批量导出</b><span class="sp"></span><span style="color:#8e99ad;font-size:11px">本地直连 · 不上传</span><button class="sm ghost" id="close">✕</button></header>
  <div id="cfg">
    <div class="row"><span class="lbl">来源</span><select id="source"></select><button class="sm" id="refreshProj">刷新项目</button></div>
    <div class="row"><span class="lbl">日期</span><input type="date" id="from"><span style="color:#8e99ad">至</span><input type="date" id="to"><button class="sm primary" id="scan">扫描会话</button></div>
  </div>
  <div id="tools">
    <input type="text" id="search" placeholder="筛选标题…">
    <button class="sm ghost" id="selAll">全选</button><button class="sm ghost" id="selNone">清空</button><button class="sm ghost" id="selInv">反选</button>
    <span id="stat">尚未扫描</span>
  </div>
  <div id="list"></div>
  <div id="foot">
    <div class="row">
      <label><input type="checkbox" class="fmt" value="md" checked> MD</label>
      <label><input type="checkbox" class="fmt" value="html"> HTML</label>
      <label><input type="checkbox" class="fmt" value="json"> JSON</label>
      <label><input type="checkbox" class="fmt" value="txt"> TXT</label>
      <span style="width:8px"></span>
      <label><input type="checkbox" id="frontmatter" checked> YAML 头</label>
      <label><input type="checkbox" id="attachments" checked> 附件</label>
    </div>
    <div class="row">
      <span class="lbl">打包</span>
      <select id="pack" style="flex:1"><option value="files">每对话独立文件（ZIP）</option><option value="merged">按格式合并单文件（ZIP）</option></select>
      <button class="sm" id="pause" disabled>暂停</button>
      <button class="sm" id="cancel" disabled>取消</button>
      <button class="primary" id="start">开始导出</button>
    </div>
    <div id="bar"><i></i></div>
    <div id="status">登录 chatgpt.com 后点击「扫描会话」。</div>
  </div>
</div>`;
(document.body || document.documentElement).appendChild(host);
const $ = id => root.getElementById(id);
const setStatus = (msg, cls = '') => { const e = $('status'); e.textContent = msg; e.className = cls; };
const setProgress = p => { $('bar').style.display = p >= 0 ? 'block' : 'none'; $('bar').firstElementChild.style.width = Math.max(0, Math.min(100, p)) + '%'; };

/* ---------- 界面逻辑 ---------- */
function updateSourceOptions() {
  const sel = $('source'), prev = sel.value;
  sel.innerHTML = '<option value="__all__">全部会话（含项目）</option>' + state.projects.map(p => `<option value="${esc(p.id)}">项目：${esc(p.name)}</option>`).join('');
  sel.value = [...sel.options].some(o => o.value === prev) ? prev : '__all__';
}
function renderList() {
  const q = $('search').value.trim().toLowerCase();
  const list = state.conversations.filter(c => !q || (c.title || '').toLowerCase().includes(q));
  $('stat').textContent = `${list.length} / ${state.conversations.length} 条 · 已选 ${state.selected.size}`;
  $('list').innerHTML = list.map(c => `
    <div class="item ${state.selected.has(c.id) ? 'sel' : ''}" data-id="${esc(c.id)}">
      <input type="checkbox" ${state.selected.has(c.id) ? 'checked' : ''}>
      <div class="meta"><div class="t">${esc(c.title || '未命名对话')}</div>
      <div class="i">${esc(dayKey(c.update_time) || '无日期')}${c._projectName ? ' · ' + esc(c._projectName) : ''}${c.is_archived ? ' · 已归档' : ''}</div></div>
    </div>`).join('') || '<div style="text-align:center;color:#8e99ad;padding:30px">无匹配会话</div>';
}
$('fab').onclick = () => { const p = $('panel'); p.hidden = !p.hidden; if (!p.hidden) refreshProjects().then(updateSourceOptions); };
$('close').onclick = () => { $('panel').hidden = true; };
$('refreshProj').onclick = async () => { await refreshProjects(); updateSourceOptions(); setStatus(`已识别 ${state.projects.length} 个项目`, 'ok'); };
$('search').oninput = renderList;
const selectAll = v => { state.conversations.forEach(c => v ? state.selected.add(c.id) : state.selected.delete(c.id)); renderList(); };
$('selAll').onclick = () => selectAll(true);
$('selNone').onclick = () => selectAll(false);
$('selInv').onclick = () => { state.conversations.forEach(c => state.selected.has(c.id) ? state.selected.delete(c.id) : state.selected.add(c.id)); renderList(); };
$('list').onclick = e => {
  const it = e.target.closest('.item'); if (!it) return;
  const id = it.dataset.id;
  if (e.target.tagName === 'INPUT') e.target.checked ? state.selected.add(id) : state.selected.delete(id);
  else state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
  renderList();
};

async function doScan() {
  if (state.running) return;
  const fromVal = $('from').value, toVal = $('to').value;
  const dateFrom = fromVal ? new Date(fromVal).getTime() : 0;
  const dateTo = toVal ? new Date(toVal + 'T23:59:59').getTime() : Infinity;
  const source = $('source').value;
  $('scan').disabled = true;
  try {
    await refreshProjects(); updateSourceOptions();
    let items = [];
    if (source === '__all__') {
      items = await fetchAllList(dateFrom, dateTo);
      // 项目会话需通过 gizmos 接口单独拉取
      for (const p of state.projects) {
        try {
          const pItems = await fetchProjectList(p.id, dateFrom, dateTo);
          pItems.forEach(c => { c._projectName = p.name; });
          items.push(...pItems);
        } catch (e) { console.warn(TAG, '项目扫描失败', p.name, e); }
      }
    } else {
      items = await fetchProjectList(source, dateFrom, dateTo);
      const p = state.projects.find(x => x.id === source);
      items.forEach(c => { c._projectName = p ? p.name : 'Project'; });
    }
    const seen = new Set();
    state.conversations = items.filter(c => c && c.id && !seen.has(c.id) && seen.add(c.id));
    state.selected = new Set(state.conversations.map(c => c.id));
    renderList();
    setStatus(`扫描完成：${state.conversations.length} 条对话${state.projects.length ? `（识别 ${state.projects.length} 个项目）` : ''}，可勾选后导出`, 'ok');
  } catch (e) {
    setStatus('扫描失败：' + e.message, 'err');
  } finally { $('scan').disabled = false; setProgress(-1); }
}

async function doExport() {
  if (state.running) return;
  const fmts = [...root.querySelectorAll('.fmt:checked')].map(e => e.value);
  if (!fmts.length) { setStatus('请至少选择一种导出格式', 'err'); return; }
  const list = state.conversations.filter(c => state.selected.has(c.id));
  if (!list.length) { setStatus('没有选中的对话', 'err'); return; }
  const opt = { frontmatter: $('frontmatter').checked, meta: true, attachments: $('attachments').checked };
  const pack = $('pack').value;
  state.running = true; state.paused = false; state.cancelled = false;
  state.zipFiles = []; state.failures = []; state.doneCount = 0; state.totalCount = list.length;
  $('start').disabled = true; $('pause').disabled = false; $('cancel').disabled = false;
  setProgress(0);
  try {
    const used = new Set();
    for (const meta of list) {
      await checkPause();
      try {
        const detail = await fetchDetail(meta.id);
        const atts = opt.attachments ? collectAttachments(detail) : [];
        const attMap = new Map();
        const attEntries = [];
        for (const a of atts) {
          await checkPause();
          const fname = uniquePath(safeName(a.name), new Set(attEntries.map(x => x.name.toLowerCase())));
          const bytes = await fetchAttachment(a.id);
          if (bytes) {
            attMap.set(a.id, fname);
            attEntries.push({ name: fname, data: bytes });
          }
          await smartDelay('FILE');
        }
        const proj = (meta._projectName || '') ? safeName(meta._projectName) : '_No Project';
        const base = `${proj}/${safeName(meta.title || 'untitled')}_${meta.id.slice(0, 8)}`;
        const conv = parseDetail(detail, meta, attMap, pack === 'files' ? `${base}/attachments/` : `${proj}/attachments/`);
        if (!conv) throw new Error('无可导出的消息节点');
        if (pack === 'files') {
          for (const f of fmts) {
            const ext = f === 'md' ? 'md' : f === 'html' ? 'html' : f === 'json' ? 'json' : 'txt';
            state.zipFiles.push({ name: uniquePath(`${base}.${ext}`, used), data: renderFormat(conv, f, opt) });
          }
          for (const a of attEntries) state.zipFiles.push({ name: `${base}/attachments/${a.name}`, data: a.data });
        } else {
          state.merged = state.merged || [];
          state.merged.push({ conv, attEntries });
        }
      } catch (e) {
        if (e.message === '__CANCELLED__') throw e;
        state.failures.push({ id: meta.id, title: meta.title, reason: e.message });
        console.warn(TAG, '单条导出失败', meta.id, e);
      }
      state.doneCount++;
      setProgress(state.doneCount / state.totalCount * 100);
      setStatus(`导出中 ${state.doneCount}/${state.totalCount}：${meta.title || meta.id}${state.failures.length ? `（失败 ${state.failures.length}）` : ''}`);
      await smartDelay('DETAIL');
    }
    if (state.cancelled) throw new Error('__CANCELLED__');
    const stamp = new Date().toISOString().slice(0, 10);
    setStatus('正在生成 ZIP…');
    if (pack === 'merged' && state.merged) {
      const usedM = new Set();
      for (const f of fmts) {
        const ext = f === 'md' ? 'md' : f === 'html' ? 'html' : f === 'json' ? 'json' : 'txt';
        const items = state.merged.map(x => x.conv);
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
      if (opt.attachments) for (const { conv, attEntries } of state.merged) {
        const proj = conv.project ? safeName(conv.project) : '_No Project';
        for (const a of attEntries) state.zipFiles.push({ name: uniquePath(`${proj}/attachments/${a.name}`, usedM), data: a.data });
      }
    }
    state.zipFiles.push({
      name: '_export-report.json',
      data: JSON.stringify({
        exported_at: new Date().toISOString(), total: state.totalCount,
        succeeded: state.totalCount - state.failures.length, failed: state.failures.length,
        formats: fmts, failures: state.failures
      }, null, 2)
    });
    const blob = await createZip(state.zipFiles);
    dl(blob, `chatgpt-export-${stamp}.zip`);
    setStatus(`导出完成：${state.totalCount - state.failures.length}/${state.totalCount} 条，ZIP ${(blob.size / 1048576).toFixed(2)} MB${state.failures.length ? `，失败 ${state.failures.length} 条详见报告` : ''}`, state.failures.length ? 'warn' : 'ok');
  } catch (e) {
    setStatus(e.message === '__CANCELLED__' ? '已取消导出' : '导出失败：' + e.message, 'err');
  } finally {
    state.running = false; state.merged = null;
    $('start').disabled = false; $('pause').disabled = true; $('cancel').disabled = true;
    $('pause').textContent = '暂停';
  }
}
$('scan').onclick = doScan;
$('start').onclick = doExport;
$('pause').onclick = () => {
  state.paused = !state.paused;
  $('pause').textContent = state.paused ? '继续' : '暂停';
  setStatus(state.paused ? '已暂停，点击「继续」恢复' : '继续导出…');
};
$('cancel').onclick = () => { state.cancelled = true; state.paused = false; };

/* 暴露纯函数便于自检，不影响页面 */
window.__CBE2__ = { parseDetail, renderFormat, createZip, collectAttachments };
})();
