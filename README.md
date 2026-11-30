# Automated Test Tag Selector (Robot Framework Edition)

面向自动化测试团队的 **Robot Framework 测试标签选择器与部署 TXT 生成器**。  
数据完全由 RF 官方解析器直接扫描 `test_suite` 源码生成，不再依赖人工维护 Excel。

---

## 核心页面（Composer 工作台统一外壳）

三个独立页面共享同一套三栏工作台外壳与主题变量（支持亮色 / 暖炭暗色一键切换及系统跟随）：

| 页面 | 左栏 | 中栏 | 右栏 | 离线可用 |
|---|---|---|---|---|
| [`tag-selector.html`](tag-selector.html) | 已保存配置（置顶 / 最近 / 搜索 / 改名 / 记录 / 管理导入导出） | 四层 RF 套件树 + 底部悬浮规则编辑框（`include`/`exclude` 模式切换、团队共享快捷预设编辑 `✎`、批量粘贴、常用参数组、456 个 Tag 前缀族补全、轻量耗时提示） | 命令产出（`TXT args` / `RF CLI`）+ 预估运行耗时卡片（多 `test_suite` 测试床切换、含升级开关、分层耗时明细）+ 命中明细定位 | 是（支持 `file://` 与 HTTP） |
| [`txt-generator.html`](txt-generator.html) | 配置多选（含选择器带入草稿、6 种排序、分页、置顶） | 部署参数表单 + 合并 RF `args`（来源标识与指路）+ 团队共享环境文件选择与「编辑列表」+ 底部临时参数框（共享常用参数组增删查用） | YAML `.txt` 实时预览 + 按目标环境预估耗时 + 服务器保存 / 本地下载 | 是（内置默认 / 缓存离线可用） |
| [`suite-tag-tree.html`](suite-tag-tree.html) | 页面切换 + 结构说明 + 快照统计 | 只读四层套件树（完整展示每层自身 Tag） | 无 | 是（单文件自包含） |

---

## 核心特性

1. **真实四层 RF 结构 + 懒加载**
   - 直接按磁盘目录展示 `Suite → 次级 Suite → .robot 文件 → Test Case`，支持近万条用例流畅展开与搜索。
   - 已自动排除未采用的 `AI_36_TP_Service` 及根目录调试文件 `001_debug.robot`、`002_Test_pre_post.robot`。
2. **贴合团队规范的 Tag 语义分层**
   - **Test Level（仅 2 个）**：`ci_night`、`regression` —— 每行提供实时可用用例数 `[CI N]` / `[Reg N]` 快捷按钮（多新旧 Feature Tag 并存时弹窗任选，无目录级 Tag 时自动引导至子文件）。
   - **Team 分组**：`data1`、`data2` —— 顶部一级 Tab 快速筛选。
   - **大套件级 Tag**：`*_all` 独立高亮；**Feature Tag** 全部完整展示（含新旧并存与跨 Suite 横向 Tag，点击如 `lag` 时提供「全局 vs 限定当前模块」二选一）。
   - **`debug`（不跑标记）**：树内醒目标出（不跑），实时命中统计自动按测试流程扣除 `debug` 用例（无需在输出中重复生成 `--exclude debug`）；`VDP_CI` 保留快捷入口；`sanity`/`sanity1`/`ci_night2`/`my_test`/`fufu`/`pass`/`fail`/`ai_suite` 默认隐藏，可通过「显示临时/弱化标签」按需查看。
3. **完整 Robot Framework 参数支持与实时试跑模拟 + 运行时间预估**
   - 完整支持 `--include`、`--exclude`、`--suite`、`--test`、`AND`/`OR`/`NOT`、通配符 `*`/`?` 及任意透传 RF 参数。
   - 严格按 RF 继承与归一化规则（忽略大小写/空格/下划线）实时估算命中 Suite/文件/Case 数，可查看命中明细，并自动预警 **0 命中** 及 **`--suite` 与 `--include` 取交集**风险。
   - 基于 `rf-insight` Atomic P 原子耗时基准（`data/duration-baseline.{json,js}`，未采集前默认为空占位符、界面无感隐藏），支持在全部有效 `test_suite` 测试床之间纯内存即时切换、区分「含升级 / 不含升级」Root 初始化开销、对 0 覆盖 / 低覆盖自动提示推荐测试床，并在 `txt-generator.html` 按所选 `.txt` 环境逐行展示预计耗时（自动识别 `Sanity_V8` / `legacy` 非 `test_suite` 框架与自定义未映射文件）。
