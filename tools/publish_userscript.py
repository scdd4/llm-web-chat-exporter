# -*- coding: utf-8 -*-
"""将用户脚本安全发布到自有服务器（脱敏通用加固版）。

特性：
  1. 全量环境变量 / 仓库根目录 .env 配置（已设置的环境变量优先），零硬编码 IP/密码/私钥。
  2. 覆盖前自动对远端已有文件做带时间戳备份（存于独立备份目录，避免暴露在静态站点根目录下）。
  3. 采用「上传 .tmp 临时文件 + 校验字节数 + mv 原子替换」，避免传输中断产生残缺文件。
  4. 严禁自动改写 Caddyfile（仅在提供 ECS_CADDYFILE 时做只读路由检查，不修改或覆盖任何配置）。
  5. 支持 `--check` 本地只读门禁校验（无需 SSH 凭据即可校验版本号与元数据一致性）。

用法：
  python tools/publish_userscript.py --check
  export ECS_HOST=... ECS_USER=... ECS_PASS=... UPDATE_URL=https://your.domain/userscript/cbe.user.js
  python tools/publish_userscript.py
"""
import argparse
import datetime
import hashlib
import os
import posixpath
import re
import shlex
import sys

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


def resolve_install_page():
    env_val = (os.environ.get('INSTALL_PAGE') or '').strip()
    if not env_val:
        return os.path.join(ROOT, 'install.html')
    if env_val.lower() in ('0', 'false', 'off', 'none'):
        return None
    return env_val if os.path.isabs(env_val) else os.path.join(ROOT, env_val)


def read_and_validate_script(local_path, expected_url=None):
    """校验本地油猴脚本头部元数据、版本号一致性与更新地址。"""
    data = open(local_path, 'rb').read()
    parts = data.split(b'==/UserScript==', 1)
    if len(parts) < 2:
        raise SystemExit('脚本缺少 ==/UserScript== 元数据块：' + local_path)
    header = parts[0]

    m_ver = re.search(rb'^\s*//\s*@version\s+([0-9]+(?:\.[0-9]+)*)\s*$', header, re.M)
    if not m_ver:
        raise SystemExit('脚本头未找到 @version')
    ver = m_ver.group(1).decode('utf-8')

    m_const = re.search(rb"const\s+CBE_VERSION\s*=\s*'([^']+)'", data)
    if not m_const or m_const.group(1).decode('utf-8') != ver:
        found = m_const.group(1).decode('utf-8') if m_const else '<缺失>'
        raise SystemExit(f'版本号不一致：@version={ver}，CBE_VERSION={found}')

    m_upd = re.search(rb'^\s*//\s*@updateURL\s+(\S+)\s*$', header, re.M)
    m_dl = re.search(rb'^\s*//\s*@downloadURL\s+(\S+)\s*$', header, re.M)
    if not m_upd or not m_dl:
        raise SystemExit('脚本头缺少 @updateURL 或 @downloadURL')
    upd_url = m_upd.group(1).decode('utf-8')
    dl_url = m_dl.group(1).decode('utf-8')
    if upd_url != dl_url:
        raise SystemExit(f'@updateURL 与 @downloadURL 不一致：{upd_url} != {dl_url}')
    if expected_url and upd_url != expected_url:
        raise SystemExit(f'脚本头更新地址 ({upd_url}) 与 UPDATE_URL ({expected_url}) 不一致')

    return data, ver, upd_url


def lf_sha256(data):
    return hashlib.sha256(data.replace(b'\r\n', b'\n')).hexdigest()


def exec_cmd(cli, cmd):
    _, out, err = cli.exec_command(cmd, timeout=40)
    o = out.read().decode('utf-8', 'replace').strip()
    e = err.read().decode('utf-8', 'replace').strip()
    code = out.channel.recv_exit_status()
    return code, o, e


