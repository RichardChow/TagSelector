#!/bin/bash

# Automated Test Tag Selector - 109 Linux 后端一键运维控制脚本
# 用法：
#   bash server/api_ctl.sh start     # 后台启动 API 服务并探测 /status 就绪
#   bash server/api_ctl.sh stop      # 优雅停止由本脚本托管的 API 进程
#   bash server/api_ctl.sh restart   # 平滑重启
#   bash server/api_ctl.sh status    # 查看进程状态与 /status 健康详情
#   bash server/api_ctl.sh logs      # 实时跟踪当天日志（按 Ctrl+C 退出跟踪，不影响服务）
#   bash server/api_ctl.sh backup    # 调用 /backup 立即备份全部共享 JSON 数据
#
# 配置覆盖：
#   可在 server/.env（已被 .gitignore 忽略）中写入固定环境变量，例如：
#     DATA_DIR=/home/enm/TagSelector/server/data
#     WEB_DIR=/home/enm/NPTI_CLI/tools/web
#     SAVE_SERVER_PATH="/home/enm/S/Version to V&V/AT"
#     PORT=5000

set -euo pipefail

SERVER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$SERVER_DIR/logs"
NOHUP_LOG="$LOG_DIR/nohup_api.log"
PID_FILE="$SERVER_DIR/api_server.pid"
ENV_FILE="$SERVER_DIR/.env"

# 若存在本机环境覆盖文件 server/.env，自动加载（不覆盖外部显式传入的同名环境变量）
if [ -f "$ENV_FILE" ]; then
    set -a
    # shellcheck disable=SC1090
    source "$ENV_FILE"
    set +a
fi

HOST="${HOST:-0.0.0.0}"
PORT="${PORT:-5000}"
DEBUG="${DEBUG:-False}"
WEB_DIR="${WEB_DIR:-/home/enm/NPTI_CLI/tools/web}"
DATA_DIR="${DATA_DIR:-$SERVER_DIR/data}"
SAVE_SERVER_PATH="${SAVE_SERVER_PATH:-/home/enm/S/Version to V&V/AT}"
SUITE_TAGS_FILE="${SUITE_TAGS_FILE:-$WEB_DIR/data/suite-tags.json}"
DURATION_BASELINE_FILE="${DURATION_BASELINE_FILE:-$WEB_DIR/data/duration-baseline.json}"
PYTHON_BIN="${PYTHON_BIN:-$SERVER_DIR/venv/bin/python}"

STATUS_URL="http://127.0.0.1:${PORT}/jenkins/109/api/status"
BACKUP_URL="http://127.0.0.1:${PORT}/jenkins/109/api/backup"

is_our_pid() {
    local pid="$1"
    [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null || return 1
    local cmd
    cmd="$(ps -p "$pid" -o args= 2>/dev/null || true)"
    case "$cmd" in
        *start_server.py*|*api_server.py*) return 0 ;;
        *) return 1 ;;
    esac
}

get_running_pid() {
    if [ -f "$PID_FILE" ]; then
        local pid
        pid="$(tr -d '[:space:]' < "$PID_FILE" 2>/dev/null || true)"
        if is_our_pid "$pid"; then
            echo "$pid"
            return 0
        fi
    fi
    return 1
}

check_port_busy() {
    if command -v ss >/dev/null 2>&1; then
        ss -tln 2>/dev/null | grep -qE "[:.]${PORT}[[:space:]]" && return 0
    elif command -v netstat >/dev/null 2>&1; then
        netstat -tln 2>/dev/null | grep -qE "[:.]${PORT}[[:space:]]" && return 0
    fi
    return 1
}