4. **共享配置、常用参数组、团队默认设置与下游联动**
   - 保留配置保存、活跃编辑状态、变更 Diff 对比、修改历史时间线、置顶、导入/导出、HTTP 环境三层剪贴板降级复制。
   - 支持编辑框等宽 `include` / `exclude` 模式切换（`Alt+X`）、多行 / 逗号 / YAML 列表批量粘贴，以及后端原子持久化的团队共享**常用参数组**（`snippets.json`，两页均可一键应用，txt 生成页可保存与删除）。
   - 支持**团队默认设置**（`settings.json`）：选择器页的**快捷预设**（`✎`）与 txt 生成页的**目标环境文件分组/列表**（「编辑列表」）均可在界面内直接增删改、调序、查看最多 30 条修改记录与一键恢复内置默认，内置 `baseRevision` 乐观锁防止多人覆盖冲突；后端未保存或离线时自动使用本地缓存与 `config.js` 内置默认值兜底。
   - 配置升级为 `schemaVersion: 2`（统一存储 `rules` 与 `args`），向下兼容旧版 v1 配置；`txt-generator.html` 自动合并多选配置的全部 RF 参数并标注每条参数来源。
5. **零外部 CDN 依赖**
   - 前端零外部 CDN（纯原生 HTML/CSS/JS + 内联 SVG），公司内网离线环境无断链风险。

---

## 项目结构

```text
.
├── tag-selector.html        # 主页面：RF 测试标签选择器
├── txt-generator.html       # 部署 TXT 配置生成器
├── suite-tag-tree.html      # 独立离线自包含四层 Tag 树浏览页
├── tokens.css               # 统一设计变量（色彩、字体、圆角、阴影、动效）
├── styles.css               # 统一外壳、共用组件与标签选择器样式
├── config-generator.css     # TXT 生成器专属样式
├── config.js                # 共享运行配置（API 地址与 Tag 分类规则）
├── rf-engine.js             # RF 继承/表达式/套件匹配、Tag 检索与命中模拟引擎
├── api-client.js            # 共享后端 API 与 localStorage 降级客户端
├── ui-common.js             # 共用界面工具（主题、对话框、弹层、Composer、Ctrl+K 面板）
├── script.js                # 标签选择器主逻辑
├── config-generator.js      # TXT 生成器主逻辑
├── data/
│   ├── suite-tags.json        # 压缩版套件快照（供 HTTP / API 加载）
│   ├── suite-tags.js          # 压缩版快照 JS 包装（供 file:// 离线加载）
│   ├── duration-baseline.json # 运行耗时基准紧凑包（仓库默认空占位符，采集后覆盖）
│   └── duration-baseline.js   # 运行耗时基准 JS 包装（供 file:// 离线加载）
├── scripts/
│   ├── extract_suite_tags.py  # 用 robot.parsing 扫描 test_suite 导出 JSON/XLSX
│   ├── verify_suite_tags.py   # 用 RF 运行时逐用例校验 effective_tags
│   ├── build_suite_tag_tree.py         # 生成 suite-tag-tree.html 与 data/suite-tags.*
│   ├── fetch_duration_baseline.py      # 从 rf-insight 拉取各 test_suite 测试床原子耗时基准
│   ├── test_fetch_duration_baseline.py # 耗时基准采集脚本离线单元测试（F1–F6）
│   ├── dev_local.py                    # 本地单进程同源开发服务（前端 + 隔离版 API）
│   └── check_frontend.js               # 前端语法、DOM、样式变量与引擎回归自检脚本（A1–A20）
├── dev_local.bat              # Windows 本地一键启动入口（双击即可脱离 109 验证）
├── server/
│   ├── api_server.py        # Flask 共享配置与文件保存 API
│   ├── start_server.py      # 生产启动脚本
│   ├── api_ctl.sh           # 109 Linux 后端一键启停/状态/日志/备份脚本
│   ├── start_api.sh / .bat  # Linux / Windows 前台启动脚本
│   ├── requirements.txt     # Python 依赖
│   └── test_api_local.py    # 本地接口与安全测试脚本
├── deploy/
│   ├── deploy-to-jenkins.sh  # 前端全量静态文件发布脚本
│   ├── jenkins-deploy.yml    # 前端全量发布 Jenkins Pipeline
│   ├── sync-suite-tags.sh    # 109 SVN 更新 + Suite Tag 快照原子同步脚本
│   └── Jenkinsfile.sync-tags # 109 每日定时同步快照 Jenkins Pipeline
└── docs/
    ├── DESIGN_SYSTEM.md        # Composer 工作台界面设计与实现规范
    ├── DEPLOYMENT.md           # 服务部署、环境变量与 Linux CIFS 挂载指南
    ├── OPS_MANUAL.md           # 109 后端日常运维操作手册（启停、日志、备份与排障）
    ├── ZCODE_DEPLOY_RUNBOOK.md # 109 生产安全部署指令（含红线边界、预演、备份与回滚）
    └── RF_TAG_RULES.md         # Tag 分类规范、RF 匹配语义与配置数据结构说明
```