def atomic_upload_with_backup(cli, sftp, data, remote_dir, remote_name, backup_dir, stamp):
    """备份已有远端文件（如存在），再以 .tmp 上传并原子 mv 替换。"""
    target = posixpath.join(remote_dir, remote_name)
    tmp_path = posixpath.join(remote_dir, f'.{remote_name}.{os.getpid()}.tmp')

    # 1) 覆盖前备份既有产物到独立备份目录（不污染静态托管目录）
    backup_cmd = (
        f'if [ -f {shlex.quote(target)} ]; then '
        f'mkdir -p {shlex.quote(backup_dir)} && '
        f'cp -p {shlex.quote(target)} {shlex.quote(posixpath.join(backup_dir, f"{remote_name}.bak.{stamp}"))} && '
        f'echo BACKED_UP; else echo NEW_FILE; fi'
    )
    code, out, err = exec_cmd(cli, backup_cmd)
    if code != 0:
        raise RuntimeError(f'远端备份失败 ({remote_name})：{err or out}')
    if out == 'BACKED_UP':
        print(f'已备份远端旧文件 → {posixpath.join(backup_dir, f"{remote_name}.bak.{stamp}")}')

    # 2) 上传到临时文件并校验写入字节数
    try:
        with sftp.open(tmp_path, 'wb') as f:
            f.write(data)
        st = sftp.stat(tmp_path)
        if st.st_size != len(data):
            raise RuntimeError(f'临时文件大小不匹配：期望 {len(data)}，实际 {st.st_size}')
    except Exception:
        try:
            sftp.remove(tmp_path)
        except OSError:
            pass
        raise

    # 3) 设为 0644 并原子替换目标文件
    mv_cmd = f'chmod 0644 {shlex.quote(tmp_path)} && mv -f {shlex.quote(tmp_path)} {shlex.quote(target)}'
    code, out, err = exec_cmd(cli, mv_cmd)
    if code != 0:
        raise RuntimeError(f'原子替换失败 ({remote_name})：{err or out}')
    print(f'已原子发布：{target}（{len(data)} B）')


def check_caddy_route_readonly(cli, caddyfile):
    """只读检查 Caddyfile 是否包含 /userscript/* 路由，严禁自动修改或覆盖 Caddyfile。"""
    if not caddyfile:
        print('未设置 ECS_CADDYFILE，跳过 Caddy 路由只读检查')
        return
    code, content, err = exec_cmd(cli, 'cat ' + shlex.quote(caddyfile))
    if code != 0:
        print(f'警告：读取 Caddyfile 失败（仅只读检查，未修改）：{err}')
        return
    if 'handle_path /userscript/*' in content:
        print('Caddy 路由只读检查通过：已存在 handle_path /userscript/*')
    else:
        print('警告：Caddyfile 中未检测到 handle_path /userscript/*。')
        print('出于安全红线，本脚本不会自动改写 Caddyfile；请参照 examples/Caddyfile.userscript.example 手动添加并执行 caddy validate。')


def verify_remote_endpoint(cli, url, local_data, label):
    """从服务器本机或公网验证 HTTP 状态码、响应头与 LF 归一化哈希。"""
    domain_m = re.match(r'^https?://([^/:]+)', url)
    resolve_arg = f'--resolve {shlex.quote(domain_m.group(1))}:443:127.0.0.1 ' if domain_m and url.startswith('https://') else ''
    hdr_cmd = f'curl -sSI {resolve_arg}-H "Cache-Control: no-cache" {shlex.quote(url)}'
    code, hdrs, err = exec_cmd(cli, hdr_cmd)
    if code != 0:
        print(f'{label} 响应头检查异常：{err or hdrs}')
        return
    first_line = hdrs.splitlines()[0] if hdrs else ''
    low = hdrs.lower()
    has_nc = 'no-cache' in low
    has_cors = 'access-control-allow-origin: *' in low

    # 校验归一化 SHA256
    hash_cmd = (
        f'curl -sSL {resolve_arg}-H "Cache-Control: no-cache" {shlex.quote(url)} '
        '| tr -d "\\r" | sha256sum | awk \'{print $1}\''
    )
    h_code, remote_sha, _ = exec_cmd(cli, hash_cmd)
    local_sha = lf_sha256(local_data)
    match = (h_code == 0 and remote_sha.strip().lower() == local_sha)
    print(f'{label} 线上验收：{first_line} | no-cache={has_nc} | CORS*={has_cors} | LF-SHA256一致={match} ({local_sha[:12]})')
    if not match:
        raise RuntimeError(f'{label} 线上内容校验不一致：期望 {local_sha[:12]}，远端 {remote_sha[:12]}')


