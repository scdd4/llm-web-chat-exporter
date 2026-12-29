'use strict';

/* ISOLATED 世界安全桥接：仅在当前同源窗口与扩展 Service Worker 之间转发受控消息 */
(() => {
  const ALLOWED_ACTIONS = new Set(['fetchBinary', 'download']);

  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.__cbe2Ext !== 'req') return;
    const { id, action, payload } = e.data;
    if (!id || !ALLOWED_ACTIONS.has(action)) return;
    try {
      chrome.runtime.sendMessage({ __cbe2Bg: true, action, payload }, resp => {
        const err = chrome.runtime.lastError;
        if (err) {
          window.postMessage({ __cbe2Ext: 'res', id, ok: false, error: err.message }, location.origin);
          return;
        }
        window.postMessage({
          __cbe2Ext: 'res',
          id,
          ok: !!(resp && resp.ok),
          result: resp ? resp.result : null,
          error: resp ? resp.error : '无响应'
        }, location.origin);
      });
    } catch (ex) {
      window.postMessage({ __cbe2Ext: 'res', id, ok: false, error: String(ex) }, location.origin);
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.__cbe2Popup !== true) return false;
    if (msg.action === 'togglePanel' || msg.action === 'openPanel') {
      window.postMessage({ __cbe2Ext: 'cmd', action: msg.action }, location.origin);
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });
})();
