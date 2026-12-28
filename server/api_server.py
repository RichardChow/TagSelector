#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
测试标签选择器 - Python API 服务器
提供共享配置管理、置顶管理、Suite Tag 快照读取及部署 TXT 文件保存服务。
"""

import json
import logging
import os
import platform
import random
import re
import shutil
import string
import subprocess
import tempfile
import threading
import time
import traceback
from datetime import datetime

from flask import Flask, jsonify, request
from flask_cors import CORS

# 仅在尚未配置 root handler 时初始化日志（避免与 start_server.py 冲突）
if not logging.getLogger().handlers:
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s - %(levelname)s - %(message)s',
        handlers=[
            logging.FileHandler('api_server.log', encoding='utf-8'),
            logging.StreamHandler()
        ]
    )
logger = logging.getLogger(__name__)

app = Flask(__name__)

# 可配置的 CORS 白名单（通过环境变量 CORS_ORIGINS 覆盖，逗号分隔）
DEFAULT_CORS_ORIGINS = [
    'http://10.91.90.109:8080',
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    'http://localhost:5000',
    'http://127.0.0.1:5000',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'null',
]
env_origins = os.environ.get('CORS_ORIGINS', '').strip()
CORS_ORIGINS = [o.strip() for o in env_origins.split(',') if o.strip()] if env_origins else DEFAULT_CORS_ORIGINS

CORS(
    app,
    origins=CORS_ORIGINS,
    methods=['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allow_headers=['Content-Type', 'Authorization'],
    supports_credentials=False
)

# 路径与并发锁配置
SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SERVER_DIR)
DATA_DIR = os.environ.get('DATA_DIR', os.path.join(SERVER_DIR, 'data'))
CURRENT_DATA_FILE = os.path.join(DATA_DIR, 'current_data.json')
CONFIGS_FILE = os.path.join(DATA_DIR, 'configs.json')
PINNED_CONFIGS_FILE = os.path.join(DATA_DIR, 'pinned_configs.json')
SNIPPETS_FILE = os.path.join(DATA_DIR, 'snippets.json')
SETTINGS_FILE = os.path.join(DATA_DIR, 'settings.json')
SUITE_TAGS_FILE = os.environ.get(
    'SUITE_TAGS_FILE',
    os.path.join(REPO_ROOT, 'data', 'suite-tags.json')
)
DURATION_BASELINE_FILE = os.environ.get(
    'DURATION_BASELINE_FILE',
    os.path.join(REPO_ROOT, 'data', 'duration-baseline.json')
)

# 文件名白名单：仅允许常见安全文件名字符，强制 .txt 扩展名，杜绝路径穿越
SAFE_TXT_FILENAME_RE = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._()\- ]{0,95}\.txt$', re.IGNORECASE)

FILE_LOCK = threading.RLock()


def ensure_data_directory():
    """确保数据目录存在"""
    os.makedirs(DATA_DIR, exist_ok=True)


def load_json_file(file_path, default_value=None):
    """线程安全地读取 JSON 文件"""
    with FILE_LOCK:
        try:
            if os.path.exists(file_path):
                with open(file_path, 'r', encoding='utf-8') as f:
                    return json.load(f)
            return default_value
        except Exception as e:
            logger.error(f"❌ 加载文件失败 {file_path}: {e}")
            return default_value


def save_json_file(file_path, data):
    """线程安全 + 原子替换写入 JSON 文件，防止并发写入损坏数据"""
    with FILE_LOCK:
        tmp_path = None
        try:
            ensure_data_directory()
            target_dir = os.path.dirname(os.path.abspath(file_path))
            os.makedirs(target_dir, exist_ok=True)
            with tempfile.NamedTemporaryFile(
                mode='w',
                encoding='utf-8',
                dir=target_dir,
                prefix='.tmp_',
                suffix='.json',
                delete=False
            ) as tmp_file:
                json.dump(data, tmp_file, ensure_ascii=False, indent=2)
                tmp_file.flush()
                os.fsync(tmp_file.fileno())
                tmp_path = tmp_file.name
            os.replace(tmp_path, file_path)
            tmp_path = None
            return True
        except Exception as e:
            logger.error(f"❌ 保存文件失败 {file_path}: {e}")
            return False
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.unlink(tmp_path)
                except OSError:
                    pass


def validate_safe_txt_filename(file_name):
    """校验待保存的 TXT 文件名，严格阻止路径穿越与非法字符"""
    if not isinstance(file_name, str):
        return None, '文件名必须是字符串'
    cleaned = file_name.strip()
    if not cleaned:
        return None, '文件名不能为空'
    if '/' in cleaned or '\\' in cleaned or '..' in cleaned or '\x00' in cleaned:
        return None, '文件名不能包含路径分隔符或上级目录引用'
    if os.path.basename(cleaned) != cleaned:
        return None, '非法文件名'
    if not SAFE_TXT_FILENAME_RE.match(cleaned):
        return None, '文件名格式不合法，仅支持字母、数字、点、横杠、下划线、空格和括号，且必须以 .txt 结尾'
    return cleaned, None


def resolve_non_conflicting_path(target_dir, file_name):
    """在 target_dir 内生成不冲突的安全目标路径，并断言路径不会逃逸出 target_dir"""
    base_dir_real = os.path.realpath(target_dir)
    name_without_ext, ext = os.path.splitext(file_name)

    final_name = file_name
    counter = 1
    while True:
        candidate = os.path.join(target_dir, final_name)
        candidate_real = os.path.realpath(candidate)
        if os.path.commonpath([base_dir_real, candidate_real]) != base_dir_real:
            raise ValueError('目标路径超出允许目录范围')
        if not os.path.exists(candidate):
            return final_name, candidate
        final_name = f"{name_without_ext}({counter}){ext}"
        counter += 1


def get_default_server_save_path():
    """获取部署 TXT 默认保存目录（支持 SAVE_SERVER_PATH 环境变量覆盖）"""
    override = os.environ.get('SAVE_SERVER_PATH', '').strip()
    if override:
        return override
    if platform.system() == 'Linux':
        return '/home/enm/S/Version to V&V/AT'
    return r'\\netstore-ch\R&D TN China\R&D_Server\Version Management\Dev_Version\Version to V&V\AT'


@app.route('/jenkins/109/api/suiteTags', methods=['GET'])
def get_suite_tags():
    """获取由 scripts/build_suite_tag_tree.py 生成的最新 Suite Tag 快照"""
    try:
        data = load_json_file(SUITE_TAGS_FILE)
        if data is None:
            return jsonify({'error': '未找到 Suite Tag 快照文件', 'path': SUITE_TAGS_FILE}), 404
        return jsonify({
            'success': True,
            'data': data
        })
    except Exception as e:
        logger.error(f"❌ 获取 Suite Tag 快照异常: {e}")
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/durationBaseline', methods=['GET'])
def get_duration_baseline():
    """获取由 scripts/fetch_duration_baseline.py 生成的耗时基准快照（v1.3 兜底接口）"""
    try:
        data = load_json_file(DURATION_BASELINE_FILE)
        if data is None:
            return jsonify({'error': '未找到耗时基准文件', 'path': DURATION_BASELINE_FILE}), 404
        return jsonify({
            'success': True,
            'data': data
        })
    except Exception as e:
        logger.error(f"❌ 获取耗时基准文件异常: {e}")
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/saveCurrentData', methods=['POST'])
def save_current_data():
    """保存当前数据（向后兼容保留）"""
    try:
        request_data = request.get_json(silent=True)
        if not request_data or 'data' not in request_data:
            return jsonify({'error': '缺少数据字段'}), 400

        data = request_data['data']
        save_data = {
            'data': data,
            'savedAt': datetime.now().isoformat(),
            'version': '2.0'
        }

        if save_json_file(CURRENT_DATA_FILE, save_data):
            return jsonify({
                'success': True,
                'message': '数据保存成功',
                'savedAt': save_data['savedAt']
            })
        return jsonify({'error': '保存数据失败'}), 500
    except Exception as e:
        logger.error(f"❌ 保存当前数据异常: {e}")
        logger.error(traceback.format_exc())
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/loadCurrentData', methods=['GET'])
def load_current_data():
    """加载当前数据（向后兼容保留）"""
    try:
        saved_data = load_json_file(CURRENT_DATA_FILE)
        if saved_data is None:
            return jsonify({'error': '没有保存的数据'}), 404

        return jsonify({
            'success': True,
            'data': saved_data.get('data', {}),
            'savedAt': saved_data.get('savedAt'),
            'version': saved_data.get('version', '1.0')
        })
    except Exception as e:
        logger.error(f"❌ 加载当前数据异常: {e}")
        logger.error(traceback.format_exc())
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/clearCurrentData', methods=['DELETE'])
def clear_current_data():
    """清除当前数据"""
    try:
        with FILE_LOCK:
            if os.path.exists(CURRENT_DATA_FILE):
                os.remove(CURRENT_DATA_FILE)
                logger.info("🗑️ 已删除当前数据文件")
        return jsonify({'success': True, 'message': '数据清除成功'})
    except Exception as e:
        logger.error(f"❌ 清除当前数据异常: {e}")
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/checkData', methods=['GET'])
def check_data():
    """检查是否有保存的数据"""
    try:
        return jsonify({
            'success': True,
            'exists': os.path.exists(CURRENT_DATA_FILE),
            'suiteTagsExists': os.path.exists(SUITE_TAGS_FILE)
        })
    except Exception as e:
        logger.error(f"❌ 检查数据异常: {e}")
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/getDataInfo', methods=['GET'])
def get_data_info():
    """获取数据统计信息"""
    try:
        saved_data = load_json_file(CURRENT_DATA_FILE)
        if saved_data is None:
            return jsonify({'error': '没有保存的数据'}), 404

        data = saved_data.get('data', {})
        groups = data.get('featureGroups', []) if isinstance(data, dict) else []
        feature_count = sum(len(g.get('features', [])) for g in groups)
        sub_feature_count = sum(
            len(f.get('subFeatures', []))
            for g in groups
            for f in g.get('features', [])
        )

        info = {
            'source': data.get('source', '未知来源') if isinstance(data, dict) else '未知来源',
            'savedAt': saved_data.get('savedAt'),
            'groupCount': len(groups),
            'featureCount': feature_count,
            'subFeatureCount': sub_feature_count,
            'testLevels': data.get('testLevels', []) if isinstance(data, dict) else [],
            'version': saved_data.get('version', '1.0')
        }
        return jsonify({'success': True, 'info': info})
    except Exception as e:
        logger.error(f"❌ 获取数据信息异常: {e}")
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/saveConfigs', methods=['POST'])
def save_configs():
    """保存配置列表（兼容 v1 与 v2 配置结构）"""
    try:
        request_data = request.get_json(silent=True)
        if not request_data or 'configs' not in request_data:
            return jsonify({'error': '缺少配置字段'}), 400

        configs = request_data['configs']
        if not isinstance(configs, list):
            return jsonify({'error': '配置列表必须是数组格式'}), 400

        save_data = {
            'configs': configs,
            'savedAt': datetime.now().isoformat(),
            'version': '2.0'
        }

        if save_json_file(CONFIGS_FILE, save_data):
            logger.info(f"💾 已保存配置，配置数量: {len(configs)}")
            return jsonify({
                'success': True,
                'message': '配置保存成功',
                'savedAt': save_data['savedAt']
            })
        return jsonify({'error': '保存配置失败'}), 500
    except Exception as e:
        logger.error(f"❌ 保存配置异常: {e}")
        logger.error(traceback.format_exc())
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/loadConfigs', methods=['GET'])
def load_configs():
    """加载配置列表"""
    try:
        saved_data = load_json_file(CONFIGS_FILE)
        if saved_data is None:
            return jsonify({
                'success': True,
                'configs': [],
                'savedAt': None,
                'version': '2.0'
            })

        configs = saved_data.get('configs', [])
        return jsonify({
            'success': True,
            'configs': configs,
            'savedAt': saved_data.get('savedAt'),
            'version': saved_data.get('version', '1.0')
        })
    except Exception as e:
        logger.error(f"❌ 加载配置异常: {e}")
        logger.error(traceback.format_exc())
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/savePinnedConfigs', methods=['POST'])
def save_pinned_configs():
    """保存置顶配置 ID 列表"""
    try:
        request_data = request.get_json(silent=True)
        if not request_data or 'pinnedConfigs' not in request_data:
            return jsonify({'error': '缺少置顶配置字段'}), 400

        pinned_configs = request_data['pinnedConfigs']
        if not isinstance(pinned_configs, list):
            return jsonify({'error': '置顶配置必须是数组格式'}), 400

        save_data = {
            'pinnedConfigs': pinned_configs,
            'savedAt': datetime.now().isoformat(),
            'version': '2.0'
        }

        if save_json_file(PINNED_CONFIGS_FILE, save_data):
            logger.info(f"📌 已保存置顶配置，数量: {len(pinned_configs)}")
            return jsonify({
                'success': True,
                'message': '置顶配置保存成功',
                'savedAt': save_data['savedAt'],
                'count': len(pinned_configs)
            })
        return jsonify({'error': '保存置顶配置失败'}), 500
    except Exception as e:
        logger.error(f"❌ 保存置顶配置异常: {e}")
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/loadPinnedConfigs', methods=['GET'])
def load_pinned_configs():
    """加载置顶配置 ID 列表"""
    try:
        saved_data = load_json_file(PINNED_CONFIGS_FILE)
        if saved_data is None:
            return jsonify({
                'success': True,
                'pinnedConfigs': [],
                'savedAt': None
            })

        return jsonify({
            'success': True,
            'pinnedConfigs': saved_data.get('pinnedConfigs', []),
            'savedAt': saved_data.get('savedAt'),
            'version': saved_data.get('version', '1.0')
        })
    except Exception as e:
        logger.error(f"❌ 加载置顶配置异常: {e}")
        return jsonify({'error': f'服务器错误: {e}'}), 500


def _sort_snippets(snippets):
    """按 updatedAt 降序排列常用参数组"""
    return sorted(
        snippets,
        key=lambda item: str(item.get('updatedAt') or ''),
        reverse=True
    )


def _has_control_chars(text):
    return any(ord(ch) < 32 or ord(ch) == 127 for ch in text)


@app.route('/jenkins/109/api/loadSnippets', methods=['GET'])
def load_snippets():
    """加载共享常用参数组列表"""
    try:
        with FILE_LOCK:
            saved_data = load_json_file(SNIPPETS_FILE)
            if saved_data is None:
                return jsonify({
                    'success': True,
                    'snippets': [],
                    'savedAt': None,
                    'version': '1.0'
                })

            raw_list = saved_data.get('snippets', [])
            snippets = _sort_snippets(raw_list if isinstance(raw_list, list) else [])
            return jsonify({
                'success': True,
                'snippets': snippets,
                'savedAt': saved_data.get('savedAt'),
                'version': saved_data.get('version', '1.0')
            })
    except Exception as e:
        logger.error(f"❌ 加载常用参数组异常: {e}")
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/saveSnippet', methods=['POST'])
def save_snippet():
    """按条新建或覆盖常用参数组（全流程在 FILE_LOCK 内原子更新）"""
    try:
        request_data = request.get_json(silent=True)
        if not isinstance(request_data, dict):
            return jsonify({'error': '请求体必须是 JSON 对象'}), 400

        raw_name = request_data.get('name')
        if not isinstance(raw_name, str) or _has_control_chars(raw_name):
            return jsonify({'error': '名称必须是合法字符串且不能包含控制字符'}), 400
        name = raw_name.strip()
        if len(name) < 1 or len(name) > 40:
            return jsonify({'error': '名称长度必须在 1–40 个字符之间'}), 400

        raw_args = request_data.get('args')
        if not isinstance(raw_args, list):
            return jsonify({'error': '参数列表 args 必须是数组'}), 400

        deduped_args = []
        seen_args = set()
        for item in raw_args:
            if not isinstance(item, str):
                return jsonify({'error': '参数项必须是字符串'}), 400
            if '\n' in item or '\r' in item:
                return jsonify({'error': '单条参数不得包含换行符'}), 400
            cleaned_arg = item.strip()
            if not cleaned_arg:
                continue
            if len(cleaned_arg) > 300:
                return jsonify({'error': '单条参数长度不得超过 300 个字符'}), 400
            if cleaned_arg not in seen_args:
                seen_args.add(cleaned_arg)
                deduped_args.append(cleaned_arg)

        if len(deduped_args) < 1 or len(deduped_args) > 30:
            return jsonify({'error': '去重后的有效参数数量必须在 1–30 条之间'}), 400

        raw_modifier = request_data.get('modifier')
        if raw_modifier is None:
            modifier = '匿名'
        elif not isinstance(raw_modifier, str) or _has_control_chars(raw_modifier):
            return jsonify({'error': '修改人字段格式非法'}), 400
        else:
            mod_clean = raw_modifier.strip()[:40]
            modifier = mod_clean if mod_clean else '匿名'

        overwrite = bool(request_data.get('overwrite', False))
        name_key = name.casefold()

        with FILE_LOCK:
            saved_data = load_json_file(SNIPPETS_FILE)
            raw_list = saved_data.get('snippets', []) if isinstance(saved_data, dict) else []
            snippets = list(raw_list) if isinstance(raw_list, list) else []

            existing_idx = None
            for idx, item in enumerate(snippets):
                if isinstance(item, dict) and str(item.get('name', '')).strip().casefold() == name_key:
                    existing_idx = idx
                    break

            now_iso = datetime.now().isoformat()

            if existing_idx is not None:
                existing = snippets[existing_idx]
                if not overwrite:
                    return jsonify({
                        'error': f'已存在同名常用参数组：{existing.get("name")}',
                        'conflict': {
                            'id': existing.get('id'),
                            'name': existing.get('name'),
                            'createdBy': existing.get('createdBy', '匿名'),
                            'updatedAt': existing.get('updatedAt')
                        }
                    }), 409

                target_snippet = {
                    'id': existing.get('id'),
                    'name': name,
                    'args': deduped_args,
                    'createdBy': existing.get('createdBy', '匿名'),
                    'createdAt': existing.get('createdAt') or now_iso,
                    'updatedBy': modifier,
                    'updatedAt': now_iso
                }
                snippets[existing_idx] = target_snippet
                created = False
            else:
                if len(snippets) >= 200:
                    return jsonify({'error': '常用参数组已达上限 200 个'}), 400

                existing_ids = {s.get('id') for s in snippets if isinstance(s, dict)}
                alphabet = string.ascii_lowercase + string.digits
                snp_id = f"snp_{int(time.time() * 1000)}_{''.join(random.choices(alphabet, k=5))}"
                while snp_id in existing_ids:
                    snp_id = f"snp_{int(time.time() * 1000)}_{''.join(random.choices(alphabet, k=5))}"

                target_snippet = {
                    'id': snp_id,
                    'name': name,
                    'args': deduped_args,
                    'createdBy': modifier,
                    'createdAt': now_iso,
                    'updatedBy': modifier,
                    'updatedAt': now_iso
                }
                snippets.append(target_snippet)
                created = True

            sorted_list = _sort_snippets(snippets)
            payload = {
                'version': '1.0',
                'savedAt': now_iso,
                'snippets': sorted_list
            }
            if not save_json_file(SNIPPETS_FILE, payload):
                return jsonify({'error': '保存常用参数组失败'}), 500

            action_str = '新建' if created else '覆盖更新'
            logger.info(f"🧩 已{action_str}常用参数组: {name} ({len(deduped_args)} 条参数, 操作人: {modifier})")
            return jsonify({
                'success': True,
                'created': created,
                'snippet': target_snippet,
                'snippets': sorted_list
            })
    except Exception as e:
        logger.error(f"❌ 保存常用参数组异常: {e}")
        logger.error(traceback.format_exc())
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/deleteSnippet', methods=['POST'])
def delete_snippet():
    """按 id 删除单条常用参数组"""
    try:
        request_data = request.get_json(silent=True)
        if not isinstance(request_data, dict):
            return jsonify({'error': '请求体必须是 JSON 对象'}), 400

        raw_id = request_data.get('id')
        if not isinstance(raw_id, str) or not raw_id.strip():
            return jsonify({'error': '缺少常用参数组 id'}), 400
        target_id = raw_id.strip()

        with FILE_LOCK:
            saved_data = load_json_file(SNIPPETS_FILE)
            raw_list = saved_data.get('snippets', []) if isinstance(saved_data, dict) else []
            snippets = list(raw_list) if isinstance(raw_list, list) else []

            kept = [s for s in snippets if not (isinstance(s, dict) and s.get('id') == target_id)]
            if len(kept) == len(snippets):
                return jsonify({'error': '未找到指定的常用参数组'}), 404

            sorted_list = _sort_snippets(kept)
            now_iso = datetime.now().isoformat()
            payload = {
                'version': '1.0',
                'savedAt': now_iso,
                'snippets': sorted_list
            }
            if not save_json_file(SNIPPETS_FILE, payload):
                return jsonify({'error': '删除常用参数组失败'}), 500

            logger.info(f"🗑️ 已删除常用参数组: {target_id}")
            return jsonify({
                'success': True,
                'snippets': sorted_list
            })
    except Exception as e:
        logger.error(f"❌ 删除常用参数组异常: {e}")
        return jsonify({'error': f'服务器错误: {e}'}), 500


SETTINGS_GROUP_ID_RE = re.compile(r'^[a-z0-9][a-z0-9-]{0,31}$')
SETTINGS_ENV_FILE_RE = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._()\- ]*\.txt$', re.IGNORECASE)


def _validate_quick_presets(raw_val):
    """校验并净化 quickPresets 列表（允许 0–8 项，不拦截环境约束 Tag 与 debug）"""
    if not isinstance(raw_val, list):
        return None, '快捷预设必须是数组'
    if len(raw_val) > 8:
        return None, '快捷预设最多支持 8 个'

    cleaned = []
    seen = set()
    for idx, item in enumerate(raw_val, start=1):
        if not isinstance(item, dict) or not isinstance(item.get('expr'), str):
            return None, f'第 {idx} 项格式非法，缺少字符串 expr'
        expr = item['expr'].strip()
        if len(expr) < 1 or len(expr) > 200:
            return None, f'第 {idx} 行长度必须在 1–200 个字符之间'
        if any(ch.isspace() for ch in expr) or _has_control_chars(expr):
            return None, f'第 {idx} 行不能包含空白或控制字符'
        if expr.startswith('-'):
            return None, f'第 {idx} 行只需填写 Tag 表达式，不要以 - 开头'
        if expr in seen:
            return None, f'第 {idx} 行存在重复表达式：{expr}'
        seen.add(expr)
        cleaned.append({'expr': expr})
    return cleaned, None


def _validate_env_groups(raw_val):
    """校验并净化 envGroups 列表（1–10 组，每组 1–40 文件，总计 ≤ 200 文件）"""
    if not isinstance(raw_val, list):
        return None, '环境文件分组必须是数组'
    if len(raw_val) < 1 or len(raw_val) > 10:
        return None, '环境文件分组数量必须在 1–10 组之间'

    cleaned_groups = []
    seen_ids = set()
    seen_group_names = set()
    seen_file_names = set()
    total_files = 0

    for g_idx, grp in enumerate(raw_val, start=1):
        if not isinstance(grp, dict):
            return None, f'分组 {g_idx} 格式非法'

        gid = grp.get('id')
        if not isinstance(gid, str) or not SETTINGS_GROUP_ID_RE.match(gid):
            return None, f'分组 {g_idx} 的 id 不合法'
        if gid in seen_ids:
            return None, f'分组 id 重复：{gid}'
        seen_ids.add(gid)

        raw_gname = grp.get('name')
        if not isinstance(raw_gname, str) or _has_control_chars(raw_gname):
            return None, f'分组 {g_idx} 名称格式非法'
        gname = raw_gname.strip()
        if len(gname) < 1 or len(gname) > 40:
            return None, f'分组 {g_idx} 名称长度必须在 1–40 个字符之间'
        gname_key = gname.casefold()
        if gname_key in seen_group_names:
            return None, f'分组名称 {gname} 重复'
        seen_group_names.add(gname_key)

        batch = grp.get('batch')
        if batch not in ('default', 'all'):
            return None, f'分组 {g_idx} 的批量按钮类型必须是 default 或 all'

        expanded = grp.get('expanded')
        if not isinstance(expanded, bool):
            return None, f'分组 {g_idx} 的 expanded 必须是布尔值'

        raw_files = grp.get('files')
        if not isinstance(raw_files, list) or len(raw_files) < 1 or len(raw_files) > 40:
            return None, f'分组 {g_idx} 的文件数量必须在 1–40 个之间'

        total_files += len(raw_files)
        if total_files > 200:
            return None, '全部分组的文件总数不能超过 200 个'

        cleaned_files = []
        default_count = 0
        for f_idx, f_item in enumerate(raw_files, start=1):
            if not isinstance(f_item, dict):
                return None, f'分组 {g_idx} 第 {f_idx} 行文件格式非法'
            raw_fname = f_item.get('name')
            if not isinstance(raw_fname, str) or _has_control_chars(raw_fname):
                return None, f'分组 {g_idx} 第 {f_idx} 行文件名不合法'
            fname = raw_fname.strip()
            if len(fname) < 1 or len(fname) > 50 or '..' in fname or not SETTINGS_ENV_FILE_RE.match(fname):
                return None, f'分组 {g_idx} 第 {f_idx} 行文件名不合法（需以字母或数字开头、以 .txt 结尾、不含 ..、不超过 50 字符）'

            fname_key = fname.casefold()
            if fname_key in seen_file_names:
                return None, f'文件 {fname} 在多个分组或同一分组中重复'
            seen_file_names.add(fname_key)

            is_default = f_item.get('isDefault')
            variant = f_item.get('variant')
            if not isinstance(is_default, bool) or not isinstance(variant, bool):
                return None, f'分组 {g_idx} 第 {f_idx} 行的 isDefault 和 variant 必须是布尔值'

            if is_default:
                default_count += 1
            cleaned_files.append({
                'name': fname,
                'isDefault': is_default,
                'variant': variant
            })

        if batch == 'default' and default_count < 1:
            return None, f'分组 {g_idx} 使用 Select Default，至少需要勾选 1 个默认文件'

        cleaned_groups.append({
            'id': gid,
            'name': gname,
            'batch': batch,
            'expanded': expanded,
            'files': cleaned_files
        })

    return cleaned_groups, None


def _flatten_settings_section(section, value):
    """将板块值拍平为可读字符串列表，用于计算修改历史 added / removed"""
    if not isinstance(value, list):
        return []
    if section == 'quickPresets':
        return [str(item.get('expr', '')) for item in value if isinstance(item, dict) and item.get('expr')]
    if section == 'envGroups':
        lines = []
        for grp in value:
            if not isinstance(grp, dict):
                continue
            gname = grp.get('name', '')
            batch = grp.get('batch', 'all')
            batch_label = 'Select Default' if batch == 'default' else 'Select All'
            grp_line = f"[组] {gname} · {batch_label}" + (' · 默认展开' if grp.get('expanded') else '')
            lines.append(grp_line)
            for f_item in grp.get('files', []):
                if not isinstance(f_item, dict):
                    continue
                f_line = f"{gname} / {f_item.get('name', '')}"
                if batch == 'default' and f_item.get('isDefault'):
                    f_line += ' [默认]'
                if f_item.get('variant'):
                    f_line += ' [变体]'
                lines.append(f_line)
        return lines
    return []


@app.route('/jenkins/109/api/loadSettings', methods=['GET'])
def load_settings():
    """加载共享团队默认设置（快捷预设与环境文件列表）"""
    try:
        with FILE_LOCK:
            saved_data = load_json_file(SETTINGS_FILE)
            if not isinstance(saved_data, dict):
                return jsonify({
                    'success': True,
                    'sections': {
                        'quickPresets': None,
                        'envGroups': None
                    },
                    'history': []
                })

            raw_sections = saved_data.get('sections')
            sections_dict = raw_sections if isinstance(raw_sections, dict) else {}
            qp = sections_dict.get('quickPresets')
            eg = sections_dict.get('envGroups')
            raw_history = saved_data.get('history', [])
            history = raw_history if isinstance(raw_history, list) else []

            return jsonify({
                'success': True,
                'sections': {
                    'quickPresets': qp if isinstance(qp, dict) else None,
                    'envGroups': eg if isinstance(eg, dict) else None
                },
                'history': history
            })
    except Exception as e:
        logger.error(f"❌ 加载团队默认设置异常: {e}")
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/saveSettings', methods=['POST'])
def save_settings():
    """按板块保存团队默认设置（带 baseRevision 乐观锁与 30 条修改历史）"""
    try:
        request_data = request.get_json(silent=True)
        if not isinstance(request_data, dict):
            return jsonify({'error': '请求体必须是 JSON 对象'}), 400

        section = request_data.get('section')
        if section not in ('quickPresets', 'envGroups'):
            return jsonify({'error': 'section 只能是 quickPresets 或 envGroups'}), 400

        base_revision = request_data.get('baseRevision')
        if not isinstance(base_revision, int) or isinstance(base_revision, bool) or base_revision < 0:
            return jsonify({'error': 'baseRevision 必须是非负整数'}), 400

        raw_modifier = request_data.get('modifier')
        if not isinstance(raw_modifier, str) or _has_control_chars(raw_modifier):
            return jsonify({'error': '修改人必填且不能包含控制字符'}), 400
        modifier = raw_modifier.strip()
        if len(modifier) < 1 or len(modifier) > 40:
            return jsonify({'error': '修改人长度必须在 1–40 个字符之间'}), 400

        raw_reason = request_data.get('reason')
        if not isinstance(raw_reason, str) or '\n' in raw_reason or '\r' in raw_reason or '\x00' in raw_reason:
            return jsonify({'error': '修改原因必填且不能包含换行符'}), 400
        reason = raw_reason.strip()
        if len(reason) < 1 or len(reason) > 200:
            return jsonify({'error': '修改原因长度必须在 1–200 个字符之间'}), 400

        validator = _validate_quick_presets if section == 'quickPresets' else _validate_env_groups
        cleaned_value, val_err = validator(request_data.get('value'))
        if val_err:
            return jsonify({'error': val_err}), 400

        with FILE_LOCK:
            saved_data = load_json_file(SETTINGS_FILE)
            if not isinstance(saved_data, dict):
                saved_data = {'version': '1.0', 'sections': {}, 'history': []}

            raw_sections = saved_data.get('sections')
            sections = dict(raw_sections) if isinstance(raw_sections, dict) else {}
            current_sec = sections.get(section)
            current_rev = int(current_sec.get('revision', 0)) if isinstance(current_sec, dict) else 0

            if current_rev != base_revision:
                return jsonify({
                    'error': '团队默认设置已被他人更新，请重新载入最新版本后再编辑',
                    'current': {
                        'revision': current_rev,
                        'updatedAt': current_sec.get('updatedAt') if isinstance(current_sec, dict) else None,
                        'updatedBy': current_sec.get('updatedBy') if isinstance(current_sec, dict) else None,
                        'reason': current_sec.get('reason') if isinstance(current_sec, dict) else None
                    }
                }), 409

            if current_rev > 0 and isinstance(current_sec, dict):
                old_value = current_sec.get('value', [])
            else:
                raw_prev = request_data.get('previousValue')
                if raw_prev is not None:
                    cleaned_prev, prev_err = validator(raw_prev)
                    old_value = cleaned_prev if prev_err is None else []
                else:
                    old_value = []

            old_flat = _flatten_settings_section(section, old_value)
            new_flat = _flatten_settings_section(section, cleaned_value)
            old_set = set(old_flat)
            new_set = set(new_flat)
            added = [x for x in new_flat if x not in old_set]
            removed = [x for x in old_flat if x not in new_set]
            reordered = (cleaned_value != old_value) and (len(added) == 0) and (len(removed) == 0)

            now_iso = datetime.now().isoformat()
            new_rev = current_rev + 1

            raw_history = saved_data.get('history', [])
            existing_history = list(raw_history) if isinstance(raw_history, list) else []
            existing_ids = {h.get('id') for h in existing_history if isinstance(h, dict)}
            alphabet = string.ascii_lowercase + string.digits
            entry_id = f"set_{int(time.time() * 1000)}_{''.join(random.choices(alphabet, k=5))}"
            while entry_id in existing_ids:
                entry_id = f"set_{int(time.time() * 1000)}_{''.join(random.choices(alphabet, k=5))}"

            history_entry = {
                'id': entry_id,
                'section': section,
                'timestamp': now_iso,
                'modifier': modifier,
                'reason': reason,
                'added': added,
                'removed': removed,
                'reordered': reordered
            }
            new_history = [history_entry] + existing_history[:29]

            sections[section] = {
                'revision': new_rev,
                'updatedAt': now_iso,
                'updatedBy': modifier,
                'reason': reason,
                'value': cleaned_value
            }

            payload = {
                'version': '1.0',
                'sections': sections,
                'history': new_history
            }
            if not save_json_file(SETTINGS_FILE, payload):
                return jsonify({'error': '保存团队默认设置失败'}), 500

            logger.info(f"⚙️ 已更新团队默认设置 [{section}] v{new_rev} (操作人: {modifier}, 原因: {reason})")
            return jsonify({
                'success': True,
                'section': section,
                'revision': new_rev,
                'updatedAt': now_iso,
                'updatedBy': modifier,
                'reason': reason,
                'value': cleaned_value,
                'history': new_history
            })
    except Exception as e:
        logger.error(f"❌ 保存团队默认设置异常: {e}")
        logger.error(traceback.format_exc())
        return jsonify({'error': f'服务器错误: {e}'}), 500


@app.route('/jenkins/109/api/status', methods=['GET'])
def api_status():
    """API 健康状态检查"""
    try:
        return jsonify({
            'status': 'healthy',
            'timestamp': datetime.now().isoformat(),
            'dataDirectory': DATA_DIR,
            'currentDataExists': os.path.exists(CURRENT_DATA_FILE),
            'configsExists': os.path.exists(CONFIGS_FILE),
            'pinnedConfigsExists': os.path.exists(PINNED_CONFIGS_FILE),
            'snippetsExists': os.path.exists(SNIPPETS_FILE),
            'settingsExists': os.path.exists(SETTINGS_FILE),
            'suiteTagsExists': os.path.exists(SUITE_TAGS_FILE),
            'durationBaselineExists': os.path.exists(DURATION_BASELINE_FILE),
            'version': '2.0'
        })
    except Exception as e:
        logger.error(f"❌ 状态检查异常: {e}")
        return jsonify({
            'status': 'error',
            'error': str(e),
            'timestamp': datetime.now().isoformat()
        }), 500


@app.route('/jenkins/109/api/backup', methods=['POST'])
def backup_data():
    """跨平台备份数据文件（使用 shutil.copy2 替代 os.system）"""
    try:
        with FILE_LOCK:
            backup_dir = os.path.join(DATA_DIR, 'backups')
            os.makedirs(backup_dir, exist_ok=True)
            timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')

            backup_files = []
            sources = [
                (CURRENT_DATA_FILE, f'current_data_{timestamp}.json'),
                (CONFIGS_FILE, f'configs_{timestamp}.json'),
                (PINNED_CONFIGS_FILE, f'pinned_configs_{timestamp}.json'),
                (SNIPPETS_FILE, f'snippets_{timestamp}.json'),
                (SETTINGS_FILE, f'settings_{timestamp}.json'),
            ]
            for src, dst_name in sources:
                if os.path.exists(src):
                    dst = os.path.join(backup_dir, dst_name)
                    shutil.copy2(src, dst)
                    backup_files.append(dst)

        logger.info(f"💾 数据备份完成: {backup_files}")
        return jsonify({
            'success': True,
            'message': '备份完成',
            'backupFiles': backup_files,
            'timestamp': timestamp
        })
    except Exception as e:
        logger.error(f"❌ 备份异常: {e}")
        return jsonify({'error': f'备份失败: {e}'}), 500


@app.route('/jenkins/109/api/saveFile', methods=['POST'])
def save_file():
    """保存生成的部署 TXT 配置文件到服务器指定路径（带严格路径安全校验与重名保护）"""
    try:
        request_data = request.get_json(silent=True)
        if not request_data:
            return jsonify({'error': '缺少请求数据'}), 400

        raw_file_name = request_data.get('fileName')
        content = request_data.get('content')
        if not raw_file_name or not isinstance(content, str) or not content.strip():
            return jsonify({'error': '缺少文件名或内容'}), 400

        file_name, err = validate_safe_txt_filename(raw_file_name)
        if err:
            logger.warning(f"🚫 拒绝非法文件名请求: {raw_file_name!r} -> {err}")
            return jsonify({'error': err}), 400

        server_path = get_default_server_save_path()
        local_backup_path = os.path.join(DATA_DIR, 'generated_configs')
        fallback_warning = None

        with FILE_LOCK:
            if not os.path.isdir(server_path):
                os.makedirs(local_backup_path, exist_ok=True)
                target_dir = local_backup_path
                location_info = f"本地备份路径 (网络路径不可访问): {local_backup_path}"
                fallback_warning = '网络路径不可访问，已保存到本地备份'
                logger.warning(f"⚠️ 网络路径不可访问，使用本地备份: {server_path}")
            else:
                target_dir = server_path
                location_info = f"服务器路径: {server_path}"

            final_file_name, final_file_path = resolve_non_conflicting_path(target_dir, file_name)

            try:
                with open(final_file_path, 'w', encoding='utf-8') as f:
                    f.write(content)

                logger.info(f"📁 配置文件已保存: {final_file_path}")
                return jsonify({
                    'success': True,
                    'message': '文件保存成功',
                    'fileName': final_file_name,
                    'originalFileName': file_name,
                    'filePath': final_file_path,
                    'location': location_info,
                    'savedAt': datetime.now().isoformat(),
                    'fileSize': len(content.encode('utf-8')),
                    'renamed': final_file_name != file_name,
                    'warning': fallback_warning
                })

            except PermissionError:
                if platform.system() == 'Linux' and target_dir == server_path:
                    temp_path = None
                    try:
                        with tempfile.NamedTemporaryFile(mode='w', delete=False, encoding='utf-8') as temp_file:
                            temp_file.write(content)
                            temp_path = temp_file.name

                        # final_file_path 已由 resolve_non_conflicting_path 校验在 server_path 内部
                        result = subprocess.run(
                            ['sudo', '-n', 'cp', '--', temp_path, final_file_path],
                            capture_output=True,
                            text=True,
                            timeout=30
                        )
                        if result.returncode == 0:
                            logger.info(f"📁 使用 sudo 权限保存文件成功: {final_file_path}")
                            return jsonify({
                                'success': True,
                                'message': '文件保存成功',
                                'fileName': final_file_name,
                                'originalFileName': file_name,
                                'filePath': final_file_path,
                                'location': location_info,
                                'savedAt': datetime.now().isoformat(),
                                'fileSize': len(content.encode('utf-8')),
                                'renamed': final_file_name != file_name,
                                'method': 'sudo'
                            })
                        logger.error(f"sudo cp 命令失败: {result.stderr}")
                    except subprocess.TimeoutExpired:
                        logger.error("sudo 命令超时")
                    except Exception as sudo_error:
                        logger.error(f"sudo 操作异常: {sudo_error}")
                    finally:
                        if temp_path and os.path.exists(temp_path):
                            try:
                                os.unlink(temp_path)
                            except OSError:
                                pass

                # 权限不足降级到本地备份目录
                os.makedirs(local_backup_path, exist_ok=True)
                backup_name, backup_path = resolve_non_conflicting_path(local_backup_path, file_name)
                with open(backup_path, 'w', encoding='utf-8') as f:
                    f.write(content)

                logger.warning(f"⚠️ 权限不足，文件已保存到本地备份: {backup_path}")
                return jsonify({
                    'success': True,
                    'message': '文件已保存到本地备份路径 (权限不足)',
                    'fileName': backup_name,
                    'originalFileName': file_name,
                    'filePath': backup_path,
                    'location': f"本地备份路径: {local_backup_path}",
                    'savedAt': datetime.now().isoformat(),
                    'fileSize': len(content.encode('utf-8')),
                    'renamed': backup_name != file_name,
                    'warning': '原路径权限不足，已保存到本地备份'
                })

    except ValueError as ve:
        return jsonify({'error': str(ve)}), 400
    except Exception as e:
        logger.error(f"❌ 保存文件异常: {e}")
        logger.error(traceback.format_exc())
        return jsonify({'error': f'保存文件失败: {e}'}), 500


@app.errorhandler(404)
def not_found(error):
    return jsonify({'error': 'API端点不存在'}), 404


@app.errorhandler(405)
def method_not_allowed(error):
    return jsonify({'error': '请求方法不允许'}), 405


@app.errorhandler(500)
def internal_error(error):
    logger.error(f"❌ 内部服务器错误: {error}")
    return jsonify({'error': '内部服务器错误'}), 500


if __name__ == '__main__':
    ensure_data_directory()
    host = os.environ.get('HOST', '0.0.0.0')
    port = int(os.environ.get('PORT', 5000))
    debug = os.environ.get('DEBUG', 'False').lower() == 'true'

    logger.info("🚀 测试标签选择器 API 服务器 v2.0 启动中...")
    logger.info(f"📁 数据目录: {DATA_DIR}")
    logger.info(f"🌲 Suite Tag 快照: {SUITE_TAGS_FILE}")
    logger.info(f"⏱️ 耗时基准文件: {DURATION_BASELINE_FILE}")
    logger.info(f"🌐 监听地址: http://{host}:{port}/jenkins/109/api/")
    app.run(host=host, port=port, debug=debug, threaded=True)
