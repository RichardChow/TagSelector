# 109 生产环境安全部署指令（面向 zcode 执行）

> **适用版本**：TagSelector v2（Composer Workbench v1.0–v1.3，含运行耗时估算 + 团队默认设置 + 109 定时同步流水线）  
> **目标主机**：`10.91.90.109`（`enm@cnhzldvcmpl99`，`enm` 用户）  
> **设计原则**：**先只读探勘 → 影子隔离预演 → 强制全量备份 → 短窗口切换（~10s）→ 只读验收 → 预置 10 秒回滚**，确保升级全程不影响 109 上正在运行的其他自动化测试任务与旧版历史配置数据。

---

## 给用户：直接复制给 `zcode` 的启动指令

把下面这段直接发给在 109 上运行的 `zcode`（先将 `<TARGET_REF>` 换成实际提交号或 `main`）：

```text
请严格按仓库文档 docs/ZCODE_DEPLOY_RUNBOOK.md 执行 109 部署（目标版本：<TARGET_REF>）。
硬性要求：
1. 必须严格遵守文档第 1 节所有红线边界，禁止触碰白名单以外的任何目录、进程、Jenkins 任务或 S 盘文件；
2. 必须按阶段顺序执行（阶段 0 -> 1 -> 2 -> 3 -> 4 -> 5），任何门禁检查失败必须立即停止并汇报；
3. 阶段 0（只读探勘）完成后必须暂停并向我汇报结果，等我确认后再进入阶段 1–2；
4. 阶段 2（影子预演）完成后必须再次暂停并向我汇报，等我明确回复「确认开始切换」后再执行阶段 3–4。
```

---

## 1. 安全边界与红线（任何情况禁止违反）

### 1.1 允许操作的白名单范围
仅允许对以下路径与对象执行操作：
- **新代码目录**：`/home/enm/TagSelector`（及其内部 `server/venv/`、`server/logs/`）
- **线上前端目录**：`/home/enm/NPTI_CLI/tools/web`（以阶段 0 探勘确认的实际服务目录为准）
- **备份目录**：`/home/enm/backup/tagselector_<TIMESTAMP>/`
- **临时预演目录**：`/tmp/tagselector_dryrun_<TIMESTAMP>/`
- **后端服务**：仅限 TagSelector 自身占用 `5000` 端口的 `api_server.py` / `start_server.py` 进程，及其既有 `DATA_DIR`

### 1.2 绝对禁止触碰的黑名单
1. **禁止修改或删除自动化业务代码**：严禁修改 `/home/enm/NPTI_CLI/Lib/`、`/home/enm/NPTI_CLI/Case/` 下任何源码或 `.robot` 文件（部署阶段对 `/home/enm/NPTI_CLI/Case/test_suite` 仅执行只读解析，**默认传 `SKIP_SVN_UP=true`，不在部署窗口做 `svn up`**）。
2. **禁止干扰 109 其他服务与进程**：严禁使用 `killall python`、`pkill -f python` 等宽泛杀进程命令；严禁停止、重启或修改任何正在运行的 Jenkins 自动化测试 Job、Jenkins 核心配置、Nginx/Apache/Tomcat 全局配置。
3. **禁止污染系统 Python 环境**：严禁对 `/usr/bin/python3` 执行 `pip install --upgrade` 或卸载任何包（Flask 依赖一律装在独立虚拟环境 `/home/enm/TagSelector/server/venv`）。
4. **禁止覆盖或清空历史数据**：严禁删除、清空或覆盖旧版 `configs.json`、`pinned_configs.json`、`current_data.json`；新版后端 100% 向下兼容旧版 v1 配置。
5. **禁止向生产共享盘写测试文件**：严禁修改/卸载 `/home/enm/S/Version to V&V/AT` 挂载，也禁止在验收测试时往该目录写入测试 `.txt` 文件（测试 `/saveFile` 仅限预演阶段指向 `/tmp/...`）。

