# TagSelector 109 后端日常运维操作手册

本手册面向 109 生产环境（`enm@cnhzldvcmpl99`）的日常维护，覆盖**一键启停、配置持久化、日志查看、数据备份恢复、小版本升级与常见故障速查**。

> 首次上线切换步骤见 [ZCODE_DEPLOY_RUNBOOK.md](ZCODE_DEPLOY_RUNBOOK.md)；完整 API 列表与 Linux CIFS 挂载见 [DEPLOYMENT.md](DEPLOYMENT.md)。

---

## 1. 日常启停命令（`server/api_ctl.sh`）

在 109 上进入仓库目录 `/home/enm/TagSelector`（首次需赋执行权限 `chmod +x server/api_ctl.sh`）：

| 操作 | 命令 | 说明 |
|---|---|---|
| **启动** | `bash server/api_ctl.sh start` | 后台启动 5000 端口服务，自动等待 `/status` 返回 200 |
| **停止** | `bash server/api_ctl.sh stop` | 仅优雅停止本脚本托管的 PID，不误伤其他 Python 进程 |
| **重启** | `bash server/api_ctl.sh restart` | 升级后端代码或修改 `server/.env` 后执行 |
| **查看状态** | `bash server/api_ctl.sh status` | 查看 PID、环境变量路径与 `/status` JSON 健康详情 |
| **实时日志** | `bash server/api_ctl.sh logs` | 跟踪当天日志（按 `Ctrl+C` 仅退出查看，**不会**停服务） |
| **手动备份** | `bash server/api_ctl.sh backup` | 触发 `POST /backup`，备份全部共享 JSON 至 `DATA_DIR/backups/` |

### 持久化本机路径配置（推荐：`server/.env`）

`server/.env` 已被 `.gitignore` 忽略，不会影响 `git pull`。在 109 上创建一次即可永久生效，以后启停无需每次手敲环境变量：

```bash
cat > /home/enm/TagSelector/server/.env <<'EOF'
HOST=0.0.0.0
PORT=5000
DEBUG=False
WEB_DIR=/home/enm/NPTI_CLI/tools/web
DATA_DIR=/home/enm/TagSelector/server/data
SAVE_SERVER_PATH="/home/enm/S/Version to V&V/AT"
SUITE_TAGS_FILE=/home/enm/NPTI_CLI/tools/web/data/suite-tags.json
DURATION_BASELINE_FILE=/home/enm/NPTI_CLI/tools/web/data/duration-baseline.json
EOF
```

> 如果 109 上你的历史配置原目录不是 `/home/enm/TagSelector/server/data`，把 `DATA_DIR=` 改成现网真实目录即可。

### 若改用 `systemd` 托管（开机自启，需 `sudo`）

若 109 已配置 `systemd` 服务（例如 `tagselector-api.service`），对应常用命令为：

```bash
sudo systemctl status tagselector-api
sudo systemctl restart tagselector-api
sudo systemctl stop tagselector-api
journalctl -u tagselector-api -n 100 -f
```

> **注意**：`api_ctl.sh` 与 `systemd` 二选一使用，不要同时对 5000 端口启用两套托管。

---

## 2. 后端数据文件与日志位置

### 2.1 共享数据文件（位于 `DATA_DIR`）

| 文件 | 用途 |
|---|---|
| `configs.json` | 团队共享的已保存配置列表（含修改历史） |
| `pinned_configs.json` | 置顶配置 ID 列表 |
| `snippets.json` | 团队共享常用参数组（v1.1） |
| `settings.json` | 团队默认设置：快捷预设 + 目标环境文件分组 + 最近 30 条修改记录（v1.2） |
| `backups/` | 每次调用 `/backup` 生成的带时间戳快照文件 |
| `generated_configs/` | 仅当 S 盘挂载断开/无写权限时，`/saveFile` 自动降级保存 `.txt` 的本地兜底目录 |

### 2.2 日志文件（位于 `/home/enm/TagSelector/server/logs/`）

- `api_server_YYYYMMDD.log`：按天切分的应用运行日志（请求记录、保存结果、报错堆栈）；
- `nohup_api.log`：进程标准输出/启动期异常日志（启动失败时优先看这里）。

---

## 3. 数据备份与单文件恢复

