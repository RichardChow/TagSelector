#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TagSelector 本地一键开发与离线验证启动器（脱离 109 生产环境）。

特点：
- 单进程同源托管前端静态页面 + 完整 Flask API（默认 http://127.0.0.1:5000），
  切页（tag-selector / txt-generator / suite-tag-tree）自动命中 config.js 同源规则，不依赖 109。
- 数据与保存的 .txt 完全隔离在 server/data/local_dev*（已被 .gitignore 忽略），
  不会污染生产数据，也不会写入公司共享盘。
"""

import argparse
import http.client
import logging
import os
import socket
import sys
import threading
import time
import webbrowser
from flask import abort, redirect, send_from_directory

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SERVER_DIR = os.path.join(REPO_ROOT, 'server')
LOG_DIR = os.path.join(SERVER_DIR, 'logs')

BLOCKED_PREFIXES = (
    'jenkins/109/api',
    '.git',
    'server/data',
    'server/logs',
    'server/venv',
)


def is_port_in_use(host, port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.5)
        return sock.connect_ex((host, port)) == 0


def setup_dev_logging():
    os.makedirs(LOG_DIR, exist_ok=True)
    log_file = os.path.join(LOG_DIR, 'dev_local.log')
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s - %(levelname)s - %(message)s',
        handlers=[
            logging.FileHandler(log_file, encoding='utf-8'),
            logging.StreamHandler(sys.stdout),
        ],
    )


def open_browser_when_ready(host, port, path='/tag-selector.html'):
    target_url = f'http://{host}:{port}{path}'
    for _ in range(60):
        conn = None
        try:
            conn = http.client.HTTPConnection(host, port, timeout=0.5)
            conn.request('GET', '/jenkins/109/api/status')
            resp = conn.getresponse()
            resp.read()
            if resp.status == 200:
                webbrowser.open(target_url)
                return
        except Exception:
            time.sleep(0.15)
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass


def register_static_routes(app):
    @app.route('/', methods=['GET'])
    def dev_index():
        return redirect('/tag-selector.html')

    @app.route('/<path:filename>', methods=['GET'])
    def dev_static_files(filename):
        norm = filename.replace('\\', '/').lstrip('/')
        for prefix in BLOCKED_PREFIXES:
            if norm == prefix or norm.startswith(prefix + '/'):
                abort(404)
        full_path = os.path.realpath(os.path.join(REPO_ROOT, norm))
        repo_real = os.path.realpath(REPO_ROOT)
        if os.path.commonpath([repo_real, full_path]) != repo_real or not os.path.isfile(full_path):
            abort(404)
        resp = send_from_directory(REPO_ROOT, norm)
        resp.headers['Cache-Control'] = 'no-store'
        return resp


def main():
    parser = argparse.ArgumentParser(description='TagSelector 本地开发与完整功能验证服务')
    parser.add_argument('--host', default='127.0.0.1', help='监听地址（默认 127.0.0.1）')
    parser.add_argument('--port', type=int, default=5000, help='监听端口（默认 5000，与 config.js 同源规则一致）')
    parser.add_argument('--no-browser', action='store_true', help='启动后不自动打开浏览器')
    parser.add_argument('--data-dir', default='', help='自定义本地数据目录（默认 server/data/local_dev）')
    args = parser.parse_args()

    if is_port_in_use(args.host, args.port):
        print(f'[ERROR] 端口 {args.host}:{args.port} 已被占用，请先关闭已有服务或指定 --port。')
        sys.exit(1)

    data_dir = args.data_dir.strip() or os.path.join(SERVER_DIR, 'data', 'local_dev')
    saved_txt_dir = os.path.join(SERVER_DIR, 'data', 'local_dev_txt')
    os.environ.setdefault('DATA_DIR', data_dir)
    os.environ.setdefault('SAVE_SERVER_PATH', saved_txt_dir)
    os.environ.setdefault('SUITE_TAGS_FILE', os.path.join(REPO_ROOT, 'data', 'suite-tags.json'))
    os.environ.setdefault(
        'CORS_ORIGINS',
        f'http://{args.host}:{args.port},http://localhost:{args.port},http://127.0.0.1:8080,http://localhost:8080,null',
    )

    os.makedirs(os.environ['DATA_DIR'], exist_ok=True)
    os.makedirs(os.environ['SAVE_SERVER_PATH'], exist_ok=True)
    setup_dev_logging()

    if SERVER_DIR not in sys.path:
        sys.path.insert(0, SERVER_DIR)

    from api_server import app, ensure_data_directory  # noqa: E402

    ensure_data_directory()
    register_static_routes(app)

    base = f'http://{args.host}:{args.port}'
    print('=' * 64)
    print('TagSelector 本地调试服务（脱离 109 生产环境）')
    print('=' * 64)
    print(f'  标签选择器:   {base}/tag-selector.html')
    print(f'  txt 生成器:   {base}/txt-generator.html')
    print(f'  只读套件树:   {base}/suite-tag-tree.html')
    print(f'  API 健康检查: {base}/jenkins/109/api/status')
    print(f'  本地数据目录: {os.environ["DATA_DIR"]}')
    print(f'  本地 TXT 输出: {os.environ["SAVE_SERVER_PATH"]}')
    print('-' * 64)
    print('  提示: 所有读写均隔离在本地 server/data/，不会触碰 109 或共享盘。')
    print('  按 Ctrl+C 停止服务。')
    print('=' * 64)

    if not args.no_browser:
        threading.Thread(
            target=open_browser_when_ready,
            args=(args.host, args.port),
            daemon=True,
        ).start()

    try:
        app.run(
            host=args.host,
            port=args.port,
            debug=False,
            threaded=True,
            use_reloader=False,
        )
    except KeyboardInterrupt:
        print('\n已停止 TagSelector 本地调试服务。')


if __name__ == '__main__':
    main()