---

## 更新测试套件快照与运行耗时基准

当自动化仓库 `Case/test_suite` 有用例或 Tag 变动时，执行以下步即可同步所有页面数据（办公网可一并刷新 `rf-insight` 耗时基准）：

```bash
python scripts/extract_suite_tags.py      # 扫描 ../../Case/test_suite（可用 --suite-dir 指定）
python scripts/verify_suite_tags.py       # 可选：用 RF 运行时逐个 test case 核对一致性
python scripts/build_suite_tag_tree.py    # 同步更新 suite-tag-tree.html 与 data/suite-tags.{json,js}
python scripts/fetch_duration_baseline.py \
  --suite-dir ../../Case/test_suite \
  --api-base http://10.91.90.27:18080/api/live/atom-baseline \
  --keep-on-error                         # 可选（办公网）：拉取耗时基准生成 data/duration-baseline.{json,js}
```

> 依赖：`robotframework`、`openpyxl`（`fetch_duration_baseline.py` 仅需标准库 + `robotframework`）。

---

## 快速启动与测试 API 服务

### 本地一键完整验证（Windows，脱离 109）

直接双击根目录 [`dev_local.bat`](dev_local.bat)（或命令行执行 `.\dev_local.bat`）：

- 在 `http://127.0.0.1:5000` 同时托管前端页面与完整 Flask API，页面切换自动命中同源接口，无需连接 `10.91.90.109`；
- 本地测试数据与保存的 `.txt` 完全隔离在 `server/data/local_dev*`（已被 `.gitignore` 忽略），不会影响生产环境或共享盘。

### 生产 / 独立启动 API 服务

```bash
cd server
pip install -r requirements.txt
python start_server.py
```

本地隔离环境测试（含常用参数组 `B1`–`B10`、团队默认设置乐观锁与校验 `C1`–`C9`、耗时兜底接口 `D1`–`D3`）：

```bash
python -m venv server/venv
server/venv/Scripts/python -m pip install -r server/requirements.txt -r server/test_requirements.txt
server/venv/Scripts/python server/test_api_local.py --base-url http://localhost:5000/jenkins/109/api --yes
```

详细部署、环境变量覆盖（`HOST`、`PORT`、`CORS_ORIGINS`、`SAVE_SERVER_PATH`、`SUITE_TAGS_FILE`、`DURATION_BASELINE_FILE`）与 Linux 共享盘挂载见 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)；Tag 分类规则与 v2 配置协议见 [docs/RF_TAG_RULES.md](docs/RF_TAG_RULES.md)。