### 1.3 两个强制人工确认停顿点（STOP GATE）
- **停顿点 A（阶段 0 结束）**：完成只读探勘并输出核对表后，**立即停止**，等待人工确认路径与取包方式。
- **停顿点 B（阶段 2 结束）**：完成 `5001` 影子后端与 `/tmp` 快照预演后，**立即停止**，等待人工回复「确认开始切换」。

---

## 2. 阶段 0：只读现场探勘（零写入，0 影响）

> 本阶段**只允许执行只读查询命令**，不得创建、修改、删除任何文件或重启任何进程。

```bash
# 0.1 确认主机、用户、磁盘余量
whoami && hostname && df -h /home/enm /tmp

# 0.2 查清当前 5000 端口到底是谁在运行、工作目录和启动命令是什么
ps -ef | grep -E 'api_server|start_server|flask' | grep -v grep || true
(ss -tlnp 2>/dev/null || netstat -tlnp 2>/dev/null) | grep ':5000' || true
systemctl list-units --type=service --all 2>/dev/null | grep -iE 'tag|selector|txt|api' || true

# 0.3 查清旧版后端的真实数据目录（configs.json / pinned_configs.json）与现有条数
find /home/enm -maxdepth 5 \( -name 'configs.json' -o -name 'pinned_configs.json' \) 2>/dev/null || true
curl -fsS --max-time 3 http://127.0.0.1:5000/jenkins/109/api/status || echo "[INFO] 5000 /status 不可达"
curl -fsS --max-time 3 http://127.0.0.1:5000/jenkins/109/api/loadConfigs | /usr/bin/python3 -c \
  'import json,sys; d=json.load(sys.stdin); print("现网已保存配置条数:", len(d.get("configs",[])))' || true

# 0.4 核对前端目录与是否存在第二份发布副本（例如 Jenkins userContent）
ls -la /home/enm/NPTI_CLI/tools/web
ls -ld /var/lib/jenkins/userContent/test-selector /home/enm/jenkins/userContent/test-selector /home/enm/.jenkins/userContent/test-selector 2>/dev/null || true
ls -ld /home/enm/NPTI_CLI/Case/test_suite

# 0.5 检查 Python/RF、S 盘挂载、以及网络连通性（GitHub 与 rf-insight）
/usr/bin/python3 --version
/usr/bin/python3 -c 'import robot; print("RF:", robot.__version__)'
mount | grep -i 'Version to V&V' || echo "[WARN] 未检测到 CIFS 挂载"
ls -ld "/home/enm/S/Version to V&V/AT" 2>/dev/null || echo "[WARN] S 盘路径不存在"
curl -fsSI --max-time 5 https://github.com >/dev/null 2>&1 && echo "GitHub: 可访问" || echo "GitHub: 不可直连（需走离线压缩包）"
curl -fsS --max-time 5 "http://10.91.90.27:18080/api/live/atom-baseline?job_name=at_1100N_236" >/dev/null 2>&1 \
  && echo "rf-insight(10.91.90.27:18080): 可访问" || echo "rf-insight: 不可访问（耗时基准将自动降级留空）"
```

### 阶段 0 汇报要求（**STOP GATE A**）
`zcode` 必须把以下 6 项汇总汇报给人工确认后再继续：
1. 旧版 5000 端口的 **精确 PID、启动方式（systemd / nohup / screen）、旧源码目录**；
2. 现网真实 **`OLD_DATA_DIR`** 路径与 **已保存配置条数 `OLD_CFG_COUNT`**；
3. 浏览器访问的真实前端静态目录 **`WEB_DIR`**（确认是 `/home/enm/NPTI_CLI/tools/web` 还是另有 `userContent` 路径）；
4. 109 能否直连 GitHub（决定阶段 1 走 `git clone/pull` 还是离线包上传）；
5. 109 能否连通 `rf-insight`（决定耗时基准是否立即可采）；
6. `/home/enm/S/Version to V&V/AT` 挂载是否正常。

---

## 3. 阶段 1：隔离部署新版代码与独立虚拟环境（旧版 0 影响）

### 3.1 获取源码到独立目录 `/home/enm/TagSelector`（二选一）

