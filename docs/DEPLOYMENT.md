# 部署与运维指南

本文档覆盖 Python API 服务器、前端静态发布、环境变量配置及 Linux 共享盘挂载。

---

## 1. 整体架构

- **前端静态资源**：部署在 Jenkins `userContent`（或任意 Web 服务器，亦可直接双击本地 `tag-selector.html` / `suite-tag-tree.html` 使用）。
- **Python Flask API**（`server/api_server.py`，默认端口 `5000`）：
  - 提供团队共享的 `configs.json`、`pinned_configs.json`、`snippets.json`（常用参数组，按条增删）、`settings.json`（团队默认设置：快捷预设与环境文件列表，按板块乐观锁更新并保留最近 30 条修改历史）持久化（内置线程锁 `FILE_LOCK` + 临时文件原子写）。
  - 提供 `/jenkins/109/api/suiteTags` 快照读取接口与 `/jenkins/109/api/durationBaseline` 运行耗时基准只读兜底接口。
  - 提供 `/jenkins/109/api/saveFile` 将生成的 `.txt` 写入 V&V 共享目录（内置文件名白名单与路径穿越防护，权限不足时自动降级到本地 `server/data/generated_configs/`）。
  - 提供 `/jenkins/109/api/backup` 跨平台数据备份（备份 `current_data`、`configs`、`pinned_configs`、`snippets`、`settings` 至 `server/data/backups/`）。

---

## 2. 启动 Python API 服务

### Linux / macOS
```bash
# 生产后台常驻（推荐，支持 start / stop / restart / status / logs / backup）
chmod +x server/api_ctl.sh
bash server/api_ctl.sh start

# 临时前台调试
cd server
chmod +x start_api.sh
./start_api.sh
```

> 109 日常启停、`server/.env` 配置持久化、备份恢复与故障速查见 [docs/OPS_MANUAL.md](OPS_MANUAL.md)。

### Windows
双击运行 `server/start_api.bat`，或在终端执行：
```powershell
cd server
pip install -r requirements.txt
python start_server.py
```

### 环境变量配置

| 变量 | 默认值 | 说明 |
|---|---|---|
| `HOST` | `0.0.0.0` | 监听地址 |
| `PORT` | `5000` | 监听端口 |
| `DEBUG` | `False` | 调试模式（生产务必保持 `False`） |
| `CORS_ORIGINS` | 内置内网与本地白名单 | 允许跨域的前端 Origin，逗号分隔 |
| `DATA_DIR` | `server/data` | 配置与备份 JSON 存储目录 |
| `SUITE_TAGS_FILE` | `<repo>/data/suite-tags.json` | `/suiteTags` 读取的快照文件路径 |
| `DURATION_BASELINE_FILE` | `<repo>/data/duration-baseline.json` | `/durationBaseline` 读取的运行耗时基准文件路径 |
| `SAVE_SERVER_PATH` | Linux: `/home/enm/S/Version to V&V/AT`<br>Windows: `\\netstore-ch\...\AT` | TXT 文件保存目标目录 |

### 前端 API 地址覆盖
默认在 [config.js](../config.js) 中配置为 `http://10.91.90.109:5000/jenkins/109/api`，也可临时通过以下方式覆盖而无需改源码：
- URL 参数：`tag-selector.html?api=http://localhost:5000/jenkins/109/api`
- 浏览器控制台：`localStorage.setItem('tagSelectorApiBaseUrl', 'http://...')`

---

