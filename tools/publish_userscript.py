# -*- coding: utf-8 -*-
"""将用户脚本发布到自有服务器（脱敏通用版）。

所有目标地址、路径与凭据均来自环境变量，不硬编码公网 IP、密码或私钥。
用法：
  export ECS_HOST=... ECS_USER=... ECS_PASS=... UPDATE_URL=https://your.domain/userscript/cbe.user.js
  python tools/publish_userscript.py
"""
import os
import re
import paramiko

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_dotenv():
    """读取仓库根目录 .env（若存在）；已设置的环境变量优先，不被覆盖。"""
    path = os.path.join(ROOT, '.env')
    if not os.path.isfile(path):
        return
    with open(path, encoding='utf-8') as f:
        for raw in f:
            line = raw.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            key, val = line.split('=', 1)
            key, val = key.strip(), val.strip()
            if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
                val = val[1:-1]
            elif ' #' in val:
                val = val.split(' #', 1)[0].rstrip()
            if key:
                os.environ.setdefault(key, val)


load_dotenv()

LOCAL = os.path.join(ROOT, 'ChatGPT会话批量导出.user.js')
_install_env = (os.environ.get('INSTALL_PAGE') or '').strip()
if not _install_env:
    INSTALL_PAGE = os.path.join(ROOT, 'install.html')
elif _install_env.lower() in ('0', 'false', 'off', 'none'):
    INSTALL_PAGE = None
else:
    INSTALL_PAGE = _install_env if os.path.isabs(_install_env) else os.path.join(ROOT, _install_env)

HOST = os.environ.get('ECS_HOST')
PORT = int(os.environ.get('ECS_PORT', '22'))
USER = os.environ.get('ECS_USER')
PASSWORD = os.environ.get('ECS_PASS')
SSH_KEY = os.environ.get('ECS_SSH_KEY')
REMOTE_DIR = os.environ.get('ECS_REMOTE_DIR', '/opt/openremote/userscripts')
REMOTE_FILE = REMOTE_DIR + '/cbe.user.js'
CADDYFILE = os.environ.get('ECS_CADDYFILE', '')
URL = os.environ.get('UPDATE_URL')
DOMAIN = os.environ.get('UPDATE_DOMAIN', '')


def validate_config():
    missing = [k for k, v in [('ECS_HOST', HOST), ('ECS_USER', USER), ('UPDATE_URL', URL)] if not v]
    if not PASSWORD and not SSH_KEY:
        missing.append('ECS_PASS 或 ECS_SSH_KEY')
    if missing:
        raise SystemExit('缺少环境变量：' + ', '.join(missing))
    data = open(LOCAL, 'rb').read()
    if URL.encode() not in data.split(b'==/UserScript==')[0]:
        raise SystemExit('脚本头未包含 UPDATE_URL：' + URL)
    m = re.search(rb'// @version\s+([0-9.]+)', data)
    if not m:
        raise SystemExit('脚本头未找到 @version')
    return data, m.group(1).decode()


def exec_cmd(cli, cmd):
    _, out, err = cli.exec_command(cmd, timeout=40)
    o = out.read().decode('utf-8', 'replace').strip()
    e = err.read().decode('utf-8', 'replace').strip()
    code = out.channel.recv_exit_status()
    return code, o, e


def ensure_caddy_route(cli):
    """可选：为 Caddyfile 追加 /userscript/* 静态路由（仅在提供 ECS_CADDYFILE 与 UPDATE_DOMAIN 时）。"""
    if not CADDYFILE or not DOMAIN:
        print('未提供 ECS_CADDYFILE / UPDATE_DOMAIN，跳过 Caddy 路由配置')
        return
    code, old, err = exec_cmd(cli, 'cat ' + CADDYFILE)
    if code != 0:
        raise RuntimeError('读取 Caddyfile 失败：' + err)
    if 'handle_path /userscript/*' in old:
        print('Caddy 更新端点已存在，跳过配置修改')
        return
    block = """%s {
    tls internal
    encode zstd gzip
    handle_path /userscript/* {
        root * %s
        file_server
        header Cache-Control "no-cache, must-revalidate"
        header Access-Control-Allow-Origin "*"
    }
}
""" % (DOMAIN, REMOTE_DIR)
    exec_cmd(cli, 'cp %s %s.bak.$(date +%%Y%%m%%d%%H%%M%%S)' % (CADDYFILE, CADDYFILE))
    new = re.sub(r'^' + re.escape(DOMAIN) + r'\s*\{[\s\S]*?\n\}\n', block, old, count=1, flags=re.M)
    if new == old:
        raise RuntimeError('Caddyfile 未匹配站点块，已中止（请手动配置静态路由）')
    with cli.open_sftp().open(CADDYFILE, 'w') as f:
        f.write(new)
    code, o, e = exec_cmd(cli, 'caddy validate --config %s --adapter=caddyfile' % CADDYFILE)
    if code != 0:
        raise RuntimeError('Caddyfile 校验失败：' + o + e)
    code, o, e = exec_cmd(cli, 'systemctl reload caddy || systemctl restart caddy')
    if code != 0:
        raise RuntimeError('Caddy 重载失败：' + o + e)
    print('Caddy 已追加静态更新端点并重载')


def main():
    data, ver = validate_config()
    cli = paramiko.SSHClient()
    cli.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    cli.connect(HOST, PORT, USER, password=PASSWORD, key_filename=SSH_KEY,
                timeout=15, allow_agent=False, look_for_keys=False)
    try:
        sftp = cli.open_sftp()
        try:
            sftp.stat(REMOTE_DIR)
        except OSError:
            sftp.mkdir(REMOTE_DIR)
        with sftp.open(REMOTE_FILE, 'wb') as f:
            f.write(data)
        if INSTALL_PAGE and os.path.isfile(INSTALL_PAGE):
            with sftp.open(REMOTE_DIR + '/install.html', 'wb') as f:
                f.write(open(INSTALL_PAGE, 'rb').read())
        sftp.close()
        ensure_caddy_route(cli)
        code, o, e = exec_cmd(cli, 'curl -s -o /dev/null -w "%{http_code} %{content_type}" ' + URL)
        print('线上验证：', o or (e + ' / HTTP ' + str(code)))
        if INSTALL_PAGE and os.path.isfile(INSTALL_PAGE):
            code, o, e = exec_cmd(cli, 'curl -s -o /dev/null -w "%{http_code} %{content_type}" ' + URL.rsplit('/', 1)[0] + '/install.html')
            print('安装页验证：', o or (e + ' / HTTP ' + str(code)))
        print('已发布 v%s → %s' % (ver, URL))
    finally:
        cli.close()


if __name__ == '__main__':
    main()