**方式 1A：109 可访问 GitHub（推荐）**
```bash
if [ -d /home/enm/TagSelector/.git ]; then
    cd /home/enm/TagSelector
    git fetch origin
    git checkout main
    git pull --ff-only origin main
else
    git clone git@github.com:RichardChow/TagSelector.git /home/enm/TagSelector
    cd /home/enm/TagSelector
fi
git log -n 3 --oneline
```

**方式 1B：109 无法直连 GitHub（由办公机打包上传）**
- 办公机在仓库根目录执行：`git archive --format=tar.gz -o TagSelector-release.tar.gz HEAD` 并传至 `/tmp/TagSelector-release.tar.gz`；
- 109 上执行：
```bash
mkdir -p /home/enm/TagSelector
tar -xzf /tmp/TagSelector-release.tar.gz -C /home/enm/TagSelector
cd /home/enm/TagSelector
```

### 3.2 设置脚本权限并准备独立后端虚拟环境
```bash
cd /home/enm/TagSelector
chmod +x deploy/deploy-to-jenkins.sh deploy/sync-suite-tags.sh server/start_api.sh

# 创建独立 venv（不触碰系统 /usr/bin/python3）
if [ ! -x /home/enm/TagSelector/server/venv/bin/python ]; then
    /usr/bin/python3 -m venv /home/enm/TagSelector/server/venv
fi
/home/enm/TagSelector/server/venv/bin/pip install -r /home/enm/TagSelector/server/requirements.txt
/home/enm/TagSelector/server/venv/bin/python -c "import flask, flask_cors; print('Flask OK')"
```
> **若 109 无法访问公网 PyPI（出现 `ReadTimeoutError` / `SSLEOFError`）**，新版依赖与旧版相同（仅 `Flask` + `Flask-CORS`），按优先级三选一：
> 1. **直接复用旧后端现成 venv（最快，零下载）**：
>    ```bash
>    /home/enm/NPTI_CLI/api/venv/bin/python -c "import flask, flask_cors; print('Flask OK')"
>    rm -rf /home/enm/NPTI_CLI/tools/web/server/venv
>    echo 'PYTHON_BIN=/home/enm/NPTI_CLI/api/venv/bin/python' >> /home/enm/NPTI_CLI/tools/web/server/.env
>    ```
> 2. **使用国内/内网镜像源**：`venv/bin/pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple`
> 3. **离线 wheel 包**：在联网机 `pip download -r server/requirements.txt -d ./wheelhouse` 上传后执行 `venv/bin/pip install --no-index --find-links=/tmp/wheelhouse -r requirements.txt`（详见 [OPS_MANUAL.md](OPS_MANUAL.md) 第 2 节）。

---

## 4. 阶段 2：影子预演（旧版 5000 端口与网页 0 中断）

> 所有输出全部写入 `/tmp/tagselector_dryrun_<TIMESTAMP>/`，**绝不触碰线上目录和线上数据**。