### 3.1 立即备份
```bash
bash /home/enm/TagSelector/server/api_ctl.sh backup
ls -lt "${DATA_DIR:-/home/enm/TagSelector/server/data}/backups/" | head -n 15
```

### 3.2 误删/改坏某份 JSON 后的恢复步骤
```bash
# 1. 先停服务（避免恢复瞬间有并发写入）
bash /home/enm/TagSelector/server/api_ctl.sh stop

# 2. 先保留一份当前坏文件，再从 backups/ 拷回对应时间戳文件（以 settings.json 为例）
DATA_DIR=/home/enm/TagSelector/server/data
cp "$DATA_DIR/settings.json" "$DATA_DIR/settings.json.broken.$(date +%H%M%S)"
cp "$DATA_DIR/backups/settings_20261130_020000.json" "$DATA_DIR/settings.json"

# 3. 重启并验证
bash /home/enm/TagSelector/server/api_ctl.sh start
bash /home/enm/TagSelector/server/api_ctl.sh status
```

---

## 4. 日常小版本升级流程（以后更新代码时）

```bash
cd /home/enm/TagSelector

# 1. 拉取最新代码
git pull --ff-only origin main

# 2. 若改了前端页面/JS/CSS：发布到线上静态目录
DEPLOY_DIR=/home/enm/NPTI_CLI/tools/web bash deploy/deploy-to-jenkins.sh

# 3. 若改了后端 server/api_server.py 或依赖：重装依赖并重启服务
server/venv/bin/pip install -r server/requirements.txt
bash server/api_ctl.sh restart

# 4. 验证健康状态
bash server/api_ctl.sh status
```

> 如果只是用例仓库 `Case/test_suite` 有 Tag 变动，**不需要升级代码或重启后端**——等待凌晨 02:00 的 Jenkins Job `Sync_TagSelector_Suite_Tags` 自动同步，或在 Jenkins 点一次 `Build Now`（或手工执行 `bash /home/enm/TagSelector/deploy/sync-suite-tags.sh`），刷新浏览器即生效。

---

## 5. 常见故障速查

| 现象 | 常见原因 | 排查与处理 |
|---|---|---|
| 页面左下角灰灯「离线」 | 5000 端口服务未启动，或浏览器缓存了错误 `tagSelectorApiBaseUrl` | 1) 在 109 跑 `bash server/api_ctl.sh status`；<br>2) 浏览器 F12 控制台跑 `localStorage.removeItem('tagSelectorApiBaseUrl')` 后刷新 |
| 页面左下角显示「后端需更新」且编辑按钮置灰 | 5000 端口还在跑旧版 `api_server.py`（缺少 `/loadSettings` 或 `/loadSnippets` 返回 404） | 查 `ps -ef \| grep api_server`，停掉旧进程后用 `bash server/api_ctl.sh start` 拉起新版 |
| `start` 报「端口 5000 已被占用」 | 之前手工用 `nohup` 或 `systemd` 起过一份旧进程 | `ps -ef \| grep -E 'api_server\|start_server'` 找到对应 PID 优雅 `kill` 后再 `api_ctl.sh start` |
| 点「保存到服务器」提示落到了本地备份目录 | Linux S 盘 CIFS 挂载断开或权限不足 | 检查 `mount \| grep "Version to V&V"` 与 `ls -ld "/home/enm/S/Version to V&V/AT"`，按 [DEPLOYMENT.md](DEPLOYMENT.md) 第 4 节重新挂载 |
| 页面没有显示「预估运行耗时」或提示版本不一致 | `duration-baseline.json` 仍为空占位符，或 `rf-insight`（`10.91.90.27:18080`）临时不可达 | 在 109 跑 `bash deploy/sync-suite-tags.sh` 观察 STEP 4 输出；确认 109 能访问 `http://10.91.90.27:18080/api/live/atom-baseline?job_name=at_1100N_236` |
| 本地 Windows 脱离 109 联调打不开 | 本地未启动 `dev_local.bat` 或系统代理拦了 `127.0.0.1` | 双击根目录 `dev_local.bat`，访问 `http://127.0.0.1:5000/tag-selector.html`（若代理拦截则将 `127.0.0.1;localhost` 加入代理例外） |