## 3. REST API 端点一览

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/jenkins/109/api/status` | 健康检查与文件状态（含 `suiteTagsExists`、`durationBaselineExists`、`snippetsExists`、`settingsExists`） |
| `GET` | `/jenkins/109/api/suiteTags` | 获取最新 Suite Tag 压缩快照 |
| `GET` | `/jenkins/109/api/durationBaseline` | 获取运行耗时基准紧凑包（只读兜底接口，文件缺失时返回 `404`） |
| `GET` | `/jenkins/109/api/loadConfigs` | 加载共享配置列表 |
| `POST` | `/jenkins/109/api/saveConfigs` | 保存共享配置列表（v1/v2 兼容） |
| `GET` | `/jenkins/109/api/loadPinnedConfigs` | 加载置顶配置 ID |
| `POST` | `/jenkins/109/api/savePinnedConfigs` | 保存置顶配置 ID |
| `GET` | `/jenkins/109/api/loadSnippets` | 加载团队共享常用参数组（`snippets.json`） |
| `POST` | `/jenkins/109/api/saveSnippet` | 按条新建或覆盖（`overwrite: true`）常用参数组，同名未传覆盖时返回 `409` |
| `POST` | `/jenkins/109/api/deleteSnippet` | 按 `id` 删除单条常用参数组，不存在时返回 `404` |
| `GET` | `/jenkins/109/api/loadSettings` | 加载团队默认设置（`quickPresets` 快捷预设、`envGroups` 环境文件分组及修改历史） |
| `POST` | `/jenkins/109/api/saveSettings` | 按板块保存团队默认设置（必填修改人与原因；`baseRevision` 不一致时返回 `409` 乐观锁冲突） |
| `POST` | `/jenkins/109/api/saveFile` | 保存生成的 `.txt`（严格文件名校验，重名自动编号） |
| `POST` | `/jenkins/109/api/backup` | 备份全部 JSON 数据（含 `snippets_<timestamp>.json`、`settings_<timestamp>.json`）至 `data/backups/` |

> **团队默认设置说明**：首次保存前 `server/data/settings.json` 不存在，前端自动使用 [config.js](../config.js) 中的内置默认值（4 个快捷预设与 19 个环境文件）；保存成功后客户端同步写入只读缓存 `localStorage['ts.settings.cache']`，离线或 `file://` 打开时自动按「缓存 → 内置默认」降级展示并禁用编辑按钮。升级后端代码后需重启 `api_server.py`。

本地虚拟环境与一键接口验收测试（含常用参数组 `B1`–`B10` 与团队默认设置 `C1`–`C9`）：
```bash
python -m venv server/venv
server/venv/bin/pip install -r server/requirements.txt -r server/test_requirements.txt   # Windows 使用 server\venv\Scripts\pip
server/venv/bin/python server/test_api_local.py --base-url http://localhost:5000/jenkins/109/api --yes
```

---

## 4. Linux 挂载 Windows 共享目录（用于 `/saveFile`）

```bash
sudo apt-get install -y cifs-utils   # 或 yum/dnf install -y cifs-utils
sudo mkdir -p "/home/enm/S/Version to V&V/AT"

# 凭据文件（权限 600）
sudo tee /home/enm/.smbcredentials > /dev/null << 'EOF'
username=your_username
password=your_password
domain=your_domain
EOF
sudo chmod 600 /home/enm/.smbcredentials
sudo chown enm:enm /home/enm/.smbcredentials

# 挂载（建议通过 uid/gid/file_mode 赋予进程直接写权限，尽量避免依赖 sudo）
sudo mount -t cifs \
  "//netstore-ch/R&D TN China/R&D_Server/Version Management/Dev_Version/Version to V&V/AT" \
  "/home/enm/S/Version to V&V/AT" \
  -o credentials=/home/enm/.smbcredentials,uid=$(id -u enm),gid=$(id -g enm),file_mode=0664,dir_mode=0775,iocharset=utf8
```

### 开机自动挂载（`/etc/fstab` + automount，推荐）

手工 `mount` 的共享在机器重启后会消失，而后端发现目录不存在时只会把文件存到本地备份目录（页面上会提示「网络路径不可访问，已保存到本地备份」）。把挂载写进 `/etc/fstab` 并用 automount：重启后第一次访问 `/home/enm/S` 时自动挂载，共享暂时不可达也不会卡住开机。共享地址、账号和挂载选项以 109 本机的 `/etc/fstab` 为准（与上面手工挂载保持一致），不要写进仓库：

```bash
# /etc/fstab 追加一行（示例）：
# //<file-server>/<share>  /home/enm/S  cifs  credentials=/home/enm/.smbcredentials,vers=3.0,iocharset=utf8,_netdev,noauto,x-systemd.automount  0 0
sudo systemctl daemon-reload              # 重新生成 home-enm-S.automount / home-enm-S.mount
systemctl status home-enm-S.automount     # 下次开机自动就绪；要立即生效：sudo umount /home/enm/S && sudo systemctl start home-enm-S.automount
```

> - 凭据只放在权限 600 的文件里，不要把 `password=` 直接写在命令行上（会留在 `~/.bash_history`）。
> - `deploy/tagselector-api.service` 已声明排在 `home-enm-S.automount` 之后启动，见 [OPS_MANUAL.md](OPS_MANUAL.md) 第 1 节。

### 开机自启与自动拉起（systemd）
仓库自带单元文件 [`deploy/tagselector-api.service`](../deploy/tagselector-api.service)：以 `enm` 身份运行，解释器等配置读取同一份 `server/.env`，109 重启后自动启动，进程退出或被 kill 后 5 秒自动拉起。安装与启停命令见 [OPS_MANUAL.md](OPS_MANUAL.md) 第 1 节。