```bash
export DRY_DIR="/tmp/tagselector_dryrun_$(date +%Y%m%d_%H%M%S)"
mkdir -p "$DRY_DIR/web" "$DRY_DIR/data" "$DRY_DIR/saved_txt"

# 2.1 影子前端全量发布 + 只读扫描 109 现场 test_suite（不执行 svn up）
DEPLOY_DIR="$DRY_DIR/web" bash /home/enm/TagSelector/deploy/deploy-to-jenkins.sh
set +e
SKIP_SVN_UP=true \
SUITE_DIR=/home/enm/NPTI_CLI/Case/test_suite \
WEB_DIR="$DRY_DIR/web" \
PYTHON_BIN=/usr/bin/python3 \
bash /home/enm/TagSelector/deploy/sync-suite-tags.sh
SYNC_RC=$?
set -e
echo "影子同步退出码: $SYNC_RC（0=全部成功，2=Suite Tag成功且耗时降级保旧，其他=失败）"
test "$SYNC_RC" -eq 0 -o "$SYNC_RC" -eq 2

# 2.2 拷贝旧版线上配置到临时目录（只读复制，绝不改原文件）
# 请将 OLD_DATA_DIR 替换为阶段 0 探明的真实旧数据目录
for f in configs.json pinned_configs.json current_data.json snippets.json settings.json; do
    if [ -f "${OLD_DATA_DIR}/$f" ]; then
        cp "${OLD_DATA_DIR}/$f" "$DRY_DIR/data/$f"
    fi
done

# 2.3 用临时端口 5001 启动新版 api_server.py 验证兼容性
HOST=127.0.0.1 \
PORT=5001 \
DEBUG=False \
DATA_DIR="$DRY_DIR/data" \
SAVE_SERVER_PATH="$DRY_DIR/saved_txt" \
SUITE_TAGS_FILE="$DRY_DIR/web/data/suite-tags.json" \
DURATION_BASELINE_FILE="$DRY_DIR/web/data/duration-baseline.json" \
/home/enm/TagSelector/server/venv/bin/python /home/enm/TagSelector/server/start_server.py \
  >"$DRY_DIR/api_5001.log" 2>&1 &
DRY_PID=$!

# 等待 5001 就绪并逐项探测核心接口
sleep 2
curl -fsS http://127.0.0.1:5001/jenkins/109/api/status | /usr/bin/python3 -m json.tool
curl -fsS http://127.0.0.1:5001/jenkins/109/api/loadConfigs | /usr/bin/python3 -c \
  'import json,sys; d=json.load(sys.stdin); print("影子库加载旧配置条数:", len(d.get("configs",[])))'
curl -fsS http://127.0.0.1:5001/jenkins/109/api/loadPinnedConfigs >/dev/null && echo "[OK] /loadPinnedConfigs"
curl -fsS http://127.0.0.1:5001/jenkins/109/api/loadSnippets >/dev/null && echo "[OK] /loadSnippets"
curl -fsS http://127.0.0.1:5001/jenkins/109/api/loadSettings >/dev/null && echo "[OK] /loadSettings"
curl -fsS http://127.0.0.1:5001/jenkins/109/api/suiteTags >/dev/null && echo "[OK] /suiteTags"
curl -fsS http://127.0.0.1:5001/jenkins/109/api/durationBaseline >/dev/null && echo "[OK] /durationBaseline"

# 验收完立刻停止 5001 影子进程
kill "$DRY_PID" && wait "$DRY_PID" 2>/dev/null || true
```

### 阶段 2 门禁与汇报（**STOP GATE B**）
必须同时满足以下全部条件，方可汇报人工请求切换：
- `SYNC_RC` 为 `0` 或 `2`；
- 5001 端口 `/status` 返回 `healthy` 且 `suiteTagsExists: true`、`durationBaselineExists: true`；
- 影子库 `/loadConfigs` 返回条数 **严格等于** 阶段 0 的 `OLD_CFG_COUNT`；
- `/loadSnippets`、`/loadSettings`、`/suiteTags`、`/durationBaseline` 均返回 HTTP 200；
- `5001` 临时进程已完全退出。

**【此处必须停止，等待人工明确回复「确认开始切换」】**

---

## 5. 阶段 3：切流前强制全量备份（只增不删）

> 收到人工「确认开始切换」后执行。备份未验证成功前严禁进入阶段 4。

```bash
export DEPLOY_TS="$(date +%Y%m%d_%H%M%S)"
export BACKUP_DIR="/home/enm/backup/tagselector_${DEPLOY_TS}"
export WEB_DIR="/home/enm/NPTI_CLI/tools/web"    # 若阶段 0 确认为其他路径，替换此处
mkdir -p "$BACKUP_DIR"

# 3.1 全量打包旧版前端目录
tar -czf "$BACKUP_DIR/web_backup.tar.gz" -C "$(dirname "$WEB_DIR")" "$(basename "$WEB_DIR")"

# 3.2 全量打包旧版后端数据目录（OLD_DATA_DIR 为阶段 0 探明的真实数据目录）
tar -czf "$BACKUP_DIR/data_backup.tar.gz" -C "$(dirname "$OLD_DATA_DIR")" "$(basename "$OLD_DATA_DIR")"

# 3.3 记录旧后端进程信息以备秒级回滚
{
    echo "DEPLOY_TS=$DEPLOY_TS"
    echo "WEB_DIR=$WEB_DIR"
    echo "OLD_DATA_DIR=$OLD_DATA_DIR"
    echo "--- OLD PROCESS ---"
    ps -ef | grep -E 'api_server|start_server' | grep -v grep || true
} > "$BACKUP_DIR/rollback_info.txt"

# 门禁：确认两个备份包均非空且可读
ls -lh "$BACKUP_DIR/web_backup.tar.gz" "$BACKUP_DIR/data_backup.tar.gz"
tar -tzf "$BACKUP_DIR/web_backup.tar.gz" >/dev/null
tar -tzf "$BACKUP_DIR/data_backup.tar.gz" >/dev/null
echo "[GATE PASS] 备份已完成: $BACKUP_DIR"
```

