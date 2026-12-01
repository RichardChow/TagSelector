#!/bin/bash

# Automated Test Tag Selector - 109 测试套件快照与耗时基准同步脚本
# 用途：在 109（enm 用户）上执行 svn up -> 解析 test_suite -> 生成精简快照
#       （可选同步 rf-insight 耗时基准，对齐同一份 treeHash）-> 原子覆盖发布到线上静态目录
#
# 默认路径已匹配 109 现场环境，均可通过环境变量覆盖：
#   RUN_AS_USER        默认为 enm（当由 root/Jenkins 触发时自动切回 enm 执行，读取其 SVN 凭据并保持文件属主为 enm）
#   SUITE_DIR          默认为 /home/enm/NPTI_CLI/Case/test_suite
#   WEB_DIR            默认为 /home/enm/NPTI_CLI/tools/web
#   PYTHON_BIN         默认为 /usr/bin/python3（需已安装 robotframework，不依赖 openpyxl）
#   SKIP_SVN_UP        默认为 false（设为 true 时跳过 svn up）
#   RUN_VERIFY         默认为 false（设为 true 时追加 RF 运行时逐用例校验）
#   SYNC_DURATION      默认为 true（存在 scripts/fetch_duration_baseline.py 时联动更新耗时基准）
#   DURATION_API_BASE  默认为 http://10.91.90.27:18080/api/live/atom-baseline
#   SYNC_REPO_DATA     默认为 false（设为 true 时同步写回本仓库 data/ 与 suite-tag-tree.html）
#
# 退出码：
#   0  全部同步成功
#   2  Suite Tag 快照已成功发布，但耗时基准拉取失败（保留旧耗时文件，供 Jenkins 标为 UNSTABLE）
#   其他非 0  SVN 更新 / 解析 / 校验 / 发布失败（线上旧文件保持未动）
#
# 手动执行示例：
#   bash deploy/sync-suite-tags.sh
#   SYNC_DURATION=false bash deploy/sync-suite-tags.sh
#   WEB_DIR=/home/enm/jenkins/userContent/test-selector bash deploy/sync-suite-tags.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT_PATH="$SCRIPT_DIR/$(basename "${BASH_SOURCE[0]}")"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

RUN_AS_USER="${RUN_AS_USER:-enm}"
SUITE_DIR="${SUITE_DIR:-/home/enm/NPTI_CLI/Case/test_suite}"
WEB_DIR="${WEB_DIR:-/home/enm/NPTI_CLI/tools/web}"
PYTHON_BIN="${PYTHON_BIN:-/usr/bin/python3}"
SKIP_SVN_UP="${SKIP_SVN_UP:-false}"
RUN_VERIFY="${RUN_VERIFY:-false}"
SYNC_DURATION="${SYNC_DURATION:-true}"
DURATION_API_BASE="${DURATION_API_BASE:-http://10.91.90.27:18080/api/live/atom-baseline}"
SYNC_REPO_DATA="${SYNC_REPO_DATA:-false}"

# 若当前以 root 运行（例如 109 Jenkins built-in 节点），自动降权切换到 enm 执行，
# 以便读取 /home/enm/.subversion 凭据并确保发布文件属主始终为 enm:enm
if [ "$(id -u)" -eq 0 ] && [ -n "$RUN_AS_USER" ] && [ "$RUN_AS_USER" != "root" ] && id "$RUN_AS_USER" >/dev/null 2>&1; then
    USER_HOME="$(getent passwd "$RUN_AS_USER" | cut -d: -f6)"
    export RUN_AS_USER SUITE_DIR WEB_DIR PYTHON_BIN SKIP_SVN_UP RUN_VERIFY SYNC_DURATION DURATION_API_BASE SYNC_REPO_DATA
    exec su -s /bin/bash "$RUN_AS_USER" -c "export HOME='$USER_HOME'; exec bash '$SCRIPT_PATH'"
fi

TEMPLATE_HTML="$REPO_ROOT/suite-tag-tree.html"
EXTRACT_SCRIPT="$REPO_ROOT/scripts/extract_suite_tags.py"
VERIFY_SCRIPT="$REPO_ROOT/scripts/verify_suite_tags.py"
BUILD_SCRIPT="$REPO_ROOT/scripts/build_suite_tag_tree.py"
DURATION_SCRIPT="$REPO_ROOT/scripts/fetch_duration_baseline.py"

echo "============================================================"
echo "TagSelector Suite Tag 快照同步"
echo "============================================================"
echo "执行用户:   $(whoami)"
echo "仓库目录:   $REPO_ROOT"
echo "套件目录:   $SUITE_DIR"
echo "发布目录:   $WEB_DIR"
echo "Python:     $PYTHON_BIN"
echo "跳过 SVN:   $SKIP_SVN_UP"
echo "运行时校验: $RUN_VERIFY"
echo "同步耗时:   $SYNC_DURATION"
echo "------------------------------------------------------------"

