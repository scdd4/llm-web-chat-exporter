# -*- coding: utf-8 -*-
"""构建 Chrome / Edge Manifest V3 扩展包（与油猴脚本共享单一核心源码）。

执行流程：
  1. 读取根目录 `ChatGPT会话批量导出.user.js`，校验版本号并生成合规 MV3 `extension/core.js`
     （移除 UserScript 头部与远程更新地址，开启 `CBE_IS_EXTENSION = true`）。
  2. 同步 `extension/manifest.json` 版本号。
  3. 用 Pillow 超采样生成原创 16 / 32 / 48 / 128 PNG 图标（无任何第三方商标）。
  4. 对扩展全部 JS 执行 `node --check` 语法门禁，校验零远程代码 URL。
  5. 打包商店可提审 ZIP：`dist/llm-web-chat-exporter-mv3-v<version>.zip`。

用法：
  python tools/build_extension.py
"""
import json
import os
import re
import subprocess
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
USERSCRIPT = os.path.join(ROOT, 'ChatGPT会话批量导出.user.js')
EXT_DIR = os.path.join(ROOT, 'extension')
ICONS_DIR = os.path.join(EXT_DIR, 'icons')
DIST_DIR = os.path.join(ROOT, 'dist')


def generate_icons():
    """使用 512px 超采样生成原创渐变圆角下载图标（16 / 32 / 48 / 128）。"""
    from PIL import Image, ImageDraw

    os.makedirs(ICONS_DIR, exist_ok=True)
    size = 512
    # 64px 渐变后双三次插值到 512px，平滑度一致且耗时 < 50ms
    gsize = 64
    grad = Image.new('RGBA', (gsize, gsize), (0, 0, 0, 0))
    pix = grad.load()
    # 左上翡翠绿 (#10b981) 到右下科技蓝 (#2563eb) 平滑渐变背景
    c1 = (16, 185, 129)
    c2 = (37, 99, 235)
    for y in range(gsize):
        for x in range(gsize):
            t = (x * 0.55 + y * 0.45) / (gsize - 1)
            t = max(0.0, min(1.0, t))
            r = int(c1[0] + (c2[0] - c1[0]) * t)
            g = int(c1[1] + (c2[1] - c1[1]) * t)
            b = int(c1[2] + (c2[2] - c1[2]) * t)
            pix[x, y] = (r, g, b, 255)
    img = grad.resize((size, size), Image.Resampling.BICUBIC)

    # 圆角遮罩
    mask = Image.new('L', (size, size), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle([20, 20, size - 20, size - 20], radius=116, fill=255)
    base = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    base.paste(img, (0, 0), mask)

    # 内描边高光 + 极简白色下载箭头与托盘
    d = ImageDraw.Draw(base)
    d.rounded_rectangle([26, 26, size - 26, size - 26], radius=110, outline=(255, 255, 255, 58), width=8)
    # 箭头竖干
    d.rounded_rectangle([226, 118, 286, 294], radius=24, fill=(255, 255, 255, 255))
    # 箭头三角
    d.polygon([(148, 252), (364, 252), (256, 368)], fill=(255, 255, 255, 255))
    # 底部托盘横条
    d.rounded_rectangle([126, 376, 386, 418], radius=21, fill=(255, 255, 255, 245))

    for px in (16, 32, 48, 128):
        out_path = os.path.join(ICONS_DIR, f'icon{px}.png')
        base.resize((px, px), Image.Resampling.LANCZOS).save(out_path, 'PNG', optimize=True)
    store_dir = os.path.join(ROOT, 'store-listing')
    os.makedirs(store_dir, exist_ok=True)
    base.resize((300, 300), Image.Resampling.LANCZOS).save(os.path.join(store_dir, 'logo_300x300.png'), 'PNG', optimize=True)
    print('已生成原创图标：16 / 32 / 48 / 128 px 及商店 300×300 Logo')


def build_core_js():
    raw = open(USERSCRIPT, encoding='utf-8').read()
    m_ver = re.search(r'^\s*//\s*@version\s+([0-9]+(?:\.[0-9]+)*)\s*$', raw, re.M)
    if not m_ver:
        raise SystemExit('未在主脚本中找到 @version')
    ver = m_ver.group(1)

    parts = raw.split('// ==/UserScript==', 1)
    if len(parts) != 2:
        raise SystemExit('主脚本缺少 ==/UserScript== 分隔标记')
    body = parts[1].lstrip('\r\n')

    if 'const CBE_IS_EXTENSION = false;' not in body:
        raise SystemExit('主脚本缺少 CBE_IS_EXTENSION 开关')
    body = body.replace('const CBE_IS_EXTENSION = false;', 'const CBE_IS_EXTENSION = true;', 1)
    # 商店 MV3 合规：移除任何远程更新脚本文本 URL
    body = re.sub(
        r"const UPDATE_URL = '[^']*';",
        "const UPDATE_URL = '';",
        body,
        count=1
    )

    banner = f'/* Generated from ChatGPT会话批量导出.user.js v{ver} for Chrome/Edge MV3 Extension. Do not edit directly. */\n'
    core_code = (banner + body).replace('\r\n', '\n')
    if 'cbe.user.js' in core_code:
        raise SystemExit('合规门禁失败：extension/core.js 中仍包含远程脚本地址 cbe.user.js')

    out_path = os.path.join(EXT_DIR, 'core.js')
    open(out_path, 'w', encoding='utf-8', newline='\n').write(core_code)
    print(f'已生成 extension/core.js（v{ver}，{len(core_code.encode("utf-8"))} B，零远程代码引用）')
    return ver


def sync_manifest(ver):
    mf_path = os.path.join(EXT_DIR, 'manifest.json')
    mf = json.load(open(mf_path, encoding='utf-8'))
    mf['version'] = ver
    open(mf_path, 'w', encoding='utf-8', newline='\n').write(json.dumps(mf, ensure_ascii=False, indent=2) + '\n')
    pop_path = os.path.join(EXT_DIR, 'popup.html')
    if os.path.isfile(pop_path):
        pop = open(pop_path, encoding='utf-8').read()
        pop2 = re.sub(r'(<span id="verLabel">)v[0-9.]+(</span>)', rf'\g<1>v{ver}\g<2>', pop)
        if pop2 != pop:
            open(pop_path, 'w', encoding='utf-8', newline='\n').write(pop2)
    print(f'已同步 extension/manifest.json 与 popup.html 版本号为 {ver}')


def check_syntax():
    for rel in ('core.js', 'background.js', 'bridge.js', 'popup.js'):
        p = os.path.join(EXT_DIR, rel)
        subprocess.run(['node', '--check', p], check=True)
    # 校验 Chrome Web Store / Edge Add-ons 字段长度门禁（short_name <= 12, description <= 132）
    for loc in ('zh_CN', 'en'):
        mp = os.path.join(EXT_DIR, '_locales', loc, 'messages.json')
        msgs = json.load(open(mp, encoding='utf-8'))
        sn = msgs['extShortName']['message']
        desc = msgs['extDescription']['message']
        if len(sn) > 12:
            raise SystemExit(f'{loc} extShortName 超过 12 字符限制：{len(sn)}')
        if len(desc) > 132:
            raise SystemExit(f'{loc} extDescription 超过 132 字符限制：{len(desc)}')
    print('JS 语法与商店文案长度门禁通过：core.js / background.js / bridge.js / popup.js / _locales')


def pack_zip(ver):
    os.makedirs(DIST_DIR, exist_ok=True)
    zip_path = os.path.join(DIST_DIR, f'llm-web-chat-exporter-mv3-v{ver}.zip')
    count = 0
    with zipfile.ZipFile(zip_path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for root, dirs, files in os.walk(EXT_DIR):
            dirs[:] = sorted(d for d in dirs if d not in ('__pycache__', '.git'))
            for fn in sorted(files):
                if fn in ('.DS_Store', 'Thumbs.db') or fn.endswith('.pyc'):
                    continue
                fp = os.path.join(root, fn)
                arc = os.path.relpath(fp, EXT_DIR).replace('\\', '/')
                z.write(fp, arc)
                count += 1
    size = os.path.getsize(zip_path)
    print(f'已打包 MV3 扩展提审包：{zip_path}（{count} 文件，{size} B）')
    return zip_path


def main():
    generate_icons()
    ver = build_core_js()
    sync_manifest(ver)
    check_syntax()
    pack_zip(ver)


if __name__ == '__main__':
    main()
