# TagSelector 109 后端日常运维操作手册

本手册面向 109 生产环境（`enm@cnhzldvcmpl99`）的日常维护，覆盖**一键启停、PyPI 离线依赖处理、配置持久化、日志查看、数据备份恢复、小版本升级与常见故障速查**。

- **线上根目录（前端 + 脚本）**：`/home/enm/NPTI_CLI/tools/web`
- **新版后端目录**：`/home/enm/NPTI_CLI/tools/web/server`
- **旧版后端归档**：`/home/enm/NPTI_CLI/api`（现成虚拟环境 `/home/enm/NPTI_CLI/api/venv/bin/python`）

> 首次上线切换步骤见 [ZCODE_DEPLOY_RUNBOOK.md](ZCODE_DEPLOY_RUNBOOK.md)；完整 API 列表与 Linux CIFS 挂载见 [DEPLOYMENT.md](DEPLOYMENT.md)。

---

## 1. 日常启停命令（`server/api_ctl.sh`）

在 109 上进入 `/home/enm/NPTI_CLI/tools/web`（首次需赋执行权限 `chmod +x server/api_ctl.sh`）：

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
cat > /home/enm/NPTI_CLI/tools/web/server/.env <<'EOF'
HOST=0.0.0.0
PORT=5000
DEBUG=False
WEB_DIR=/home/enm/NPTI_CLI/tools/web
DATA_DIR=/home/enm/NPTI_CLI/tools/web/server/data
SAVE_SERVER_PATH="/home/enm/S/Version to V&V/AT"
SUITE_TAGS_FILE=/home/enm/NPTI_CLI/tools/web/data/suite-tags.json
DURATION_BASELINE_FILE=/home/enm/NPTI_CLI/tools/web/data/duration-baseline.json
# 若 109 无法连公网 PyPI，直接复用旧后端现成虚拟环境：
PYTHON_BIN=/home/enm/NPTI_CLI/api/venv/bin/python
EOF
```

> 若 `tools/web/server/venv` 已成功装好依赖，删掉 `PYTHON_BIN=` 那行即可默认使用新版自带的 `venv/bin/python`。

### 推荐改用 `systemd` 托管（开机自启 + 进程被 kill 后自动拉起，需 `sudo`）

用 `api_ctl.sh start` 启动的是 nohup 后台进程：109 重启或进程被人 `kill` / `pkill` 之后不会自己起来，页面会显示「离线」、「保存到服务器」失败。仓库自带单元文件 `deploy/tagselector-api.service`（以 `enm` 运行，读取同一份 `server/.env`），在 109 上执行一次即可：

```bash
cd /home/enm/NPTI_CLI/tools/web
# 1) 若还有 api_ctl.sh / nohup 手工启动的后端在跑，先停掉并清掉旧 PID 文件
bash server/api_ctl.sh stop && rm -f server/api_server.pid
#    若提示端口仍被占用：按 PID 精确 kill（不要 killall python），释放 5000 端口
# 2) 安装并启用：enable = 以后开机自动启动，--now = 立即启动
sudo cp deploy/tagselector-api.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now tagselector-api
# 3) 验证
systemctl status tagselector-api --no-pager
curl -s http://127.0.0.1:5000/jenkins/109/api/status
```

装好后在页面上做一次真实的「保存到 Server」，结果里不应出现「已保存到本地备份」。

| 操作 | 命令 |
|---|---|
| 查看状态 | `systemctl status tagselector-api` |
| 重启（升级 `server/api_server.py` 或修改 `server/.env` 后） | `sudo systemctl restart tagselector-api` |
| 停止 / 启动 | `sudo systemctl stop tagselector-api` / `sudo systemctl start tagselector-api` |
| 实时日志 | `sudo journalctl -u tagselector-api -f` |
| 手动备份 | `bash server/api_ctl.sh backup`（与启停方式无关，照常可用） |

> - **注意**：`api_ctl.sh` 与 `systemd` 二选一使用，不要同时对 5000 端口启用两套托管。交给 `systemd` 之后启停一律用上表的 `systemctl` 命令：`api_ctl.sh start` 会报「端口 5000 已被占用」，`stop` 停不掉服务，`status` 会误显示 `[STOPPED]`。
> - 应用日志仍同时写入 `server/logs/api_server_<启动日期>.log`（文件名取进程启动那天，不随日期切换），`nohup_api.log` 不再更新。
> - `server/.env` 每行只写 `KEY=VALUE` 字面值（值可以加双引号），不要写 `$变量` 引用或 `export`：`api_ctl.sh` 按 shell 脚本读取它，而 `systemd` 只做字面解析。
> - 单元文件声明了排在 `home-enm-S.automount` 之后启动：若按 [DEPLOYMENT.md](DEPLOYMENT.md) 第 4 节把 S 盘配成开机 automount，重启后后端一定在 S 盘触发点就绪之后才启动；没配这项的主机上不受影响。
> - 自愈验证：执行 `kill -9 $(systemctl show -p MainPID tagselector-api | cut -d= -f2)`，约 6 秒后 `systemctl is-active tagselector-api` 应重新变为 `active`（109 上实测 5.98 秒；systemd 219 不支持 `systemctl show --value`）。

---

## 2. 109 无法访问公网 PyPI 时的依赖安装方案（3 选 1）

新版后端 `server/requirements.txt` 依赖与旧版一致（仅 `Flask` + `Flask-CORS`，无新增第三方包）。在 109 执行 `pip install -r requirements.txt` 如遇超时 / SSL 断连，按优先级任选以下一种：

### 方案 A：直接复用旧后端已有 `venv`（最快，零下载，推荐）
```bash
# 1) 验证旧 venv 已有 Flask 与 Flask-CORS
/home/enm/NPTI_CLI/api/venv/bin/python -c "import flask, flask_cors; print('OK:', flask.__version__, flask_cors.__version__)"