# 1. 基础环境校验
if [ ! -d "$SUITE_DIR" ]; then
    echo "[ERROR] 找不到测试套件目录: $SUITE_DIR" >&2
    exit 1
fi
if [ ! -f "$TEMPLATE_HTML" ]; then
    echo "[ERROR] 找不到只读树模板文件: $TEMPLATE_HTML" >&2
    exit 1
fi
if [ ! -x "$PYTHON_BIN" ] && ! command -v "$PYTHON_BIN" >/dev/null 2>&1; then
    echo "[ERROR] 找不到可执行 Python: $PYTHON_BIN" >&2
    exit 1
fi

RF_VER="$("$PYTHON_BIN" -c 'import robot; print(robot.__version__)' 2>/dev/null || true)"
if [ -z "$RF_VER" ]; then
    echo "[ERROR] $PYTHON_BIN 未安装 robotframework，无法解析 .robot 文件" >&2
    exit 1
fi
echo "[OK] Robot Framework 版本: $RF_VER"

# 2. SVN 更新 test_suite（非交互模式，遇冲突立刻报错不卡死）
if [ "$SKIP_SVN_UP" != "true" ]; then
    if ! command -v svn >/dev/null 2>&1; then
        echo "[ERROR] 未找到 svn 命令" >&2
        exit 1
    fi
    REV_BEFORE="$(svn info "$SUITE_DIR" 2>/dev/null | awk -F': ' '/^Revision:/{print $2}' || true)"
    echo "[STEP 1/5] 执行 svn update --non-interactive $SUITE_DIR (当前版本: ${REV_BEFORE:-unknown})"
    if [ -d "${HOME:-}/.subversion" ]; then
        svn update --non-interactive --config-dir "${HOME}/.subversion" "$SUITE_DIR"
    else
        svn update --non-interactive "$SUITE_DIR"
    fi
    REV_AFTER="$(svn info "$SUITE_DIR" 2>/dev/null | awk -F': ' '/^Revision:/{print $2}' || true)"
    echo "[OK] SVN 已更新至版本: ${REV_AFTER:-unknown}"
else
    echo "[STEP 1/5] 已跳过 svn update (SKIP_SVN_UP=true)"
fi

# 3. 在临时隔离目录提取并生成快照（失败绝不污染线上目录或 Git 工作区）
STAGE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/tagselector-sync.XXXXXX")"
cleanup() {
    rm -rf "$STAGE_DIR"
}
trap cleanup EXIT

echo "[STEP 2/5] 解析测试套件目录与 Tag..."
"$PYTHON_BIN" "$EXTRACT_SCRIPT" \
    --suite-dir "$SUITE_DIR" \
    --out-dir "$STAGE_DIR/out" \
    --no-xlsx

if [ "$RUN_VERIFY" = "true" ]; then
    echo "[STEP 2.5/5] 使用 RF 运行时逐用例校验 effective_tags..."
    "$PYTHON_BIN" "$VERIFY_SCRIPT" \
        --suite-dir "$SUITE_DIR" \
        --json "$STAGE_DIR/out/test_suite_tags.json"
fi

echo "[STEP 3/5] 压缩生成 suite-tags.{json,js} 与 suite-tag-tree.html..."
cp "$TEMPLATE_HTML" "$STAGE_DIR/suite-tag-tree.html"
"$PYTHON_BIN" "$BUILD_SCRIPT" \
    --json "$STAGE_DIR/out/test_suite_tags.json" \
    --html "$STAGE_DIR/suite-tag-tree.html" \
    --out-data-dir "$STAGE_DIR/data"

# 校验产物完整性（避免空树或损坏 JSON 覆写线上）
"$PYTHON_BIN" - "$STAGE_DIR/data/suite-tags.json" "$STAGE_DIR/suite-tag-tree.html" <<'PYEOF'
import json
import sys

json_path, html_path = sys.argv[1], sys.argv[2]
with open(json_path, "r", encoding="utf-8") as f:
    data = json.load(f)

if not isinstance(data.get("t"), list) or len(data["t"]) == 0:
    raise SystemExit("[ERROR] 生成的 suite-tags.json 套件列表为空，中止发布")
if not data.get("generated") or not data.get("p"):
    raise SystemExit("[ERROR] 生成的 suite-tags.json 缺少 generated 或字符串池 p，中止发布")

with open(html_path, "r", encoding="utf-8") as f:
    html = f.read()
marker = '<script id="suite-tag-data" type="application/json">'
if html.count(marker) != 1:
    raise SystemExit("[ERROR] suite-tag-tree.html 数据块异常，中止发布")