cmd_start() {
    local existing_pid
    if existing_pid="$(get_running_pid)"; then
        echo "[OK] TagSelector API 已在运行（PID=$existing_pid，端口=$PORT）"
        return 0
    fi

    if check_port_busy; then
        echo "[ERROR] 端口 $PORT 已被其他进程占用，请先排查（如旧版手工启动的进程）：" >&2
        ps -ef | grep -E 'api_server|start_server' | grep -v grep >&2 || true
        exit 1
    fi

    if [ ! -x "$PYTHON_BIN" ]; then
        echo "[ERROR] 找不到可执行 Python: $PYTHON_BIN" >&2
        echo "提示：请先在 $SERVER_DIR 创建虚拟环境：python3 -m venv venv && venv/bin/pip install -r requirements.txt" >&2
        exit 1
    fi

    if ! "$PYTHON_BIN" -c 'import flask, flask_cors' 2>/dev/null; then
        echo "[ERROR] $PYTHON_BIN 缺少 flask 或 flask_cors，请执行：$PYTHON_BIN -m pip install -r $SERVER_DIR/requirements.txt" >&2
        exit 1
    fi

    mkdir -p "$LOG_DIR" "$DATA_DIR"
    cd "$SERVER_DIR"

    echo "[INFO] 正在启动 TagSelector API 服务..."
    echo "  Python:                 $PYTHON_BIN"
    echo "  监听地址:               http://${HOST}:${PORT}"
    echo "  DATA_DIR:               $DATA_DIR"
    echo "  SAVE_SERVER_PATH:       $SAVE_SERVER_PATH"
    echo "  SUITE_TAGS_FILE:        $SUITE_TAGS_FILE"
    echo "  DURATION_BASELINE_FILE: $DURATION_BASELINE_FILE"

    if [ -n "${CORS_ORIGINS:-}" ]; then
        nohup env \
            HOST="$HOST" \
            PORT="$PORT" \
            DEBUG="$DEBUG" \
            CORS_ORIGINS="$CORS_ORIGINS" \
            DATA_DIR="$DATA_DIR" \
            SAVE_SERVER_PATH="$SAVE_SERVER_PATH" \
            SUITE_TAGS_FILE="$SUITE_TAGS_FILE" \
            DURATION_BASELINE_FILE="$DURATION_BASELINE_FILE" \
            "$PYTHON_BIN" "$SERVER_DIR/start_server.py" \
            >>"$NOHUP_LOG" 2>&1 &
    else
        nohup env \
            HOST="$HOST" \
            PORT="$PORT" \
            DEBUG="$DEBUG" \
            DATA_DIR="$DATA_DIR" \
            SAVE_SERVER_PATH="$SAVE_SERVER_PATH" \
            SUITE_TAGS_FILE="$SUITE_TAGS_FILE" \
            DURATION_BASELINE_FILE="$DURATION_BASELINE_FILE" \
            "$PYTHON_BIN" "$SERVER_DIR/start_server.py" \
            >>"$NOHUP_LOG" 2>&1 &
    fi

    local new_pid=$!
    echo "$new_pid" > "$PID_FILE"

    # 等待 /status 就绪（最长 10 秒）
    local ready="false"
    for _ in $(seq 1 20); do
        if ! kill -0 "$new_pid" 2>/dev/null; then
            echo "[ERROR] 进程（PID=$new_pid）启动后意外退出，最近日志如下：" >&2
            tail -n 30 "$NOHUP_LOG" >&2 || true
            rm -f "$PID_FILE"
            exit 1
        fi
        if command -v curl >/dev/null 2>&1; then
            if curl -fsS --max-time 1 "$STATUS_URL" >/dev/null 2>&1; then
                ready="true"
                break
            fi
        else
            if check_port_busy; then
                ready="true"
                break
            fi
        fi
        sleep 0.5
    done

    if [ "$ready" != "true" ]; then
        echo "[ERROR] 等待 10 秒后 $STATUS_URL 仍未就绪，最近日志如下：" >&2
        tail -n 30 "$NOHUP_LOG" >&2 || true
        exit 1
    fi

    echo "[OK] 启动成功！PID=$new_pid | 健康检查: $STATUS_URL"
    echo "     实时日志: bash $SERVER_DIR/api_ctl.sh logs"
}