# 2) 清理未装完的残缺 venv，在 server/.env 指向旧 venv
rm -rf /home/enm/NPTI_CLI/tools/web/server/venv
grep -q '^PYTHON_BIN=' /home/enm/NPTI_CLI/tools/web/server/.env 2>/dev/null \
  || echo 'PYTHON_BIN=/home/enm/NPTI_CLI/api/venv/bin/python' >> /home/enm/NPTI_CLI/tools/web/server/.env

# 3) 直接启动
bash /home/enm/NPTI_CLI/tools/web/server/api_ctl.sh start
```

### 方案 B：使用国内 / 公司内网 PyPI 镜像源安装独立 `venv`
```bash
cd /home/enm/NPTI_CLI/tools/web/server
/usr/bin/python3 -m venv venv
venv/bin/pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
```

### 方案 C：离线 wheel 包安装（完全断外网环境）
```bash
# 在可联网机器（与 109 同为 Linux x86_64 + 同版本 Python，或纯 py3-none-any 包）下载：
pip download -r server/requirements.txt -d ./wheelhouse

# 上传 wheelhouse 到 109 的 /tmp/wheelhouse 后执行：
cd /home/enm/NPTI_CLI/tools/web/server
/usr/bin/python3 -m venv venv
venv/bin/pip install --no-index --find-links=/tmp/wheelhouse -r requirements.txt
```

---

## 3. 后端数据文件与日志位置

### 3.1 共享数据文件（位于 `DATA_DIR`）

| 文件 | 用途 |
|---|---|
| `configs.json` | 团队共享的已保存配置列表（含修改历史） |
| `pinned_configs.json` | 置顶配置 ID 列表 |
| `snippets.json` | 团队共享常用参数组（v1.1） |
| `settings.json` | 团队默认设置：快捷预设 + 目标环境文件分组 + 最近 30 条修改记录（v1.2） |
| `backups/` | 每次调用 `/backup` 生成的带时间戳快照文件 |
| `generated_configs/` | 仅当 S 盘挂载断开/无写权限时，`/saveFile` 自动降级保存 `.txt` 的本地兜底目录 |

### 3.2 日志文件（位于 `/home/enm/NPTI_CLI/tools/web/server/logs/`）

- `api_server_YYYYMMDD.log`：按天切分的应用运行日志（请求记录、保存结果、报错堆栈）；
- `nohup_api.log`：进程标准输出/启动期异常日志（启动失败时优先看这里）。

---

## 4. 数据备份与单文件恢复

### 4.1 立即备份
```bash
bash /home/enm/NPTI_CLI/tools/web/server/api_ctl.sh backup
ls -lt "${DATA_DIR:-/home/enm/NPTI_CLI/tools/web/server/data}/backups/" | head -n 15
```

### 4.2 误删/改坏某份 JSON 后的恢复步骤
```bash
# 1. 先停服务（避免恢复瞬间有并发写入）
bash /home/enm/NPTI_CLI/tools/web/server/api_ctl.sh stop

# 2. 先保留一份当前坏文件，再从 backups/ 拷回对应时间戳文件（以 settings.json 为例）
DATA_DIR=/home/enm/NPTI_CLI/tools/web/server/data
cp "$DATA_DIR/settings.json" "$DATA_DIR/settings.json.broken.$(date +%H%M%S)"
cp "$DATA_DIR/backups/settings_20261130_020000.json" "$DATA_DIR/settings.json"

# 3. 重启并验证
bash /home/enm/NPTI_CLI/tools/web/server/api_ctl.sh start
bash /home/enm/NPTI_CLI/tools/web/server/api_ctl.sh status
```

---

## 5. 日常小版本升级与快照同步

```bash
cd /home/enm/NPTI_CLI/tools/web

# 1. 更新代码（若该目录为 git 克隆）
git pull --ff-only origin main

