#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
生产环境启动脚本
"""

import logging
import os
import sys
from datetime import datetime

if sys.version_info < (3, 7):
    print("❌ 需要 Python 3.7 或更高版本")
    sys.exit(1)

try:
    from flask import Flask  # noqa: F401
    from flask_cors import CORS  # noqa: F401
except ImportError as e:
    print(f"❌ 缺少依赖包: {e}")
    print("请运行: pip install -r requirements.txt")
    sys.exit(1)


def setup_production_logging():
    """设置生产环境日志（在导入 api_server 之前执行，避免重复配置）"""
    server_dir = os.path.dirname(os.path.abspath(__file__))
    log_dir = os.path.join(server_dir, 'logs')
    os.makedirs(log_dir, exist_ok=True)
    log_file = os.path.join(log_dir, f'api_server_{datetime.now().strftime("%Y%m%d")}.log')

    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
        handlers=[
            logging.FileHandler(log_file, encoding='utf-8'),
            logging.StreamHandler(sys.stdout)
        ]
    )


def main():
    print("🚀 启动测试标签选择器 API 服务器...")
    setup_production_logging()

    from api_server import app, ensure_data_directory, logger

    ensure_data_directory()

    host = os.environ.get('HOST', '0.0.0.0')
    port = int(os.environ.get('PORT', 5000))
    debug = os.environ.get('DEBUG', 'False').lower() == 'true'

    logger.info(f"🌐 服务器地址: http://{host}:{port}")
    logger.info(f"🔧 调试模式: {'开启' if debug else '关闭'}")
    logger.info(f"📊 API状态检查: http://{host}:{port}/jenkins/109/api/status")

    try:
        app.run(
            host=host,
            port=port,
            debug=debug,
            threaded=True,
            use_reloader=False
        )
    except Exception as e:
        logger.error(f"❌ 服务器启动失败: {e}")
        sys.exit(1)


if __name__ == '__main__':
    main()