print(f"[OK] 快照校验通过: generated={data['generated']}, 顶层节点={len(data['t'])}")
PYEOF

# 4. 可选联动拉取 rf-insight 运行耗时基准（对齐本次新快照 treeHash；失败不阻断 Suite Tag 发布）
DURATION_UPDATED="false"
DURATION_WARN="false"
if [ "$SYNC_DURATION" = "true" ] && [ -f "$DURATION_SCRIPT" ]; then
    echo "[STEP 4/5] 采集运行耗时基准 ($DURATION_API_BASE)..."
    set +e
    "$PYTHON_BIN" "$DURATION_SCRIPT" \
        --suite-dir "$SUITE_DIR" \
        --suite-tags "$STAGE_DIR/data/suite-tags.json" \
        --out-data-dir "$STAGE_DIR/data" \
        --api-base "$DURATION_API_BASE" \
        --keep-on-error
    DUR_RC=$?
    set -e
    if [ "$DUR_RC" -eq 0 ] && [ -f "$STAGE_DIR/data/duration-baseline.json" ] && [ -f "$STAGE_DIR/data/duration-baseline.js" ]; then
        DURATION_UPDATED="true"
        echo "[OK] 耗时基准采集完成，将随本次快照一同原子发布"
    else
        DURATION_WARN="true"
        echo "[WARN] 耗时基准采集失败（退出码 $DUR_RC），将保留线上既有 duration-baseline 文件，继续发布 Suite Tag 快照" >&2
    fi
else
    echo "[STEP 4/5] 已跳过运行耗时基准同步 (SYNC_DURATION=$SYNC_DURATION)"
fi

# 5. 原子覆盖发布到线上静态目录（同目录写临时文件再 mv，避免读到半截文件）
atomic_install() {
    local src="$1"
    local dst="$2"
    local dir base tmp
    dir="$(dirname "$dst")"
    base="$(basename "$dst")"
    mkdir -p "$dir"
    tmp="$dir/.${base}.tmp.$$"
    cp "$src" "$tmp"
    chmod 644 "$tmp"
    mv -f "$tmp" "$dst"
}

echo "[STEP 5/5] 原子发布到 $WEB_DIR ..."
mkdir -p "$WEB_DIR/data"
atomic_install "$STAGE_DIR/data/suite-tags.json" "$WEB_DIR/data/suite-tags.json"
atomic_install "$STAGE_DIR/data/suite-tags.js"   "$WEB_DIR/data/suite-tags.js"
atomic_install "$STAGE_DIR/suite-tag-tree.html"  "$WEB_DIR/suite-tag-tree.html"

if [ "$DURATION_UPDATED" = "true" ]; then
    atomic_install "$STAGE_DIR/data/duration-baseline.json" "$WEB_DIR/data/duration-baseline.json"
    atomic_install "$STAGE_DIR/data/duration-baseline.js"   "$WEB_DIR/data/duration-baseline.js"
fi

if [ "$SYNC_REPO_DATA" = "true" ] && [ "$(cd "$REPO_ROOT" && pwd -P)" != "$(cd "$WEB_DIR" && pwd -P)" ]; then
    echo "[INFO] 同步写回仓库目录 $REPO_ROOT ..."
    atomic_install "$STAGE_DIR/data/suite-tags.json" "$REPO_ROOT/data/suite-tags.json"
    atomic_install "$STAGE_DIR/data/suite-tags.js"   "$REPO_ROOT/data/suite-tags.js"
    atomic_install "$STAGE_DIR/suite-tag-tree.html"  "$REPO_ROOT/suite-tag-tree.html"
    if [ "$DURATION_UPDATED" = "true" ]; then
        atomic_install "$STAGE_DIR/data/duration-baseline.json" "$REPO_ROOT/data/duration-baseline.json"
        atomic_install "$STAGE_DIR/data/duration-baseline.js"   "$REPO_ROOT/data/duration-baseline.js"
    fi
fi

echo "------------------------------------------------------------"
ls -lh "$WEB_DIR/data/suite-tags.json" "$WEB_DIR/data/suite-tags.js" "$WEB_DIR/suite-tag-tree.html"
if [ -f "$WEB_DIR/data/duration-baseline.json" ]; then
    ls -lh "$WEB_DIR/data/duration-baseline.json" "$WEB_DIR/data/duration-baseline.js"
fi

if [ "$DURATION_WARN" = "true" ]; then
    echo "[DONE/WARN] Suite Tag 快照已发布，但耗时基准更新失败（保留旧耗时文件）。"
    echo "============================================================"
    exit 2
fi

echo "[DONE] Suite Tag 快照已更新完成，刷新浏览器页面即可生效。"
echo "============================================================"