---

## 5. 前端静态部署到 Jenkins

必需静态文件清单（不含 `docs/design/` 设计参考目录）：
- 页面：`tag-selector.html`、`txt-generator.html`、`suite-tag-tree.html`
- 样式：`tokens.css`、`styles.css`、`config-generator.css`
- 脚本：`config.js`、`rf-engine.js`、`api-client.js`、`ui-common.js`、`script.js`、`config-generator.js`
- 数据：`data/suite-tags.json`、`data/suite-tags.js`、`data/duration-baseline.json`、`data/duration-baseline.js`（仓库初始自带空占位符；办公网采集后覆盖同名文件即可激活耗时估算）

在办公网更新套件快照与耗时基准（依赖系统 Python + `robotframework`，零额外 pip 包）：

```bash
python scripts/extract_suite_tags.py --suite-dir /path/to/Case/test_suite
python scripts/build_suite_tag_tree.py
python scripts/fetch_duration_baseline.py \
  --suite-dir /path/to/Case/test_suite \
  --api-base http://10.91.90.27:18080/api/live/atom-baseline \
  --keep-on-error
```

部署前可运行前端自检：

```bash
node scripts/check_frontend.js
```

执行发布脚本：

```bash
# 默认发布到 $JENKINS_HOME/userContent/test-selector
bash deploy/deploy-to-jenkins.sh

# 若 109 线上静态目录为 /home/enm/NPTI_CLI/tools/web：
DEPLOY_DIR=/home/enm/NPTI_CLI/tools/web bash deploy/deploy-to-jenkins.sh
```

或在 Jenkins Pipeline 中使用 [deploy/jenkins-deploy.yml](../deploy/jenkins-deploy.yml)。  
如在非 HTTPS 的 `http://` 环境下点击复制遇到浏览器剪贴板限制，页面会自动依次尝试 `Clipboard API → execCommand → 手动复制弹窗`。

---

## 6. 109 定时同步测试套件快照（SVN + Jenkins Pipeline）

当 `Case/test_suite` 有用例或 Tag 增删改时，使用 [deploy/sync-suite-tags.sh](../deploy/sync-suite-tags.sh) 与 [deploy/Jenkinsfile.sync-tags](../deploy/Jenkinsfile.sync-tags) 自动完成 `svn up → 解析提取（--no-xlsx，仅需 robotframework）→ 压缩生成 → 联动采集运行耗时基准（可选，失败保旧）→ 原子替换发布`：

- **默认 109 参数**：
  - 执行用户：`enm`
  - 代码与线上静态目录：`REPO_DIR=/home/enm/NPTI_CLI/tools/web`、`WEB_DIR=/home/enm/NPTI_CLI/tools/web`（原子更新 `data/suite-tags.{json,js}`、`suite-tag-tree.html`，以及 `data/duration-baseline.{json,js}`）
  - 套件目录：`/home/enm/NPTI_CLI/Case/test_suite`
  - Python：`/usr/bin/python3`（已含 Robot Framework 6.0.2，跳过 `.xlsx` 无需 `openpyxl`）
  - 定时规则：每天凌晨 `02:00`（`0 2 * * *`），同时支持随时在 Jenkins 点击 `Build with Parameters` 手动触发
- **手动命令行试跑**：
  ```bash
  bash /home/enm/NPTI_CLI/tools/web/deploy/sync-suite-tags.sh
  # 如仅同步 Suite Tag、跳过耗时基准采集：
  SYNC_DURATION=false bash /home/enm/NPTI_CLI/tools/web/deploy/sync-suite-tags.sh
  ```
- **API 兜底同源配置**：在 109 启动 `api_server.py` 时建议设置：
  ```bash
  export SUITE_TAGS_FILE=/home/enm/NPTI_CLI/tools/web/data/suite-tags.json
  export DURATION_BASELINE_FILE=/home/enm/NPTI_CLI/tools/web/data/duration-baseline.json
  ```
  确保后端 `/jenkins/109/api/suiteTags`、`/jenkins/109/api/durationBaseline` 与前端静态文件读取同一份最新快照。

> **109 生产无损上线手册（供 `zcode` 按阶段执行）**：完整红线边界、只读探勘、5001 影子预演、强制备份、切换验收与 10 秒回滚步骤见 [docs/ZCODE_DEPLOY_RUNBOOK.md](ZCODE_DEPLOY_RUNBOOK.md)。