---

## 6. 阶段 4：正式切换上线（切换窗口约 10 秒）

### 6.1 发布新版前端并刷新 109 现场快照
```bash
# 发布新版前端（16 个必需文件：HTML/CSS/JS + data/*）
DEPLOY_DIR="$WEB_DIR" bash /home/enm/TagSelector/deploy/deploy-to-jenkins.sh

# 使用 109 现场 test_suite 原子覆盖最新快照与耗时基准（保留 SKIP_SVN_UP=true，不改动 SVN）
set +e
SKIP_SVN_UP=true \
SUITE_DIR=/home/enm/NPTI_CLI/Case/test_suite \
WEB_DIR="$WEB_DIR" \
PYTHON_BIN=/usr/bin/python3 \
bash /home/enm/TagSelector/deploy/sync-suite-tags.sh
LIVE_SYNC_RC=$?
set -e
test "$LIVE_SYNC_RC" -eq 0 -o "$LIVE_SYNC_RC" -eq 2
```

### 6.2 切换 5000 端口后端服务（原样继承 `OLD_DATA_DIR`）
> **原则**：通过 `DATA_DIR="$OLD_DATA_DIR"` 直接继承现网数据目录（零拷贝丢数据风险）；如果原来由 `systemd` 托管则更新对应 unit 后 `systemctl restart`，如果原来是 `nohup` 后台进程则精确停止旧 PID 再启动新版。

```bash
# 仅停止阶段 0 探明的旧版 5000 端口精确 PID（禁止 killall python！）
kill "$OLD_API_PID"
for i in $(seq 1 10); do
    kill -0 "$OLD_API_PID" 2>/dev/null || break
    sleep 1
done

# 确认 5000 端口已释放
! (ss -tln 2>/dev/null || netstat -tln 2>/dev/null) | grep -q ':5000 '

# 启动新版 api_server.py（日志输出到 /home/enm/TagSelector/server/logs/）
mkdir -p /home/enm/TagSelector/server/logs
cd /home/enm/TagSelector/server
nohup env \
  HOST=0.0.0.0 \
  PORT=5000 \
  DEBUG=False \
  DATA_DIR="$OLD_DATA_DIR" \
  SAVE_SERVER_PATH="/home/enm/S/Version to V&V/AT" \
  SUITE_TAGS_FILE="$WEB_DIR/data/suite-tags.json" \
  DURATION_BASELINE_FILE="$WEB_DIR/data/duration-baseline.json" \
  /home/enm/TagSelector/server/venv/bin/python /home/enm/TagSelector/server/start_server.py \
  >/home/enm/TagSelector/server/logs/nohup_api.log 2>&1 &
NEW_API_PID=$!
echo "新版 API PID: $NEW_API_PID"
```
> 若 109 原本使用 `systemd` 托管（阶段 0 发现对应 `.service` 文件），请改为在 unit 的 `[Service]` 中配置上述 `Environment=` 与 `ExecStart=` 后执行 `sudo systemctl daemon-reload && sudo systemctl restart <service>`。

---

## 7. 阶段 5：上线只读验收 & 配置定时同步 Job

