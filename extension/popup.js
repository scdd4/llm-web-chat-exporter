'use strict';

(() => {
  const manifest = chrome.runtime.getManifest();
  const verEl = document.getElementById('verLabel');
  if (verEl && manifest && manifest.version) verEl.textContent = 'v' + manifest.version;

  const statusEl = document.getElementById('siteStatus');
  const openBtn = document.getElementById('openBtn');
  const quickSites = document.getElementById('quickSites');

  function detectPlatform(urlStr) {
    try {
      const u = new URL(urlStr || '');
      const h = u.hostname.toLowerCase();
      if (h === 'chatgpt.com' || h === 'chat.openai.com') return 'ChatGPT';
      if (h === 'gemini.google.com') return 'Gemini';
    } catch {}
    return '';
  }

  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    const tab = tabs && tabs[0];
    const plat = detectPlatform(tab && tab.url);
    if (plat && tab && tab.id != null) {
      statusEl.textContent = '已识别当前页面：' + plat;
      openBtn.hidden = false;
      openBtn.addEventListener('click', () => {
        chrome.tabs.sendMessage(tab.id, { __cbe2Popup: true, action: 'togglePanel' }, () => {
          if (chrome.runtime.lastError) {
            statusEl.textContent = '请先刷新当前 ' + plat + ' 页面以激活导出面板';
            return;
          }
          window.close();
        });
      });
    } else {
      statusEl.textContent = '请在 ChatGPT 或 Gemini 网页中使用本扩展：';
      quickSites.hidden = false;
    }
  });
})();