# 2. 若改了后端 server/api_server.py：重启服务（已改用 systemd 托管则用 sudo systemctl restart tagselector-api）
bash server/api_ctl.sh restart
bash server/api_ctl.sh status
```

> 如果只是用例仓库 `/home/enm/NPTI_CLI/Case/test_suite` 有 Tag 变动，**不需要升级代码或重启后端**——等待凌晨 02:00 的 Jenkins Job `Sync_TagSelector_Suite_Tags` 自动同步，或在 Jenkins 点一次 `Build Now`（或手工执行 `bash /home/enm/NPTI_CLI/tools/web/deploy/sync-suite-tags.sh`），刷新浏览器即生效。

---

## 6. 常见故障速查

| 现象 | 常见原因 | 排查与处理 |
|---|---|---|
| 部署到 109 后 `txt 生成` 页表单靠左不居中、环境复选框挤成一团无样式 | 浏览器缓存了旧版 `config-generator.css`（旧版 44.8 KB，新版约 8.9 KB），或 109 上 `config-generator.css` 未覆盖 / 权限非 644 | 1) 在 109 核对 `ls -l /home/enm/NPTI_CLI/tools/web/config-generator.css` 应约 `8904` 字节且权限 `644`；<br>2) 确认 `txt-generator.html` 已含 `?v=2.3` 并按 `Ctrl+F5` 强制刷新 |
| `pip install` 报 `ReadTimeoutError` / `SSLEOFError` | 109 无法直连公网 `pypi.org` | 按本文档第 2 节：优先在 `server/.env` 配 `PYTHON_BIN=/home/enm/NPTI_CLI/api/venv/bin/python` 复用旧 venv |
| `systemctl status tagselector-api` 显示 `status=203/EXEC`，或一直在 `activating (auto-restart)` | `server/.env` 里的 `PYTHON_BIN` 路径不存在，或该解释器缺少 flask / flask_cors | `sudo journalctl -u tagselector-api -n 50 --no-pager` 看具体报错；核对 `server/.env`，依赖问题按本文档第 2 节处理 |
| 页面左下角灰灯「离线」 | 5000 端口服务未启动，或浏览器缓存了错误 `tagSelectorApiBaseUrl` | 1) 在 109 跑 `systemctl status tagselector-api`（未安装 systemd 单元则跑 `bash /home/enm/NPTI_CLI/tools/web/server/api_ctl.sh status`）；<br>2) 浏览器 F12 控制台跑 `localStorage.removeItem('tagSelectorApiBaseUrl')` 后刷新 |
| 页面左下角显示「后端需更新」且编辑按钮置灰 | 5000 端口还在跑旧版 `/home/enm/NPTI_CLI/api/` 进程（缺少 `/loadSettings` 返回 404） | `ps -ef \| grep api_server` 停掉旧进程后，用 `bash /home/enm/NPTI_CLI/tools/web/server/api_ctl.sh start` 拉起新版 |
| `start` 报「端口 5000 已被占用」 | 之前手工用 `nohup` 或 `systemd` 起过一份旧进程 | `ps -ef \| grep -E 'api_server\|start_server'` 找到对应 PID 优雅 `kill` 后再 `api_ctl.sh start`；若占用者就是 systemd 托管的 `tagselector-api`（`systemctl is-active tagselector-api` 为 `active`），不要再 `api_ctl.sh start`，改用 `sudo systemctl restart tagselector-api` |
| 点「保存到服务器」后，文件名旁提示「原路径权限不足，已保存到本地备份」或「网络路径不可访问，已保存到本地备份」 | 前者：S 盘 CIFS 在挂载但无写权限；后者：S 盘没挂载（109 重启后最常见）。两种情况文件都只落在 109 本地的 `server/data/generated_configs/`，没有到 S 盘 | `findmnt -T /home/enm/S` 确认共享是否挂载；没挂载按 [DEPLOYMENT.md](DEPLOYMENT.md) 第 4 节处理（已配 fstab 的执行 `sudo systemctl restart home-enm-S.automount` 后再 `ls /home/enm/S` 触发挂载），然后重新保存 |
| 页面没有显示「预估运行耗时」或提示版本不一致 | `duration-baseline.json` 仍为空占位符，或 `rf-insight`（`10.91.90.27:18080`）临时不可达 | 在 109 跑 `bash /home/enm/NPTI_CLI/tools/web/deploy/sync-suite-tags.sh` 观察 STEP 4 输出；确认 109 能访问 `http://10.91.90.27:18080/api/live/atom-baseline?job_name=at_1100N_236` |
| 本地 Windows 脱离 109 联调打不开 | 本地未启动 `dev_local.bat` 或系统代理拦了 `127.0.0.1` | 双击根目录 `dev_local.bat`，访问 `http://127.0.0.1:5000/tag-selector.html`（若代理拦截则将 `127.0.0.1;localhost` 加入代理例外） |
