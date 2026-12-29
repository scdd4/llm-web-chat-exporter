'use strict';

/* MV3 Background Service Worker：仅响应来自受支持站点的最小权限文件下载与跨源二进制拉取 */
const ALLOWED_SENDER_HOSTS = new Set(['chatgpt.com', 'chat.openai.com', 'gemini.google.com']);
const ALLOWED_FETCH_RE = /^https:\/\/(?:chatgpt\.com|chat\.openai\.com|gemini\.google\.com|(?:[a-z0-9-]+\.)*oaiusercontent\.com|(?:[a-z0-9-]+\.)*googleusercontent\.com)$/i;

function isAllowedSender(sender) {
  const urlStr = (sender && sender.tab && sender.tab.url) || (sender && sender.url) || '';
  try {
    const u = new URL(urlStr);
    return u.protocol === 'https:' && ALLOWED_SENDER_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function isAllowedFetchUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    return u.protocol === 'https:' && ALLOWED_FETCH_RE.test(u.origin);
  } catch {
    return false;
  }
}

function sanitizeFilename(name) {
  const base = String(name || 'export.zip')
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return base.slice(0, 140) || 'export.zip';
}

function bytesToBase64(u8) {
  const chunks = [];
  const step = 0x8000;
  for (let i = 0; i < u8.length; i += step) {
    chunks.push(String.fromCharCode.apply(null, u8.subarray(i, i + step)));
  }
  return btoa(chunks.join(''));
}

async function handleFetchBinary(payload) {
  const url = payload && payload.url;
  if (typeof url !== 'string' || !isAllowedFetchUrl(url)) {
    throw new Error('不支持的下载域名');
  }
  const cred = payload && payload.credentials === 'include' ? 'include' : 'omit';
  const resp = await fetch(url, { credentials: cred });
  const buf = new Uint8Array(await resp.arrayBuffer());
  return {
    ok: resp.ok,
    status: resp.status,
    contentType: resp.headers.get('content-type') || '',
    contentDisposition: resp.headers.get('content-disposition') || '',
    base64: bytesToBase64(buf)
  };
}

function handleDownload(payload) {
  const dataUrl = payload && payload.dataUrl;
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    return Promise.reject(new Error('无效的下载数据'));
  }
  const filename = sanitizeFilename(payload.filename);
  return new Promise((resolve, reject) => {
    chrome.downloads.download({ url: dataUrl, filename, saveAs: false }, downloadId => {
      if (chrome.runtime.lastError || !downloadId) {
        reject(new Error((chrome.runtime.lastError && chrome.runtime.lastError.message) || '下载创建失败'));
      } else {
        resolve({ downloadId, filename });
      }
    });
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.__cbe2Bg !== true) return false;
  if (!isAllowedSender(sender)) {
    sendResponse({ ok: false, error: '未授权的来源页面' });
    return false;
  }
  const { action, payload } = msg;
  if (action === 'fetchBinary') {
    handleFetchBinary(payload)
      .then(result => sendResponse({ ok: true, result }))
      .catch(err => sendResponse({ ok: false, error: err && err.message ? err.message : String(err) }));
    return true;
  }
  if (action === 'download') {
    handleDownload(payload)
      .then(result => sendResponse({ ok: true, result }))
      .catch(err => sendResponse({ ok: false, error: err && err.message ? err.message : String(err) }));
    return true;
  }
  sendResponse({ ok: false, error: '未知操作：' + String(action) });
  return false;
});