def main():
    parser = argparse.ArgumentParser(description='安全发布油猴脚本与安装页（备份 + 原子替换 + 只读 Caddy 检查）')
    parser.add_argument('--check', action='store_true', help='仅执行本地元数据与脚本一致性只读校验，不连接服务器')
    args = parser.parse_args()

    load_dotenv()

    local_script = os.path.join(ROOT, 'ChatGPT会话批量导出.user.js')
    install_page = resolve_install_page()
    url = os.environ.get('UPDATE_URL')

    # 上传前统一使用 LF 行尾，确保线上与仓库 LF 归一化后逐字节一致
    raw_data, ver, script_url = read_and_validate_script(local_script, expected_url=url or None)
    upload_data = raw_data.replace(b'\r\n', b'\n')
    effective_url = url or script_url

    if args.check:
        print(f'[本地只读校验通过] v{ver} | 字节={len(raw_data)} (LF={len(upload_data)}) | SHA256(LF)={lf_sha256(raw_data)[:12]}')
        print(f'  更新地址：{effective_url}')
        if install_page:
            exists = os.path.isfile(install_page)
            print(f'  安装页：{install_page}（存在={exists}）')
            if not exists:
                raise SystemExit('安装页文件不存在：' + install_page)
        return

    host = os.environ.get('ECS_HOST')
    port = int(os.environ.get('ECS_PORT', '22'))
    user = os.environ.get('ECS_USER')
    password = os.environ.get('ECS_PASS')
    ssh_key = os.environ.get('ECS_SSH_KEY')
    remote_dir = os.environ.get('ECS_REMOTE_DIR', '/opt/openremote/userscripts')
    backup_dir = os.environ.get('ECS_BACKUP_DIR', '/opt/openremote/userscripts-backups')
    caddyfile = os.environ.get('ECS_CADDYFILE', '')

    missing = [k for k, v in [('ECS_HOST', host), ('ECS_USER', user), ('UPDATE_URL', url)] if not v]
    if not password and not ssh_key:
        missing.append('ECS_PASS 或 ECS_SSH_KEY')
    if missing:
        raise SystemExit('缺少环境变量：' + ', '.join(missing))

    import paramiko

    stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
    cli = paramiko.SSHClient()
    cli.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    cli.connect(
        host, port, user,
        password=password or None,
        key_filename=ssh_key or None,
        timeout=15, allow_agent=False, look_for_keys=False,
    )
    try:
        code, _, err = exec_cmd(cli, 'mkdir -p ' + shlex.quote(remote_dir))
        if code != 0:
            raise RuntimeError('创建远端目录失败：' + err)

        sftp = cli.open_sftp()
        try:
            atomic_upload_with_backup(cli, sftp, upload_data, remote_dir, 'cbe.user.js', backup_dir, stamp)
            install_data = None
            if install_page and os.path.isfile(install_page):
                install_data = open(install_page, 'rb').read().replace(b'\r\n', b'\n')
                atomic_upload_with_backup(cli, sftp, install_data, remote_dir, 'install.html', backup_dir, stamp)
        finally:
            sftp.close()

        check_caddy_route_readonly(cli, caddyfile)
        verify_remote_endpoint(cli, effective_url, upload_data, '主脚本')
        if install_data is not None:
            install_url = effective_url.rsplit('/', 1)[0] + '/install.html'
            verify_remote_endpoint(cli, install_url, install_data, '安装页')
        print(f'发布完成：v{ver} → {effective_url}')
    finally:
        cli.close()


if __name__ == '__main__':
    main()