### 7.1 线上只读验收（严禁往 S 盘或正式 JSON 写垃圾测试数据）
```bash
sleep 2
# 1) 健康检查
curl -fsS http://127.0.0.1:5000/jenkins/109/api/status | /usr/bin/python3 -m json.tool

# 2) 验证历史配置一条未丢
curl -fsS http://127.0.0.1:5000/jenkins/109/api/loadConfigs | /usr/bin/python3 -c \
  'import json,sys; d=json.load(sys.stdin); print("上线后配置条数:", len(d.get("configs",[])))'

# 3) 验证 v1.1 / v1.2 / v1.3 全部新接口均正常响应 200
curl -fsS http://127.0.0.1:5000/jenkins/109/api/loadPinnedConfigs >/dev/null && echo "[PASS] /loadPinnedConfigs"
curl -fsS http://127.0.0.1:5000/jenkins/109/api/loadSnippets >/dev/null && echo "[PASS] /loadSnippets"
curl -fsS http://127.0.0.1:5000/jenkins/109/api/loadSettings >/dev/null && echo "[PASS] /loadSettings"
curl -fsS http://127.0.0.1:5000/jenkins/109/api/suiteTags >/dev/null && echo "[PASS] /suiteTags"
curl -fsS http://127.0.0.1:5000/jenkins/109/api/durationBaseline >/dev/null && echo "[PASS] /durationBaseline"

# 4) 验证前端关键文件完整存在
ls -lh "$WEB_DIR/tag-selector.html" "$WEB_DIR/txt-generator.html" "$WEB_DIR/suite-tag-tree.html" \
       "$WEB_DIR/data/suite-tags.json" "$WEB_DIR/data/duration-baseline.json"
```

### 7.2 人工浏览器快速点测清单
1. 打开新版 `tag-selector.html`（强刷 `Ctrl+F5`），确认左下角绿灯「已连接」、原有已保存配置全部可见；
2. 点击底部快捷预设右侧 **`✎ 编辑`** 能打开编辑框（无「后端需更新」提示）；
3. 切到 `txt 生成` 页，确认 **`编辑列表`** 可点击、常用参数组「存为常用」可用；
4. 若 `rf-insight` 可达，选中任意 Tag 后确认右侧出现「预估运行耗时」卡片并可切换测试床。

### 7.3 在 109 Jenkins 建立每日 02:00 自动同步 Job（验收稳定后再配）
1. 在 Jenkins 新建 **Pipeline** 任务，命名为 `Sync_TagSelector_Suite_Tags`；
2. `Definition` 选择 **Pipeline script**，将 `/home/enm/TagSelector/deploy/Jenkinsfile.sync-tags` 全文粘贴保存（或选 **Pipeline script from SCM** 指向 `deploy/Jenkinsfile.sync-tags`）；
3. 首次点击 **Build Now** 注册凌晨 2 点定时触发器（`0 2 * * *`）与参数列表，验证构建成功；
4. 清理阶段 2 临时目录：`rm -rf "$DRY_DIR"`（备份目录 `/home/enm/backup/tagselector_*` **至少保留 30 天**）。

---

## 8. 应急回滚方案（10 秒恢复旧版）

一旦上线验收发现任何异常，立即执行以下 4 步恢复到切换前状态：

```bash
# 1) 停止新版 5000 端口进程
kill "$NEW_API_PID" 2>/dev/null || true

# 2) 从阶段 3 备份还原旧版前端目录
tar -xzf "$BACKUP_DIR/web_backup.tar.gz" -C "$(dirname "$WEB_DIR")"

# 3) （仅在数据被意外改坏时执行）从阶段 3 备份还原旧版数据目录
# tar -xzf "$BACKUP_DIR/data_backup.tar.gz" -C "$(dirname "$OLD_DATA_DIR")"

# 4) 参照 $BACKUP_DIR/rollback_info.txt 中的原命令重新启动旧版 5000 端口服务，并验证：
curl -fsS http://127.0.0.1:5000/jenkins/109/api/loadConfigs | /usr/bin/python3 -c \
  'import json,sys; d=json.load(sys.stdin); print("回滚后配置条数:", len(d.get("configs",[])))'
```