cmd_stop() {
    local pid
    if ! pid="$(get_running_pid)"; then
        rm -f "$PID_FILE"
        echo "[INFO] 未检测到由 api_ctl.sh 托管运行中的 API 进程。"
        if check_port_busy; then
            echo "[WARN] 注意：端口 $PORT 仍有其他进程监听，请人工核查："
            ps -ef | grep -E 'api_server|start_server' | grep -v grep || true
        fi
        return 0
    fi

    echo "[INFO] 正在停止 TagSelector API（PID=$pid）..."
    kill "$pid" 2>/dev/null || true

    for _ in $(seq 1 20); do
        if ! kill -0 "$pid" 2>/dev/null; then
            rm -f "$PID_FILE"
            echo "[OK] 已停止（PID=$pid）。"
            return 0
        fi
        sleep 0.5
    done

    echo "[WARN] 进程 $pid 10 秒未退出，发送 SIGKILL..."
    kill -9 "$pid" 2>/dev/null || true
    rm -f "$PID_FILE"
    echo "[OK] 已强制停止（PID=$pid）。"
}

cmd_status() {
    local pid
    if pid="$(get_running_pid)"; then
        echo "[RUNNING] TagSelector API 运行中（PID=$pid，端口=$PORT）"
    else
        echo "[STOPPED] 未检测到 api_ctl.sh 托管进程（PID 文件：$PID_FILE）"
    fi
    echo "  DATA_DIR:               $DATA_DIR"
    echo "  SUITE_TAGS_FILE:        $SUITE_TAGS_FILE"
    echo "  DURATION_BASELINE_FILE: $DURATION_BASELINE_FILE"
    echo "  SAVE_SERVER_PATH:       $SAVE_SERVER_PATH"

    if command -v curl >/dev/null 2>&1; then
        echo "--- /status 接口响应 ---"
        if curl -fsS --max-time 3 "$STATUS_URL" 2>/dev/null | "$PYTHON_BIN" -m json.tool 2>/dev/null; then
            :
        elif curl -fsS --max-time 3 "$STATUS_URL" 2>/dev/null; then
            echo ""
        else
            echo "[UNREACHABLE] 无法访问 $STATUS_URL"
            return 1
        fi
    fi
}

cmd_logs() {
    local today_log="$LOG_DIR/api_server_$(date +%Y%m%d).log"
    local target="$today_log"
    if [ ! -f "$target" ]; then
        target="$NOHUP_LOG"
    fi
    if [ ! -f "$target" ]; then
        echo "[INFO] 暂无日志文件（检查目录：$LOG_DIR）"
        return 0
    fi
    echo "[INFO] 正在跟踪日志: $target（按 Ctrl+C 退出查看，不会停止服务）"
    tail -n "${1:-80}" -f "$target"
}

cmd_backup() {
    if ! command -v curl >/dev/null 2>&1; then
        echo "[ERROR] 未找到 curl 命令，无法调用 $BACKUP_URL" >&2
        exit 1
    fi
    echo "[INFO] 正在触发数据备份: POST $BACKUP_URL"
    curl -fsS --max-time 10 -X POST "$BACKUP_URL" | "$PYTHON_BIN" -m json.tool 2>/dev/null || \
        curl -fsS --max-time 10 -X POST "$BACKUP_URL"
    echo ""
}

usage() {
    cat <<EOF
用法: bash server/api_ctl.sh <command>

Commands:
  start      后台启动 TagSelector API 服务并检查 /status 就绪
  stop       优雅停止 API 服务
  restart    重启 API 服务
  status     查看进程状态与 /status 健康信息
  logs [N]   实时查看当天日志最后 N 行（默认 80 行，Ctrl+C 退出）
  backup     调用 /backup 立即备份全部共享数据至 DATA_DIR/backups/
EOF
}

case "${1:-}" in
    start)   cmd_start ;;
    stop)    cmd_stop ;;
    restart) cmd_stop; cmd_start ;;
    status)  cmd_status ;;
    logs)    cmd_logs "${2:-80}" ;;
    backup)  cmd_backup ;;
    *)       usage; exit 1 ;;
esac
