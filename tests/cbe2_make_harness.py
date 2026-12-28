# -*- coding: utf-8 -*-
import os
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, 'ChatGPT会话批量导出.user.js')
src = open(SRC, encoding='utf-8').read()
# strip userscript metadata header (not needed, keep as comments fine)
TPL = '''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>{title}</title>
<style>
body{{margin:0;font:14px/1.5 "Segoe UI","Microsoft YaHei",sans-serif;background:#fff;color:#1f1f1f;height:100vh;overflow:hidden}}
.sidebar{{position:fixed;left:0;top:0;bottom:0;width:256px;background:#f0f4f9;border-right:1px solid #e0e6ee;padding:18px 12px}}
.hamb{{display:inline-block;width:24px;height:24px;background:#dde5ef;border-radius:6px;margin-right:10px}}
.logo{{font-size:20px;font-weight:600}}
.hist{{margin-top:22px;color:#444;font-size:13px}}
.hist div{{padding:8px 10px;border-radius:8px}}
.hist div:first-child{{background:#d3e3fd}}
.header{{position:fixed;left:256px;right:0;top:0;height:56px;background:#fff;display:flex;align-items:center;justify-content:flex-end;gap:14px;padding:0 22px;box-sizing:border-box}}
.header .appbtn{{background:#1a73e8;color:#fff;padding:7px 14px;border-radius:99px;font-size:13px}}
.header .avatar{{width:30px;height:30px;border-radius:50%;background:#a8c7fa}}
.main{{margin-left:256px;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center}}
.prompt{{font-size:28px;color:#444;margin-bottom:60px}}
.composer{{width:min(760px,80vw);border:1px solid #dde3ea;border-radius:28px;box-shadow:0 2px 12px rgba(0,0,0,.08);padding:18px 22px;color:#888}}
#errbox{{position:fixed;left:270px;bottom:8px;z-index:2147483646;background:#b00020;color:#fff;padding:6px 10px;font:12px monospace;display:none;max-width:60vw}}
</style></head><body>
<div class="sidebar"><div><span class="hamb"></span><span class="logo">{brand}</span></div><div class="hist"><div>新对话</div><div>大模型长期记忆专题调研报告</div><div>AI科研计划</div><div>Gemini 深度研究</div></div></div>
<div class="header"><span class="appbtn">下载应用</span><span class="avatar"></span></div>
<div class="main"><div class="prompt">需要我为你做些什么？</div><div class="composer">给 Gemini 发送消息</div></div>
<div id="errbox"></div>
<script>
window.onerror=function(m,s,l,c,e){{var d=document.getElementById('errbox');d.style.display='block';d.textContent='JS ERROR: '+m+' @'+l+':'+c+(e&&e.stack?(' '+e.stack.split('\\n')[0]):'');return false;}};
window.addEventListener('unhandledrejection',function(e){{var d=document.getElementById('errbox');d.style.display='block';d.textContent='REJECT: '+(e.reason&&e.reason.message||e.reason);}});
</script>
<script>
{script}
</script>
</body></html>'''

for plat, title, brand in [('gemini', 'Gemini 模拟页', 'Gemini'), ('chatgpt', 'ChatGPT 模拟页', 'ChatGPT')]:
    s = src
    if plat == 'gemini':
        s = s.replace("const PLATFORM = /gemini\\.google\\.com/i.test(location.hostname) ? 'gemini' : 'chatgpt';", "const PLATFORM = 'gemini';")
    else:
        s = s.replace("const PLATFORM = /gemini\\.google\\.com/i.test(location.hostname) ? 'gemini' : 'chatgpt';", "const PLATFORM = 'chatgpt';")
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cbe2_harness_' + plat + '.html')
    open(out, 'w', encoding='utf-8').write(TPL.format(title=title, brand=brand, script=s))
    print(out, os.path.getsize(out))
