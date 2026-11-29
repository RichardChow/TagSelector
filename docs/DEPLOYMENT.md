# 部署与运维指南

本文档覆盖 Python API 服务器、前端静态发布、环境变量配置及 Linux 共享盘挂载。

---

## 1. 整体架构

- **前端静态资源**：部署在 Jenkins `userContent`（或任意 Web 服务器，亦可直接双击本地 `tag-selector.html` / `suite-tag-tree.html` 使用）。
- **Python Flask API**（`server/api_server.py`，默认端口 `5000`）：
  - 提供团队共享的 `configs.json`、`pinned_configs.json`、`snippets.json`（常用参数组，按条增删）、`settings.json`（团队默认设置：快捷预设与环境文件列表，按板块乐观锁更新并保留最近 30 条修改历史）持久化（内置线程锁 `FILE_LOCK` + 临时文件原子写）。
  - 提供 `/jenkins/109/api/suiteTags` 快照读取接口。
  - 提供 `/jenkins/109/api/saveFile` 将生成的 `.txt` 写入 V&V 共享目录（内置文件名白名单与路径穿越防护，权限不足时自动降级到本地 `server/data/generated_configs/`）。
  - 提供 `/jenkins/109/api/backup` 跨平台数据备份（备份 `current_data`、`configs`、`pinned_configs`、`snippets`、`settings` 至 `server/data/backups/`）。

---

## 2. 启动 Python API 服务

### Linux / macOS
```bash
cd server
chmod +x start_api.sh
./start_api.sh
```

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
| `SAVE_SERVER_PATH` | Linux: `/home/enm/S/Version to V&V/AT`<br>Windows: `\\netstore-ch\...\AT` | TXT 文件保存目标目录 |

### 前端 API 地址覆盖
默认在 [config.js](../config.js) 中配置为 `http://10.91.90.109:5000/jenkins/109/api`，也可临时通过以下方式覆盖而无需改源码：
- URL 参数：`tag-selector.html?api=http://localhost:5000/jenkins/109/api`
- 浏览器控制台：`localStorage.setItem('tagSelectorApiBaseUrl', 'http://...')`

---

## 3. REST API 端点一览

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/jenkins/109/api/status` | 健康检查与文件状态 |
| `GET` | `/jenkins/109/api/suiteTags` | 获取最新 Suite Tag 压缩快照 |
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

### Systemd 服务示例
```ini
[Unit]
Description=TagSelector API Server
After=network.target

[Service]
Type=simple
User=enm
WorkingDirectory=/home/enm/TagSelector/server
ExecStart=/home/enm/TagSelector/server/venv/bin/python start_server.py
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

---

## 5. 前端静态部署到 Jenkins

必需静态文件清单（不含 `docs/design/` 设计参考目录）：
- 页面：`tag-selector.html`、`txt-generator.html`、`suite-tag-tree.html`
- 样式：`tokens.css`、`styles.css`、`config-generator.css`
- 脚本：`config.js`、`rf-engine.js`、`api-client.js`、`ui-common.js`、`script.js`、`config-generator.js`
- 数据：`data/suite-tags.json`、`data/suite-tags.js`

部署前可运行前端自检：

```bash
node scripts/check_frontend.js
```

执行发布脚本：

```bash
bash deploy/deploy-to-jenkins.sh
```

或在 Jenkins Pipeline 中使用 [deploy/jenkins-deploy.yml](../deploy/jenkins-deploy.yml)。  
如在非 HTTPS 的 `http://` 环境下点击复制遇到浏览器剪贴板限制，页面会自动依次尝试 `Clipboard API → execCommand → 手动复制弹窗`。
