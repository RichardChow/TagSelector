# TagSelector 界面设计与实现规范（Composer 工作台）

| 项 | 内容 |
|---|---|
| 文档版本 | v1.3（2026-11-30）；v1.2、v1.1、v1.0 分别为 2026-11-27、2026-11-27、2026-11-26 |
| 状态 | **已确认**：用户已认可交互原型，本文是把原型落地到正式代码的唯一依据。**v1.1 增量见 [第 18 节](#18-v11-增量变更2026-11-27-确认)，v1.2 增量见 [第 19 节](#19-v12-增量变更2026-11-27-确认)，v1.3 增量见 [第 20 节](#20-v13-增量变更2026-11-30-确认)；冲突时以编号更大的节为准** |
| 适用页面 | `tag-selector.html`、`txt-generator.html`、`suite-tag-tree.html` |
| 设计参考原型 | [docs/design/composer-workbench-demo.html](design/composer-workbench-demo.html)（双击即可打开，数据读取 `data/suite-tags.js`） |
| 相关文档 | [RF_TAG_RULES.md](RF_TAG_RULES.md)（Tag 分类与配置结构）、[DEPLOYMENT.md](DEPLOYMENT.md)（部署） |

---

## 目录

0. [给执行者的阅读须知](#0-给执行者的阅读须知)
1. [背景与目标](#1-背景与目标)
2. [硬性约束](#2-硬性约束)
3. [文件结构与职责](#3-文件结构与职责)
4. [设计变量（tokens.css）](#4-设计变量tokenscss)
5. [字体、尺寸、间距、圆角、动效、层级](#5-字体尺寸间距圆角动效层级)
6. [统一外壳（Shell）](#6-统一外壳shell)
7. [组件规范](#7-组件规范)
8. [页面一：tag-selector.html](#8-页面一tag-selectorhtml)
9. [页面二：txt-generator.html](#9-页面二txt-generatorhtml)
10. [页面三：suite-tag-tree.html](#10-页面三suite-tag-treehtml)
11. [跨页面约定](#11-跨页面约定)
12. [数据与后端接口（保持不变）](#12-数据与后端接口保持不变)
13. [原型与正式实现的差异](#13-原型与正式实现的差异)
14. [实施步骤](#14-实施步骤)
15. [验收清单](#15-验收清单)
16. [常见走偏与禁止事项](#16-常见走偏与禁止事项)
17. [附录](#17-附录)
18. [v1.1 增量变更（2026-11-27 确认）](#18-v11-增量变更2026-11-27-确认)
19. [v1.2 增量变更（2026-11-27 确认）](#19-v12-增量变更2026-11-27-确认)
20. [v1.3 增量变更（2026-11-30 确认）](#20-v13-增量变更2026-11-30-确认)

---

## 0. 给执行者的阅读须知

### 0.1 用词约定

- **必须（MUST）**：不做到就算不合格。
- **应当（SHOULD）**：默认要做；确有理由不做时，在交付说明里写明原因。
- **可以（MAY）**：可选。

### 0.2 依据的优先级

1. **本文**（最高）
2. 设计参考原型 [docs/design/composer-workbench-demo.html](design/composer-workbench-demo.html)
3. 现有代码（`script.js`、`config-generator.js` 等）

- 本文没写到的视觉或交互细节，**以原型为准**。
- 原型和本文冲突时，**以本文为准**。已知冲突全部列在 [第 13 节](#13-原型与正式实现的差异)。
- 原型里的业务功能少于现有代码时，**以现有代码的功能为准**（不得删功能），外观按本文。

### 0.3 遇到不确定时

**停下来问用户，不要自创方案。** 尤其是：要删某个现有功能、要改后端接口、要改数据格式、要改 Tag 业务规则。

### 0.4 执行环境注意事项（Windows）

- 工作区根目录是 `b:\company_workspace\TagSelector`，**Git 仓库在下一层** `b:\company_workspace\TagSelector\TagSelector`。git 命令要用 `git -C "b:\company_workspace\TagSelector\TagSelector" ...`。
- Shell 是 **Windows PowerShell 5.1**：不支持 `&&`，请用 `;` 分隔命令，并检查 `$LASTEXITCODE`。复杂逻辑写成 `.js` / `.py` 脚本再执行，不要在命令行里塞多层引号。
- 可用 Node.js（用于 `node --check` 和单元测试）。系统 Python 没装 `flask`，不要试图直接启动后端。
- **不要 commit / push**，除非用户明确要求。

---

## 1. 背景与目标

### 1.1 背景

TagSelector 是测试工程师组合 Robot Framework（下称 RF）参数的工具：

- 数据：真实测试套件快照，**19 个 Suite、142 个次级 Suite、1,105 个 `.robot` 文件、8,963 条用例（其中 905 条 `debug`，8,058 条可执行）、456 个 Tag**。
- 产出：一组 RF 参数（`--include` / `--exclude` / `--suite` / `--test` / 其他任意 RF 参数），用于 Jenkins 执行或写进部署 `.txt` 文件。
- 使用者：天天用的测试工程师，重视效率和键盘操作。

### 1.2 本次改版要解决的问题

| 现状问题 | 解决方式 |
|---|---|
| 右栏塞了命中统计、命令输出、活跃配置、配置历史，太挤 | 配置历史移到左侧栏；右栏只放"产出" |
| 中栏大部分时间空着，规则分散在快捷区、include/exclude 分组、自定义输入三处 | 合并成树下方的一个"规则编辑框"（Composer） |
| 树每行都有 3 个按钮和多种颜色的 Tag，上千行难以扫读 | 按钮悬停才出现、数量常驻；Tag 用字形区分，不用彩色底 |
| 核心产出（RF 参数）没有主次 | 产出独占右栏 |

### 1.3 设计思路一句话

借用 Claude 界面的**结构**：左侧历史 → 中间工作区和底部输入框 → 右侧产出物；配色只用暖纸色加极少量陶土色。**不使用任何 Claude / Anthropic 品牌标识。**

### 1.4 非目标（本次不做）

- 不改**现有**后端接口、不改数据格式、不改 RF 匹配语义。（v1.1 新增「常用参数组」接口，见 18.7；v1.2 新增「团队默认设置」接口，见 19.2）
- 不引入任何框架、构建工具、CDN 或网络字体。
- 不把三个页面合并成单页应用（已确认保留三个独立 HTML 文件）。

---

## 2. 硬性约束

### 2.1 技术约束（MUST）

1. **纯 HTML + CSS + 原生 JavaScript**。不得引入 React / Vue / Tailwind / jQuery / 任何 npm 包或构建步骤。
2. **零外部网络依赖**：不得引用 CDN、网络字体、外部图片。图标用内联 SVG。
3. **`file://` 双击可用**：在本地直接双击 HTML 必须能用（数据走 `data/suite-tags.js`，配置走 `localStorage` 兜底）。
4. **`suite-tag-tree.html` 必须完全自包含**：单独下载这一个文件后双击也能用。它不得 `<link>` 或 `<script src>` 任何仓库文件（CSS、JS、数据全部内联）。
5. **三个页面保持独立文件**，文件名不变（Jenkins 部署地址和书签不能失效）。
6. **不得用 `innerHTML` 插入任何来自数据或用户输入的内容**。一律 `textContent` / `createElement`（防 XSS）。静态模板常量可以用 `innerHTML`，但不推荐。
7. 保持 `scripts/build_suite_tag_tree.py` 能继续往 `suite-tag-tree.html` 注入数据（见 [第 10.2 节](#102-数据块约定must-保持)）。
8. 浏览器基线：最新版 Chrome / Edge。

### 2.2 业务规则（MUST，已与用户逐条确认）

| # | 规则 |
|---|---|
| B1 | **测试级别只有 `ci_night` 和 `regression`**。`sanity` 不算级别，属于弱化标签。 |
| B2 | **`data1` / `data2` 是团队标签**（`Data2` 归一为 `data2`）。顶部有 `All · data1 · data2 · Other` 筛选；也可用于组合（如 `ci_nightANDdata1`）。 |
| B3 | 已排除的套件和文件（`AI_36_TP_Service`、根目录 `001_debug.robot`、`002_Test_pre_post.robot`）由提取脚本处理，前端不需要再处理。 |
| B4 | **同一节点上并存的多个特征 Tag 必须全部显示**（如 `061_BGP` 有 `BGP`、`L3VPN`、`BGP_all`；`022_EVPN_Vlan_Based` 有 `EVPN`、`EVPN_BAS`、`Basic_Evpn`），这是新旧自动化兼容的历史原因。点 CI / Reg 时让用户选择用哪一个，并显示各自命中数。 |
| B5 | **跨套件 Tag**（如 `lag`）点击时让用户选择"全局"还是"限定当前模块"（`<模块Tag>ANDlag`）。 |
| B6 | **文件级 Tag**（如 `35_TP_Tunnel/054_lsp11_on_3NEs` 目录层只有 owner 和 `data1`，`lsp11` 写在部分 `.robot` 文件上）：必须保留 Suite → 次级 Suite → `.robot` → 用例 的四层树。 |
| B7 | `*_all` 表示大型套件目录级的汇总 Tag（如 `ACL_all`、`BFD_all`）。 |
| B8 | **`debug` 表示该用例不跑**。测试流水线会自动加 `--exclude debug`，因此：**生成的参数里不得自动加 `--exclude debug`**；不显示关于 debug 的警告横幅；但所有命中数和 CI / Reg 数量**必须扣除 debug 用例**（除非用户在 include 中显式写了 `debug`）。 |
| B9 | `--debug` 等运行参数**不需要**页面添加，流水线会自动加。 |
| B10 | 环境约束 Tag（`VDP_NA`、`not_trex`、`not_ixia`、`not2714`、`1022m-notrun` 等）由各测试床默认配置，**内置默认预设中不包含它们**。v1.2 起快捷预设由团队编辑，**允许**加入，编辑器只提醒不拦截（19.4.2）。 |
| B11 | `VDP_CI` 是在用的 Tag，保留在快捷预设里。 |
| B12 | **弱化标签**（`sanity`、`sanity1`、`ci_night2`、`my_test`、`fufu`、`pass`、`fail`、`ai_suite`）**默认隐藏**，通过「显示临时/弱化标签」开关显示。 |
| B13 | **必须支持全部 RF 命令行参数**（`--include` / `--exclude` / `--suite` / `--test`，`AND` / `OR` / `NOT` / `&`，`*` / `?` 通配，以及 `--variable`、`--loglevel` 等任意参数），TXT 生成器同样如此。 |
| B14 | **`--include ci_nightANDci_night` 是团队的正常用法**。不得自动简化、不得警告、不得去重成 `ci_night`。用户输入什么表达式，就原样输出什么。 |

### 2.3 不得改动的部分（MUST NOT）

| 文件 / 范围 | 说明 |
|---|---|
| `rf-engine.js` 已有函数的行为 | 只允许**新增**函数（见 [3.4](#34-rf-enginejs-唯一允许的新增)；v1.1 另新增 `parseArgList`，见 18.5.1），不得修改现有函数的输入输出语义（`searchTags` 是本次新增的函数，v1.1 按 18.2 调整其排序） |
| `api-client.js` | 已有方法和存储键不变；v1.1 新增常用参数组相关方法（18.7.3）；v1.2 新增团队默认设置相关方法（19.2.3） |
| `config.js` | Tag 分类清单不变；v1.2 只允许新增 `defaultQuickPresets`、`defaultEnvGroups`（19.2.1） |
| `server/` 全部 | 现有接口不动。v1.1 在 `api_server.py` 新增常用参数组的 3 个接口并增补 `/status`、`/backup`（18.7.2）；v1.2 新增团队默认设置的 2 个接口并增补 `/status`、`/backup`（19.2.2）；在 `test_api_local.py` 增加用例。`DataAPIServlet.java` 不动 |
| `scripts/` 全部 | 提取和构建脚本不动 |
| `data/` 数据格式 | 不动 |
| 配置数据结构（`schemaVersion: 2`，兼容 v1） | 不动，见 [RF_TAG_RULES.md](RF_TAG_RULES.md) 第 4 节 |

---

## 3. 文件结构与职责

### 3.1 改动总表

| 文件 | 动作 | 职责 |
|---|---|---|
| `tokens.css` | **新增** | 只放设计变量（颜色、字体、圆角、阴影、动效），亮色 + 暗色。内容见 [第 4 节](#4-设计变量tokenscss)，必须逐字一致 |
| `ui-common.js` | **新增** | 两个页面共用的界面工具：主题、提示条、Toast、复制兜底、对话框、弹层、规则编辑框（Composer）、Tag 命令面板、页面跳转。接口见 [3.3](#33-ui-commonjs-接口约定) |
| `styles.css` | **重写** | 外壳布局 + 所有共用组件（树、编辑框、右栏、弹窗等）+ 选择器页专属样式 |
| `config-generator.css` | **重写** | 只放 TXT 生成器专属样式（参数表单、环境文件、保存方式卡片） |
| `tag-selector.html` | **重写结构** | 按 [第 8 节](#8-页面一tag-selectorhtml) |
| `script.js` | **重写渲染层** | 业务逻辑尽量保留，渲染和交互按本文改 |
| `txt-generator.html` | **重写结构** | 按 [第 9 节](#9-页面二txt-generatorhtml) |
| `config-generator.js` | **重写渲染层** | 生成、校验、保存逻辑保留，布局按本文改 |
| `suite-tag-tree.html` | **重写（自包含）** | 按 [第 10 节](#10-页面三suite-tag-treehtml) |
| `rf-engine.js` | **仅新增一个函数** | `searchTags()`，见 [3.4](#34-rf-enginejs-唯一允许的新增) |
| `deploy/deploy-to-jenkins.sh`、`deploy/jenkins-deploy.yml` | 更新文件清单 | 加入 `tokens.css`、`ui-common.js` |
| `README.md`、`docs/DEPLOYMENT.md` | 更新说明 | 页面结构、新文件 |
| `scripts/check_frontend.js` | **新增** | 前端自检脚本，见 [15.1](#151-自动检查必须全部通过) |
| `docs/design/composer-workbench-demo.html` | 已存在，**不部署** | 设计参考原型 |

### 3.2 各页面加载顺序（MUST）

**tag-selector.html**

```html
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tag Selector</title>
  <!-- 先于样式执行，防止暗色主题闪白，见 6.8 -->
  <script>/* 主题预设内联脚本 */</script>
  <link rel="stylesheet" href="tokens.css">
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  ...
  <script src="config.js"></script>
  <script src="data/suite-tags.js"></script>
  <script src="rf-engine.js"></script>
  <script src="api-client.js"></script>
  <script src="ui-common.js"></script>
  <script src="script.js"></script>
</body>
```

**txt-generator.html**

```html
<head>
  ...同上 meta / title「TXT Generator」/ 主题预设脚本
  <link rel="stylesheet" href="tokens.css">
  <link rel="stylesheet" href="styles.css">
  <link rel="stylesheet" href="config-generator.css">
</head>
<body>
  ...
  <script src="config.js"></script>
  <script src="data/suite-tags.js"></script>   <!-- 新增：用于编辑框的 Tag 自动补全 -->
  <script src="rf-engine.js"></script>
  <script src="api-client.js"></script>
  <script src="ui-common.js"></script>
  <script src="config-generator.js"></script>
</body>
```

**suite-tag-tree.html**：不加载任何外部文件。所有 CSS、JS、数据内联（见第 10 节）。

### 3.3 `ui-common.js` 接口约定

挂在 `window.UI` 上（IIFE 包裹，`'use strict'`）。下面是**最低要求**，可以加辅助函数，但不得改这些名字和语义。

```js
window.UI = {
  // ---- DOM 工具 ----
  el(tag, className, text),            // 创建元素，text 用 textContent
  chevronSvg(expanded),                // 12px 折叠箭头 SVG（▸ / ▾）
  formatTimeAgo(isoString),            // "刚刚" / "N 分钟前" / "N 小时前" / "N 天前" / 日期
  shortDate(isoString),                // "MM-DD"

  // ---- 存储（全部 try/catch，失败静默）----
  storage: {
    getJSON(key, fallback, area),      // area: 'local'（默认）| 'session'
    setJSON(key, value, area),
    getString(key, fallback, area),
    setString(key, value, area),
    remove(key, area)
  },

  // ---- 主题 ----
  theme: {
    init(toggleButtonEl),              // 绑定按钮；读写 localStorage 'ts.theme'
    current()                          // 'light' | 'dark'（含跟随系统时的实际值）
  },

  // ---- 快捷键提示条 ----
  shortcutStrip: { init(stripEl, dismissBtnEl) },  // 关闭后写 'ts.hideShortcutHint' = '1'

  // ---- 反馈 ----
  toast(message, type),                // type: 'info'|'success'|'warning'|'error'；容器 #toastWrap；2.4s 自动消失
  copyText(text, successMessage),      // 三级兜底：clipboard API → execCommand → 手动复制对话框（返回 Promise）

  // ---- 对话框（同一时间只开一个）----
  dialog: {
    open({ title, body, actions, width }),
      // body: Node | Node[]；actions: [{ label, kind: 'primary'|'secondary', onClick, keepOpen }]
      // onClick 返回 false 时不关闭（用于校验失败）
    close(),
    isOpen()
  },

  // ---- 锚定弹层（多 Tag 选择、跨套件范围选择）----
  popover: {
    open(anchorEl, { title, subtitle, options }),
      // options: [{ code, meta, onSelect }]
    close()
  },

  // ---- 页面跳转（保留 ?api= 等查询参数）----
  nav: {
    href(pageFile),                    // 'txt-generator.html' → 'txt-generator.html' + location.search
    go(pageFile)
  },

  // ---- 共用组件 ----
  Composer,                            // class，见 7.7
  CommandPalette                       // class，见 7.11
};
```

### 3.4 `rf-engine.js` 唯一允许的新增

新增并导出 `searchTags`，供自动补全和命令面板共用（Node 下可单测）：

```js
/**
 * @param {object} model   buildModel() 的返回值
 * @param {string} query   用户输入的查询片段（可为空）
 * @param {object} [opts]  { includeMuted = false, limit = 8 }
 * @returns {Array} tagIndex 中的条目（{ norm, display, category, runnableCases, totalCases, topSuites }）
 */
function searchTags(model, query, opts) { ... }
```

规则（MUST，逐条实现）：

1. 候选：`model.tagIndex` 中所有条目，**排除 `category === 'owner'`**；`includeMuted` 为假时排除 `category === 'muted'`。
2. 匹配：`query` 为空时全部入选；否则满足其一即入选：
   - `display.toLowerCase()` 包含 `query.toLowerCase()`；
   - `norm` 包含 `normalizeRF(query)`。
3. 排序（依次比较）：
   1. **完全同名优先**：`display.toLowerCase() === query.toLowerCase()` 或 `norm === normalizeRF(query)`；
   2. 前缀匹配优先：`display.toLowerCase().startsWith(query.toLowerCase())`；
   3. **前缀族**（v1.1 新增，仅当两者都是前缀匹配时比较）：算法见 [18.2](#182-补全排序前缀族修复-s8替换-34-的排序规则)；
   4. `runnableCases` 降序；
   5. `display` 字母序。
4. 返回前 `limit` 条。

> 背景：旧原型按用例数排序，输入 `EVPN` 回车会误选 `EVPN_all`（408 条）而不是 `EVPN`（393 条）。第 1 条规则就是为了修这个问题。

`module.exports` / `window.RFEngine` 的返回对象里都要加上 `searchTags`。

---

## 4. 设计变量（tokens.css）

### 4.1 `tokens.css` 全文（MUST 逐字使用）

> 与原型的差异：`--ink-3` 调深、新增 `--accent-text`、暗色模式 `--accent-fg` 改为深色。原因见 [4.3](#43-对比度说明)。

```css
/* ==========================================================================
   TagSelector Design Tokens — 唯一的颜色 / 字体 / 圆角 / 阴影 / 动效来源
   修改本文件后，必须同步 suite-tag-tree.html 内 TOKENS:BEGIN ~ TOKENS:END 区块
   ========================================================================== */
:root {
  color-scheme: light;

  /* 表面：明度越高越靠前。纯白只给编辑框、弹层、对话框 */
  --bg-canvas: #F9F8F5;
  --bg-rail: #F3F1EB;
  --bg-hover: #ECE9E0;
  --bg-active: #E4E0D5;
  --bg-elevated: #FFFFFF;
  --bg-code: #F2EFE7;

  /* 分隔线 */
  --border-hairline: #E6E3DA;
  --border-strong: #D2CEC2;

  /* 文字：ink-1 正文 / ink-2 次要 / ink-3 说明 / ink-4 仅限占位与装饰 */
  --ink-1: #1C1A17;
  --ink-2: #4D4941;
  --ink-3: #69635A;
  --ink-4: #A6A094;

  /* 强调色（陶土色）：使用范围见 4.2 */
  --accent: #B85635;
  --accent-hover: #9F4628;
  --accent-fg: #FFFFFF;
  --accent-text: #9F4628;
  --accent-soft: #F6EAE4;
  --accent-border: #E2BEB0;

  /* 状态色（只用于结果提示、零命中提示、差异对比） */
  --success-fg: #2B6A4C;
  --success-bg: #E9F3EE;
  --warn-fg: #8C5820;
  --warn-bg: #F8EFE2;

  /* Tag 中性底 */
  --tag-bg: #EFECE4;

  /* 焦点环（键盘可达性），不使用强调色 */
  --focus-ring: #4D4941;

  /* 阴影与遮罩 */
  --shadow-composer: 0 8px 28px -6px rgba(28, 25, 20, 0.09), 0 2px 6px -1px rgba(28, 25, 20, 0.05);
  --shadow-popover: 0 12px 32px -6px rgba(28, 25, 20, 0.15), 0 2px 8px -2px rgba(28, 25, 20, 0.07);
  --backdrop: rgba(24, 22, 18, 0.34);

  /* 字体（全部为系统字体，离线可用） */
  --font-sans: "Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", sans-serif;
  --font-mono: "Cascadia Mono", "JetBrains Mono", Consolas, "SFMono-Regular", "Courier New", monospace;
  --font-serif: Georgia, "Noto Serif SC", "Source Han Serif SC", "Songti SC", serif;

  /* 字号 */
  --fs-xs: 12px;      /* 最小字号，任何文字不得小于 12px（头像缩写例外：10px） */
  --fs-sm: 12.5px;
  --fs-base: 13px;
  --fs-md: 13.5px;
  --fs-brand: 15px;
  --fs-title: 16px;
  --lh-base: 1.45;

  /* 圆角 */
  --r-xs: 4px;
  --r-sm: 6px;
  --r-md: 10px;
  --r-dialog: 12px;
  --r-lg: 16px;
  --r-pill: 999px;

  /* 外壳尺寸 */
  --rail-w: 248px;
  --rail-w-collapsed: 46px;
  --panel-w: 332px;
  --topbar-h: 44px;
  --row-h: 28px;

  /* 动效 */
  --ease: cubic-bezier(0.16, 1, 0.3, 1);
  --dur-fast: 120ms;
  --dur-base: 150ms;

  /* 层级 */
  --z-composer: 15;
  --z-rail: 25;
  --z-drawer: 30;
  --z-autocomplete: 40;
  --z-popover: 80;
  --z-dialog: 90;
  --z-toast: 100;
}

/* 暗色：手动选择 */
:root[data-theme="dark"] {
  color-scheme: dark;
  --bg-canvas: #181715;
  --bg-rail: #131210;
  --bg-hover: #22211E;
  --bg-active: #2B2925;
  --bg-elevated: #23221F;
  --bg-code: #12110F;
  --border-hairline: #2C2A26;
  --border-strong: #3E3B35;
  --ink-1: #EFECE4;
  --ink-2: #BAB5A9;
  --ink-3: #8E897E;
  --ink-4: #615D54;
  --accent: #D97757;
  --accent-hover: #E3896B;
  --accent-fg: #1C1A17;
  --accent-text: #E3896B;
  --accent-soft: #35231D;
  --accent-border: #613D30;
  --success-fg: #74C69D;
  --success-bg: #1E3229;
  --warn-fg: #E3B371;
  --warn-bg: #33281A;
  --tag-bg: #252320;
  --focus-ring: #BAB5A9;
  --shadow-composer: 0 10px 30px -6px rgba(0, 0, 0, 0.5), 0 2px 6px rgba(0, 0, 0, 0.32);
  --shadow-popover: 0 14px 36px -6px rgba(0, 0, 0, 0.62), 0 2px 8px rgba(0, 0, 0, 0.4);
  --backdrop: rgba(0, 0, 0, 0.58);
}

/* 暗色：跟随系统（用户未手动选择亮色时） */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    --bg-canvas: #181715;
    --bg-rail: #131210;
    --bg-hover: #22211E;
    --bg-active: #2B2925;
    --bg-elevated: #23221F;
    --bg-code: #12110F;
    --border-hairline: #2C2A26;
    --border-strong: #3E3B35;
    --ink-1: #EFECE4;
    --ink-2: #BAB5A9;
    --ink-3: #8E897E;
    --ink-4: #615D54;
    --accent: #D97757;
    --accent-hover: #E3896B;
    --accent-fg: #1C1A17;
    --accent-text: #E3896B;
    --accent-soft: #35231D;
    --accent-border: #613D30;
    --success-fg: #74C69D;
    --success-bg: #1E3229;
    --warn-fg: #E3B371;
    --warn-bg: #33281A;
    --tag-bg: #252320;
    --focus-ring: #BAB5A9;
    --shadow-composer: 0 10px 30px -6px rgba(0, 0, 0, 0.5), 0 2px 6px rgba(0, 0, 0, 0.32);
    --shadow-popover: 0 14px 36px -6px rgba(0, 0, 0, 0.62), 0 2px 8px rgba(0, 0, 0, 0.4);
    --backdrop: rgba(0, 0, 0, 0.58);
  }
}

@media (prefers-reduced-motion: reduce) {
  :root {
    --dur-fast: 0ms;
    --dur-base: 0ms;
  }
}
```

### 4.2 强调色（陶土色）使用预算（MUST）

陶土色占画面面积**不超过约 5%**，**只允许**出现在下面这些地方：

| 允许位置 | 用哪个变量 |
|---|---|
| 主按钮（每个区域最多一个）：「复制参数」「Generate TXT Files」、对话框确认按钮、编辑框提交按钮 | 底色 `--accent`，文字 `--accent-fg` |
| 2px 左侧竖条：当前激活的配置、TXT 页已勾选的配置、命中的树行 | `--accent` |
| 实时命中数胶囊（有命中时） | 底色 `--accent-soft`、边框 `--accent-border`、文字和圆点 `--accent-text` |
| 已加入规则的 Tag 前面的 5px 小圆点 | `--accent` |
| 配置改动标记 `*`、必填星号 `*`、顶栏「产出」按钮上的数字 | `--accent-text` |
| 修改历史里被删除的参数（删除线） | `--accent-text` |

**不得**使用陶土色的地方（这些都用中性墨色）：团队页签选中态、负责人头像选中态、开关按钮选中态、Tag 选中态的边框和底色、行内 CI / Reg / `--suite` 按钮、预设按钮、输入框焦点边框、复选框、单选框。

**文字规则**：陶土色作为**文字**时一律用 `--accent-text`，不用 `--accent`（`--accent` 在纸色底上对比度只有 4.47:1，不够）。

### 4.3 对比度说明

以下数值用 WCAG 公式实测：

| 组合 | 对比度 | 结论 |
|---|---|---|
| 亮色 `--ink-1` / 画布 | 16.35 | 通过 |
| 亮色 `--ink-2` / 画布 | 8.43 | 通过 |
| 亮色 `--ink-3` `#69635A` / 画布、侧栏、悬停底、激活底 | 5.60 / 5.26 / 4.90 / 4.51 | 通过（原型的 `#7C766B` 只有 4.24，已调深） |
| 亮色 `--ink-4` / 画布 | 2.45 | **只能**用于占位符、禁用态、数值为 0 的计数、装饰性分隔 |
| 亮色白字 / `--accent` 按钮 | 4.75 | 通过 |
| 亮色 `--accent-text` / `--accent-soft` | 5.27 | 通过（原型用 `--accent` 只有 4.03） |
| 暗色 `--ink-3` `#8E897E` / 画布、悬停底 | 5.14 / 4.62 | 通过 |
| 暗色深字 `#1C1A17` / `--accent` 按钮 | 5.56 | 通过（原型白字只有 3.12，已改） |
| 暗色 `--accent-text` / 画布 | 6.87 | 通过 |

---

## 5. 字体、尺寸、间距、圆角、动效、层级

### 5.1 字体用法

| 内容 | 字体 | 字号 / 字重 |
|---|---|---|
| 正文、按钮、标签文字 | `--font-sans` | 13px / 400；按钮 12px / 500 |
| Tag、RF 参数、文件名、YAML、计数数字 | `--font-mono` | 12px |
| 品牌标题「Tag Selector」、空状态说明、TXT 页区块标题以外的大标题 | `--font-serif` | 15–16px / 600 |
| 所有数字（计数、命中数、行号） | 加 `font-variant-numeric: tabular-nums` | — |

- 最小字号 12px（`--fs-xs`）。唯一例外：18px 负责人头像里的两个字母用 10px。
- 文件名（`.robot`）用等宽 12px、`--ink-2`。
- 用例名用 12.5px、`--ink-2`。

### 5.2 间距

按 4px 基准：`4 / 6 / 8 / 10 / 12 / 14 / 16 / 20 / 24`。不要出现 `5px`、`7px`、`9px` 这类零散值（细边框和 1–2px 微调除外）。

### 5.3 圆角

| 元素 | 圆角 |
|---|---|
| 小工具按钮、徽章、分页按钮 | `--r-xs` 4px |
| Tag、按钮、输入框、配置条目、树行 | `--r-sm` 6px |
| 代码块、弹层、环境文件分组 | `--r-md` 10px |
| 对话框 | `--r-dialog` 12px |
| 底部规则编辑框（视觉中心） | `--r-lg` 16px |
| 命中数胶囊、头像 | `--r-pill` |

### 5.4 动效

- 统一用 `var(--dur-fast)`（120ms）或 `var(--dur-base)`（150ms）加 `var(--ease)`，**不用弹跳、不用缩放动画**。
- 行内操作按钮出现：`opacity 0→1` + `translateX(3px→0)`，130ms。
- 命中数变化：数字从旧值滚动到新值，140ms，三次缓出。
- 命中树行被定位时：背景闪一下 `--accent-soft`，900ms 后移除。
- 尊重 `prefers-reduced-motion`（tokens 里已把时长置 0；数字滚动在此时直接跳到目标值）。

### 5.5 层级（z-index）

只用 tokens 里的 `--z-*` 变量：编辑框 15 → 左栏 25 → 右栏抽屉 30 → 自动补全 40 → 弹层 80 → 对话框 / 命令面板 90 → Toast 100。

---

## 6. 统一外壳（Shell）

### 6.1 结构

```text
┌───────────────┬──────────────────────────────────────────────┬──────────────────┐
│ 左栏 248px     │ 顶栏 44px                                     │ 右栏 332px        │
│ ┌───────────┐ │──────────────────────────────────────────────│ ┌──────────────┐ │
│ │品牌 + 折叠 │ │ 快捷键提示条（可关闭，记住）                    │ │标题 + 切换    │ │
│ ├───────────┤ │──────────────────────────────────────────────│ ├──────────────┤ │
│ │页面切换    │ │                                              │ │代码块 / 预览  │ │
│ │选择器|TXT|树│ │  主工作区（树 / TXT 表单）                     │ │统计 + 按钮    │ │
│ ├───────────┤ │                                              │ ├──────────────┤ │
│ │操作 + 搜索 │ │                                              │ │命中明细 /     │ │
│ ├───────────┤ │                                              │ │保存方式+生成  │ │
│ │配置列表    │ │  ╭────────────────────────────────────────╮  │ │              │ │
│ │（可滚动）  │ │  │ 底部规则编辑框（Composer，悬浮，16px 圆角） │  │ │              │ │
│ ├───────────┤ │  ╰────────────────────────────────────────╯  │ │              │ │
│ │状态栏      │ │                                              │ └──────────────┘ │
└───────────────┴──────────────────────────────────────────────┴──────────────────┘
```

- 根容器 `<div id="app" class="shell">`：`display:flex; height:100vh; overflow:hidden`。`html, body { height:100%; overflow:hidden; margin:0 }`。
- 根容器上的状态类：`.left-collapsed`、`.right-collapsed`。

### 6.2 区域尺寸

| 区域 | 尺寸 | 背景 |
|---|---|---|
| 左栏 | 248px，折叠后 46px | `--bg-rail`，右边 1px `--border-hairline` |
| 顶栏 | 最小高度 44px，内边距 6px 14px，可换行 | `--bg-canvas`，下边 1px 分隔线 |
| 快捷键提示条 | 内边距 4px 14px | `--bg-rail` |
| 主工作区 | 自适应 | `--bg-canvas` |
| 底部编辑框外层 | 内边距 0 16px 14px | 透明 |
| 右栏 | 332px | `--bg-canvas`，左边 1px 分隔线 |

**区块之间只用 1px 细线分隔，不加外框和卡片阴影。** 阴影只给编辑框、弹层、对话框、抽屉态右栏。

### 6.3 左栏

自上而下：

1. **头部**（高 44px）：品牌名「Tag Selector」（衬线 15px / 600）+ 折叠按钮（28×28 图标按钮）。
2. **页面切换**：三段式分段控件「选择器 | txt 生成 | 只读树」（v1.1 起为小写 `txt`，见 18.3），每段是 `<a>` 链接（见 6.7），当前页高亮（白底 + 细阴影）。
3. **操作区**：因页面而异（见第 8、9、10 节）。
4. **配置列表**：可滚动。
5. **状态栏**：左边是快照摘要（如 `19 Suites · 8,963 用例`，悬停显示完整统计和快照时间），右边是服务器连接状态（圆点 + 「已连接服务器」/「本地缓存」）。

**折叠态（46px）**：只显示折叠按钮和三个页面图标（选择器 / TXT / 树，内联 SVG，带 `title`）；其余全部隐藏。

### 6.4 顶栏

左侧放筛选（因页面而异），右侧放全局按钮，顺序固定：

`[标签面板 Ctrl+K]  [显示临时/弱化标签]  [展开一级]  [主题切换]  [产出 N]`

- TXT 页不显示「显示临时/弱化标签」「展开一级」；「产出」改名为「预览/生成」，数字改为已选目标文件数。v1.1：txt 页顶栏左侧**不显示**页面标题 `TXT Generator`（18.3）。
- 只读树页不显示「标签面板」「产出」。

### 6.5 右栏

- 头部 44px：标题 + 格式切换（或状态文字）+ 收起按钮。
- 上半部：代码块 + 统计行 + 按钮行。
- 下半部：可滚动（选择器页是命中明细；TXT 页是保存方式和生成按钮）。

### 6.6 响应式（MUST）

| 视口宽度 | 行为 |
|---|---|
| ≥ 1280px | 三栏全部展开 |
| 1080–1279px | 右栏**默认收起**；展开时变成从右侧滑出的**抽屉**（`position:absolute; top:0; right:0; bottom:0; box-shadow: var(--shadow-popover); z-index: var(--z-drawer)`） |
| < 1080px | 左栏**默认折叠**为 46px；右栏同上为抽屉 |

- 默认状态只在页面加载时根据宽度设置一次；之后以用户手动切换为准，不随窗口缩放反复改变。
- TXT 页进入时右栏**始终展开**（预览和生成按钮在右栏，不能藏起来）。

### 6.7 页面切换与查询参数（MUST）

- 三个页签是真实链接：`<a class="shell-tab" href="txt-generator.html">`。
- 页面加载后，用 `UI.nav.href()` 把当前 `location.search` 追加到所有页签链接上（保留 `?api=...`，`config.js` 依赖它切换后端地址）。
- 当前页的页签加 `.active` 和 `aria-current="page"`。
- `suite-tag-tree.html` 被单独下载时，另外两个链接可能打不开，这是可接受的。

### 6.8 主题切换（MUST）

- 存储键 `localStorage['ts.theme']`：`'light'` / `'dark'` / 不存在（= 跟随系统）。
- 每个页面 `<head>` 最前面放内联脚本，在样式加载前设置属性，避免闪白：

```html
<script>
  try {
    var t = localStorage.getItem('ts.theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) {}
</script>
```

- 主题按钮点击：在「当前实际主题」的基础上切换到另一个，写入 `ts.theme`，设置 `<html data-theme>`。
- 三个页面共用同一个键，切换一次三个页面都生效。

### 6.9 快捷键提示条

- 位于顶栏下方，内容见 [附录 A](#a-文案表)。
- 右侧 × 关闭后写 `localStorage['ts.hideShortcutHint'] = '1'`，以后不再显示。
- TXT 页和只读树页的提示条文案不同（见附录 A）。

---

## 7. 组件规范

### 7.1 按钮

| 类名 | 用途 | 尺寸 | 样式 |
|---|---|---|---|
| `.btn-primary` | 每个区域唯一的主操作 | 高 30px，内边距 0 12px，12px / 500 | 底 `--accent`，字 `--accent-fg`；悬停 `--accent-hover`；禁用 `opacity:.42; cursor:not-allowed` |
| `.btn-secondary` | 次要操作 | 高 30px，内边距 0 9px | 透明底，1px `--border-strong` 边框，字 `--ink-1`；悬停 `--bg-hover` |
| `.btn-ghost` | 顶栏和工具类开关 | 高 26px，内边距 0 8px | 1px `--border-hairline` 边框；悬停 `--bg-hover` + `--border-strong`；**选中态**：边框 `--ink-2`、底 `--bg-hover`、字 `--ink-1` / 500 |
| `.btn-icon` | 纯图标 | 28×28 | 透明；悬停 `--bg-hover`，字从 `--ink-3` 变 `--ink-1` |
| `.btn-micro` | 列表内的小操作（更新 / 还原 / 导出） | 内边距 1px 6px，12px / 500，圆角 4px | 底 `--bg-canvas`，1px `--border-hairline`；`.btn-micro.primary` 用强调色底 |
| `.btn-tool` | 配置条目悬停出现的工具（★ 改名 记录 ×） | 内边距 1px 4px，12px | 透明，字 `--ink-3`；悬停底 `--bg-active` |

所有按钮必须 `type="button"`，并有 `:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 1px; }`。

### 7.2 输入类

| 元素 | 规格 |
|---|---|
| 顶栏 / 侧栏搜索框 | 高 26–28px，1px `--border-hairline`，透明底；聚焦时底 `--bg-elevated`、边框 `--border-strong`；树搜索框聚焦时宽度 176px → 220px（150ms）；右侧有 `/` 键提示，有内容时换成 × 清空按钮 |
| 表单输入框（TXT 参数、对话框） | 高 30px，内边距 0 9px，1px `--border-strong`，底 `--bg-elevated`；聚焦边框 `--ink-2`（**不是**强调色） |
| 下拉框 | 同表单输入框；顶栏的「负责人」下拉用安静样式（26px，透明底，最大宽 152px） |
| 复选框 / 单选框 | 原生控件，`accent-color: var(--ink-1)` |
| 占位文字 | `--ink-4` |

### 7.3 分段切换（`.seg-switch`）

外框 2px 内边距、`--bg-hover` 底、6px 圆角；每段高 22px、12px / 500、字 `--ink-3`；选中段白底（`--bg-elevated`）+ `0 1px 2px rgba(0,0,0,.06)` + 字 `--ink-1`。用于：左栏页面切换、右栏「TXT args | RF CLI」。

### 7.4 Tag 显示规则（MUST）

分类由 `RFEngine.classifyTag(tag, taxonomy)` 决定。所有 Tag 都是等宽 12px、行高 18px、6px 圆角。

| 分类 | 选择器页树中 | 只读树页 | 样式 |
|---|---|---|---|
| `suite_all`（`*_all`） | 显示，可点 | 显示 | 半粗体 600，**无底色无边框**，字 `--ink-2`；悬停底 `--bg-active` |
| `feature` | 显示，可点 | 显示 | 底 `--tag-bg`，1px `--border-hairline`，字 `--ink-2`，内边距 0 6px |
| `vdp`（`VDP_CI`） | 显示，可点 | 显示 | 同 `feature` |
| `team`（`data1` / `data2`） | 显示，可点 | 显示 | 无底无边框，字 `--ink-3`，内边距 0 4px |
| `env`（`VDP_NA` 等） | 显示，可点 | 显示 | 透明底，**1px 虚线** `--border-strong`，字 `--ink-3` |
| `debug` | 显示 | 显示 | 删除线，1px 虚线 `--border-hairline`，字 `--ink-4`（装饰性，所在行另有删除线说明） |
| `muted`（弱化标签） | 仅在开关打开时显示 | 仅在开关打开时显示 | 斜体，1px **点线** `--border-strong`，字 `--ink-3` |
| `level`（`ci_night` / `regression`） | **不显示**（由行内 CI / Reg 按钮代替） | **显示** | 透明底，1px 实线 `--border-strong`，字 `--ink-2` |
| `owner`（`owner:*`） | **不显示为 Tag**，改为行尾头像（见 7.5） | **显示** | 透明底，1px `--border-hairline`，字 `--ink-3` |

**选中状态**（仅选择器页）：

- 已在 `--include` 中（按 `normalizeRF` 比较）：字 `--ink-1` / 600，底 `--bg-elevated`，1px 实线 `--ink-2`，**前面加 5px `--accent` 圆点**（`::before`）。
- 已在 `--exclude` 中：删除线，字 `--ink-3`，1px 实线 `--ink-3`，底 `--bg-hover`。

**跨套件标记**：`feature` 类 Tag 若出现在 >1 个一级 Suite，在 Tag 末尾追加 `×N`（12px，`--ink-3`）。

**悬停提示**（`title`）：`{tag} · {runnable} 可执行用例 ({total} 总计) · 跨 {N} 个一级 Suite` + 换行 + `点击按编辑框当前模式加入（包含 / 排除），Shift+点击反向`（v1.1，见 18.4）。

### 7.5 树行（`.tree-row`）

```text
[▸] 节点名  Tag Tag Tag ×3                     [头像] [CI][Reg][--suite]  14 · 686
└左侧：折叠箭头 + 名称 + Tag（可换行）┘        └右侧：头像 + 悬停按钮 + 常驻计数┘
```

**容器**：最小高 28px，内边距 2px 8px 2px 6px，6px 圆角，`display:flex; justify-content:space-between; gap:8px`。

**子级缩进**：`<ul class="tree-children">` 左外边距 13px、左内边距 7px、左边 1px `--border-hairline` 竖线。

**左侧**：

- 有子节点：18×18 折叠按钮（`aria-expanded`），内含 `UI.chevronSvg()`。
- 无子节点（用例）：18px 宽的 `·`，`--ink-4`。
- 名称：Suite 600；次级 Suite 500；文件等宽 12px `--ink-2`；用例 12.5px `--ink-2`；超长省略（最大宽 420px）。名称的 `title`：
  - 目录 / 文件：`{rfFullPath}\n可执行 {runnable}/{total} 用例 · 生效 Tag: {effectiveTags}`
  - 用例：`Line {line} · 生效 Tag: {effectiveTags}`
- Tag：按 7.4。

**右侧**（从左到右）：

1. **负责人头像**（选择器页）：节点自身 `owner:*` Tag 每个一个；18px 圆形，底 `--tag-bg`，1px `--border-strong`，10px / 600 两个字母；缩写规则：按空格 / 下划线 / 短横分词取前两段首字母，否则取前两个大写字母，否则取前两个字符，统一大写（如 `ZhaoGaoLei` → `ZG`，`Yichao Lou` → `YL`）。`title` = `负责人: {全名}（点击按该负责人筛选）`。点击切换负责人筛选；选中态边框和字变 `--ink-1`、底 `--bg-elevated`。
2. **行内操作按钮**（选择器页）：高 20px，内边距 0 6px，等宽 12px，1px `--border-strong`，底 `--bg-elevated`，字 `--ink-2`。
   - 目录和文件：`CI`、`Reg`；文件额外有 `--suite`。
   - 用例：`--test`。
   - **默认隐藏**（`opacity:0; pointer-events:none; translateX(3px)`）；行悬停、行内元素获得焦点、键盘聚焦该行（`.is-kb-focus`）时显示。
   - 若该行有按钮处于选中态，按钮组常驻显示（`.has-active`）。
   - 选中态：底和边框 `--ink-1`，字 `--bg-canvas`（**中性反白，不用陶土色**）。
   - 数量为 0 时禁用（`opacity:.32`），`title` 说明「无 ci_night 可执行用例」。
3. **常驻计数**：最小宽 66px 右对齐，等宽 12px，`tabular-nums`。
   - 目录 / 文件：`{ciCount} · {regCount}`（可执行数，已扣 debug）；非零数字 `--ink-3`，零 `--ink-4`。`title`：`CI Night: N · Regression: M 可执行用例（另含 K 条 debug 已扣除）`。
   - 用例：`L{line}`。

**行状态**：

| 状态 | 表现 |
|---|---|
| 悬停 / 键盘聚焦 | 底 `--bg-hover` |
| 命中（选择器页） | `box-shadow: inset 2px 0 0 var(--accent)`（**不整行染色**）。规则：命中的文件行；以及**未展开的**、子树内有命中的目录行 |
| 被定位 | 底 `--accent-soft`，900ms 后恢复 |
| debug | 用例 `isDebug`，或目录 / 文件自身带 `debug` Tag：名称删除线 + `--ink-4` |

### 7.6 配置条目（`.cfg-item`）

内边距 6px 8px 6px 10px，6px 圆角，条目间 2px。

```text
┃ nightly-l2acl-bfd [v1] *          ★ 改名 记录 ×
┃ ACL 与 BFD 每日夜间 CI 主干门禁          ← 仅当有描述（TXT 页显示；选择器页可选）
┃ 2 args · 49 用例                  11-26
┃ ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄
┃ 已修改                  [更新][另存为][还原]   ← 仅激活且有改动时
```

- 名称 12.5px / 500，超长省略；`v1` 徽章（10px 等宽，1px 边框，`--ink-3`）；改动标记 `*`（`--accent-text`，700）。
- 第二行元信息 12px `--ink-3`（左：参数数和用例数；右：`MM-DD`）。
- 悬停工具（`.btn-tool`）只在悬停或激活时显示。
- 激活：底 `--bg-hover` + `inset 2px 0 0 var(--accent)`。
- 改动条：上边 1px 虚线 `--border-strong`，左侧「已修改」，右侧按钮。

### 7.7 规则编辑框（Composer）

这是页面的视觉中心。两个页面共用 `UI.Composer` 类。

**结构**

```html
<section id="composerDock" class="composer-dock">
  <div id="composerHint" class="composer-hint" hidden></div>
  <div id="composerBox" class="composer-box">
    <div id="autocompleteMenu" class="autocomplete-menu" hidden role="listbox"></div>
    <div id="composerTokens" class="composer-tokens">
      <!-- .rule-token 依次插在输入框之前 -->
      <input id="composerInput" class="composer-input" type="text" autocomplete="off" spellcheck="false">
    </div>
    <div class="composer-footer">
      <div id="composerPresets" class="composer-presets"></div>
      <div class="composer-status">
        <button id="btnClearComposer" class="preset-pill" type="button" hidden>清空</button>
        <button id="liveHitPill" class="live-hit-pill" type="button">…</button>
        <button id="btnComposerSubmit" class="composer-submit" type="button" disabled>⏎图标</button>
      </div>
    </div>
  </div>
</section>
```

**样式**

- `.composer-box`：底 `--bg-elevated`，1px `--border-strong`，**16px 圆角**，`--shadow-composer`，内边距 10px 12px 8px；`:focus-within` 时边框 `--ink-2`（**不用陶土色**）。
- `.composer-tokens`：flex 换行，间距 6px，最大高 108px，超出滚动。
- `.rule-token`：高 24px，内边距 0 4px 0 8px，6px 圆角，1px `--border-strong`，底 `--bg-canvas`，等宽 12px。结构：`[前缀] 值 [命中数] [×]`。
  - 前缀（`--ink-3`）：`--include` / `--exclude` / `--suite` / `--test`；自定义参数无前缀；TXT 页临时参数前缀为 `临时`（v1.1；v1.0 为 `extra`）。**排除规则的前缀必须写 `--exclude`，不得写成 `NOT`**（会和 RF 的 `NOT` 运算符混淆）。
  - 命中数（仅 `--include`）：等宽 12px，白底细边框，`--ink-3`。
  - 零命中的 include：边框虚线，字 `--warn-fg`。
  - exclude：边框虚线，字 `--ink-2`。
  - × 按钮 18×18，`title="移除"`。
- `.composer-input`：flex 1，最小宽 220px，高 26px，无边框透明，等宽 12.5px；占位文字用无衬线字体。
- `.composer-footer`：上边 1px 分隔线，上内边距 6px。
- `.preset-pill`：高 22px，等宽 12px，`--ink-3`，透明；悬停 `--bg-hover`；选中态（预设已在规则中）边框 `--border-strong`、底 `--bg-hover`、字 `--ink-1` / 600。
- `.composer-submit`：28×28，8px 圆角，强调色底；输入为空时禁用（底 `--bg-hover`、字 `--ink-4`）。
- `.composer-hint`：编辑框上方一行 12px `--ink-3`；警告类用 `--warn-fg`。**不使用彩色横幅。**

**`UI.Composer` 构造参数（MUST 支持）**

```js
new UI.Composer({
  inputEl, tokensEl, menuEl, submitBtn, clearBtn,
  getModel: () => model | null,      // 为 null 时不做自动补全，其余照常
  showMuted: () => boolean,
  mode: 'selector' | 'txt',          // 决定哪些输入触发补全（见 8.4 / 9.6）
  onCommit: (text, { verbatim }) => void,
  onBackspaceEmpty: () => void,      // 输入为空时按退格：删除最后一个 token
  onClear: () => void
});
composer.renderTokens([{ prefix, text, hit, variant: 'zero'|'exc'|'', onRemove }]);
composer.setPlaceholder(text);
composer.focus();
```

> **v1.1**：编辑框新增「包含 / 排除」模式切换（`#composerModeSwitch`、`#composerModePrefix`）、批量粘贴（`onCommitBatch`）、提示闪烁（`flashAttention()`），以及常用参数组按钮区（`#snippetBar`）。见 18.4–18.7。

### 7.8 自动补全

- 菜单在编辑框**上方**弹出（`bottom: calc(100% + 6px)`，左右各 12px），白底，1px `--border-strong`，10px 圆角，`--shadow-popover`，最大高 240px，最多 8 行。
- 每行：左边是补全后的完整文本（等宽 500 `--ink-1`），右边是 `{分类} · {可执行用例数} 用例`（等宽 12px `--ink-3`）。第一行默认高亮。
- **何时触发**：
  - 输入为空：不显示。
  - 以 `--include ` / `-i ` / `--exclude ` / `-e ` 开头：对后面的表达式补全，补全结果保留前缀。
  - 以其他 `-` 开头（`--suite`、`--test`、`--variable` 等）：不显示。
  - 其余（裸表达式）：对整个输入补全。
- **补全哪一段**：只补全表达式中**最后一个运算符之后**的片段。运算符是大写 `AND`、`OR`、`NOT` 和 `&`（RF 规定运算符必须大写）。用正则 `/^(.*?(?:AND|OR|NOT|&))([A-Za-z0-9_:\-]*)$/` 拆分：第 1 组是保留的前缀，第 2 组是查询片段。例：输入 `ci_nightANDEV` → 前缀 `ci_nightAND`，查询 `EV` → 候选 `ci_nightANDEVPN`。
- **候选和排序**：调用 `RFEngine.searchTags(model, 查询片段, { includeMuted: showMuted(), limit: 8 })`。
- **按键**：

| 按键 | 行为 |
|---|---|
| `↓` / `↑` | 在候选间移动（循环），高亮行滚入可见区 |
| `Tab` | 把高亮候选**填入输入框**，不提交，继续补全 |
| `Enter` | 菜单打开时：若 `normalizeRF(输入) === normalizeRF(候选)` 则**提交输入原文**，否则提交高亮候选；菜单关闭时提交输入原文。（v1.1：不以 `-` 开头的文本在排除模式下提交时加 `--exclude ` 前缀，见 18.4.2） |
| `Shift+Enter` | **始终提交输入原文**（用户故意输入候选里没有的表达式时用） |
| `Esc` | 关闭菜单 |
| 鼠标按下候选 | 提交该候选（用 `mousedown` + `preventDefault`，避免输入框先失焦） |
| 退格（输入为空时） | 调用 `onBackspaceEmpty` |

### 7.9 实时命中数胶囊与提示行

- 胶囊：高 26px，内边距 0 10px，圆角 999，12px / 500。结构：7px 圆点 + `{N} 用例`（N 等宽 `tabular-nums`）。
  - 无命中：边框 `--border-hairline`，底 `--bg-canvas`，字 `--ink-2`，圆点 `--ink-4`。
  - 有命中：边框 `--accent-border`，底 `--accent-soft`，字和圆点 `--accent-text`。
  - 数字变化时滚动（5.4）。`title`：`点击查看右侧命中明细（已扣除流水线默认跳过的 debug 用例）`。
  - 点击：展开右栏，聚焦命中明细的筛选框。
- 提示行：见 [8.6](#86-提示行文案与优先级)。

### 7.10 上下文弹层（`UI.popover`）

- `position:fixed`，宽 316px（不超过视口宽减 24px），白底，1px `--border-strong`，10px 圆角，`--shadow-popover`，内边距 8px，`z-index: var(--z-popover)`。
- 结构：标题（12.5px / 600）→ 说明（12px `--ink-3`）→ 选项列表。每个选项一行：左边等宽代码（`--ink-1` / 500），右边说明（等宽 12px `--ink-3`），悬停 `--bg-hover`。
- 定位：默认在锚点下方 6px 左对齐；右侧放不下时向左贴边（留 12px）；下方放不下时翻到上方。
- 点击外部、按 `Esc`、选中任一选项后关闭。

### 7.11 Tag 命令面板（`UI.CommandPalette`，`Ctrl+K` / `Cmd+K`）

- 遮罩 `--backdrop` 全屏，面板距顶 56px 水平居中，宽 520px，白底，12px 圆角。
- 顶部输入行：`#` 前缀 + 输入框（13.5px 等宽，占位「搜索全部 456 个 Tag（同名优先，如 EVPN、BGP、lsp11…）」）+ 关闭按钮。
- 列表最多 40 条，用 `RFEngine.searchTags(model, q, { includeMuted, limit: 40 })`。每行：Tag 名（等宽）+ `{分类} · {N} 用例 · {M} Suite`。
- 底部说明条（`--bg-rail`）：`Enter 加入 --include · Shift+Enter 加入 --exclude · Alt+C 组合 ci_nightAND · Alt+R 组合 regressionAND`。（v1.1：`Enter` / `Shift+Enter` 随编辑框模式互换，说明条文字同步变化，见 18.4.3；构造参数新增 `getRuleMode`，见 18.4.4）
- 按键：`↑` / `↓` 移动，`Enter` / `Shift+Enter` / `Alt+C` / `Alt+R` 执行并关闭，`Esc` 关闭；点击遮罩关闭。
- 构造参数：`new UI.CommandPalette({ getModel, showMuted, onPick: (tagDisplay, mode) => {} })`，`mode` 为 `'include' | 'exclude' | 'ci' | 'reg'`。
- 两个页面的 `onPick` 不同：选择器页加入规则（`ci` → `ci_nightAND{tag}`，`reg` → `regressionAND{tag}`）；TXT 页加入附加参数（`--include ...` / `--exclude ...`）。

### 7.12 对话框（`UI.dialog`）

- 遮罩同上；面板宽 520px（可传 `width`），最大高 `calc(100vh - 96px)`，12px 圆角，纵向布局。
- 头部：标题 600 + 关闭按钮，下边分隔线。
- 主体：内边距 14px 16px，纵向间距 10px，可滚动。
- 底部：`--bg-rail` 底，按钮右对齐（次要在左，主按钮在右）。
- `Esc`、点击遮罩、点关闭按钮均可关闭；打开时把焦点给第一个输入框（没有则给主按钮）。
- **所有原来用 `prompt()` / `confirm()` 的地方都必须改用对话框**（改名、删除、覆盖导入确认）。

### 7.13 Toast

固定在右下角（距边 18px），纵向堆叠间距 6px，`pointer-events:none`。每条内边距 7px 12px，6px 圆角，底 `--ink-1`，字 `--bg-canvas`，12px，`--shadow-popover`；2.4 秒后消失。`type` 不改变颜色（保持安静），只用于以后扩展。

### 7.14 代码块（`.code-block`）

最小高 84px，最大高 172px（TXT 页 220px），超出滚动；内边距 10px 12px；10px 圆角；底 `--bg-code`，1px `--border-hairline`；等宽 12px，行高 1.55，`white-space:pre-wrap; word-break:break-all`。空状态用衬线 13px `--ink-3` 的说明文字（不是灰色代码注释）。

### 7.15 命中明细（选择器页右栏下半部）

- 头部：「命中明细」（12px / 600 `--ink-2`）+ 右侧条数（等宽 `--ink-3`）。
- 筛选框：按用例名、文件名、一级 Suite 名过滤。
- 分组：一级 Suite → 文件 → 用例。
  - Suite 头：`▸ / ▾ {Suite 名}` + 条数，可折叠。默认折叠；**当只有 ≤2 个 Suite 或正在筛选时默认展开**。
  - 文件：等宽 12px `--ink-3`，`{文件名} ({条数})`，点击 → 在树中定位该文件。
  - 用例：12px `--ink-2`，右侧 `L{line}`，点击 → 在树中定位该用例。
  - 每个文件最多列 25 条，其余显示「… 其余 N 条用例」。全部最多渲染 600 条，超出时底部提示「仅展示前 600 条（共 N 条），请用筛选框缩小范围」。
- **在树中定位**：展开所有祖先节点 → 重新渲染树 → 滚动到该行居中 → 闪烁 900ms → 设为键盘焦点行。

### 7.16 空状态、加载、错误

| 场景 | 表现 |
|---|---|
| 快照加载中 | 树区域显示衬线 13px「正在加载测试套件快照…」 |
| 快照加载失败 | 树区域显示「加载快照失败：{错误}」+ Toast（error） |
| 树筛选无结果 | 衬线 13px `--ink-3`「未找到符合当前筛选条件的 Suite 或 Tag。」，内边距 32px 16px |
| 无配置 | 左栏「还没有保存的配置」 |
| 配置搜索无结果 | 「没有匹配的配置」 |
| 服务器不可用 | 状态栏显示「本地缓存」（圆点 `--warn-fg`）；保存配置成功的 Toast 追加「（仅本地缓存）」 |

---

## 8. 页面一：tag-selector.html

### 8.1 区域与必须存在的元素 ID

| 区域 | 元素 ID（MUST） |
|---|---|
| 根 | `app` |
| 左栏 | `leftRail`、`btnToggleLeft`、`btnNewBlank`、`btnOpenManage`、`cfgSearch`、`btnClearCfgSearch`、`cfgList`、`snapshotStamp`、`apiStatus` |
| 顶栏 | `teamTabs`（内含 4 个 `data-team="all|data1|data2|unassigned"` 按钮）、`ownerSelect`、`treeSearch`、`btnClearTreeSearch`、`btnOpenPalette`、`btnToggleMuted`、`btnExpandTop`、`btnTheme`、`btnToggleRight`、`rightBadge` |
| 提示条 | `shortcutStrip`、`btnDismissStrip` |
| 树 | `treeScroll` |
| 编辑框 | 见 7.7 的全部 ID；v1.1 新增 `composerModeSwitch`、`composerModePrefix`、`snippetBar`、`btnSnippetMore`（18.4.1、18.7.4）；v1.2 新增 `btnEditPresets`（19.4.1） |
| 右栏 | `rightPanel`、`btnCloseRight`、`fmtSwitch`（内含 `data-fmt="txt|cli"`）、`outputCode`、`outputStats`、`btnCopyOutput`、`btnSaveConfig`、`btnSendToTxt`、`matchedCount`、`matchedFilter`、`matchedList` |
| 浮层 | `popover`、`paletteBackdrop`、`paletteInput`、`paletteList`、`dialogBackdrop`、`toastWrap` |
| 导入文件输入 | `importAllInput`、`importSingleInput`、`importReplaceInput`（`type="file" accept=".json" hidden`） |

### 8.2 初始状态与会话恢复

1. 用 `api.loadSuiteTags()` 加载快照 → `RFEngine.buildModel(data, APP_CONFIG.tagTaxonomy)`。
2. 用 `api.loadConfigs()` 和 `api.loadPinnedConfigs()` 加载配置和置顶；每个配置都过一遍 `RFEngine.normalizeConfig()`（兼容 v1）。
3. **恢复会话草稿**：读 `sessionStorage['ts.selector.draft']`（结构见 11.2）。存在则恢复 `rules` 和 `activeConfigId`（若该配置已不存在，则只恢复规则、不设激活）。不存在则规则为空、无激活配置。
4. 树默认**全部折叠**（不要照搬原型里默认展开 ACL / MPLS 的做法）。
5. 团队筛选 All，负责人筛选为空，弱化标签隐藏。
6. **每次规则或激活配置变化后**，立即写回 `ts.selector.draft`。这样从 TXT 页返回时规则不会丢。

### 8.3 树的交互算法

#### 8.3.1 筛选

节点通过筛选需同时满足：

- 团队：All 全部通过；`data1` / `data2`：用例看 `case.teams` 是否包含，目录 / 文件看 `node.teams` 集合；Other：用例 `teams` 为空，目录 / 文件看 `hasUnassignedTeam`。
- 负责人：用例看 `case.owners`，目录 / 文件看 `node.owners`。
- 搜索：名称或自身 Tag 包含关键词（不区分大小写），或任一后代满足。**搜索时自动展开所有非文件节点。**

团队页签上显示用例数：`All 8963`、`data1 N`、`data2 N`、`Other N`（数字等宽 `--ink-4`）。负责人下拉：「全部负责人」+ `{名字} ({用例数})`，按名字排序。

#### 8.3.2 懒渲染（MUST）

只渲染已展开节点的子节点。折叠的节点不创建子 DOM。展开 / 折叠时重新渲染整棵树，并恢复滚动位置（与现有 `script.js` 做法一致）。

#### 8.3.3 点击 CI / Reg（`level` 为 `ci_night` 或 `regression`）

设 `ownF = node.ownFeatureTags`（节点自身的 `feature` + `suite_all` 类 Tag）：

| 情况 | 行为 |
|---|---|
| `ownF` 恰好 1 个 | 直接**切换** `--include {level}AND{ownF[0]}` |
| `ownF` 多于 1 个（如 `061_BGP`） | 弹层，标题「{节点名} 并存多个特征 Tag」，说明「兼容新旧自动化标签，请选择要组合的特征 Tag：」，每个 Tag 一项：代码 `{level}AND{tag}`，说明 `{N} 用例 · {M} Suite`；选中后切换该规则 |
| `ownF` 为 0，且节点是文件 | 弹层，标题「{文件名} 无自有特征 Tag」，第一项 `--suite {短路径}`（说明「仅此文件 ({N} 用例)」），后面是最近祖先的特征 Tag 组合 `{level}AND{tag}`（说明「上级 Tag ({N} 用例)」） |
| `ownF` 为 0，节点是目录，子树里有特征 Tag（如 `054_lsp11_on_3NEs`） | 弹层，标题「{节点名} 的特征 Tag 在下层」，列出子树里去重后的前 10 个特征 Tag 组合，最后一项「展开下级目录查看」 |
| `ownF` 为 0，子树也没有 | 直接加入 `--suite {短路径}`，Toast 说明 |

- 弹层里的命中数：`evaluateRules(model, { includes: [expr], excludes: 当前 excludes })` 的 `matchedCount`。
- 按钮选中态：`ownF` 中任一 `{level}AND{tag}` 已在 includes 中。

#### 8.3.4 点击 Tag

> **v1.1**：下面描述的是「包含模式」下的行为。排除模式下，普通点击直接切换 `--exclude {tag}`（不弹层），Shift+点击按下面的普通点击处理。完整规则见 18.4.2。

- **Shift+点击**：切换 `--exclude {tag}`。
- 普通点击：
  - 若是 `feature` 类、出现在 >1 个一级 Suite（如 `lag`），且能找到限定范围的 Tag，则弹层。限定范围 Tag 的取法（与现有 `_findNearestScopeTag` 一致）：**从被点击 Tag 所在节点自身开始**向上查找，取第一个拥有特征 Tag 的节点的全部特征 Tag；再追加所在一级 Suite 的特征 Tag；去掉被点击的 Tag 本身并去重，最多取 4 个。弹层内容：弹层，标题「跨套件标签 "{tag}"」，说明「该 Tag 出现在 {N} 个一级 Suite，请选择范围：」；第一项全局 `{tag}`（「全局跨 N Suite (M 用例)」），其余 `{scope}AND{tag}`（「限定于 {scope} (M 用例)」）。
  - 否则直接切换 `--include {tag}`。

> ~~原版的「Include / Exclude 点击模式」切换按钮取消~~ —— **v1.1 已恢复**：模式切换放在编辑框左下角（`+ 包含 | − 排除`，v1.2 改为 `include | exclude`，`Alt+X`），Shift+点击为「反向」。见 18.4、19.3。

#### 8.3.5 `--suite` / `--test` 表达式格式（MUST 与现有代码一致）

- `--suite`：取 `suiteSegments` 去掉根目录名，去掉 `.robot` 后缀，取**最后两段**用 `.` 连接，如 `023_l2_user_acl.23095_l2_acl_over_lag_vlantagged`；只有一段时就用这一段。
- `--test`：`{文件名去掉 .robot}.{用例名}`。
- 两者都是**切换**行为。

#### 8.3.6 负责人头像

点击：若当前负责人筛选就是该人则清空，否则设为该人；同步下拉框。

### 8.4 编辑框输入解析（选择器页）

`onCommit(text)` 收到的文本按下面规则进入规则桶（重复的忽略）：

1. 匹配 `/^(--include|-i|--exclude|-e|--suite|-s|--test|-t)\s+(.+)$/i`：进入对应桶，值去掉首尾成对引号。
2. 否则以 `-` 开头（如 `--variable ENV:at`、`--loglevel DEBUG`）：原样进入 `customArgs`。
3. 否则：**原样**进入 `includes`。**不做任何简化**（`ci_nightANDci_night` 原样保留）。

> v1.1：排除模式下，`Composer` 会先给裸文本加上 `--exclude ` 前缀再调用 `onCommit`，因此按第 1 条进入 `excludes`。批量粘贴走 `onCommitBatch`，逐条套用本节规则（18.5.2）。

`onBackspaceEmpty`：按 `customArgs → tests → suites → excludes → includes` 的顺序，删除第一个非空桶的最后一项。

token 渲染顺序：includes → excludes → suites → tests → customArgs。

### 8.5 快捷预设（内置默认为这 4 个；v1.2 起团队可编辑，见 19.4）

| 显示 | 规则 |
|---|---|
| `+ VDP_CI` | `--include VDP_CI` |
| `+ ci_night&data1` | `--include ci_nightANDdata1` |
| `+ ci_night&data2` | `--include ci_nightANDdata2` |
| `+ regression&data1` | `--include regressionANDdata1` |

点击切换。内置默认中不包含任何环境约束 Tag 或 `debug`（v1.2 起团队编辑时允许加入，只提醒，见 19.4.2）。快捷预设**不受**包含 / 排除模式影响（v1.1）。v1.1 在预设后面追加常用参数组按钮区（18.7.4）。v1.2：预设来自团队默认设置，末尾有编辑按钮 `✎`（19.4）。

### 8.6 提示行文案与优先级

用 `evaluateRules` 结果的 `warnings[].type`，加上一条前端自己判断的「仅排除」，按下列优先级**只显示第一条**：

| 优先级 | 条件 | 文案 | 颜色 |
|---|---|---|---|
| 1 | `zero_total_hit` | 当前规则命中 0 条可执行用例，请核对 Tag 组合或 --suite 范围。 | `--warn-fg` |
| 2 | `zero_include_hit` | 以下 --include 规则命中 0 条可执行用例：{表达式列表} | `--warn-fg` |
| 3 | 只有 exclude、没有 include / suite / test | 当前只设置了 --exclude，直接运行将执行其余全部 {N} 条用例（{M} 个文件）。 | `--ink-3` |
| 4 | `suite_include_intersection` | 同时使用了 --suite 和 --include，Robot Framework 会对两者取交集。 | `--ink-3` |

没有任何一条时隐藏提示行。**不得显示关于 debug 的提示。**

### 8.7 右栏：产出

- 标题「产出」+ 分段切换「TXT args | RF CLI」。
- 代码块：
  - 无规则：空状态说明「在左侧树中点击 [CI] / [Reg] / Tag，或在底部编辑框输入规则以生成参数。」
  - TXT args：`RFEngine.argsToTxtBlock(RFEngine.rulesToArgs(rules))`（每行 `- --include xxx`）。
  - RF CLI：`RFEngine.argsToRobotCli(args)`（`robot ... test_suite/`，含空格或特殊字符的值自动加引号）。
- 统计行：`{N} 用例 · {M} 文件 · {K} Suite`（数字加粗等宽）；有 debug 被扣除时右侧显示「(已扣 {X} debug)」。
- 按钮行：`[复制参数]`（主按钮，flex 1）`[保存配置 / 更新配置]` `[→ TXT]`。
  - 无规则时「复制参数」「保存配置」禁用。
  - 有激活配置且有改动：第二个按钮显示「更新配置」并打开更新对话框；否则显示「保存配置」并打开新建对话框。
- 下半部：命中明细（7.15）。
- 顶栏「产出」按钮上的数字 = 当前命中用例数（`--accent-text`）。

### 8.8 配置管理（功能不得少于现有 script.js）

#### 8.8.1 左栏操作区

- 第一行：`[＋ 新建空白]`（清空规则、取消激活、聚焦编辑框）`[管理]`（打开管理对话框）。
- 第二行：搜索框（匹配名称、描述、任一参数），有内容时显示 ×。

#### 8.8.2 列表

- 分两组：「置顶」「最近」，组内按 `updatedAt` 降序。
- 条目按 7.6。元信息里的用例数：有 `cfg.hitSummary.cases` 就用它；没有则用 `evaluateRules` 现算并**按参数串缓存**（见 8.11）。
- 点击条目：加载（规则深拷贝，设为激活，记录原始参数用于改动检测），Toast「已加载配置 "{名称}"」。
- 悬停工具：`★/☆` 置顶切换（`api.savePinnedConfigs`）、`改名`、`记录`（有修改历史时显示）、`×` 删除。
- 改动检测：`RFEngine.diffArgs(原始参数, 当前参数).hasChanges`。
- 改动条按钮：
  - `更新`：打开更新对话框。
  - `另存为`：打开新建对话框（保存成新配置后，新配置成为激活配置）。
  - `还原`：规则恢复为原始规则，Toast「已还原到原配置状态」。

> 原版「Exit（退出编辑但保留规则）」由「另存为」和「新建空白」替代。

#### 8.8.3 新建配置对话框

- 字段：配置名称（默认值用现有 `_generateSmartConfigName()` 规则：`cfg-YYYY-MM-DD[-团队][-唯一一级 Suite 名]`，重名自动加 `-1`、`-2`；旁边有「重新生成」小按钮）、描述（可选）、参数预览（代码块）。
- 校验：名称非空且不重名，否则 Toast 并保持对话框打开。
- 保存的字段（MUST 与现有一致）：`id`（`{时间戳}_{5位随机}`）、`schemaVersion: 2`、`name`、`description`、`rules`、`args`、`hitSummary { cases, files, suites }`、`createdAt`、`updatedAt`、`modificationHistory: []`。
- 调用 `api.saveConfigs(全部配置)`；Toast 根据返回的 `source` 显示是否「（仅本地缓存）」。

#### 8.8.4 更新配置对话框

- 显示差异：`+ 新增参数`（`--success-fg`）、`- 删除参数`（`--accent-text` 删除线）；无改动时显示「没有检测到改动」。
- 字段：修改人（默认读 `localStorage['lastModifierName']`，保存时写回）、修改原因。
- 写入的修改历史（MUST 与现有一致）：`id`、`timestamp`、`modifier`、`reason`、`addedArgs`、`removedArgs`、`beforeCount`、`afterCount`、`matchedCases`；最多保留 50 条（新的在前）。
- 同时更新：`schemaVersion: 2`、`rules`、`args`、`hitSummary`、`updatedAt`、`lastModifier`、`lastModificationReason`。

#### 8.8.5 改名、删除、修改记录

- 改名：对话框，单输入框（预填当前名并全选），重名校验，更新 `updatedAt`。
- 删除：确认对话框「确定要删除配置 "{名称}" 吗？此操作无法撤销。」，同时从置顶中移除；若删的是激活配置则取消激活。
- 修改记录：对话框时间线，每条：修改人 + 相对时间（悬停显示完整时间）+ 原因 + 差异。**必须兼容 v1 的历史格式**（`changes.addedItems` / `removedItems` 转成 `--include {testType}AND{featureName}`），与现有 `_openHistoryModal` 一致。

#### 8.8.6 管理对话框（导入 / 导出）

- 顶部：搜索框 + `[导出全部]` `[导入合并]` `[导入为新配置]`。
- 列表每行：名称（带 v1 徽章）+ 描述 + `{N} args · 更新于 {时间}`；按钮 `[加载]` `[导出]` `[覆盖导入]` `[删除]`。
- 行为与文件名**必须与现有 `script.js` 一致**：
  - 导出全部：`rf-tag-configs-YYYY-MM-DD.json`，内容 `{ version: '2.0', exportDate, configs }`。
  - 导出单个：`config-{安全名}-YYYY-MM-DD.json`，内容 `{ version: '2.0', type: 'single_config', exportDate, config }`。
  - 导入合并：同名跳过，Toast「成功导入 N 个新配置」或「没有新增配置（同名已跳过）」。
  - 导入为新配置：重名自动改为 `{名称} (n)`。
  - 覆盖导入：先确认对话框，再选文件，保留原 `id` 和 `createdAt`；若覆盖的是激活配置则取消激活。
  - 所有导入都经 `normalizeConfig()`。

### 8.9 带入 TXT 生成器（`→ TXT`）

1. 计算当前参数 `args = rulesToArgs(rules)`。
2. 写 `sessionStorage['ts.handoff.toTxt']`（结构见 11.2）：
   - 有激活配置且无改动：`sourceConfigId` = 该配置 id，`isDirty: false`。
   - 否则：`sourceConfigId` 为激活配置 id 或 `null`，`isDirty: true`，`args` 为当前参数。
   - 规则为空且无激活配置：不写，直接跳转。
3. 写好会话草稿（8.2 第 6 条）。
4. `UI.nav.go('txt-generator.html')`。

### 8.10 键盘（选择器页）

| 按键 | 条件 | 行为 |
|---|---|---|
| `/` | 焦点不在输入框 | 聚焦树搜索框并全选 |
| `Ctrl+K` / `Cmd+K` | 任意 | 打开 Tag 命令面板 |
| `Ctrl+Enter` / `Cmd+Enter` | 任意 | 复制产出（无规则时不动作） |
| `Esc` | 任意 | 关闭弹层、自动补全、命令面板、对话框；在树搜索框中按则清空搜索 |
| `↓` / `↑` | 焦点不在输入框 | 在可见树行间移动键盘焦点（`.is-kb-focus`），滚入可见区 |
| `→` | 同上 | 展开焦点行 |
| `←` | 同上 | 折叠焦点行；已折叠则跳到父节点 |
| `C` / `R` | 同上，有焦点行（或悬停行），且不是用例 | 等同点击该行的 CI / Reg（数量为 0 时不动作） |

### 8.11 性能要求（MUST）

- 树：懒渲染（8.3.2）。
- 配置列表里的用例数：优先 `hitSummary.cases`；需要现算时，以 `args.join('\n')` 为键缓存结果，规则不变不重算。**不得**在每次渲染时对每个配置跑一遍 `evaluateRules`。
- 弹层里的组合命中数只在打开弹层时计算。
- 每次规则变化只调用一次 `evaluateRules(model, rules)`，结果供树、编辑框、右栏共用。
- 命中明细最多渲染 600 条（7.15）。

---

## 9. 页面二：txt-generator.html

### 9.1 功能对等清单（MUST 全部保留，用法和原版一致）

| # | 原版功能 | 新位置 |
|---|---|---|
| T1 | 配置多选（点击条目切换选中） | 左栏 |
| T2 | 配置搜索（名称、描述、参数） | 左栏 |
| T3 | 6 种排序：最近更新 / 最早更新 / 名称 A–Z / 名称 Z–A / 参数最多 / 参数最少 | 左栏 |
| T4 | 置顶优先、Pin / Unpin（`api.savePinnedConfigs`） | 左栏 |
| T5 | 分页（每页 10 条） | 左栏底部 |
| T6 | Refresh（重新从服务器加载配置和置顶） | 左栏 |
| T7 | 已选数量、配置总数、服务器连接状态 | 左栏 / 状态栏 |
| T8 | `ftp_path`（必填）、`patch_path`（可选）、`ftp_ring`（none 省略 / all）、`file_type`（tar 省略 / bin） | 中间第 1 区 |
| T9 | 合并参数列表（去重，按 include → exclude → suite → test → 其他排序）+ 参数数 | 中间第 2 区 |
| T10 | `--suite` 与 `--include` 同时出现时的交集提示 | 中间第 2 区 |
| T11 | Extra RF Argument：单条添加、回车提交、单条删除，支持任意 RF 参数 | 底部编辑框 + 中间第 2 区 |
| T12 | Environment Files：AT（Select Default 一键选 / 取消 104、105、106）、Data（Select All）、CES / PTP（Select All），可折叠 | 中间第 3 区 |
| T13 | 自定义文件名：自动补 `.txt`，校验字符和长度（≤50），不能和预置或已选重复 | 中间第 3 区 |
| T14 | 已选文件汇总：数量、单个删除、Clear All | 中间第 3 区 |
| T15 | YAML 预览（实时）+ 状态（「请填写 ftp_path」/「预览就绪」） | 右栏上半 |
| T16 | Copy（三级兜底，含手动复制对话框） | 右栏上半 |
| T17 | Save Destination：Save to Server / Download Local | 右栏下半 |
| T18 | Generate TXT Files：就绪校验、生成中状态、逐个文件生成 | 右栏下半 |
| T19 | 批量结果对话框：成功数 / 总数、改名显示「原名 → 新名」、文件大小 | 对话框 |
| T20 | 一个配置都不选也能生成（只含基础参数，不写 `args:`） | 全局 |
| T21 | v1 配置兼容（`normalizeConfig`）并显示 v1 徽章 | 左栏 |

### 9.2 区域与必须存在的元素 ID

| 区域 | 元素 ID（MUST） |
|---|---|
| 左栏 | `leftRail`、`btnToggleLeft`、`txtSelectedBadge`、`btnRefreshConfigs`、`cfgSearch`、`btnClearCfgSearch`、`cfgSort`、`cfgList`、`cfgPagination`、`snapshotStamp`、`apiStatus`、`totalConfigs` |
| 顶栏 | `txtMergeStatus`、`btnOpenPalette`、`btnTheme`、`btnToggleRight`、`rightBadge` |
| 中间第 1 区 | `ftpPath`、`patchPath`、`ftpRing`、`fileType` |
| 中间第 2 区 | `argsCountBadge`、`mergeWarning`、`mergedArgs`；v1.1 新增 `btnArgsAddHint`（18.6） |
| 中间第 3 区 | `environmentSelector`、`customFileName`、`btnAddCustomFile`、`selectedFilesCount`、`btnClearAllFiles`、`selectedFiles`；v1.2 新增 `envUpdatedNote`、`btnEditEnvFiles`（19.6.1） |
| 编辑框 | 见 7.7（`liveHitPill` 在本页隐藏）；v1.1 新增 `composerModeSwitch`、`composerModePrefix`、`snippetBar`、`btnSnippetMore`、`btnSaveSnippet`（18.4.1、18.7.4） |
| 右栏 | `rightPanel`、`btnCloseRight`、`previewStatus`、`yamlPreview`、`btnCopyYaml`、`btnGenerate`、`generateHint`，单选框 `name="saveLocation"` 值 `server` / `local` |
| 浮层 | `paletteBackdrop`、`paletteInput`、`paletteList`、`dialogBackdrop`、`toastWrap` |

### 9.3 左栏

- 操作区：第一行 `已选 N 项`（等宽 `--ink-2`）+ `[Refresh]`；第二行搜索框；第三行排序下拉。
- 列表（每页 10 条，置顶始终排前）：

```text
┃ ☑ [TOP] nightly-l2acl-bfd [v1]          ☆
┃ ACL 与 BFD 每日夜间 CI 主干门禁
┃ 2 args · 49 cases                 11-26
```

  - 复选框（`accent-color: --ink-1`）+ `TOP` 徽章 + 名称 + v1 徽章；悬停显示 ☆ / ★。
  - 描述一行（有才显示，超长省略）。
  - 元信息：`{N} args`，有 `hitSummary.cases` 时追加 ` · {M} cases`；右侧日期。
  - 点击条目任意位置切换选中；选中态：底 `--bg-hover` + 2px 陶土竖条。
- **带入的草稿**（来自选择器页 `→ TXT`，见 9.10）：列表最上方一项，虚线边框，名称「当前未保存的规则」+ `草稿` 徽章，说明「从标签选择器带入的临时规则」，元信息 `{N} args`，右侧 × 可丢弃（同时删除 `ts.handoff.toTxt`）。默认勾选，可以取消。**不参与搜索、排序和分页。**
- 分页：`‹ 1 2 3 ›`，只有一页时隐藏；搜索或排序变化时回到第 1 页。
- 状态栏：快照摘要（若加载了快照）+ 连接状态；`totalConfigs` 显示配置总数（筛选时显示 `筛选数/总数`）。

### 9.4 中间第 1 区：Parameters

- 区块标题「1. Parameters（基础部署参数）」，右侧说明「默认值 none / tar 生成时自动省略」。
- 两列网格：`ftp_path *`（占两列，等宽，占位 `\\netstore-ch\...`）、`patch_path (optional)`（占两列）、`ftp_ring` 下拉（`none (omit)` / `all`）、`file_type` 下拉（`tar (omit)` / `bin`）。
- 任一字段 `input` / `change` 都实时刷新预览和生成校验。

### 9.5 中间第 2 区：合并参数

- 标题「2. args（合并后的 Robot Framework 参数）」，右侧 `{N} args`。
- 交集提示（T10）：一行 `--warn-fg` 文字「注意：合并后的参数同时包含 --suite 与 --include，Robot Framework 会对两者取交集。」（不用彩色横幅）。
- 列表框（`--bg-code` 底，10px 圆角，最大高 152px）：每行一条参数（等宽 12px）。来自附加参数的行白底细边框，右侧有 × 可删除。
- 空时说明「未勾选配置，也没有附加参数（可以只生成基础部署参数，或在左侧勾选配置）。」
- **v1.1**：本区增加「＋ 添加临时参数」行、新的空状态文案、每行来源标签，结构有调整；args 区**不可直接编辑**。见 18.6。
- **合并算法（MUST 与原版 `_collectMergedArgs` 一致，只是多了草稿）**：

```text
ordered = { include: [], exclude: [], suite: [], test: [], other: [] }; seen = Set()
ingest(line): 去首尾空格；空或已见过则跳过；用 RFEngine.parseCustomArgLine 判断 flag，按 flag 放入对应数组（存原文）
依次 ingest：
  1. 草稿（仅当草稿存在且被勾选）的 args
  2. 按 this.savedConfigs 原始顺序，所有被勾选配置的 cfg.args
  3. 附加参数 extraArgs
结果 = include ++ exclude ++ suite ++ test ++ other
hasSuiteAndInclude = suite 非空 且 include 非空
```

**不得**在没有勾选任何配置时偷偷使用其他来源的规则。

### 9.6 附加参数（底部编辑框）

- 占位文字：「Extra RF Argument（可选，如 --exclude VDP_NA 或 --variable ENV:at；支持 Tag 补全，回车添加）」。
- ~~预设区不放预设，只显示一行说明「附加参数只作用于本次 TXT 生成」。~~ v1.1：预设区放常用参数组按钮和「＋ 存为常用」（18.7.4），占位文字见附录 A；「附加参数」改称「临时参数」，token 前缀改为 `临时`（18.6）。
- 命中数胶囊**隐藏**。
- 自动补全触发规则同 7.8（需要快照；快照加载失败时不补全，其余照常）。
- 提交解析：
  1. 以 `-` 开头：若能被 `parseCustomArgLine` 识别为 include / exclude / suite / test，规范成 `--{flag} {值}`；否则原样。
  2. 否则：变成 `--include {原文}`（原样，不简化）。
  3. 重复的忽略。
- token 前缀 `临时`（v1.1；v1.0 为 `extra`）；退格删除最后一条；「清空」清空全部临时参数。
- 命令面板 `onPick`：`include` → `--include {tag}`，`exclude` → `--exclude {tag}`，`ci` → `--include ci_nightAND{tag}`，`reg` → `--include regressionAND{tag}`。

### 9.7 中间第 3 区：Environment Files

- 标题「3. Environment Files（目标环境文件）」。
- 三个可折叠分组（`--bg-rail` 底、1px 细线、10px 圆角）。分组头：`▸ / ▾ 名称` + 右侧批量按钮。**AT 默认展开，Data、CES | PTP 默认折叠。**点批量按钮时自动展开该组。
- 文件清单（v1.2 起为**内置默认值**，写在 `config.js` 的 `defaultEnvGroups`，团队可编辑，页面按设置动态渲染，见 19.6；内置默认值 MUST 与下表一字不差、顺序一致）：

| 分组 | 批量按钮 | 文件 |
|---|---|---|
| AT Environment | `Select Default` | `104.txt`、`105.txt`、`106.txt`、`104_25_4bmr.txt`*、`1022l_105.txt`*、`106_sec.txt`*、`1022m_106.txt`* |
| Data Environment | `Select All` | `2100.txt`、`2300.txt`、`2400.txt`、`2507.txt`、`2714.txt`、`2120.txt`、`vdp88.txt` |
| CES \| PTP Environment | `Select All` | `CES.txt`、`PTP1588.txt`、`CES(10).txt`、`PTP1588(10).txt`、`PTP1588_2104.txt` |

  \* 标星的是变体文件，文件块用**虚线**边框。

- 文件块（`.file-chip`）：高 26px，内边距 0 9px，1px `--border-strong`，白底，等宽 12px；内含复选框（`data-file="{文件名}"`）。
- **批量按钮逻辑（MUST 与原版一致）**：
  - AT `Select Default`：若 104 / 105 / 106 已全部勾选 → 本组全部取消；否则 → 本组全部取消后只勾选 104 / 105 / 106。
  - 其他组 `Select All`：若本组已全部勾选 → 全部取消；否则 → 全部勾选。
- **已选文件同步**：`selectedFiles = 去重(当前勾选的预置文件 ++ 已有的自定义文件)`。
- 自定义文件行：输入框（`maxlength=50`，占位「自定义文件名（如 108，会自动补 .txt）」）+ `[Add File]`。
  - 校验（MUST 与原版一致）：补 `.txt` 后长度 ≤ 50；匹配 `/^[A-Za-z0-9][A-Za-z0-9._()\- ]*\.txt$/i`；不是预置文件名；不在已选中。不合格时按钮禁用；回车等同点击；成功后清空输入并 Toast「已添加自定义文件：{名称}」。
- 已选文件汇总（`--bg-rail` 底框）：`Selected Files: {N}` + `[Clear All]`（N 为 0 时隐藏）；下面是文件 token（同 `.rule-token`），× 删除（同时取消对应复选框）。空时「还没有选择文件」。

### 9.8 YAML 内容格式（MUST 与原版逐字一致）

```text
ftp_path: {ftp_path}
patch_path: {patch_path}        ← 仅当 patch_path 非空
ftp_ring: all                   ← 仅当选择 all
file_type: bin                  ← 仅当选择 bin
args:                           ← 仅当合并参数非空
- {参数1}
- {参数2}
```

- 每行以 `\n` 结尾（含最后一行）。
- `ftp_path` 为空时**不生成内容**（预览显示空状态，Copy 和 Generate 禁用）。
- 每个目标文件的内容**完全相同**。

### 9.9 右栏：预览与生成

- 头部：标题「YAML Format (.txt)」+ 状态文字（`请填写 ftp_path` / `预览就绪`）+ 收起按钮。
- 代码块（最大高 220px）：有内容显示 YAML；无内容显示「请先填写必填项 ftp_path，即可实时预览生成的 .txt 内容」。
- 统计行：`{N} 条合并参数 · 目标文件 {M} 个`。
- `[Copy YAML Preview]`（次要按钮，占满一行）：`UI.copyText()`，成功 Toast「YAML 预览已复制」。
- 下半部：
  - 「Save Destination」：两个卡片式单选（`--bg-rail` 底、1px 细线、6px 圆角）：
    - `Save to Server`，副标题 `...\Version to V&V\AT`（默认选中）
    - `Download Local`，副标题「浏览器下载目录」
  - 底部：`[Generate TXT Files]`（主按钮，高 36px，13px）+ 提示文字。
- **生成校验与提示文字**（MUST）：

| 条件 | 按钮 | 提示 |
|---|---|---|
| `ftp_path` 为空 | 禁用 | 请填写 ftp_path，并至少选择一个目标 .txt 文件。 |
| 未选任何文件 | 禁用 | 请至少勾选或添加一个环境 .txt 文件。 |
| 就绪且有参数 | 可用 | 就绪：将生成 {M} 个 .txt 文件（含 {N} 条合并 RF 参数）。 |
| 就绪无参数 | 可用 | 就绪：将生成 {M} 个 .txt 文件（只有基础参数，不含 args）。 |

- **生成流程**（MUST 与原版 `_generateFiles` 一致）：
  1. 按钮禁用，文字改为「Generating...」。
  2. 按 `selectedFiles` 顺序**逐个**处理：
     - 本地：Blob（`text/plain;charset=utf-8`）+ `<a download>` 下载，结果「已下载」。
     - 服务器：`await api.saveGeneratedFile(fileName, content)`；成功时用返回的 `fileName`、`renamed`、`fileSize`、`warning` / `message`；失败记录错误信息，**继续处理下一个**。
  3. 打开批量结果对话框；最后恢复按钮文字并重新校验。
  - **不得**在正式代码里伪造「保存成功」（原型里的离线模拟必须删除）。
- **批量结果对话框**：标题（全部成功「TXT 文件生成完成」/ 否则「生成完成，部分失败」）；顶部结果条（全部成功 `--success-bg` / `--success-fg`，否则 `--warn-bg` / `--warn-fg`）`成功{保存/下载} {ok} / {total} 个文件`；每个文件一行：名称（改名时 `原名 → 新名`）+ 说明（成功 `{信息} ({大小})`，失败 `{错误}`）；底部 `[确定]`。文件大小格式：`< 1024` 显示 `N B`，否则 `N.N KB`。

### 9.10 接收选择器页的带入

> **v1.1**：读取时机改为 18.8（区分「有改动」与「无改动、来源配置尚未从服务器返回」两种情况）。下面前三条以 18.8 为准，第四条保留。

页面加载时读 `sessionStorage['ts.handoff.toTxt']`：

- 不存在：什么都不做。
- `isDirty === false` 且 `sourceConfigId` 在配置列表中：自动勾选该配置；**不显示草稿项**。
- 否则（`isDirty === true`，或配置已不存在）：用其 `args` 创建草稿项（9.3），默认勾选；Toast「已带入标签选择器中的规则」。
- **读取后不删除该键**（刷新页面时草稿还在）；用户点草稿项的 × 时才删除。下一次 `→ TXT` 会覆盖。

### 9.11 键盘（TXT 页）

| 按键 | 行为 |
|---|---|
| `/`（焦点不在输入框） | 聚焦左栏配置搜索框 |
| `Ctrl+K` / `Cmd+K` | 打开 Tag 命令面板（加入附加参数） |
| `Ctrl+Enter` / `Cmd+Enter` | 复制 YAML（无内容时不动作） |
| `Esc` | 关闭自动补全、命令面板、对话框 |

### 9.12 快照加载与降级

- 本页加载 `data/suite-tags.js` 只为了编辑框自动补全和命令面板。
- 用 `api.loadSuiteTags()` + `buildModel()`；**失败时不影响任何生成功能**：编辑框照常可输入，只是没有补全；命令面板打开时显示「快照未加载，无法检索 Tag」。

---

## 10. 页面三：suite-tag-tree.html

### 10.1 定位

独立的只读 Tag 一览页：按四层结构查看每一层**自己写了哪些 Tag**。可单独下载、离线双击打开。

### 10.2 数据块约定（MUST 保持）

- 页面里必须**有且只有一个**数据块，起始标记逐字为：

```html
<script id="suite-tag-data" type="application/json">
```

  紧跟 JSON，后面紧跟 `</script>`。`scripts/build_suite_tag_tree.py` 会找到这个标记并替换到下一个 `</script>` 之间的内容。
- 数据块上方保留注释 `<!-- 下面的数据块由 scripts/build_suite_tag_tree.py 写入，不要手工编辑 -->`。
- 页面中其他任何地方（包括内联 JS 的字符串）**不得出现**这个起始标记字符串。
- 实施时**保留现有的数据块内容不动**，只替换其上下的 HTML / CSS / JS。

### 10.3 自包含样式

- `<style>` 中最前面放 tokens 区块，**内容必须与 `tokens.css` 逐字一致**（自检脚本会比对）：

```css
/* === TOKENS:BEGIN — copied verbatim from tokens.css, keep identical === */
...tokens.css 全文...
/* === TOKENS:END === */
```

- 后面放本页需要的外壳和组件样式（左栏、顶栏、提示条、树行、Tag），从 `styles.css` 复制所需部分。

### 10.4 布局与功能

| 区域 | 内容 |
|---|---|
| 左栏 | 品牌 + 折叠；页面切换（「只读树」高亮）；一段说明（12px `--ink-3`）：「每一行只显示该层自己写的 Tag：suite 和次级 suite 来自 `__init__.robot`，test 文件来自文件开头的设置，test case 来自它自己的 `[Tags]`。`robot:` 开头的内置 Tag 已排除。临时 / 弱化标签默认隐藏。」；状态栏：快照时间 + 统计。**不显示配置列表。** |
| 顶栏左 | 团队页签、负责人下拉、搜索框（规则同 8.3.1） |
| 顶栏右 | 「显示临时/弱化标签」「展开一级」主题切换 |
| 提示条 | 只读树页文案（附录 A） |
| 主区域 | 树（规则同 7.5，但：**显示全部自身 Tag，包括 `level` 和 `owner`**；Tag 不可点击（`<span>`，无悬停变化）；**无**行内操作按钮、**无**头像；保留右侧 `CI · Reg` 计数和用例 `L{line}`） |
| 编辑框、右栏 | **无** |

- 名称的 `title` 额外附上原页面的描述文字（如「3 个次级 suite · 12 个 test 文件」「5 个 test case」）。
- 键盘：`/`、`↑` `↓` `←` `→`、`Esc`（同选择器页，没有 `C` / `R` / `Ctrl+K`）。
- 主题、提示条关闭状态与另外两页共用存储键。

### 10.5 内联 JS 的计数算法

本页不能加载 `rf-engine.js`，需内联最小实现（加注释 `// 与 rf-engine.js buildModel 保持一致`、`// Tag 分类清单与 config.js tagTaxonomy 保持一致`）：

1. 解码：`pool = data.p.split('\n')`；目录 `[名字下标, tag下标数组|null, 子节点]`；文件 `[名字下标, tag下标数组|null, 用例列表, 1, default_tags下标数组?]`；用例 `[名字下标, tag下标数组|null, 行号]`；根 Force Tags `data.r`。
2. 生效 Tag：根 Force Tags → 逐层目录 Tag → 文件 Tag → 用例自身 Tag（**用例没有自身 Tag 时用文件的 Default Tags**）。合并时按 `normalizeRF`（小写、去空格和下划线）去重。
3. 用例是否 debug：生效 Tag 含 `debug`。可执行 = 非 debug。
4. 文件 / 目录的 `ciCount`、`regCount`：子树中可执行且生效 Tag 含 `cinight` / `regression`（归一后）的用例数。
5. 团队、负责人集合同 `rf-engine.js`（用于筛选）。

---

## 11. 跨页面约定

### 11.1 存储键总表

| 键 | 位置 | 值 | 读写方 |
|---|---|---|---|
| `ts.theme` | localStorage | `'light'` / `'dark'` / 无 | 三个页面 |
| `ts.hideShortcutHint` | localStorage | `'1'` / 无 | 三个页面 |
| `ts.selector.draft` | sessionStorage | 见 11.2 | 选择器页 |
| `ts.handoff.toTxt` | sessionStorage | 见 11.2 | 选择器页写、TXT 页读 |
| `testConfigs` | localStorage | 配置数组（服务器不可用时的兜底） | `api-client.js`（**已有，不改名**） |
| `pinnedConfigs` | localStorage | 置顶 id 数组 | `api-client.js`（**已有，不改名**） |
| `lastModifierName` | localStorage | 字符串 | 选择器页（**已有，不改名**） |
| `tagSelectorApiBaseUrl` | localStorage | 后端地址覆盖 | `config.js`（**已有，不改名**） |
| `ts.snippets.cache` | localStorage | `{ version: 1, savedAt, snippets }`，常用参数组的只读缓存（v1.1，18.7.3） | `api-client.js` 写；两页读 |
| `ts.settings.cache` | localStorage | `{ version: 1, savedAt, sections, history }`，团队默认设置的只读缓存（v1.2，19.2.3） | `api-client.js` 写；两页读 |

### 11.2 会话数据结构

```jsonc
// sessionStorage['ts.selector.draft']
{
  "version": 1,
  "rules": { "includes": [], "excludes": [], "suites": [], "tests": [], "customArgs": [] },
  "activeConfigId": "1732510000000_a1b2c" // 或 null
}

// sessionStorage['ts.handoff.toTxt']
{
  "version": 1,
  "createdAt": "2026-11-26T14:00:00.000Z",
  "sourceConfigId": "1732510000000_a1b2c", // 或 null
  "sourceConfigName": "nightly-l2acl-bfd",  // 或 null
  "isDirty": true,
  "args": ["--include ci_nightANDL2ACL", "--include ci_nightANDBFD_all"]
}
```

读取时必须校验 `version === 1` 且字段类型正确，不合法就当作不存在。

### 11.3 URL 参数

`?api=http://host:5000/jenkins/109/api` 由 `config.js` 读取。页面间跳转必须保留（6.7）。

---

## 12. 数据与后端接口（保持不变）

| 能力 | 调用 | 说明 |
|---|---|---|
| 加载快照 | `api.loadSuiteTags()` | HTTP 下先读 `data/suite-tags.json`，再试 `/suiteTags`，最后用 `window.SUITE_TAG_DATA` |
| 加载配置 | `api.loadConfigs()` | 返回 `{ configs, source: 'server'|'local' }` |
| 保存配置 | `api.saveConfigs(configs)` | 全量保存；失败时只存本地，`source: 'local'` |
| 加载 / 保存置顶 | `api.loadPinnedConfigs()` / `api.savePinnedConfigs(ids)` | |
| 保存 TXT 文件 | `api.saveGeneratedFile(fileName, content)` | 返回 `{ success, fileName, renamed, fileSize, warning, message }`，失败抛错 |
| 匹配模拟 | `RFEngine.evaluateRules(model, rules)` | 返回命中用例、文件、Suite、`includeStats`、`warnings`、`excludedByDebugCount` |
| 参数输出 | `RFEngine.rulesToArgs` / `argsToTxtBlock` / `argsToRobotCli` | |
| 配置兼容 | `RFEngine.normalizeConfig` / `diffArgs` | |
| Tag 分类 | `RFEngine.classifyTag` / `extractOwnerDisplay` / `canonicalOwnerKey` | |
| Tag 检索 | `RFEngine.searchTags`（**本次新增**） | 3.4；v1.1 排序调整见 18.2 |
| 粘贴拆分 | `RFEngine.parseArgList`（**v1.1 新增**） | 18.5.1 |
| 常用参数组 | `api.loadSnippets()` / `api.saveSnippet()` / `api.deleteSnippet()`（**v1.1 新增**，后端 `/loadSnippets`、`/saveSnippet`、`/deleteSnippet`） | 18.7 |
| 团队默认设置 | `api.loadSettings()` / `api.saveSettings()`（**v1.2 新增**，后端 `/loadSettings`、`/saveSettings`） | 19.2 |

---

## 13. 原型与正式实现的差异

原型为了演示走了捷径，**下列内容不得照抄**：

| # | 原型的做法 | 正式实现 |
|---|---|---|
| D1 | 一个页面里切换三种模式 | 三个独立 HTML 文件，页签是链接（6.7） |
| D2 | 快照 JSON 直接内联在页面里 | 选择器和 TXT 页用 `data/suite-tags.js` + `api.loadSuiteTags()`；只读树页保留内联数据块 |
| D3 | 复制了一份 RF 引擎代码 | 用 `rf-engine.js`；只读树页内联最小实现（10.5） |
| D4 | 预置 4 个演示配置和置顶，存在 `tagSelectorComposerDemo_v2` 等演示键 | 用 `api-client.js` 的真实接口和已有存储键（11.1）；**不得**预置演示配置 |
| D5 | 「保存到服务器」离线时模拟成功 | 真实调用 `api.saveGeneratedFile`，失败如实显示（9.9） |
| D6 | 打开时默认激活第一个配置、默认展开 ACL 和 MPLS | 默认无激活配置、树全部折叠，有会话草稿时恢复（8.2） |
| D7 | 配置列表每次渲染都对每个配置跑 `evaluateRules` | 用 `hitSummary` 或按参数缓存（8.11） |
| D8 | `--ink-3` 为 `#7C766B`；有命中时胶囊文字用 `--accent`；暗色主按钮白字 | 按 tokens：`#69635A`、`--accent-text`、暗色 `--accent-fg: #1C1A17`（4.3） |
| D9 | 用 `.workbench.dark` 类切换暗色，只在页面内生效 | `<html data-theme>` + `ts.theme` + 跟随系统（6.8） |
| D10 | 新建配置的默认名称是 `{规则片段}-MMDD` | 沿用现有 `_generateSmartConfigName()`（8.8.3） |
| D11 | 修改记录字段较少、修改人默认 `QA Engineer` | 按现有字段（8.8.4），修改人读 `lastModifierName` |
| D12 | 改动条只有「更新 / 还原」 | 「更新 / 另存为 / 还原」（8.8.2） |
| D13 | 「新建配置」名称为「新建空白」 | 保持「＋ 新建空白」，行为见 8.8.1 |
| D14 | TXT 页把附加参数放在 Composer token 里，同时在中间列表显示 | 保持这种做法（两处同步），这是有意设计 |
| D15 | 原型里所有样式写在一个 `<style>` 里 | 拆到 `tokens.css` / `styles.css` / `config-generator.css`（第 3 节） |
| D16 | 原型里部分弹窗正文用拼接字符串 | 一律 `textContent`（2.1 第 6 条） |

---

## 14. 实施步骤

按顺序执行。**每一步完成后先跑该步的检查，通过再进入下一步。**

### 第 0 步：准备

1. 通读本文和 [RF_TAG_RULES.md](RF_TAG_RULES.md)。
2. 双击打开 [docs/design/composer-workbench-demo.html](design/composer-workbench-demo.html)，把三种模式都点一遍。
3. 记录当前 `git status`（仓库里已有未提交的 v2 改动，属于正常状态，不要还原）。

### 第 1 步：基础层

1. 新建 `tokens.css`（4.1 全文）。
2. `rf-engine.js` 新增 `searchTags`（3.4），并加 Node 单测（见 15.1）。
3. 新建 `ui-common.js`（3.3、7.7、7.8、7.10–7.13）。
4. 重写 `styles.css`：外壳 + 共用组件 + 选择器页样式。全部颜色、字体、圆角、阴影、时长用 tokens 变量，**不得出现裸十六进制颜色**（`rgba(0,0,0,.06)` 这类分段控件细阴影除外）。

**完成标准**：`node --check` 通过；`searchTags` 单测通过（`EVPN` 首位是 `EVPN`）；`styles.css` 中搜不到 `#` 开头的颜色值（tokens 以外）。

### 第 2 步：选择器页

1. 重写 `tag-selector.html` 结构（8.1）。
2. 重写 `script.js` 渲染与交互（8.2–8.11），保留现有配置管理逻辑和字段。

**完成标准**：15.2 的 S1–S14 全部通过。

### 第 3 步：TXT 生成器

1. 重写 `txt-generator.html` 结构（9.2）。
2. 重写 `config-generator.js` 渲染层（9.3–9.12），生成、校验、保存逻辑保持原样。
3. 重写 `config-generator.css`。

**完成标准**：15.2 的 T1–T12 全部通过；9.1 的 21 项逐项打勾。

### 第 4 步：只读树页

1. 重写 `suite-tag-tree.html`（第 10 节），**保留数据块原样**。

**完成标准**：15.2 的 R1–R6 通过；tokens 区块比对通过。

### 第 5 步：部署与文档

1. `deploy/deploy-to-jenkins.sh` 的 `required_files` 加入 `tokens.css`、`ui-common.js`。
2. `deploy/jenkins-deploy.yml` 的必需文件列表和 `cp` 命令同样加入这两个文件。
3. 更新 `README.md` 的项目结构和页面说明；`docs/DEPLOYMENT.md` 的部署文件清单。
4. **不得**把 `docs/design/` 加入部署清单。

### 第 6 步：总验收

跑完 15.1 全部自动检查和 15.2 全部手动场景，按 15.3 写交付说明。

---

## 15. 验收清单

### 15.1 自动检查（必须全部通过）

新建 `scripts/check_frontend.js`（Node 运行，失败时非零退出），至少包含：

| # | 检查 |
|---|---|
| A1 | `config.js`、`rf-engine.js`、`api-client.js`、`ui-common.js`、`script.js`、`config-generator.js` 全部能被 `new vm.Script()` 解析 |
| A2 | `suite-tag-tree.html` 的内联主脚本能被解析；数据块起始标记**恰好出现 1 次**，其内容能 `JSON.parse` |
| A3 | `suite-tag-tree.html` 中 `TOKENS:BEGIN` 与 `TOKENS:END` 之间的内容（去掉首尾空白）与 `tokens.css`（去掉首尾空白）**完全相同** |
| A4 | `tag-selector.html` 存在 8.1 列出的全部 ID；`txt-generator.html` 存在 9.2 列出的全部 ID |
| A5 | `txt-generator.html` 的 `data-file` 列表与 9.7 的 19 个文件**顺序和名称完全一致**（v1.2 改为检查 `config.js` 的 `defaultEnvGroups`，见 19.7） |
| A6 | 三个页面都没有 `http://` / `https://` 的外部 `<script src>` / `<link href>`；`suite-tag-tree.html` 没有任何 `<script src>` 和 `<link>` |
| A7 | `searchTags` 单测：用真实 `data/suite-tags.json` 建模，查询 `EVPN`、`evpn`、`BGP`、`lag`、`L2ACL`、`MTU` 时第一条都是同名 Tag |
| A8 | 引擎回归：`buildModel` 统计为 19 Suite / 142 次级 Suite / 1,105 文件 / 8,963 用例 / 905 debug / 8,058 可执行 / 456 Tag |
| A9 | 引擎回归：`includes: ['ci_nightANDL2ACL', 'ci_nightANDBFD_all']` 命中 **49**；`['ci_nightANDci_night']` 命中 **867**；`['regressionANDlsp11']` 命中 **20** |
| A10 | `styles.css`、`config-generator.css` 里不出现 tokens 以外的十六进制颜色 |
| A11 | 三个页面的 JS 中没有把变量拼进 `innerHTML`（搜索 `innerHTML` 并人工确认只用于静态常量，或完全不用） |

另外：`python -m py_compile scripts/build_suite_tag_tree.py`（确认没有误改）。

### 15.2 手动场景（在浏览器里真实操作）

分别用 **`file://` 双击打开**和**本地 HTTP**（如 `python -m http.server`，在仓库目录下）各走一遍。数字以当前快照为准。v1.1 新增场景（S15–S19、T13–T19、B1–B10）见 18.11；E2E 脚本要求见 18.9。v1.2 新增场景（S20–S24、T20–T25、C1–C9）见 19.9。

**选择器页**

| # | 操作 | 期望 |
|---|---|---|
| S1 | 打开页面 | 树全部折叠；状态栏显示 `19 Suites · 8,963 用例`；无激活配置；提示条显示 |
| S2 | 悬停任一 Suite 行 | 出现 `[CI][Reg]`；不悬停时只有 `N · M` 计数 |
| S3 | 展开 `02_IP_MPLS_Service`，点 `061_BGP` 的 `[CI]`（该行计数应为 `40 · 62`） | 弹层列出 `ci_nightANDBGP`、`ci_nightANDL3VPN`、`ci_nightANDBGP_all`，各带命中数 |
| S3b | 展开 `35_TP_Tunnel`，点 `054_lsp11_on_3NEs` 的 `[Reg]`（计数 `8 · 27`） | 弹层标题说明特征 Tag 在下层，列出含 `regressionANDlsp11` 的子层组合，最后一项「展开下级目录查看」 |
| S4 | 展开 `09_ACL` → `023_l2_user_acl`，点 `23095_l2_acl_over_lag_vlantagged.robot` 上的 `lag` | 弹层三项：`lag`（全局跨 8 Suite）、`L2ACL_LAGANDlag`、`ACL_allANDlag`，各带命中数 |
| S5 | Shift+点任一 Tag | 编辑框出现 `--exclude {tag}` token（前缀是 `--exclude`，不是 `NOT`） |
| S6 | 编辑框输入 `EVPN` 回车 | 加入的是 `--include EVPN`，不是 `EVPN_all` |
| S7 | 输入 `ci_nightANDci_night` 回车 | 原样加入，无警告，命中 867 |
| S8 | 输入 `ci_nightANDEV`，按 Tab | 输入框变成 `ci_nightANDEVPN`，未提交 |
| S9 | 输入 `--variable ENV:at` 回车 | 作为自定义参数加入，出现在产出最后 |
| S10 | 加入 `ci_nightANDL2ACL` 和 `ci_nightANDBFD_all` | 胶囊显示 49 用例；产出 TXT args 两行；没有 `--exclude debug` |
| S11 | 切到 RF CLI，按 `Ctrl+Enter` | 复制 `robot --include ... test_suite/`，Toast 提示 |
| S12 | 保存配置 → 修改规则 → 左栏出现 `*` 和改动条 → 更新 | 修改记录里有本次差异、修改人、原因 |
| S13 | 管理 → 导出全部 → 导入合并同一文件 | Toast「没有新增配置（同名已跳过）」 |
| S14 | 切换暗色 → 打开 TXT 页 | TXT 页也是暗色，无闪白 |

**TXT 页**

| # | 操作 | 期望 |
|---|---|---|
| T1 | 在选择器页有未保存规则时点 `→ TXT` | 左栏顶部出现「当前未保存的规则」草稿项，已勾选；参数区显示这些参数 |
| T2 | 取消勾选草稿、不勾选任何配置 | 参数区为空；不会自动用其他规则 |
| T3 | 填 `ftp_path`，不选文件 | 预览出现；Generate 禁用，提示「请至少勾选或添加一个环境 .txt 文件」 |
| T4 | AT 点 `Select Default` | 勾选 104 / 105 / 106；再点一次全部取消 |
| T5 | Data 点 `Select All` 两次 | 全选 → 全不选 |
| T6 | 自定义输入 `108` 回车 | 加入 `108.txt`；再输入 `104` 时按钮禁用（预置重名） |
| T7 | `ftp_ring` 选 all、`file_type` 选 bin | 预览多出 `ftp_ring: all`、`file_type: bin`；改回默认后这两行消失 |
| T8 | 勾选两个配置，其中一个含 `--suite` | 出现交集提示；参数按 include → exclude → suite → test → 其他排序且去重 |
| T9 | 编辑框输入 `--exclude VDP_NA` 回车 | 参数区出现该行且可 × 删除；预览同步 |
| T10 | 选 Download Local，生成 | 每个文件各下载一份，内容与预览一致；结果对话框列出每个文件和大小 |
| T11 | 选 Save to Server，在后端不可用时生成 | 结果对话框如实显示失败原因，**不出现假的成功** |
| T12 | 刷新 TXT 页 | 草稿项仍在；点 × 后消失，再刷新也不再出现 |

**只读树页**

| # | 操作 | 期望 |
|---|---|---|
| R1 | 单独把 `suite-tag-tree.html` 复制到别的目录双击 | 正常显示，无报错 |
| R2 | 展开任一带 `ci_night` 的目录 | `ci_night` / `regression` / `owner:*` 以 Tag 形式显示 |
| R3 | 打开「显示临时/弱化标签」 | `sanity`、`my_test` 等出现（斜体点线框） |
| R4 | Tag 不可点击、无行内按钮、无编辑框和右栏 | 符合 |
| R5 | 用 `build_suite_tag_tree.py` 重新生成（如有 `output/test_suite_tags.json`） | 数据被替换，页面仍正常 |
| R6 | 方向键导航、`/` 搜索 | 正常 |

**通用**

| # | 检查 |
|---|---|
| G1 | 宽度 1200px：右栏默认收起，展开为抽屉；宽度 1000px：左栏折叠为 46px |
| G2 | 三个页面之间跳转时 `?api=` 参数保留 |
| G3 | 控制台无报错 |
| G4 | 关闭提示条后刷新，三个页面都不再显示 |

### 15.3 交付说明要求

完成后向用户汇报：

1. 改动文件列表（新增 / 重写 / 修改）。
2. 15.1 自动检查的运行结果。
3. 15.2 手动场景逐项结果（实际在浏览器里走过的标「已验证」，没走过的标「未验证」，**不得把未验证写成通过**）。
4. 与本文有出入的地方及原因（按 0.1 的「应当」条款）。

---

## 16. 常见走偏与禁止事项

1. **不要**给整行或整个 Tag 填陶土色；选中态用中性墨色。
2. **不要**在生成的参数里加 `--exclude debug`，也不要显示 debug 相关的警告横幅。
3. **不要**简化或"纠正"用户输入的表达式（`ci_nightANDci_night` 原样保留）。
4. **不要**把环境约束 Tag 加进**内置默认**快捷预设（v1.2 起团队通过编辑器自行加入是允许的，见 19.4.2）。
5. **不要**在选择器页把 `ci_night` / `regression` 画成 Tag；**也不要**在只读树页隐藏它们。
6. **不要**用 `prompt()` / `confirm()` / `alert()`。
7. **不要**引入任何外部资源或框架，也不要加 Tailwind。
8. **不要**改 `rf-engine.js` 已有函数、`api-client.js`、`config.js`、`server/`、`scripts/`、`data/` 的行为。（v1.1 / v1.2 例外仅限 2.3 表中列出的新增项；其他禁止事项见 18.12、19.10）
9. **不要**改已有的 localStorage 键名（`testConfigs`、`pinnedConfigs`、`lastModifierName`、`tagSelectorApiBaseUrl`）。
10. **不要**删掉现有功能（配置导入导出、修改历史、v1 兼容、6 种排序、分页、手动复制兜底等）。
11. **不要**在 TXT 页伪造保存成功；**不要**在没有勾选配置时偷偷用其他规则。
12. **不要**让 `suite-tag-tree.html` 依赖任何外部文件，也不要动它的数据块。
13. **不要**在 CSS 里写裸颜色值，一律用 tokens 变量。
14. **不要**用 `100vh` 以外的方式撑满页面高度；不要让页面出现整体滚动条（只允许各区域内部滚动）。
15. **不要**把 `docs/design/` 下的原型部署出去，也不要在正式代码中引用它。
16. 不确定时**先问**，不要自己发明交互。

---

## 17. 附录

### A. 文案表

| 位置 | 文案 |
|---|---|
| 品牌 | Tag Selector |
| 页签 | 选择器 · txt 生成 · 只读树（v1.1） |
| 顶栏按钮 | 标签面板 `Ctrl+K` · 显示临时/弱化标签 · 展开一级 / 收起全部 · 产出 / 预览/生成 |
| 团队页签 | All · data1 · data2 · Other |
| 负责人下拉首项 | 全部负责人 |
| 树搜索占位 | 搜索 Suite / 文件 / Tag… |
| 配置搜索占位 | 搜索配置名、描述或参数… |
| 选择器编辑框占位（包含模式） | 输入 Tag、RF 表达式（如 ci_nightANDBGP）或 --exclude / --suite 参数，回车添加；可多行粘贴… |
| 选择器编辑框占位（排除模式，v1.1） | 输入要排除的 Tag 或表达式，回车加入 --exclude（Alt+X 切回包含） |
| TXT 编辑框占位（包含模式，v1.1） | Extra RF Argument：临时参数，只作用于本次生成（如 --exclude VDP_NA 或 --variable ENV:at；支持 Tag 补全和多行粘贴，回车添加） |
| TXT 编辑框占位（排除模式，v1.1） | 输入要排除的 Tag，回车加入 --exclude（Alt+X 切回包含） |
| 选择器提示条（v1.1） | 悬停或用 `↑` `↓` 选中树行后出现 [CI] [Reg] · `/` 搜索 · `Ctrl+K` 检索全部 Tag · `C` / `R` 快速添加 · `Alt+X` 切换包含 / 排除 · `Shift`+点击 Tag 反向 · `Ctrl+Enter` 复制产出 |
| TXT 提示条（v1.1） | 在左侧勾选配置 · 填写 ftp_path · 选择环境文件后生成 · 底部输入框添加临时参数（`Alt+X` 切换包含 / 排除，可多行粘贴） · `Ctrl+K` 检索 Tag · `Ctrl+Enter` 复制 YAML |
| 模式切换（v1.2） | include · exclude（v1.1 为「+ 包含 · − 排除」，见 19.3） |
| 团队默认设置（v1.2） | ✎ 编辑 · 编辑快捷预设 · 编辑列表 · 编辑环境文件列表 · ＋ 添加预设 · ＋ 添加文件 · ＋ 添加分组 · 恢复内置默认 · 修改记录 · 重新载入最新 · 快捷预设已更新 · 环境文件列表已更新 · 更新于 {MM-DD} · {修改人} · 后端需更新 |
| 常用参数组（v1.1） | 常用： · 暂无 · 更多 ▾ · 管理… · ＋ 存为常用 · 存为常用参数组 · 覆盖 |
| args 区（v1.1） | ＋ 添加临时参数 · 来源：草稿 / {配置名} / 临时 |
| 只读树提示条 | `/` 搜索 · `↑` `↓` 移动 · `→` 展开 · `←` 收起 · 每行只显示该层自己写的 Tag |
| 连接状态 | 已连接服务器 · 本地缓存 |
| 命中胶囊 | {N} 用例 |
| 右栏按钮 | 复制参数 · 保存配置 / 更新配置 · → TXT |
| 改动条 | 已修改 · 更新 · 另存为 · 还原 |

TXT 页的表单字段名、环境分组名、`Select Default` / `Select All` / `Add File` / `Clear All` / `Save to Server` / `Download Local` / `Generate TXT Files` / `Copy YAML Preview` **保留英文**（与原版和下游习惯一致）。

### B. 快捷键汇总

| 按键 | 选择器 | TXT | 只读树 |
|---|---|---|---|
| `/` | 聚焦树搜索 | 聚焦配置搜索 | 聚焦树搜索 |
| `Ctrl/Cmd+K` | Tag 面板（加规则） | Tag 面板（加附加参数） | — |
| `Ctrl/Cmd+Enter` | 复制产出 | 复制 YAML | — |
| `↑` `↓` `←` `→` | 树导航 | — | 树导航 |
| `C` / `R` | 当前行加 CI / Reg | — | — |
| `Alt+X`（v1.1） | 切换包含 / 排除 | 切换包含 / 排除 | — |
| `Shift`+点击 Tag | 按相反模式加入（包含模式下即 `--exclude`） | — | — |
| 粘贴多行 / 逗号列表（v1.1） | 批量加入 | 批量加入 | — |
| `Tab`（补全打开时） | 填入候选 | 填入候选 | — |
| `Shift+Enter`（编辑框） | 提交原文 | 提交原文 | — |
| `Esc` | 关闭浮层 / 清空搜索 | 关闭浮层 | 清空搜索 |

### C. 术语

| 术语 | 含义 |
|---|---|
| Composer / 规则编辑框 | 主工作区底部的白色圆角输入框，放已选规则和输入新规则 |
| 产出 | 右栏生成的 RF 参数 |
| 激活配置 | 当前从左栏加载、正在编辑的已保存配置 |
| 草稿项 | TXT 页左栏顶部「当前未保存的规则」 |
| 特征 Tag | `feature` + `suite_all` 类 Tag（`ownFeatureTags`） |
| 可执行用例 | 生效 Tag 不含 `debug` 的用例 |
| 一级 Suite | `test_suite` 下第一层目录 |


---

## 18. v1.1 增量变更（2026-11-27 确认）

> 本节是 v1.0 实施完成后，用户逐条确认的增量需求。**本节与前文冲突时以本节为准**；前文相关位置已加「v1.1」指引。执行步骤见 [18.10](#1810-执行步骤接在第-14-节之后)，验收见 [18.11](#1811-v11-验收清单)。
>
> 执行者仍须遵守第 0 节：本节没写到的，**先问用户，不要自创**。

### 18.0 决策记录（用户已确认）

| # | 决定 |
|---|---|
| D-1 | 恢复「包含 / 排除」模式切换（放在编辑框左下角），并支持多行 / 逗号**批量粘贴**。**不做**「点 token 前缀互换 include / exclude」。 |
| D-2 | 页签 `TXT 生成` 改为 `txt 生成`；txt 页顶栏去掉 `TXT Generator` 标题。浏览器标签页 `<title>` **不改**。 |
| D-3 | txt 页保留底部编辑框作为**唯一**的参数输入入口，**不**把中间「2. args」区做成可编辑；只在 args 区加三处「指路」。 |
| D-4 | 新增「**常用参数组**」：保存在**后端**、全组共享；两页都能**使用**，只有 txt 页能**保存和删除**；任何人都可以删除（删除前弹窗确认并显示创建人）。 |
| D-5 | 直接修复：补全的前缀族排序（S8）、txt 页读取带入规则的时机、E2E 脚本中不真实的验证。 |
| D-6 | 后端测试：允许在 `server/venv`（已在 `.gitignore`）中联网安装 `server/requirements.txt` 的依赖，并在本机运行后端测试。 |

### 18.1 改动文件

| 文件 | 动作 |
|---|---|
| `rf-engine.js` | 调整 `searchTags` 排序（18.2）；新增 `parseArgList`（18.5.1） |
| `ui-common.js` | `Composer` 增加模式切换、批量粘贴、提示闪烁；`CommandPalette` 支持模式（18.4、18.5、18.6） |
| `styles.css` | 模式切换、排除态编辑框、常用参数组按钮、闪烁 |
| `config-generator.css` | args 区来源标签、「添加临时参数」行 |
| `tag-selector.html`、`script.js` | 模式切换、Tag 点击、批量粘贴、常用参数组（只用）、页签和提示条文案 |
| `txt-generator.html`、`config-generator.js` | 页签、顶栏、args 区指路与来源、模式与粘贴、常用参数组（用 / 存 / 删）、带入时机 |
| `suite-tag-tree.html` | 只改页签文字（数据块和 tokens 区块不动） |
| `api-client.js` | **只新增** 3 个公开方法 + 1 个私有方法；已有方法一行不改 |
| `server/api_server.py` | **只新增** 3 个接口；`/status`、`/backup` 增补 |
| `server/test_api_local.py` | 新增常用参数组用例 B1–B10 |
| `scripts/check_frontend.js` | 更新 A4；新增 A12–A15 |
| `README.md`、`docs/DEPLOYMENT.md` | 接口表、数据文件、备份清单、后端测试方法 |
| **不改** | `config.js`（v1.2 新增默认值，见 19.2.1）、`tokens.css`、`data/`、`scripts/*.py`、`server/DataAPIServlet.java`（旧实现，连置顶接口都没有，判定不再使用）、`deploy/`（没有新增前端文件） |

### 18.2 补全排序：前缀族（修复 S8；替换 3.4 的排序规则）

**问题**：输入 `ci_nightANDEV` 按 Tab，v1.0 补成 `ci_nightANDEVPN_all`（`EVPN_all` 408 条 > `EVPN` 393 条），而 S8 期望 `ci_nightANDEVPN`。

**新排序（依次比较）**：

1. 完全同名优先（不变）。
2. 前缀匹配优先（不变）。
3. **前缀族（新增，仅当两者都是前缀匹配时比较）**：
   - 在本次**全部**前缀匹配候选中，为每个候选求「族根」：候选集中 `display.toLowerCase()` 是它的前缀（包括它自己）且**最短**的那个候选；长度相同取 `display` 字母序小的。
   - 依次比较：族根的 `runnableCases` 降序 → 族根 `display` 字母序 → 族根本身排在族内第一 → 自身 `runnableCases` 降序 → 自身 `display` 字母序。
4. 非前缀匹配之间：`runnableCases` 降序 → `display` 字母序（不变）。
5. 族根必须在截取 `limit` **之前**、基于全部匹配结果计算。

> **禁止**写成两两比较的「A 是 B 的前缀则 A 在前，否则按用例数」：它和用例数排序会形成循环（如 `EVPN` < `EVPN_all` < `EVC` < `EVPN`），`Array.sort` 结果不确定。

**用真实快照算出的期望**（A12 断言）：

| 查询 | 期望 |
|---|---|
| `EV` | 前三位依次为 `EVPN`、`EVPN_all`、`EVPN_CFM` |
| `BG` | 前两位依次为 `BGP`、`BGP_all` |
| `la` | 第一位 `lag` |
| `BF` | 第一位 `BFD_all`（候选之间互不为前缀，顺序与 v1.0 相同） |

A7 的 6 个完全同名查询结果不变。命令面板与自动补全共用 `searchTags`，同时生效。

### 18.3 页签与顶栏

- 三个页面左栏页签文字 `TXT 生成` → **`txt 生成`**；折叠态 TXT 图标的 `title` 同步改为 `txt 生成`。
- `txt-generator.html` 顶栏删除 `<strong>TXT Generator</strong>`，顶栏左侧只保留 `#txtMergeStatus`。
- **不改**：`<title>TXT Generator</title>`；txt 页表单的英文字段名（附录 A 末段所列）。

### 18.4 包含 / 排除模式（两页共用；替换 8.3.4 末尾的「取消」说明）

#### 18.4.1 结构与外观

> **v1.2**：按钮文字改为 `include` / `exclude`（等宽字体），切换按钮后加竖分隔线 `.composer-sep`，见 19.3。下面代码块保留 v1.1 原文，以 19.3 为准。

`.composer-footer` 的**第一个**子元素：

```html
<div id="composerModeSwitch" class="seg-switch composer-mode" role="radiogroup" aria-label="规则模式">
  <button type="button" class="seg-btn active" role="radio" aria-checked="true"  data-rule-mode="include"
          title="包含模式：回车、点击 Tag 加入 --include（Alt+X 切换）">+ 包含</button>
  <button type="button" class="seg-btn"        role="radio" aria-checked="false" data-rule-mode="exclude"
          title="排除模式：回车、点击 Tag 加入 --exclude（Alt+X 切换）">− 排除</button>
</div>
```

`#composerTokens` 内、紧贴 `#composerInput` 的**前面**：

```html
<span id="composerModePrefix" class="composer-mode-prefix" hidden>--exclude</span>
```

- 分段控件沿用右栏格式切换的 `.seg-switch` / `.seg-btn` 样式；选中态中性（白底 + 细阴影），**不用陶土色**。
- 排除模式时：
  - `.composer-box` 加类 `is-exclude-mode`：边框改为 `dashed`（颜色规则不变，聚焦时仍是 `--ink-2`）。
  - `#composerModePrefix` 显示：等宽 12.5px，`--ink-3`，`align-self:center`。
  - 占位文字切换（附录 A）。
- 每次打开页面默认「包含」，**不持久化**（不写任何存储）。
- `Composer.renderTokens()` 插入 token 时插在 `#composerModePrefix` **之前**，保证前缀始终紧贴输入框。
- `#composerPresets` 允许换行；窄屏时不得把模式切换挤出可见区。

#### 18.4.2 模式影响的范围

| 操作 | 包含模式 | 排除模式 |
|---|---|---|
| 编辑框回车 / 点 ⏎ / `Shift+Enter` 提交**不以 `-` 开头**的文本 | 原有逻辑（选择器页 → includes；txt 页 → `--include {原文}`） | 提交 `--exclude {原文}` |
| 提交**以 `-` 开头**的文本（`--include X`、`--variable …` 等） | 原有逻辑 | 原有逻辑（显式写的参数优先，模式不干预） |
| 选择器页**点击**树上 Tag | 原有逻辑（含跨套件弹层） | 直接切换 `--exclude {tag}`，**不弹层** |
| 选择器页 **Shift+点击**树上 Tag | 切换 `--exclude {tag}` | 按包含模式的原有逻辑（含跨套件弹层） |
| `Ctrl+K` 面板 `Enter` / `Shift+Enter` | include / exclude | exclude / include |
| 批量粘贴中的裸 Tag（18.5） | `--include` | `--exclude` |
| 行内 `[CI]` `[Reg]`、键盘 `C` / `R`、快捷预设、面板 `Alt+C` / `Alt+R`、常用参数组 | **不受影响** | **不受影响** |

- 编辑框里的 `Shift+Enter` 仍然是「提交输入原文、不替换成补全候选」（7.8），**不是**「反向模式」。排除模式下提交原文同样加 `--exclude ` 前缀。
- 自动补全照常工作，候选显示不带前缀的表达式，提交时再按模式加前缀。

#### 18.4.3 键盘

- `Alt+X`：切换模式。两页都在 `document` 上注册；对话框或命令面板打开时不响应；需 `preventDefault`。
- 命令面板底部说明随模式变化：
  - 包含：`Enter 加入 --include · Shift+Enter 加入 --exclude · Alt+C 组合 ci_nightAND · Alt+R 组合 regressionAND`
  - 排除：`Enter 加入 --exclude · Shift+Enter 加入 --include · Alt+C 组合 ci_nightAND · Alt+R 组合 regressionAND`

#### 18.4.4 接口（`ui-common.js`）

`new UI.Composer({...})` 新增可选参数：

```js
modeSwitchEl,                                    // #composerModeSwitch
modePrefixEl,                                    // #composerModePrefix
placeholders: { include: '…', exclude: '…' },    // 附录 A
onCommitBatch: (lines) => ({ added, skipped }),  // 18.5.2
onRuleModeChange: (mode) => void
```

新增方法：`getRuleMode()` → `'include' | 'exclude'`；`setRuleMode(mode)`；`toggleRuleMode()`；`flashAttention()`（18.6）。

- `onCommit(text, meta)` 收到的 `text` **已按模式加好前缀**，页面不用再判断模式。树上 Tag 点击和命令面板例外，它们通过 `getRuleMode()` 自行判断。
- `new UI.CommandPalette({...})` 新增可选参数 `getRuleMode: () => 'include' | 'exclude'`：`Enter` 调 `onPick(tag, 当前模式)`，`Shift+Enter` 调 `onPick(tag, 相反模式)`；`Alt+C` / `Alt+R` 不变。

### 18.5 批量粘贴（两页共用）

#### 18.5.1 `RFEngine.parseArgList(text)`（纯函数，Node 可单测）

```text
输入：粘贴的纯文本
输出：字符串数组（保持顺序，不去重）

1. \r\n、\r 统一为 \n，按 \n 拆行
2. 每行 trim；空行跳过
3. 去掉行首 YAML 列表符号：正则 /^-\s+(?=\S)/
     "- --include X" → "--include X"；"--include X" 不受影响
4. 跳过 YAML 键行：正则 /^[A-Za-z_][A-Za-z0-9_]*:(\s|$)/
     如 "args:"、"ftp_path: \\host\x"；"owner:abc"（冒号后无空格）不匹配，保留
5. 以 "-" 开头的行：整行作为一项（不按逗号拆，值里可能含逗号）
6. 其他行：按 /[,，;；]/ 拆分；每段 trim，去掉首尾成对的 " 或 '；非空则作为一项
7. 不按空格拆分；不做任何表达式简化或改写
```

单测（A13）：

| 输入（`↵` 表示换行） | 输出 |
|---|---|
| `VDP_NA, VDP_TBD` | `['VDP_NA', 'VDP_TBD']` |
| `args:↵- --include ci_nightANDBGP↵- --exclude VDP_NA` | `['--include ci_nightANDBGP', '--exclude VDP_NA']` |
| `--variable LIST:a,b` | `['--variable LIST:a,b']` |
| `ftp_path: \\host\x↵ci_nightANDci_night` | `['ci_nightANDci_night']` |
| `"EVPN"；'BGP'` | `['EVPN', 'BGP']` |
| `owner:ZhaoGaoLei` | `['owner:ZhaoGaoLei']` |
| `␠␠↵␠↵` | `[]` |

#### 18.5.2 编辑框粘贴行为

- 监听 `#composerInput` 的 `paste` 事件：`items = RFEngine.parseArgList(剪贴板纯文本)`。
- **何时批量处理**：`items.length >= 2`，或剪贴板文本含换行且 `items.length >= 1`。其他情况不拦截，浏览器默认粘贴进输入框，**不自动提交**。
- 批量处理时：
  1. `preventDefault()`；
  2. 每项**不以 `-` 开头**的，加上当前模式前缀（`--include ` / `--exclude `）；
  3. 调用 `onCommitBatch(lines)`；
  4. 输入框里原有的文字保持不变。
- 页面实现 `onCommitBatch`：逐条按本页的提交规则处理（选择器页 8.4；txt 页 9.6），重复的计入 `skipped`；全部处理完后**只渲染一次、只调用一次** `evaluateRules`。
- Toast：`已加入 {added} 条`，`skipped > 0` 时追加 `，跳过 {skipped} 条重复`。
- 粘贴内容只走 `textContent`，不得使用 `innerHTML`。

### 18.6 txt 页 args 区：三处指路（补充 9.5）

结构调整（第 2 区）：

```html
<div class="merged-args-box">                 <!-- 原 #mergedArgs 上的样式移到外层；最大高 152px，整体滚动 -->
  <div id="mergedArgs" class="merged-args-list"></div>
  <button id="btnArgsAddHint" type="button" class="merged-arg-add">＋ 添加临时参数</button>
</div>
```

1. **「＋ 添加临时参数」行**：等宽 12px `--ink-4`，上边 1px 虚线，悬停 `--ink-2`；列表为空时也显示。
   - 点击：`composer.focus()` + `composer.flashAttention()`。
   - `flashAttention()`：`.composer-box` 加类 `is-attention` 900ms，表现为边框 `--ink-2` + `box-shadow: 0 0 0 3px var(--bg-hover)`。**不用陶土色**；`prefers-reduced-motion` 时不做过渡。
2. **空状态文案**改为：「未勾选配置，也没有临时参数。可以只生成基础部署参数，或在左侧勾选配置、在下方输入框添加临时参数 ↓」。
3. **来源标签**：每行右侧 `.arg-source`（11.5px，`--ink-4`，最大宽 140px，超出省略）。
   - 取值：草稿 → `草稿`；配置 → 配置名；临时参数 → `临时`。
   - `_collectMergedArgs()` 除原有返回值外，再返回 `sources: Map<参数原文, 来源数组>`，记录**所有**提供该参数的来源（按合并顺序）。**合并结果、顺序、去重规则完全不变**（9.5 算法）。
   - 显示第一个来源；多于一个时追加 ` +{N-1}`；`title` 列出全部来源，每个一行。
   - 来源中包含 `临时` 时，行尾显示 ×：点击只从临时参数里删除；如果还有其他来源提供该参数，该行保留，来源标签相应更新。
- **术语统一**：界面上的「附加参数」一律改称「**临时参数**」；txt 页编辑框 token 前缀由 `extra` 改为 `临时`。

### 18.7 常用参数组（后端共享）

#### 18.7.1 数据文件 `server/data/snippets.json`

```jsonc
{
  "version": "1.0",
  "savedAt": "2026-11-27T17:30:00",
  "snippets": [
    {
      "id": "snp_1795740000000_a1b2c",
      "name": "夜间排除组",
      "args": ["--exclude VDP_NA", "--exclude VDP_TBD"],
      "createdBy": "Richard",
      "createdAt": "2026-11-27T17:30:00",
      "updatedBy": "Richard",
      "updatedAt": "2026-11-27T17:30:00"
    }
  ]
}
```

#### 18.7.2 后端接口（`server/api_server.py`，风格与现有接口一致）

| 方法 | 路径 | 请求体 | 成功 | 失败 |
|---|---|---|---|---|
| GET | `/jenkins/109/api/loadSnippets` | — | `200 { success: true, snippets, savedAt, version }`；文件不存在时 `snippets: []`、`savedAt: null` | `500 { error }` |
| POST | `/jenkins/109/api/saveSnippet` | `{ name, args, modifier, overwrite }` | `200 { success: true, created, snippet, snippets }` | `400 { error }` 校验失败；`409 { error, conflict: { id, name, createdBy, updatedAt } }` 同名且 `overwrite` 不为真；`500` |
| POST | `/jenkins/109/api/deleteSnippet` | `{ id }` | `200 { success: true, snippets }` | `400` 缺 `id`；`404` 不存在；`500` |

实现要求（MUST）：

- 常量 `SNIPPETS_FILE = os.path.join(DATA_DIR, 'snippets.json')`，跟随 `DATA_DIR` 环境变量。
- 每个写接口的「读 → 改 → 写」**整个过程**包在 `with FILE_LOCK:` 内（`RLock` 可重入，内部可以继续调用 `load_json_file` / `save_json_file`）；写入用现有的 `save_json_file`（原子替换）。**按条增删，不提供整表覆盖接口。**
- 校验（服务端必须做；客户端同样预校验以便提示）：
  - `name`：字符串；`strip()` 后 1–40 个字符；不含控制字符（`\x00`–`\x1f`、`\x7f`）。
  - `args`：数组；每项必须是字符串；`strip()` 后跳过空项；不得含换行；单项 ≤ 300 字符；按原文去重并保持顺序；去重后 1–30 项。
  - `modifier`：可选字符串；`strip()` 后截断到 40 字符；为空时存 `匿名`。
  - 新建时若总数已达 200，返回 `400 { error: '常用参数组已达上限 200 个' }`。
- 同名判定：`name.strip().casefold()` 相同即为同名。
  - 不同名 → 新建：`id = 'snp_{毫秒时间戳}_{5 位小写字母数字随机}'`；`createdBy = updatedBy = modifier`；`createdAt = updatedAt = datetime.now().isoformat()`；响应 `created: true`。
  - 同名且 `overwrite` 为真 → 覆盖该条：替换 `args` 和 `name`（采用新写法），更新 `updatedBy`、`updatedAt`；**保留** `id`、`createdBy`、`createdAt`；响应 `created: false`。
  - 同名且 `overwrite` 不为真 → `409`。
- 返回的 `snippets` 一律按 `updatedAt` 降序。
- `/status` 增加 `snippetsExists`；`/backup` 的备份清单增加 `(SNIPPETS_FILE, f'snippets_{timestamp}.json')`。
- 日志风格与现有一致（emoji + 中文）。
- **不得**改动任何现有接口的请求和响应格式；**不得**改 `DataAPIServlet.java`。

#### 18.7.3 前端接口（`api-client.js`，只新增）

```js
async loadSnippets()
  // → { snippets, source: 'server' | 'cache', error? }
  // 成功：写 localStorage['ts.snippets.cache'] = { version: 1, savedAt, snippets }
  // 失败：读该缓存（没有则 []），source: 'cache'

async saveSnippet({ name, args, modifier, overwrite })
  // → 成功时返回响应体；失败时抛 Error（带 err.status；409 时带 err.conflict）

async deleteSnippet(id)
  // → 成功时返回响应体；失败时抛 Error（带 err.status）

_requestJson(url, options)
  // 私有：同 _fetchJson，但失败时把响应体挂到 err.body，409 时挂 err.conflict
```

- 已有方法（包括 `_fetchJson`）**一行不改**。
- **写操作必须真实到达服务器**：失败直接抛错；**不得**写本地兜底、**不得**提示成功。保存或删除成功后，用响应里的 `snippets` 刷新界面和缓存。

#### 18.7.4 界面位置与两页差异

编辑框底部 `#composerPresets` 内（v1.2：模式文字为 `include | exclude`，其后有分隔线；选择器页预设末尾有 `✎`，见 19.3、19.4）：

```text
选择器页：[+ 包含|− 排除]  [+ VDP_CI][+ ci_night&data1][+ ci_night&data2][+ regression&data1] │ 常用：[A][B][C][更多 ▾]
txt 页：  [+ 包含|− 排除]  常用：[A][B][C][D][E][更多 ▾]  [＋ 存为常用]
```

| 项 | 选择器页 | txt 页 |
|---|---|---|
| 显示 | 有常用参数组时才显示 `│ 常用：` + 最多 **3** 个 | 始终显示 `常用：` + 最多 **5** 个；没有时显示「暂无」（`--ink-4`） |
| 使用（点按钮） | 逐条按 8.4 加入规则 | 逐条按 9.6 加入临时参数 |
| 存为常用 | 无 | 有（18.7.5） |
| 删除 | 无 | 有（悬停 ×，或「更多 ▾ → 管理…」） |

- 新增元素 ID（静态写在 HTML 里，A4 检查）：两页都有 `snippetBar`（`#composerPresets` 内的容器）、`btnSnippetMore`；txt 页另有 `btnSaveSnippet`。
- 常用按钮的 DOM：外层 `span.snippet-wrap`，内含：
  - `button.preset-pill.snippet-pill[data-snippet-id]`：文字为名称，超过 16 个字符省略；
  - `button.snippet-rm`：×，只在 txt 页且在线时渲染，悬停 `.snippet-wrap` 时才显示。
  - **不得**把按钮嵌在按钮里。
- 按钮 `title`：每条参数一行，然后空一行，再写 `创建：{createdBy} · {MM-DD}`；`updatedBy` 与 `createdBy` 不同时追加 ` · 最后修改：{updatedBy}`。
- 点击使用：Toast `已加入 {added} 条`，有重复时追加 `，跳过 {skipped} 条重复`；处理完只渲染一次。
- `更多 ▾`：有未直接显示的常用参数组时显示；txt 页**始终显示**（作为「管理…」入口）。点开用 `UI.popover`：每个未直接显示的常用参数组一项（代码为名称，说明为 `{N} 条`），点击即使用；txt 页最后一项为 `管理…`，打开管理对话框。
- 管理对话框（仅 txt 页）：
  - 标题「常用参数组」。
  - 每行：名称；`{N} 条 · {createdBy} · {MM-DD}`；参数预览（等宽 12px，最多 3 行，其余显示 `… 共 {N} 条`）；按钮 `[加入]` `[删除]`。
  - 为空时显示「还没有常用参数组」。
- 显示顺序：服务器返回的顺序（`updatedAt` 降序）。

#### 18.7.5 存为常用（仅 txt 页）

- `#btnSaveSnippet` 文字 `＋ 存为常用`，样式同 `.preset-pill`。
- **可用条件**：临时参数非空，**且**本次 `loadSnippets` 的数据来自服务器。不可用时的 `title`：
  - 没有临时参数：「先在下方添加临时参数」；
  - 离线：「服务器不可用，无法保存常用参数组」。
- 点击打开对话框「存为常用参数组」：
  - **名称**（必填，`maxlength=40`）。默认值：只有 1 条临时参数时就是该参数原文；多于 1 条时为 `{第一条参数} 等 {N} 条`；超长截断到 40 字符。
  - **修改人**：默认读 `localStorage['lastModifierName']`，保存成功后写回。
  - **参数预览**（代码块，只读）：当前的**临时参数**，不含配置和草稿带来的参数。
  - 按钮：`取消` / `保存`。
- 保存：调用 `api.saveSnippet({ name, args, modifier, overwrite: false })`。
  - **成功**：关闭对话框；Toast `已保存常用参数组「{名称}」`；用响应里的 `snippets` 刷新。
  - **409**：对话框**不关闭**；名称下方显示一行 `--warn-fg`「已存在同名常用参数组（创建人 {createdBy}，{MM-DD} 更新）。」；主按钮文字改为 `覆盖`，再点则以 `overwrite: true` 重发。用户修改名称后，主按钮恢复为 `保存`。
  - **其他失败**：对话框不关闭，底部显示 `--warn-fg` 错误原文；**不得**存到本地。
- 删除：确认对话框「确定删除常用参数组「{名称}」吗？创建人：{createdBy}。删除后所有人都看不到它，无法撤销。」，按钮 `取消` / `删除`。
  - 成功：Toast `已删除常用参数组「{名称}」`，列表刷新。
  - 失败：Toast 错误原文，列表不变。

#### 18.7.6 加载与离线

- 两页在 `init` 时与配置**并行**调用 `api.loadSnippets()`；失败不影响页面其他功能。
- `source === 'cache'` 时：
  - 常用按钮照常显示，可以使用；
  - txt 页不渲染任何 ×，禁用 `存为常用` 和管理对话框里的 `[删除]`；
  - `#snippetBar` 的 `title` 为「服务器不可用：显示的是上次缓存的常用参数组」。
- 页面不轮询；在别的页面或别人修改后，刷新页面可见。

### 18.8 txt 页读取带入规则的时机（修复；替换 9.10 的前三条）

页面加载顺序：

1. 先用 `localStorage['testConfigs']`、`['pinnedConfigs']` 的缓存渲染配置列表（v1.0 已实现，保留）。
2. 读 `sessionStorage['ts.handoff.toTxt']`（校验同 11.2）：
   - `isDirty === true`：**立即**用 `args` 创建草稿项并勾选；Toast「已带入标签选择器中的规则」。
   - `isDirty === false` 且 `sourceConfigId` 在**缓存**配置中：立即勾选该配置，不显示草稿项。
   - `isDirty === false` 且缓存中**没有**：先不处理，等第 3 步。
3. `await api.loadConfigs()` 返回后（无论来自服务器还是本地兜底），若第 2 步有未处理的带入，此时判断：配置存在 → 勾选；不存在 → 用 `args` 创建草稿项（Toast 同上）。
4. 同一次页面加载内，带入**只处理一次**。

### 18.9 E2E 验收脚本的修正

- **S8** 恢复严格断言：Tab 后输入框的值必须是 `ci_nightANDEVPN`。
- **S10、S12、S13** 的准备和操作必须**真实点击 / 真实键盘输入**，禁止直接调用 `_addRule`、`_removeRule`、`_handleImportFile`、`_resetBlank` 等内部方法。
  - S13：真实点击「导出全部」，从下载目录拿到文件，再用 CDP `DOM.setFileInputFiles` 把该文件交给「导入合并」。
- **`file://`**：15.2 与 18.11.2 中所有能在 `file://` 下执行的场景都要完整走一遍；不能执行的，逐条写明原因。
- **G3**：同时监听 `Runtime.exceptionThrown` 和 `Runtime.consoleAPICalled`（`type === 'error'`），两者都计入。后端故意不可用时浏览器产生的网络错误日志（`Log.entryAdded`，`source === 'network'`）不计入 G3，但在报告中列出数量。
- **T3**：使用反斜杠路径 `\\netstore-ch\Version\Build_01`（通过 CDP 传参时正确转义），断言 YAML 原样包含该路径。
- **S14**：真实点击主题按钮，再真实点击页签跳转；用 `Page.addScriptToEvaluateOnNewDocument` 注入检测，在新页面加载样式之前读取 `<html data-theme>`。
- **后端相关场景**（T15–T19、S19）：在同一个 Node 驱动进程内，用 `server\venv\Scripts\python.exe` 启动 `server/api_server.py`：环境变量 `DATA_DIR` 设为临时目录，`PORT` 设为空闲端口，`CORS_ORIGINS` 设为本次静态服务器的源加上 `null`；页面通过 `?api=` 指向它。测试结束后关闭服务器并删除临时目录。
- 报告中每个场景必须标明「**已验证**」「**部分验证**（写明缺了什么）」或「**未验证**」。

### 18.10 执行步骤（接在第 14 节之后）

**每一步完成后先跑该步的检查，通过后再进入下一步。**

#### 第 7 步：准备

1. 通读第 18 节；用 `git -C "b:\company_workspace\TagSelector\TagSelector" status --short` 记录当前状态（v1.0 的改动还没提交，属正常，不要还原）。
2. 建后端测试环境：在沙箱内执行 `python -m venv server\venv`；然后**只有**下面这一条命令联网执行：
   `server\venv\Scripts\python.exe -m pip install -r server\requirements.txt`
   `server/venv/` 已在 `.gitignore` 中，不要提交。

**检查**：`server\venv\Scripts\python.exe -c "import flask, flask_cors, requests"` 成功。

#### 第 8 步：引擎

1. `searchTags` 按 18.2 调整排序；新增 `parseArgList`（18.5.1）；两者都要出现在 `module.exports` / `window.RFEngine` 中。
2. `scripts/check_frontend.js` 新增 A12、A13。

**检查**：`node scripts/check_frontend.js` 全部通过（包括 A7）。

#### 第 9 步：后端

1. 按 18.7.2 实现三个接口，以及 `/status`、`/backup` 的增补。
2. `server/test_api_local.py` 增加 18.11.3 的 B1–B10。
3. 运行方式：写一个**放在会话 scratch 目录、不进仓库**的驱动脚本，在**一条命令内**完成（满足沙箱「只能在启动服务的同一命令内访问它」的限制）：
   - 设置 `DATA_DIR` 为临时目录，`PORT` 为空闲端口；
   - 用 venv 的 Python 启动 `server/api_server.py`；
   - 轮询 `/status` 直到就绪；
   - 运行 `server\venv\Scripts\python.exe server\test_api_local.py --yes --base-url http://127.0.0.1:{PORT}/jenkins/109/api`；
   - 关闭服务器，删除临时目录。

**检查**：`python -m py_compile server/api_server.py server/test_api_local.py` 通过；`test_api_local.py` 全部通过；`server/data/` 没有被测试改动。

#### 第 10 步：共用层

1. `api-client.js` 按 18.7.3 新增方法。
2. `ui-common.js`：`Composer` 的模式 / 粘贴 / 闪烁（18.4、18.5、18.6）；`CommandPalette` 的模式（18.4.4）。
3. `styles.css`：模式切换、排除态、常用按钮、闪烁；仍然**不得**出现裸十六进制颜色。

**检查**：`node scripts/check_frontend.js` 通过。

#### 第 11 步：选择器页

- `tag-selector.html`：加入 18.4.1 和 18.7.4 的元素；页签、提示条、占位文案（附录 A）。
- `script.js`：接入模式；树上 Tag 点击按 18.4.2；批量粘贴；常用参数组（只用）；`Alt+X`。

**检查**：S1–S14 不回退；S15–S19 通过。

#### 第 12 步：txt 页

页签与顶栏（18.3）、args 区（18.6）、模式与批量粘贴、常用参数组（18.7）、带入时机（18.8）。

**检查**：T1–T12 不回退；T13–T19 通过。

#### 第 13 步：只读树页与文档

- `suite-tag-tree.html`：只改页签文字。
- `README.md`、`docs/DEPLOYMENT.md`：接口表加 3 个接口；数据文件加 `snippets.json`；备份清单；后端测试方法（venv + `test_api_local.py`）。

**检查**：A1–A15 通过；R1–R6 不回退。

#### 第 14 步：总验收

按 18.9 修正 E2E 脚本：HTTP（连接本机真实后端）和 `file://` 各跑一遍；后端用例全跑；按 15.3 + 18.11.4 写交付说明。

### 18.11 v1.1 验收清单

#### 18.11.1 自动检查（追加到 15.1）

| # | 检查 |
|---|---|
| A4（更新） | 增加新 ID：两页都有 `composerModeSwitch`、`composerModePrefix`、`snippetBar`、`btnSnippetMore`；txt 页另有 `btnSaveSnippet`、`btnArgsAddHint` |
| A12 | `searchTags` 前缀族排序符合 18.2 的期望表（`EV`、`BG`、`la`、`BF`） |
| A13 | `parseArgList` 通过 18.5.1 的全部单测 |
| A14 | `python -m py_compile server/api_server.py server/test_api_local.py` 通过（由 `check_frontend.js` 调用子进程执行） |
| A15 | 三个页面的页签文字为 `txt 生成`，且都不出现 `>TXT 生成<`；`txt-generator.html` 不出现 `TXT Generator</strong>` |

#### 18.11.2 浏览器场景（追加到 15.2）

**选择器页**

| # | 操作 | 期望 |
|---|---|---|
| S15 | 点「− 排除」（v1.2 为 `exclude`），然后连续点树上 3 个不同的 Tag（其中包含跨套件 Tag `lag`） | 编辑框出现 3 个 `--exclude` token；编辑框为虚线边框，输入框前显示 `--exclude`；**没有**弹出跨套件弹层 |
| S16 | 排除模式下 Shift+点击 `lag`；然后按 `Alt+X` | `lag` 按包含逻辑处理（弹出跨套件弹层）；按 `Alt+X` 后回到包含模式，前缀消失，边框恢复实线 |
| S17 | 排除模式下在编辑框粘贴 `VDP_NA, VDP_TBD↵- --variable ENV:at↵args:`；再粘贴一次；再粘贴单个 `EVPN` | 第一次加入 `--exclude VDP_NA`、`--exclude VDP_TBD`、`--variable ENV:at`，`args:` 被忽略，Toast「已加入 3 条」；第二次 Toast「已加入 0 条，跳过 3 条重复」；`EVPN` 只进入输入框，不自动提交 |
| S18 | 排除模式下 `Ctrl+K` 搜 `BGP` 按 Enter；再 `Ctrl+K` 搜 `EVPN` 按 Shift+Enter；刷新页面 | 加入 `--exclude BGP`、`--include EVPN`；刷新后模式回到「包含」，规则仍在（会话草稿） |
| S19 | 后端可用且已有常用参数组（由 T15 创建）时打开选择器页，点该常用按钮 | 规则按 8.4 加入；Toast 显示加入 / 跳过条数；本页没有 × 和「存为常用」 |

**txt 页**

| # | 操作 | 期望 |
|---|---|---|
| T13 | 打开页面 | 页签为 `txt 生成`；顶栏没有 `TXT Generator`；浏览器标题仍为 `TXT Generator` |
| T14 | 点 args 区「＋ 添加临时参数」；勾选两个都含 `--exclude VDP_NA` 的配置，再添加同一条临时参数；点该行 × | 编辑框获得焦点并闪烁；该行来源显示 `{配置名} +2`，`title` 列出全部 3 个来源，行尾有 ×；点 × 后该行仍在，来源变为 `{配置名} +1`，× 消失 |
| T15 | 后端可用：添加 2 条临时参数 → 点「＋ 存为常用」→ 命名保存；清空临时参数后点该常用按钮 | 出现该常用按钮；点击后 2 条临时参数恢复；Toast 文案正确 |
| T16 | 用同名（大小写不同）再存一次 | 对话框显示同名提示，主按钮变为「覆盖」；覆盖后按钮的 `title` 显示新参数，创建人不变 |
| T17 | 悬停常用按钮点 × 并确认删除；再用一个**独立浏览器 profile** 打开 txt 页 | 删除后按钮消失；独立 profile 看到的列表与服务器一致（证明是共享数据，不是本地存储） |
| T18 | 后端不可用（之前已加载过、有缓存） | 常用按钮仍显示且可用；没有 ×；「存为常用」禁用且 `title` 说明原因。另测：后端可用时打开保存对话框 → 停掉后端 → 点保存：对话框显示真实错误，没有存到本地，列表不变 |
| T19 | 测试准备（用脚本）：预置一个**未修改**的带入（`isDirty: false`），其 `sourceConfigId` 只存在于服务器，并清空本地 `testConfigs` 缓存；然后打开 txt 页 | 不出现草稿项；服务器配置返回后自动勾选该配置 |

#### 18.11.3 后端用例（`server/test_api_local.py`）

| # | 用例 | 期望 |
|---|---|---|
| B1 | `GET /loadSnippets`（初始） | `200`，`snippets` 为数组 |
| B2 | `POST /saveSnippet` 合法请求，`args` 含重复项 | `200`，`created: true`，`id` 以 `snp_` 开头，`args` 已去重且保持顺序 |
| B3 | 同名（大小写不同）且不带 `overwrite` | `409`，`conflict.id` 等于 B2 的 `id` |
| B4 | 同名且 `overwrite: true` | `200`，`created: false`；`id`、`createdBy`、`createdAt` 不变；`args` 已更新 |
| B5 | 名称为空；名称 41 个字符 | 均为 `400` |
| B6 | `args` 为空数组；含非字符串；单项 301 字符；31 项 | 均为 `400` |
| B7 | `args` 中有一项含换行 | `400` |
| B8 | 删除存在的 `id`；再删一次；不带 `id` | `200` 且列表中消失；`404`；`400` |
| B9 | `GET /status`；`POST /backup` | `status` 含 `snippetsExists`；`backup` 返回的文件列表含 `snippets_` 开头的文件 |
| B10 | 10 个线程并发，各新建 1 个不同名的常用参数组 | 全部 `200`，最终列表中 10 个都在（验证按条写入 + 文件锁） |

#### 18.11.4 交付说明追加项（在 15.3 基础上）

1. 后端用例 B1–B10 的运行结果，附运行命令和 venv 中 Flask 的版本。
2. 单独列出所有「部分验证 / 未验证」的场景及原因。
3. 用 `git status` 确认 `server/venv/`、`server/data/`、测试临时数据、scratch 中的驱动脚本都**没有**进入仓库跟踪。

### 18.12 v1.1 新增禁止事项

1. **不得**在服务器保存失败时把常用参数组存到本地，或提示「保存成功」。
2. **不得**持久化包含 / 排除模式。
3. **不得**让模式影响 `[CI]` / `[Reg]`、`C` / `R`、快捷预设、`Alt+C` / `Alt+R`、常用参数组。
4. **不得**在批量粘贴时简化或改写表达式（只去掉 YAML 列表符号和成对引号）。
5. **不得**把 `server/venv/`、测试临时数据或 E2E / 后端驱动脚本提交进仓库。
6. **不得**改动现有后端接口的请求和响应格式；**不得**修改 `DataAPIServlet.java`。
7. **不得**把 txt 页中间的 args 区做成可直接编辑的输入区（D-3）。


---

## 19. v1.2 增量变更（2026-11-27 确认）

> 本节是 v1.1 完成后，用户确认的第二批增量需求。**本节与前文（含第 18 节）冲突时以本节为准**；前文相关位置已加「v1.2」指引。执行步骤见 19.8，验收见 19.9。
>
> 执行者仍须遵守第 0 节：本节没写到的，**先问用户，不要自创**。

### 19.0 决策记录（用户已确认）

| # | 决定 |
|---|---|
| D-9 | 编辑框的模式切换文字由「+ 包含 / − 排除」改为 **`include` / `exclude`**，并与后面的快捷预设用竖线隔开。 |
| D-10 | **快捷预设可编辑**：存在后端、全组共享，选择器页提供编辑入口。 |
| D-11 | **txt 页「3. Environment Files」的分组和文件可编辑**：存在后端、全组共享，txt 页提供编辑入口。 |
| D-12 | 编辑权限：**任何人都可以改**（系统无登录），靠必填修改人和原因、修改记录、「恢复内置默认」兜底。 |
| D-13 | 快捷预设**允许**加入环境约束 Tag（如 `VDP_NA`）和 `debug`，**不拦截**；编辑器给出提醒，并在页面上展示最后修改人和原因，以便通知到位。 |
| D-14 | 现有 4 个预设和 19 个环境文件保留为**内置默认值**，放进 `config.js`；后端从未保存过、后端不可用或 `file://` 打开且无缓存时使用。 |

### 19.1 改动文件

| 文件 | 动作 |
|---|---|
| `config.js` | 新增 `defaultQuickPresets`、`defaultEnvGroups`（19.2.1）；其他内容不改 |
| `api-client.js` | **只新增** `loadSettings()`、`saveSettings()`（19.2.3）；已有方法一行不改 |
| `server/api_server.py` | **只新增** `GET /loadSettings`、`POST /saveSettings`；`/status`、`/backup` 增补（19.2.2） |
| `server/test_api_local.py` | 新增 C1–C9（19.9.3） |
| `ui-common.js` | 新增 `UI.settingsHistoryDialog(...)`（19.5） |
| `styles.css` | 模式切换文字、分隔线、编辑器对话框通用样式 |
| `config-generator.css` | 环境文件编辑器样式、第 3 区「更新于」说明 |
| `tag-selector.html`、`script.js` | 模式文字、分隔线、预设改为读取设置、预设编辑器 |
| `txt-generator.html`、`config-generator.js` | 模式文字、分隔线、环境文件改为按设置动态渲染、环境文件编辑器、Refresh 一并刷新设置 |
| `scripts/check_frontend.js` | 更新 A4、A5；新增 A16 |
| `README.md`、`docs/DEPLOYMENT.md` | 接口表、`settings.json`、备份清单 |
| **不改** | `rf-engine.js`、`tokens.css`、`suite-tag-tree.html`、`data/`、`scripts/*.py`、`server/DataAPIServlet.java`、`deploy/`（没有新增前端文件） |

### 19.2 团队默认设置：数据与接口

#### 19.2.1 内置默认值（`config.js`，逐字使用）

在 `APP_CONFIG` 中新增（放在 `tagTaxonomy` 之后）：

```js
// 团队默认设置的内置值：后端未保存过 / 不可用且无缓存时使用（v1.2，DESIGN_SYSTEM 19.2.1）
defaultQuickPresets: [
    { expr: 'VDP_CI' },
    { expr: 'ci_nightANDdata1' },
    { expr: 'ci_nightANDdata2' },
    { expr: 'regressionANDdata1' }
],
defaultEnvGroups: [
    {
        id: 'at', name: 'AT Environment', batch: 'default', expanded: true,
        files: [
            { name: '104.txt', isDefault: true, variant: false },
            { name: '105.txt', isDefault: true, variant: false },
            { name: '106.txt', isDefault: true, variant: false },
            { name: '104_25_4bmr.txt', isDefault: false, variant: true },
            { name: '1022l_105.txt', isDefault: false, variant: true },
            { name: '106_sec.txt', isDefault: false, variant: true },
            { name: '1022m_106.txt', isDefault: false, variant: true }
        ]
    },
    {
        id: 'data', name: 'Data Environment', batch: 'all', expanded: false,
        files: [
            { name: '2100.txt', isDefault: false, variant: false },
            { name: '2300.txt', isDefault: false, variant: false },
            { name: '2400.txt', isDefault: false, variant: false },
            { name: '2507.txt', isDefault: false, variant: false },
            { name: '2714.txt', isDefault: false, variant: false },
            { name: '2120.txt', isDefault: false, variant: false },
            { name: 'vdp88.txt', isDefault: false, variant: false }
        ]
    },
    {
        id: 'ces-ptp', name: 'CES | PTP Environment', batch: 'all', expanded: false,
        files: [
            { name: 'CES.txt', isDefault: false, variant: false },
            { name: 'PTP1588.txt', isDefault: false, variant: false },
            { name: 'CES(10).txt', isDefault: false, variant: false },
            { name: 'PTP1588(10).txt', isDefault: false, variant: false },
            { name: 'PTP1588_2104.txt', isDefault: false, variant: false }
        ]
    }
]
```

字段含义：

| 字段 | 含义 |
|---|---|
| `expr` | 预设的 Tag 表达式，点击时切换 `--include {expr}` |
| `id` | 分组标识，用于 `data-env-batch="{id}"`；内置三组固定为 `at` / `data` / `ces-ptp`，新建分组由前端生成 `grp-{Date.now().toString(36)}` |
| `name` | 分组显示名 |
| `batch` | 分组批量按钮：`'default'` 显示 `Select Default`，`'all'` 显示 `Select All` |
| `expanded` | 打开页面时是否默认展开 |
| `isDefault` | 是否属于 `Select Default` 的默认文件（只在 `batch: 'default'` 时有意义） |
| `variant` | 是否为变体文件（文件块虚线边框） |

#### 19.2.2 后端（`server/api_server.py`）

数据文件 `server/data/settings.json`（常量 `SETTINGS_FILE = os.path.join(DATA_DIR, 'settings.json')`）：

```jsonc
{
  "version": "1.0",
  "sections": {
    "quickPresets": {                       // 从未保存过时整个键不存在
      "revision": 2,
      "updatedAt": "2026-11-27T19:00:00",
      "updatedBy": "Richard",
      "reason": "新增 VDP_NA 排查用预设",
      "value": [ { "expr": "VDP_CI" } ]
    },
    "envGroups": { "revision": 1, "updatedAt": "…", "updatedBy": "…", "reason": "…", "value": [ /* 同 19.2.1 结构 */ ] }
  },
  "history": [                              // 新的在前，最多 30 条
    {
      "id": "set_1795780000000_k3x9a",
      "section": "quickPresets",
      "timestamp": "2026-11-27T19:00:00",
      "modifier": "Richard",
      "reason": "新增 VDP_NA 排查用预设",
      "added": ["VDP_NA"],
      "removed": ["ci_nightANDdata2"],
      "reordered": false
    }
  ]
}
```

| 方法 | 路径 | 请求体 | 成功 | 失败 |
|---|---|---|---|---|
| GET | `/jenkins/109/api/loadSettings` | — | `200 { success: true, sections: { quickPresets: {…} \| null, envGroups: {…} \| null }, history }`；文件不存在时两个板块都是 `null`、`history: []` | `500 { error }` |
| POST | `/jenkins/109/api/saveSettings` | `{ section, value, baseRevision, modifier, reason, previousValue? }` | `200 { success: true, section, revision, updatedAt, updatedBy, reason, value, history }` | `400 { error }` 校验失败；`409 { error, current: { revision, updatedAt, updatedBy, reason } }` 版本冲突；`500` |

实现要求（MUST）：

- `section` 只能是 `quickPresets` 或 `envGroups`。**按板块保存**：保存一个板块不影响另一个板块的内容和 `revision`。
- **乐观锁**：板块当前 `revision`（不存在时为 `0`）≠ 请求的 `baseRevision` 时返回 `409`，不写入。成功后 `revision + 1`。
- 「读 → 校验版本 → 写」整个过程在 `with FILE_LOCK:` 内；写入用现有 `save_json_file`（原子替换）。
- `modifier`：必填，`strip()` 后 1–40 字符，不含控制字符。`reason`：必填，`strip()` 后 1–200 字符，不含换行。
- `quickPresets` 的 `value` 校验：数组，0–8 项；每项是含 `expr` 字符串的对象；`expr` `strip()` 后 1–200 字符，不含空白字符（空格、制表、换行），不以 `-` 开头；按原文去重后数量不变（有重复则 `400`）。**不拦截**环境约束 Tag 和 `debug`（D-13）。
- `envGroups` 的 `value` 校验：
  - 数组，1–10 组；`id` 匹配 `^[a-z0-9][a-z0-9-]{0,31}$` 且组间唯一；`name` `strip()` 后 1–40 字符，组间按 `casefold()` 唯一；`batch` 只能是 `default` / `all`；`expanded` 为布尔。
  - 每组 `files` 1–40 项，全部分组合计 ≤ 200；`name` `strip()` 后长度 ≤ 50 且匹配 `^[A-Za-z0-9][A-Za-z0-9._()\- ]*\.txt$`（大小写不敏感，与自定义文件名规则一致）；**所有分组之间**按 `casefold()` 唯一；`isDefault`、`variant` 为布尔。
  - `batch: 'default'` 的分组至少有 1 个 `isDefault: true` 的文件。
  - 服务端只保存白名单字段，多余字段丢弃。
- **修改记录**的 `added` / `removed`：服务端把新旧值各「拍平」成字符串列表后做差集。旧值取当前板块的 `value`；板块不存在（`revision` 为 `0`）时取请求里的 `previousValue`（前端传入保存前显示的内置默认值，同样要通过校验；没有或不合法时视为空列表）。
  - `quickPresets` 拍平：每项的 `expr`。
  - `envGroups` 拍平：每组一行 `[组] {name} · {Select Default|Select All}`（`expanded` 为真时追加 ` · 默认展开`），每个文件一行 `{组名} / {文件名}`，`batch: 'default'` 且 `isDefault` 时追加 ` [默认]`，`variant` 时追加 ` [变体]`。
  - 新旧值不同但差集都为空时，`reordered: true`（只是调整了顺序）。
- `history` 新的在前，超过 30 条时删除最旧的。
- `/status` 增加 `settingsExists`；`/backup` 的清单增加 `(SETTINGS_FILE, f'settings_{timestamp}.json')`。
- 日志风格与现有一致。**不得**改动现有接口；**不得**改 `DataAPIServlet.java`。

#### 19.2.3 前端接口（`api-client.js`，只新增）

```js
async loadSettings()
  // → { sections: { quickPresets, envGroups }, history, source: 'server' | 'cache', error? }
  // 成功：写 localStorage['ts.settings.cache'] = { version: 1, savedAt, sections, history }
  // 失败：读该缓存；没有缓存时 sections 两项为 null、history 为 []，source: 'cache'

async saveSettings({ section, value, baseRevision, modifier, reason, previousValue })
  // → 成功响应体（同时更新缓存中对应板块和 history）；失败抛 Error（带 err.status；409 时带 err.current）
```

- 复用 v1.1 的私有方法 `_requestJson`；409 时从响应体取 `current` 挂到 `err.current`（可在 `_requestJson` 里一并处理 `body.current`，不得改变它对 `conflict` 的现有行为）。
- **写操作必须真实到达服务器**，失败直接抛错，不得写本地兜底。

#### 19.2.4 生效值的取法（两页相同）

```text
生效值(板块) =
  服务器返回的板块（不为 null） → 用它
  否则 缓存中的板块（不为 null）→ 用它
  否则 APP_CONFIG 的内置默认值
可编辑 = 本次 loadSettings 的 source === 'server'
```

- 页面初始化时**先用缓存或内置默认值同步渲染**，`loadSettings()` 返回后再按生效值重新渲染一次（与配置列表做法一致，避免首屏等待）。
- 板块 `revision` 为 `0`（服务器从未保存过）时，编辑器的「当前值」就是内置默认值，保存时把它作为 `previousValue` 传给后端。

### 19.3 编辑框：模式文字与分隔线（两页）

替换 18.4.1 的按钮文字，并在切换按钮后加分隔线：

```html
<div id="composerModeSwitch" class="seg-switch composer-mode mono" role="radiogroup" aria-label="规则模式">
  <button type="button" class="seg-btn active" role="radio" aria-checked="true"  data-rule-mode="include"
          title="包含模式：回车、点击 Tag 加入 --include（Alt+X 切换）">include</button>
  <button type="button" class="seg-btn"        role="radio" aria-checked="false" data-rule-mode="exclude"
          title="排除模式：回车、点击 Tag 加入 --exclude（Alt+X 切换）">exclude</button>
</div>
<span class="composer-sep" aria-hidden="true"></span>
```

- `.composer-mode .seg-btn` 用等宽字体（`--font-mono`，12px），与规则 token 的 `--include` / `--exclude` 前缀一致。
- `.composer-sep`：宽 1px、高 14px、底色 `--border-hairline`、左右外边距 2px、不缩放。位于 `#composerModeSwitch` 与 `#composerPresets` 之间。
- 行为、`Alt+X`、悬停提示、排除态外观完全不变（18.4）。

### 19.4 快捷预设可编辑（选择器页）

#### 19.4.1 展示

- 预设按钮来自生效值（19.2.4），**不再**使用 `script.js` 里写死的 `QUICK_PRESETS`。
- 按钮文字：`+ ` + 把 `expr` 中所有 `AND` 替换为 `&`（例：`ci_nightANDdata1` → `+ ci_night&data1`）。点击切换 `--include {expr}`，选中态规则与现在一致（8.5）。
- 预设为 0 个时不显示任何预设按钮（编辑入口仍在）。
- 最后一个预设后面固定一个编辑按钮：

```html
<button id="btnEditPresets" class="preset-pill preset-edit" type="button" aria-label="编辑快捷预设">✎ 编辑</button>
```

  - `#btnEditPresets` 静态写在 `#composerPresets` 内、`#snippetBar` 之前（快捷预设按钮插在它前面）。
  - `title`：服务器有记录时为「编辑快捷预设（全组共用）\n最后修改：{updatedBy} · {MM-DD HH:mm}\n原因：{reason}」；否则为「编辑快捷预设（全组共用，当前为内置默认）」。
  - 不可编辑时（`source !== 'server'`）禁用：`404`（旧版后端缺少接口）时 `title` 为「后端服务版本未更新（缺少 /loadSettings 接口），请更新并重启 server/api_server.py」（同时左栏状态栏提示「后端需更新」）；其他网络错误时 `title` 为「服务器不可用，无法编辑团队默认设置」。

#### 19.4.2 编辑对话框「编辑快捷预设」

```text
┌ 编辑快捷预设 ─────────────────────────────────────────────┐
│ 快捷预设为全组共用，保存后所有人刷新页面即可看到。                │
│                                                          │
│  1  [VDP_CI                    ]   56 用例    ↑ ↓ ×      │
│  2  [ci_nightANDdata1          ]  312 用例    ↑ ↓ ×      │
│  3  [VDP_NA                    ]   88 用例    ↑ ↓ ×      │
│     ⚠ 包含环境约束 Tag VDP_NA（各测试床已默认配置），请确认已通知团队 │
│  [＋ 添加预设]                                     （最多 8 个）│
│                                                          │
│  修改人 * [Richard        ]   原因 * [                    ] │
│  ── 底部 ───────────────────────────────────────────────  │
│  [恢复内置默认] [修改记录]                     [取消] [保存]   │
└──────────────────────────────────────────────────────────┘
```

- 打开时用当前生效值填充行；宽 560px。
- 每行：序号、等宽输入框（`autocomplete=off`、`spellcheck=false`）、命中数（快照已加载时：`RFEngine.evaluateRules(model, { includes: [expr], excludes: [], suites: [], tests: [], customArgs: [] }).matchedCount`，显示 `{N} 用例`；快照未加载时不显示）、`↑` `↓` `×`。
- 输入时实时刷新该行的命中数和提醒（提醒用 `--warn-fg` 12px 一行，**只提醒、不阻止保存**）：
  - 命中 0：「当前快照命中 0 条可执行用例」。
  - 含环境约束 Tag：把 `expr` 按正则 `/AND|OR|NOT|&/` 拆成片段，任一片段经 `RFEngine.classifyTag(片段, taxonomy)` 为 `env` → 「包含环境约束 Tag {片段}（各测试床已默认配置），请确认已通知团队」。
  - 含 `debug`（任一片段分类为 `debug`）→ 「包含 debug（流水线默认跳过 debug 用例），请确认已通知团队」。
- `＋ 添加预设`：追加空行并聚焦；已有 8 行时禁用。
- 修改人：默认读 `localStorage['lastModifierName']`，保存成功后写回。原因：必填。
- 「恢复内置默认」：把行替换为 `APP_CONFIG.defaultQuickPresets`（不立即保存）。
- 「修改记录」：打开 19.5 的历史对话框（只看 `quickPresets`）；关闭后回到编辑器需重新打开（同一时间只开一个对话框）。
- 保存前客户端校验（不通过时在底部显示 `--warn-fg` 错误原文，不关闭）：任一行为空 → 「第 {n} 行为空」；含空白字符 → 「第 {n} 行不能包含空格」；以 `-` 开头 → 「第 {n} 行只需填写 Tag 表达式，不要加 --include」；重复 → 「第 {n} 行与第 {m} 行重复」；修改人或原因为空 → 「请填写修改人和原因」。
- 保存：`api.saveSettings({ section: 'quickPresets', value, baseRevision, modifier, reason, previousValue })`（`previousValue` 仅在 `baseRevision === 0` 时传，值为内置默认）。
  - 成功：关闭；Toast「快捷预设已更新」；用响应更新生效值并重新渲染预设。
  - `409`：不关闭；底部显示「{updatedBy} 于 {MM-DD HH:mm} 已修改快捷预设（原因：{reason}），为避免覆盖，请重新载入后再编辑」，主按钮变为「重新载入最新」：点击后重新 `loadSettings()` 并用最新值重填行（用户本次的修改会丢失，按钮旁提示这一点）；重填后主按钮恢复「保存」。
  - 其他失败：不关闭，底部显示错误原文；**不得**本地保存。

### 19.5 修改记录对话框（`UI.settingsHistoryDialog`）

```js
UI.settingsHistoryDialog({ title, history, section, sectionLabel })
// history：loadSettings 返回的 history；只显示 entry.section === section 的条目
```

- 每条：`{MM-DD HH:mm} · {modifier}`（悬停显示完整时间）+ 原因 + 差异（`+ {added}` 用 `.diff-add`，`- {removed}` 用 `.diff-rem`；`reordered` 为真且无增删时显示「仅调整顺序或展开设置」）。
- 没有记录时显示「还没有修改记录（当前为内置默认或尚未保存过）」。
- 只读；按钮只有「关闭」。

### 19.6 环境文件可编辑（txt 页）

#### 19.6.1 动态渲染

- `txt-generator.html` 中 `#environmentSelector` 改为**空容器**（不再写死 19 个文件），初始内容为一行 `field-note`「正在加载环境文件列表…」。
- `config-generator.js` 按生效值渲染，生成的 DOM **必须与 v1.1 的静态结构一致**（9.7）：

```html
<div class="env-group" data-env="{id}">
  <div class="env-head">
    <button class="env-toggle" type="button" data-env-toggle="{id}">
      <span class="env-caret">▾ 或 ▸</span><span>{name}</span>
    </button>
    <button class="btn-ghost" type="button" data-env-batch="{id}">Select Default | Select All</button>
  </div>
  <div class="env-body" [hidden 当 expanded 为假]>
    <label class="file-chip[ variant]"><input type="checkbox" data-file="{文件名}"><span>{文件名}</span></label>
    …
  </div>
</div>
```

- 批量按钮逻辑泛化（替换 9.7 的写死逻辑）：
  - `batch: 'default'`：若本组 `isDefault` 文件已全部勾选 → 本组全部取消；否则 → 本组全部取消后只勾选 `isDefault` 文件。
  - `batch: 'all'`：本组已全部勾选 → 全部取消；否则 → 全部勾选。
- **重新渲染时保留已选文件**（初始化时服务器设置返回、Refresh、保存编辑后都会重新渲染）：
  - 先记下 `selectedFiles`；渲染后，凡是名字在 `selectedFiles` 中的复选框设为勾选；
  - 已不在新列表中的已选文件**继续保留在 Selected Files 中**（作为自定义文件处理，不得静默丢弃）；
  - 之前作为自定义文件添加、现在出现在列表中的文件，变为勾选的复选框，不重复。
  - 然后调用现有 `_syncFileSelectionFromCheckboxes()`。
- 自定义文件名校验中的「不能与预置文件重名」改为按**当前生效列表**判断。
- 「3. Environment Files」标题行右侧：

```html
<span class="block-head-right">
  <span id="envUpdatedNote" class="opt-label" hidden></span>
  <button id="btnEditEnvFiles" class="btn-ghost" type="button">编辑列表</button>
</span>
```

  - `#envUpdatedNote`：服务器有记录时显示「更新于 {MM-DD} · {updatedBy}」，`title` 为原因；否则隐藏。
  - `#btnEditEnvFiles`：不可编辑时禁用，`title`「服务器不可用，无法编辑团队默认设置」；可编辑时 `title`「编辑环境文件列表（全组共用）」。
- 左栏 `Refresh` 一并调用 `loadSettings()`，按新生效值重新渲染环境文件（保留已选文件）。

#### 19.6.2 编辑对话框「编辑环境文件列表」

```text
┌ 编辑环境文件列表 ──────────────────────────────────────────────────┐
│ 环境文件列表为全组共用，保存后所有人刷新页面即可看到。                          │
│ ┌ 分组 1 ───────────────────────────────────────────── ↑ ↓ × ┐   │
│ │ 名称 [AT Environment   ]  批量按钮 [Select Default ▾]  ☑ 默认展开 │   │
│ │   [104.txt          ]  ☑ 默认  ☐ 变体   ↑ ↓ ×                   │   │
│ │   [104_25_4bmr.txt  ]  ☐ 默认  ☑ 变体   ↑ ↓ ×                   │   │
│ │   [＋ 添加文件]                                                 │   │
│ └──────────────────────────────────────────────────────────┘   │
│ [＋ 添加分组]                                                       │
│ 修改人 * [        ]   原因 * [                         ]             │
│ [恢复内置默认] [修改记录]                               [取消] [保存]   │
└───────────────────────────────────────────────────────────────┘
```

- 宽 720px；主体可滚动。每个分组一张卡片（`--bg-rail` 底、1px `--border-hairline`、10px 圆角）。
- 分组字段：名称（必填）、批量按钮（下拉：`Select Default` 对应 `default`、`Select All` 对应 `all`）、默认展开（复选框）；卡片右上角 `↑` `↓` `×`（删除分组前用行内确认：按钮变为「确认删除？」再点一次才删，不再弹第二个对话框）。
- 文件行：文件名输入框（等宽，`maxlength=50`；失焦时若不以 `.txt` 结尾自动补 `.txt`，与自定义文件一致）、`默认`（仅 `batch: 'default'` 时可用，否则禁用并取消勾选）、`变体`、`↑` `↓` `×`。
- `＋ 添加文件`：在该组末尾追加空行并聚焦。`＋ 添加分组`：追加新分组（`id` 按 19.2.1 生成，名称为空，`batch: 'all'`，`expanded: false`，含 1 个空文件行）。
- 修改人、原因、「恢复内置默认」（替换为 `APP_CONFIG.defaultEnvGroups`）、「修改记录」（只看 `envGroups`）、保存、409、其他失败的处理与 19.4.2 **完全相同**（Toast 文案改为「环境文件列表已更新」）。
- 保存前客户端校验（规则同 19.2.2，错误显示在底部，定位到具体分组和行）：
  - 「分组 {g} 名称为空」「分组名称 {name} 重复」；
  - 「分组 {g} 至少需要 1 个文件」「分组 {g} 使用 Select Default，至少勾选 1 个默认文件」；
  - 「分组 {g} 第 {n} 行文件名不合法（需以字母或数字开头、以 .txt 结尾、不超过 50 字符）」；
  - 「文件 {name} 在多个分组中重复」（不区分大小写）；
  - 超出上限：「最多 10 个分组 / 每组最多 40 个文件 / 合计最多 200 个文件」；
  - 修改人或原因为空。
- 保存成功后按 19.6.1 重新渲染并保留已选文件。

### 19.7 存储键与 `check_frontend.js`

- 新增存储键 `ts.settings.cache`（localStorage，`{ version: 1, savedAt, sections, history }`，`api-client.js` 写、两页读）。
- `check_frontend.js`：
  - **A4（更新）**：`tag-selector.html` 增加 `btnEditPresets`；`txt-generator.html` 增加 `btnEditEnvFiles`、`envUpdatedNote`。
  - **A5（替换）**：在 Node 中用 `vm` 执行 `config.js`（提供最小 `window` / `location` / `localStorage` 桩），断言 `defaultEnvGroups` 拍平后的文件名与 9.7 的 19 个文件**顺序和名称完全一致**；`at` 组 `batch: 'default'`、`expanded: true`、默认文件恰为 `104.txt` / `105.txt` / `106.txt`；4 个变体文件为 `104_25_4bmr.txt`、`1022l_105.txt`、`106_sec.txt`、`1022m_106.txt`；`data`、`ces-ptp` 组为 `batch: 'all'`、`expanded: false`。同时断言 `txt-generator.html` 中**不再**出现 `data-file="`。
  - **A16（新增）**：`defaultQuickPresets` 的 `expr` 依次为 `VDP_CI`、`ci_nightANDdata1`、`ci_nightANDdata2`、`regressionANDdata1`；`script.js` 中不再出现 `QUICK_PRESETS`；两页 `#composerModeSwitch` 内按钮文字为 `include` / `exclude`，且都存在 `class="composer-sep"`。

### 19.8 执行步骤（接在 18.10 之后）

**每一步完成后先跑该步的检查，通过后再进入下一步。**

#### 第 15 步：准备

1. 通读第 19 节；`git -C "b:\company_workspace\TagSelector\TagSelector" status --short` 记录状态（v1.0 / v1.1 改动均未提交，属正常，不要还原）。
2. 确认 `server\venv` 仍可用（18.10 第 7 步已建好）：`server\venv\Scripts\python.exe -c "import flask, flask_cors, requests"`。不可用时按 18.10 第 7 步重建（只有 `pip install` 那一条联网执行）。

#### 第 16 步：设置数据层与后端

1. `config.js` 按 19.2.1 新增两个默认值。
2. `server/api_server.py` 按 19.2.2 实现两个接口与 `/status`、`/backup` 增补。
3. `server/test_api_local.py` 增加 19.9.3 的 C1–C9。
4. `api-client.js` 按 19.2.3 新增方法。
5. 用 scratch 中的驱动脚本（可复用 `scratch/run_backend_tests.py`）在临时 `DATA_DIR` 下运行全部后端用例。

**检查**：`python -m py_compile server/api_server.py server/test_api_local.py` 通过；`test_api_local.py` 全部通过（含 B1–B10、C1–C9）；`server/data/` 未被改动；`node scripts/check_frontend.js` 中 A1、A14 通过。

#### 第 17 步：共用层

`ui-common.js` 新增 `UI.settingsHistoryDialog`（19.5）；`styles.css` 增加 19.3 的模式文字与分隔线、编辑器通用样式（行布局、提醒行、卡片）；仍不得有裸十六进制颜色。

**检查**：`node scripts/check_frontend.js` 通过（A10、A11 不回退）。

#### 第 18 步：选择器页

`tag-selector.html`：模式文字与分隔线（19.3）、`#btnEditPresets`；`script.js`：删除写死的 `QUICK_PRESETS`，预设改为读取生效值（19.2.4、19.4.1），实现预设编辑器（19.4.2）。

**检查**：S1–S19 不回退；S20–S24 通过。

#### 第 19 步：txt 页

`txt-generator.html`：模式文字与分隔线、`#environmentSelector` 改为空容器、第 3 区标题行右侧元素；`config-generator.js`：动态渲染与保留已选（19.6.1）、环境文件编辑器（19.6.2）、Refresh 刷新设置；`config-generator.css`：编辑器与说明样式。

**检查**：T1–T19 不回退（T4、T5 在内置默认下结果不变）；T20–T25 通过。

#### 第 20 步：自检与文档

`check_frontend.js` 按 19.7 更新 A4、A5，新增 A16；`README.md`、`docs/DEPLOYMENT.md` 增加 `/loadSettings`、`/saveSettings`、`settings.json`、备份清单与「团队默认设置」说明。

**检查**：A1–A16 全部通过；R1–R6 不回退。

#### 第 21 步：总验收

在 `scratch/e2e_v11_verify.js` 基础上扩展（或另写 `scratch/e2e_v12_verify.js`）：HTTP（连本机真实后端）与 `file://` 各完整跑一遍 15.2、18.11.2、19.9.2 全部场景；后端用例全跑；按 15.3 + 18.11.4 + 19.9.4 写交付说明。18.9 的全部要求（真实点击、禁止调用内部方法、G3 同时统计 `console.error`、如实标注验证程度）继续适用。

### 19.9 v1.2 验收清单

#### 19.9.1 自动检查

A1–A15 不回退；A4、A5 按 19.7 更新；新增 A16（19.7）。

#### 19.9.2 浏览器场景

**选择器页**

| # | 操作 | 期望 |
|---|---|---|
| S20 | 打开页面，查看编辑框底部 | 模式切换文字为 `include` / `exclude`（等宽字体）；切换按钮与预设之间有竖分隔线；悬停提示为中文说明；重跑 S15 / S16 结果不变 |
| S21 | 后端可用：点 `✎` → 加一行 `VDP_NA`、删除 `ci_nightANDdata2`、把 `VDP_NA` 上移到第 2 位 → 填修改人和原因 → 保存 | `VDP_NA` 行出现环境约束提醒但**可以保存**；Toast「快捷预设已更新」；预设行变为 `+ VDP_CI` `+ VDP_NA` `+ ci_night&data1` `+ regression&data1`；`✎` 的 `title` 显示修改人与原因；点「修改记录」看到 `+ VDP_NA`、`- ci_nightANDdata2`、修改人和原因；用**独立浏览器 profile** 打开选择器页，预设与上述一致 |
| S22 | 两个独立 profile 同时打开预设编辑器；A 保存成功后 B 再保存 | B 收到 409 提示（含 A 的修改人和原因），对话框不关闭，服务器上仍是 A 的版本；B 点「重新载入最新」后行被替换为 A 的版本，主按钮恢复「保存」 |
| S23 | 编辑器中点「恢复内置默认」→ 填原因 → 保存 | 行恢复为 4 个内置预设；保存后预设行与 v1.1 完全一致；修改记录新增一条 |
| S24 | 后端不可用（`?api=` 指向不可用地址）分别在有缓存、无缓存（清空 `ts.settings.cache`）时打开 | 有缓存：显示缓存的预设；无缓存：显示 4 个内置预设；两种情况 `✎` 都禁用且 `title` 说明原因；预设点击功能正常 |

**txt 页**

| # | 操作 | 期望 |
|---|---|---|
| T20 | 后端可用：点「编辑列表」→ Data 组加 `2800.txt`；新增分组 `Lab Environment`（`Select All`、默认展开）含 `lab1.txt`；AT 组取消 `105.txt` 的「默认」→ 填修改人和原因 → 保存 | Toast「环境文件列表已更新」；第 3 区按新列表渲染，`Lab Environment` 默认展开；AT `Select Default` 只勾选 104 / 106；Data `Select All` 勾选 8 个；`#envUpdatedNote` 显示「更新于 {MM-DD} · {修改人}」；独立 profile 打开 txt 页看到同样的列表 |
| T21 | 编辑器中：在 Data 组再加 `104.txt`；把某文件名改为 `a/b.txt`；把 AT 组所有「默认」取消；分组名留空，分别点保存 | 每种情况都在底部显示对应错误原文并定位到分组和行，对话框不关闭，服务器数据不变 |
| T22 | 先勾选 `2100.txt` 并通过自定义输入添加 `108.txt`；然后编辑列表：删除 `2100.txt`、在 Data 组加入 `108.txt` → 保存 | Selected Files 仍含 `2100.txt`（作为自定义文件，无复选框）和 `108.txt`（变为 Data 组中已勾选的复选框，不重复）；生成的文件数不变 |
| T23 | 保存 T20 后，在自定义文件名框输入 `2800` | `Add File` 禁用（已是预置文件） |
| T24 | 后端不可用，分别在有缓存、无缓存时打开 txt 页 | 有缓存：按缓存渲染；无缓存：按 19 个内置文件渲染；「编辑列表」禁用且 `title` 说明原因；勾选文件、Download Local 生成正常 |
| T25 | 两个独立 profile 同时编辑环境文件列表，A 先保存、B 后保存；之后 B 点「修改记录」 | B 收到 409，处理同 S22；修改记录列出 A 的修改（含 `Data Environment / 2800.txt` 等拍平后的差异行） |

#### 19.9.3 后端用例（`server/test_api_local.py`）

| # | 用例 | 期望 |
|---|---|---|
| C1 | `GET /loadSettings`（初始） | `200`，两个板块都是 `null`，`history: []` |
| C2 | 保存 `quickPresets`（`baseRevision: 0`，带 `previousValue` 为 4 个内置预设，新值去掉 `ci_nightANDdata2`、加 `VDP_NA`） | `200`，`revision: 1`；`history[0]` 的 `added == ['VDP_NA']`、`removed == ['ci_nightANDdata2']`、`modifier` 和 `reason` 正确 |
| C3 | 再次用 `baseRevision: 0` 保存 `quickPresets` | `409`，`current.revision == 1`；服务器数据不变 |
| C4 | `quickPresets` 非法：9 项；`expr` 为空；`expr` 含空格；以 `-` 开头；有重复 | 均为 `400` |
| C5 | `quickPresets` 含 `VDP_NA` 与 `ci_nightANDdebug`（正确的 `baseRevision`） | `200`（不拦截） |
| C6 | `envGroups` 合法保存（`baseRevision: 0`，内置默认基础上 Data 组加 `2800.txt`） | `200`，`revision: 1`；`history[0].added` 含 `Data Environment / 2800.txt` |
| C7 | `envGroups` 非法：文件名 `a/b.txt`；两组重复 `104.TXT`（大小写不同）；某组 0 个文件；`batch: 'default'` 无默认文件；`batch` 为 `xyz`；组名重复；11 个分组 | 均为 `400` |
| C8 | 缺 `modifier`；缺 `reason`；`section` 为 `foo` | 均为 `400` |
| C9 | 板块独立：C6 之后 `quickPresets.revision` 仍为 C5 后的值；连续保存 31 次后 `history` 长度为 30 且新的在前；`/status` 含 `settingsExists: true`；`/backup` 的文件列表含 `settings_` 开头的文件 | 全部满足 |

#### 19.9.4 交付说明追加项

1. C1–C9 的运行结果（附命令）。
2. 19.9.2 每个场景在 HTTP 与 `file://` 下的结果，标注「已验证 / 部分验证（写明缺什么）/ 未验证」。
3. 用 `git status` 确认 `server/data/settings.json`、`server/venv/`、scratch 脚本均未进入跟踪。

### 19.10 v1.2 新增禁止事项

1. **不得**在服务器保存失败时把团队默认设置存到本地，或提示成功。
2. **不得**在 409 冲突时自动覆盖服务器上的版本。
3. **不得**因环境约束 Tag 或 `debug` 阻止保存快捷预设（只提醒，D-13）。
4. **不得**在环境文件列表重新渲染时静默丢弃用户已选的文件。
5. **不得**改变内置默认值（19.2.1 必须与 v1.1 的 4 个预设和 19 个文件逐字一致）。
6. **不得**改动 `rf-engine.js`、`suite-tag-tree.html`、现有后端接口和 `DataAPIServlet.java`。


---

## 20. v1.3 增量变更（2026-11-30 确认）

> 本节为「基于 `rf-insight` Atomic P 原子基准的运行时间预估与多环境基准切换」增量规范。**本节与前文（含第 18、19 节）冲突时以本节为准**。执行步骤见 20.7，验收见 20.8。
>
> 执行者仍须遵守第 0 节：本节没写到的，**先问用户，不要自创**。**本轮不创建 109 定时同步 Jenkins Job**（由另一条任务线负责），本轮交付完整的耗时采集脚本、数据协议、后端兜底接口、估算引擎与双页面展示能力，并为后续 Jenkins Job 预留标准化 CLI 接口。

### 20.0 决策记录（用户已确认）

基于 2026-11-30 办公网只读实测（`rf-insight` `10.91.90.27:18080/api/live/atom-baseline`，19 个 `test_suite` job 实测压缩 JSON 650.8 KB / gzip 231.9 KB，与最新 `test_suite` 树逐字对齐）：

| # | 决定 |
|---|---|
| D-15 | **唯一主数据源**：采用 `rf-insight` 的 **`live.eta_atom_baseline`**（Atomic P 原子基准，`GET http://10.91.90.27:18080/api/live/atom-baseline?job_name=<job>`）。禁止使用 `public.tag_stats`、`live.tag_baseline` 或 `live.suite_baseline`。 |
| D-16 | **离线静态单包架构**：采集脚本在构建期拉取并对齐生成独立静态包 `data/duration-baseline.json` + `data/duration-baseline.js`，与 `data/suite-tags.{json,js}` **解耦**（不改动 `suite-tags.json` 结构）。前端零 CORS 依赖、零额外请求，保持 `file://` 离线可用。 |
| D-17 | **仅限 `test_suite` 框架的 Job**：只纳入 `suite_framework === "test_suite"` 的受控 job，严格排除 `sanity_v8`（`104`/`105`/`106` 系列）与 `legacy`（`ces`/`ptp1588` 系列），并自动剔除 0 匹配的退役 job（如 `data2_2300`）。 |
| D-18 | **支持按测试床 Job 切换且零性能损耗**：前端通过 `Int32`/`Float64` 类型数组按确定性节点下标 O(1) 累加，严禁跨 job 混算平均。**默认参考基准暂定 `at_1100N_236`**（配置在 `config.js` 中，后续可单行修改），用户手动切换后由 `localStorage` 记住偏好。 |
| D-19 | **Atomic P 互斥求和公式**：`总时长 = Σ(命中 Case) + Σ(命中路径上唯一祖先 Suite（含 Root）的 setup + teardown)`；`0ms` 为合法观测值（含 `skip_zero`），与缺失（`null`/`-1`）严格区分。 |
| D-20 | **诚实口径与 4 条生产防误导护栏**：<br>① **0 用例覆盖严禁显示耗时**：`matchedCaseCount === 0` 时不得仅用 Root Setup 拼出虚假时长，必须提示「未运行过所选 N 条用例」并推荐最高覆盖率替代 job；<br>② **低覆盖警示**：覆盖率 `< 50%` 时标警告态、强制 `≥` 前缀并提示「仅为局部下界」及切换建议；<br>③ **Root Setup / 升级开关诚实显示**：无 Root 基准的 job（如 `233_setup`/`234_setup`/`249_setup`）明确标「不含 Root 初始化/升级耗时」；「含升级」开关仅对同时有 `default` 与 `ftp:false` Root 基准的 job 启用；<br>④ **特殊来源透明**：当命中用例含 `skip_zero` 或 `fail_fallback` 时在明细中如实展示计数（为 0 不展示）。 |
| D-21 | **快照一致性护栏（`treeHash`）**：`duration-baseline` 携带 `snapshotRef.treeHash`（FNV-1a 32-bit），前端与当前 `suite-tags` 树比对不一致时显式进入 `stale` 态拒绝按错位下标估算。 |
| D-22 | **空占位符零 404 策略**：仓库默认自带空占位文件 `data/duration-baseline.json` 与 `data/duration-baseline.js`（`empty: true`），在办公网生成真实基准前保证 HTTP 与 `file://` 均 **0 条 404 报错**，且 UI 优雅隐藏耗时区块；生成真实文件覆盖后无需改代码即自动亮起。 |

### 20.1 改动文件

| 文件 | 动作 |
|---|---|
| `scripts/fetch_duration_baseline.py` | **新增**：从 `27:18080/api/live/atom-baseline` 拉取 `test_suite` 家族 job、按 RF `TestSuite.from_file_system()` 对齐 `suite-tags.json` 下标、压缩输出 `data/duration-baseline.{json,js}`（20.2.3） |
| `scripts/test_fetch_duration_baseline.py` | **新增**：离线单元测试 F1–F6（临时 RF 套件 + 本地 mock HTTP 服务 + 与 Node `treeHash` 一致性核对，20.8.4） |
| `data/duration-baseline.json`、`data/duration-baseline.js` | **新增**：初始空占位符（20.2.2），办公网运行采集脚本后覆盖为真实基准 |
| `config.js` | 新增 `durationDataUrl` 与 `duration` 配置块（`defaultJob: 'at_1100N_236'` 等，20.2.4）；已有字段不改 |
| `rf-engine.js` | `buildModel()` 新增确定性下标与 `treeHash`（20.3.1）；新增 `computeTreeHash`、`compileDurationModel`、`estimateDuration`、`estimateForTxtFiles`、`formatDuration`（20.3.2–20.3.5）；不改变既有导出函数签名与返回值结构 |
| `api-client.js` | **只新增** `loadDurationBaseline()`（20.2.6）；已有方法一行不改 |
| `server/api_server.py` | **只新增** `DURATION_BASELINE_FILE`、`GET /jenkins/109/api/durationBaseline`、`/status` 增补 `durationBaselineExists`（20.2.5）；已有接口一行不改 |
| `server/test_api_local.py` | 新增 D1–D3（20.8.3） |
| `tag-selector.html`、`script.js`、`styles.css` | 新增 `#durationCard`、`#liveDurationHint`、预估耗时渲染与 job/升级切换逻辑（20.4） |
| `txt-generator.html`、`config-generator.js`、`config-generator.css` | 新增 `#txtDurationBox`、按已选 `.txt` 逐环境预估耗时渲染与升级开关（20.5） |
| `deploy/deploy-to-jenkins.sh`、`deploy/jenkins-deploy.yml` | 同步部署 `data/duration-baseline.{json,js}`；修正 `deploy-to-jenkins.sh` 默认 `JENKINS_HOME` 为 `/home/enm/jenkins`（20.6.2） |
| `scripts/check_frontend.js` | 更新 A4、A14；新增 A17–A20（20.6.3） |
| `README.md`、`docs/DEPLOYMENT.md` | 增补耗时基准采集脚本、`DURATION_BASELINE_FILE`、`/durationBaseline` 接口与部署文件清单 |
| **不改** | `tokens.css`、`suite-tag-tree.html`、`ui-common.js`、`data/suite-tags.{json,js}`、`scripts/extract_suite_tags.py`、`scripts/verify_suite_tags.py`、`scripts/build_suite_tag_tree.py`、`server/DataAPIServlet.java` |

### 20.2 数据协议、快照对齐与采集脚本

#### 20.2.1 确定性下标与 `treeHash` 约定（Python 与 JS 逐字节一致）

为避免目录/文件排序差异，**全部节点下标均以 `data/suite-tags.json` 的 DFS 先序遍历顺序为唯一权威**：

1. **下标分配**：
   - `suiteIdx = 0`：固定代表根节点 `source`（如 `test_suite`）。
   - 按顺序递归遍历 `rawData.t`：
     - 每遇到一个目录节点（`rawNode.length < 4`）或 `.robot` 文件节点（`rawNode.length >= 4`），分配递增的 `suiteIdx`（从 `1` 开始）。
     - 若为文件节点，随后遍历其 `rawNode[2]` 中的每个用例，分配递增的 `caseIdx`（从 `0` 开始，严格等于 `model.allCases` 的数组下标）；每个用例记录 `ancestorSuiteIdxs = [0, ..., 当前文件 suiteIdx]`。
     - 若为目录节点，先分配自身 `suiteIdx`，再按顺序递归其子节点 `rawNode[2]`。
2. **`treeHash`（FNV-1a 32-bit UTF-8，8 位小写十六进制）**：
   - 初始值 `h = 0x811c9dc5`，素数 `0x01000193`。
   - 按上述完全相同的 DFS 顺序依次喂入 UTF-8 字节串：
     - 根：`"R:" + (rawData.source || "test_suite") + "\n"`
     - 每个目录/文件节点：`"S:" + nodeName + "\n"`
     - 每个用例节点：`"C:" + caseName + "\n"`
   - 每字节：`h = ((h ^ byte) * 0x01000193) >>> 0`（Python 为 `((h ^ b) * 0x01000193) & 0xFFFFFFFF`）。
   - 输出 8 位零填充小写十六进制字符串（如 `"3f9a10c4"`）。
   - **JS 实现不得依赖 Node 专有 API**（浏览器与 Node 均支持 `TextEncoder`，亦可配纯 JS UTF-8 编码兜底）。

#### 20.2.2 `data/duration-baseline.{json,js}` 压缩协议与空占位符

**真实基准格式（`schemaVersion: 1`）**：

```jsonc
{
  "schemaVersion": 1,
  "generated": "2026-11-30T04:12:00",
  "sourceApi": "http://10.91.90.27:18080/api/live/atom-baseline",
  "snapshotRef": {
    "generated": "2026-11-24T15:31:17",
    "source": "test_suite",
    "suiteCount": 1267,             // 含 root(0) 在内的全部 suite/subsuite/file 总数
    "caseCount": 8963,              // 全部 case 数（含 debug）
    "runnableCount": 8058,          // 不含 debug 的可执行 case 数
    "treeHash": "3f9a10c4"          // 见 20.2.1
  },
  "defaultJob": "at_1100N_236",
  "txtJobMap": {                    // 小写 .txt 文件名 → 按 seq 排序的有效 test_suite job 列表
    "2100.txt": ["data1_2100A_228", "data2_2100A_245", "data2_2100A_231"],
    "2300.txt": ["data2_2300_167", "data2_2300_230", "data1_2300_232"],
    "2400.txt": ["data2_2400A_227", "data2_2400A_221"],
    "2507.txt": ["data2_2507A_222"],
    "2714.txt": ["data1_2714A_241", "data2_2714A_229"],
    "2120.txt": ["data1_2120_117"],
    "vdp88.txt": ["data2_vdp_88"],
    "233.txt": ["233_setup"],
    "234.txt": ["234_setup"],
    "249.txt": ["249_setup"],
    "1100n.txt": ["at_1100N_236"],
    "1022m.txt": ["at_1022M_237"]
  },
  "nonTestSuiteTxts": {             // 小写 .txt 文件名 → 框架标识（用于 txt 页精确区分非 test_suite）
    "104.txt": "sanity_v8",
    "105.txt": "sanity_v8",
    "106.txt": "sanity_v8",
    "104_25_4bmr.txt": "sanity_v8",
    "1022l_105.txt": "sanity_v8",
    "106_sec.txt": "sanity_v8",
    "1022m_106.txt": "sanity_v8",
    "105_patch.txt": "sanity_v8",
    "106_patch.txt": "sanity_v8",
    "ces.txt": "legacy",
    "ces(10).txt": "legacy",
    "ptp1588.txt": "legacy",
    "ptp1588(10).txt": "legacy",
    "ptp1588_2104.txt": "legacy"
  },
  "jobs": {
    "at_1100N_236": {
      "group": "AT CI_Night",
      "testLevel": "ci_night",
      "txt": "1100N.txt",
      "seq": null,
      "recomputedAt": "2026-11-30T03:42:10+08:00",
      "stats": {
        "matchedRunnable": 7400,
        "totalRunnable": 8058,
        "matchedSuites": 1100,
        "totalSuites": 1267,
        "failFallbackCount": 25,
        "skipZeroCount": 9
      },
      "root": [1399000, null],      // [root_setup_default_ms | null, root_setup_ftp_false_ms | null]
      "s": [                        // [suiteIdx, setup_ms | null, teardown_ms | null]（仅含非全空项）
        [0, 1399000, 1200],
        [1, 0, 0]
      ],
      "c": [0, 12450, 1, 8300],     // 扁平步长 2 数组：[caseIdx, ms, caseIdx, ms, ...]
      "ff": [15, 42],               // source_kind === 'fail_fallback' 的 caseIdx（空时省略）
      "sz": [108, 209]              // source_kind === 'skip_zero' 的 caseIdx（空时省略；c 中 ms=0）
    }
  }
}
```

**`data/duration-baseline.js` 封装格式**（与 `data/suite-tags.js` 一致）：

```js
// Generated by scripts/fetch_duration_baseline.py — do not edit manually
window.DURATION_BASELINE_DATA = <json-blob-with-escaped-lt>;
```

**仓库初始空占位符（D-22，逐字使用）**：
- `data/duration-baseline.json`：`{"schemaVersion":1,"empty":true,"jobs":{}}`
- `data/duration-baseline.js`：
  ```js
  // Placeholder generated for TagSelector v1.3 — run scripts/fetch_duration_baseline.py in office to populate
  window.DURATION_BASELINE_DATA = {"schemaVersion":1,"empty":true,"jobs":{}};
  ```

#### 20.2.3 采集与对齐脚本（`scripts/fetch_duration_baseline.py`）

仅依赖 Python 3 标准库 + `robotframework`（无新增 pip 包）。

**CLI 接口**：

```bash
python scripts/fetch_duration_baseline.py \
  --suite-dir <path/to/Case/test_suite> \
  --suite-tags data/suite-tags.json \
  --out-data-dir data \
  [--api-base http://10.91.90.27:18080/api/live/atom-baseline] \
  [--registry <path/to/registry_snapshot.json>] \
  [--job-config <path/to/job_config.json>] \
  [--default-job at_1100N_236] \
  [--timeout 60] \
  [--keep-on-error]
```

**实现要求（MUST）**：

1. **绕过代理**：访问 `--api-base` 必须使用 `urllib.request.build_opener(urllib.request.ProxyHandler({}))`，避免办公网 `http_proxy` 拦截 `10.91.90.27`。
2. **受控名单与 `.txt` 映射**：
   - 若传入 `--registry`（`registry_snapshot.json`），读取 `jobs` 并只保留 `suite_framework == "test_suite"`；若同时或单独传入 `--job-config`（`job_config.json`），提取各 job 的 `txt`、`seq`、`test_level`，并生成 `txtJobMap`（同 `.txt` 按 `(seq is None, seq or 999, job_name)` 排序）与 `nonTestSuiteTxts`（含 `CES(10).txt`/`PTP1588(10).txt` 变体兜底）。
   - 脚本内置一份 33-job 元数据常量（与 `rf-insight/config/job_config.json` & `scripts/registry_snapshot.json` 2026-11-30 版一致）作为未传参数时的默认值，方便独立运行。
3. **无排序漂移的精确路径映射**：
   - 调用 `TestSuite.from_file_system(suite_dir)`（重定向 stdout/stderr 抑制无关告警），遍历得到字典 `rel_path -> rf_suite_path`（其中 `rel_path = os.path.relpath(str(s.source), suite_dir).replace("\\", "/")`，根为 `"."`，`rf_suite_path` 为 `\x1f` 拼接的 `suite.name` 链）。
   - 按 20.2.1 顺序遍历 `--suite-tags`（`suite-tags.json`），由目录/文件名拼出 `rel_path` 查表取得对应 `rf_suite_path`，同时分配 `suiteIdx` / `caseIdx` 并计算 `treeHash`。若 `suite-tags.json` 与 `suite_dir` 存在局部文件增减导致个别 `rel_path` 查不到，打印警告并跳过该节点，不得崩溃。
   - 同一文件内重名 case（如 `60_LAG/090_LAG/9934.Verify_PP_ports_2714-7.2T_dh400_16mr.robot` 中 1 组重名）：将匹配到的 `ms` 与来源标记同时写入该组所有 `caseIdx`。
4. **原子提取规则（与 `rf-insight` 一致）**：
   - `atom_kind == 'case'`：优先取 `condition_key == 'default'`；`baseline_ms` 允许 `0`（仅过滤 `None` 或 `< 0`）；按 `source_kind` 记录 `ff` / `sz`。
   - `atom_kind == 'suite_setup'` / `'suite_teardown'`：非 root 取 `condition_key == 'default'`；root（`suite_path` 不含 `\x1f`）额外区分 `default` 与 `ftp:false` 写入 `root: [def_ms, ftp_false_ms]`。
   - `recomputedAt`：取该 job 返回行中最大的 `recomputed_at` 字符串。
5. **过滤 0 匹配 job**：若某 job 的 `matchedRunnable == 0`（如退役的 `data2_2300`），打印 `[skip] <job>: matchedRunnable=0` 且不写入 `jobs` 与 `txtJobMap`。
6. **原子写盘与 `--keep-on-error`**：
   - 必须先写临时文件再 `os.replace()` 覆盖目标 `duration-baseline.json` 与 `duration-baseline.js`（`<` 转义为 `\u003c`）。
   - 若所有 `test_suite` job 请求均失败或有效 job 数为 0：
     - 未传 `--keep-on-error`：退出码 `1`，不覆写旧文件；
     - 传入 `--keep-on-error`：保留现有 `duration-baseline.{json,js}` 不动，打印明确 `WARN` 摘要并以退出码 `2` 退出（供未来 Jenkins Job 标 `UNSTABLE` 而不阻断 `suite-tags` 发布）。
   - 单个 job 请求失败而其他 job 成功时，记录 `WARN` 并继续产出剩余 job。
7. **控制台汇总输出**：打印每个 job 的 `matchedRunnable/totalRunnable`、总耗时与输出文件字节数。

#### 20.2.4 `config.js` 扩展

在 `APP_CONFIG` 中紧接 `suiteDataUrl` 后新增：

```js
durationDataUrl: 'data/duration-baseline.json',
duration: {
    defaultJob: 'at_1100N_236',
    lowCoverageThreshold: 0.5
},
```

#### 20.2.5 后端兜底接口（`server/api_server.py`）

与 `/suiteTags` 完全对称，**只新增、不改现有任何接口**：

- 常量：
  ```python
  DURATION_BASELINE_FILE = os.environ.get(
      'DURATION_BASELINE_FILE',
      os.path.join(REPO_ROOT, 'data', 'duration-baseline.json')
  )
  ```
- 接口：`GET /jenkins/109/api/durationBaseline`
  - 文件存在且合法 JSON：`200 { "success": true, "data": <json> }`
  - 文件不存在：`404 { "error": "未找到耗时基准文件", "path": DURATION_BASELINE_FILE }`
  - 异常：`500 { "error": "..." }`
- `GET /jenkins/109/api/status`：增加 `'durationBaselineExists': os.path.exists(DURATION_BASELINE_FILE)`（只增字段，不删改既有字段）。
- `/backup` **不**需要备份 `DURATION_BASELINE_FILE`（属只读生成快照，同 `SUITE_TAGS_FILE`）。

#### 20.2.6 前端加载接口（`api-client.js`，只新增）

- `constructor` 中读取 `this.durationDataUrl = cfg.durationDataUrl || 'data/duration-baseline.json';`。
- 新增方法：

```js
async loadDurationBaseline()
  // 三级静默降级（绝不抛异常阻断页面初始化）：
  // 1) HTTP/HTTPS 且有 durationDataUrl：GET `${this.durationDataUrl}?t=${Date.now()}`
  //    若返回 schemaVersion === 1 对象（含 empty: true 占位符）→ { data, source: 'static-json' }
  // 2) HTTP/HTTPS：GET `${this.baseUrl}/durationBaseline`
  //    若 res.data 合法 → { data: res.data, source: 'api' }
  // 3) 离线 / file:// 或上述均失败：若 window.DURATION_BASELINE_DATA 合法
  //    → { data: window.DURATION_BASELINE_DATA, source: 'inline-bundle' }
  // 4) 均不可用 → { data: null, source: 'none' }
```

- 特别约定：若第 1 步拉到的静态文件是 `empty: true` 空占位符，而第 2 步后端 API 返回了**非空**的真实基准（`!res.data.empty && Object.keys(res.data.jobs || {}).length > 0`），**允许第 2 步覆盖空占位符**（便于 109 通过环境变量 `DURATION_BASELINE_FILE` 单独挂载实时文件）。第 2 步失败时仍返回第 1 步的空占位符，不报错。

---

### 20.3 核心估算引擎（`rf-engine.js`）

所有新增逻辑均为纯函数（浏览器 + Node 共用，不碰 DOM、不碰 `localStorage`）。

#### 20.3.1 `buildModel(rawData, customTaxonomy)` 增量字段

不修改任何已有字段名、语义与统计值（确保 A8 / A9 零回退），仅增量挂出：

- `model.treeHash`：按 20.2.1 算出的 8 位小写十六进制 FNV-1a 哈希。
- `model.suiteCount`：含 root(`0`) 在内的全部 suite/subsuite/file 节点总数。
- 每个目录/文件节点增加 `node.suiteIdx`（从 `1` 开始的连续整数；root 为 `0`）。
- 每个 case 节点增加：
  - `caseNode.caseIdx`（从 `0` 开始的连续整数，等于其在 `model.allCases` 的下标）；
  - `caseNode.ancestorSuiteIdxs`（整数数组 `[0, ..., fileNode.suiteIdx]`，从 root 到所在 `.robot` 文件的完整 `suiteIdx` 链）。

同时导出 `computeTreeHash(rawData)` 供单测与脚本对账直接调用。

#### 20.3.2 `compileDurationModel(rawDuration, suiteModel)`

```js
RFEngine.compileDurationModel(rawDuration, suiteModel)
// 返回值：
// - rawDuration 为空 / 非对象 / schemaVersion !== 1 / rawDuration.empty === true / 无有效 job
//   → 返回 null（前端视同“暂无耗时基准数据”，优雅隐藏 UI）
// - 否则返回 durationModel：
//   {
//     generated, sourceApi, snapshotRef,
//     staleMismatch: Boolean(suiteModel && snapshotRef && snapshotRef.treeHash && snapshotRef.treeHash !== suiteModel.treeHash),
//     defaultJob,
//     jobList: [ { name, group, testLevel, txt, seq, recomputedAt, stats, hasRootDefault, hasRootFtpFalse, canToggleUpgrade } ],
//     jobsByName: Map<jobName, meta>,
//     txtJobMap: { [lowerTxt]: string[] },       // 自动过滤掉不在 jobsByName 里的 job
//     nonTestSuiteTxts: { [lowerTxt]: string },
//     getCompiledJob(jobName)                     // 懒编译并缓存为 typed array（Float64Array + Uint8Array）
//   }
```

- `getCompiledJob(jobName)` 内部缓存结构（按需首次访问时构建一次，耗时 < 1 ms）：
  - `caseMs = new Float64Array(caseCount).fill(-1)`（`-1` = 无基准，`>= 0` = 合法毫秒数，含 `0`）
  - `caseFlags = new Uint8Array(caseCount)`（`0` = pass/normal，`1` = `fail_fallback`，`2` = `skip_zero`）
  - `suiteSetupMs = new Float64Array(suiteCount).fill(-1)`
  - `suiteTdMs = new Float64Array(suiteCount).fill(-1)`
  - `rootDefaultMs`: `number | null`；`rootFtpFalseMs`: `number | null`
- **边界防护**：填充 typed array 时忽略越界下标或负值毫秒，确保单个脏记录不会导致 `NaN` 或抛错。
- `jobList` 排序：按组序 `AT`（`AT CI_Night`、`AT Regression`）→ `Data1` → `Data2` → 其他；同组内按 `matchedRunnable` 降序、再按 `name` 升序。

#### 20.3.3 `estimateDuration(evalResult, durationModel, opts)`

```js
RFEngine.estimateDuration(evalResult, durationModel, {
    jobName,                  // 可选；未传或不存在时回落 defaultJob → jobList[0]
    includeUpgrade = true,    // 默认 true（含版本升级 / default）
    lowCoverageThreshold = 0.5
})
```

**返回契约**：

| `status` | 触发条件 | 关键字段 |
|---|---|---|
| `'unavailable'` | `!durationModel` 或 `durationModel.jobList.length === 0` | `{ status: 'unavailable' }` |
| `'stale'` | `durationModel.staleMismatch === true` | `{ status: 'stale', baselineSnapshotGenerated, currentSnapshotGenerated }` |
| `'empty'` | `!evalResult \|\| evalResult.matchedCount === 0` | `{ status: 'empty', jobName, jobMeta, totalCases: 0 }` |
| `'no_coverage'` | `matchedCaseCount === 0`（**D-20 坑 1 护栏**） | `{ status: 'no_coverage', jobName, jobMeta, totalCases, matchedCaseCount: 0, missingCaseCount: totalCases, coveragePct: 0, totalMs: null, suggestedJob }` |
| `'low_coverage'` | `0 < coveragePct < lowCoverageThreshold`（默认 `< 0.5`） | 完整耗时拆分 + `isLowerBound: true` + `suggestedJob`（若存在覆盖率 ≥ 0.5 或比当前高 ≥ 0.25 的更优 job） |
| `'partial'` | `coveragePct >= lowCoverageThreshold` 且（`missingCaseCount > 0 \|\| !hasRootSetup`） | 完整耗时拆分 + `isLowerBound: true` |
| `'complete'` | `coveragePct === 1 && hasRootSetup` | 完整耗时拆分 + `isLowerBound: false` |

**完整耗时拆分字段**（`low_coverage` / `partial` / `complete` 均返回）：

- `jobName`、`jobMeta`（含 `group`、`recomputedAt`、`canToggleUpgrade`、`hasRootDefault`、`hasRootFtpFalse`）
- `totalCases`、`matchedCaseCount`、`missingCaseCount`、`coveragePct`（`0..1`）
- `usedSuiteCount`、`matchedSuiteCount`
- `caseMs`、`rootSetupMs`（`number | null`）、`rootTdMs`（`number`）、`nonRootOverheadMs`（`number`）、`overheadMs`（`(rootSetupMs || 0) + rootTdMs + nonRootOverheadMs`）、`totalMs`（`caseMs + overheadMs`）
- `hasRootSetup`（`Boolean`）、`effectiveIncludeUpgrade`（实际生效的升级状态：`true` / `false` / `null`）
- `skipZeroCount`、`failFallbackCount`、`isLowerBound`
- `suggestedJob`（`null` 或 `{ jobName, matchedCaseCount, totalCases, coveragePct, hasRootSetup }`）

**`suggestedJob` 选举规则**（仅在 `no_coverage` 或 `low_coverage` 时扫描所有有效 job）：
- 对每个其他 job 仅统计其对 `evalResult.matchedCases` 的 `matchedCaseCount`（一次极快遍历，18 个 job 总耗时 < 1 ms）；
- 排序优先级：`matchedCaseCount` 降序 → `hasRootDefault` 为真优先 → `skipZero` 较少优先 → 等于 `defaultJob` 优先 → `jobName` 字典序；
- 在 `no_coverage` 下只要最优 `matchedCaseCount > 0` 即返回；在 `low_coverage` 下仅当最优 `coveragePct >= Math.max(lowCoverageThreshold, curCoveragePct + 0.25)` 时返回。

#### 20.3.4 `estimateForTxtFiles(evalResult, durationModel, fileNames, opts)`

供 `txt-generator.html` 使用，对每个 `fileName` 返回一条结构化结果：

```js
// 返回数组，顺序与 fileNames 一致，每项为：
// 1) test_suite 映射命中：
//    { fileName, kind: 'test_suite', jobName, estimate, alternatives: [{ jobName, estimate }] }
//    选主展示 job 规则：从 txtJobMap[lower] 全部有效 job 中，选 matchedCaseCount 最高者；
//    平局时按 txtJobMap 原序（即 job_config.json 的 seq 顺序）取前者。
// 2) 非 test_suite 框架（命中 nonTestSuiteTxts）：
//    { fileName, kind: 'non_test_suite', framework: 'sanity_v8' | 'legacy', label: 'Sanity_V8' | 'legacy' }
// 3) 未映射（如自定义 108.txt）：
//    { fileName, kind: 'unmapped' }
```

#### 20.3.5 `formatDuration(ms)`

| 输入 `ms` | 输出 | 示例 |
|---|---|---|
| `ms == null \|\| Number.isNaN(ms) \|\| ms < 0` | `'—'` | `'—'` |
| `ms === 0` | `'0s'` | `'0s'` |
| `0 < ms < 1000` | `'< 1s'` | `'< 1s'` |
| `totalSec = Math.round(ms / 1000)`：`< 60` | `'{s}s'` | `'42s'` |
| `60 <= totalSec < 3600` | `s === 0 ? '{m}m' : '{m}m {s}s'` | `'23m 19s'`、`'16m'` |
| `totalSec >= 3600`（`totalMin = Math.round(totalSec / 60)`） | `m === 0 ? '{h}h' : '{h}h {m}m'` | `'5h 39m'`、`'2h'` |

---

### 20.4 选择器页展示与交互（`tag-selector.html` / `script.js` / `styles.css`）

#### 20.4.1 DOM 结构（`tag-selector.html`）

1. **底部编辑框右侧轻量时长提示**（插在 `.composer-status` 内 `#btnClearComposer` 与 `#liveHitPill` 之间；**不改** `#liveHitPill` 与 `#liveHitNumber` 原有结构）：

```html
<button id="liveDurationHint" class="live-duration-hint mono tabular" type="button" hidden
        title="点击查看右侧预估耗时明细"></button>
```

2. **右栏产出区预估耗时卡片**（插在 `#outputStats` 与 `.output-cta-row` 之间）：

```html
<div id="durationCard" class="duration-card" hidden>
  <div class="duration-main-row">
    <div class="duration-value-wrap">
      <span id="durationValue" class="duration-value mono tabular">—</span>
      <span id="durationCoverage" class="duration-cov"></span>
    </div>
    <button id="btnDurationDetail" class="btn-micro" type="button" aria-expanded="false">明细 ▾</button>
  </div>
  <div class="duration-controls-row">
    <select id="durationJobSelect" class="duration-job-select" aria-label="参考测试床基准"></select>
    <label id="durationUpgradeWrap" class="duration-upgrade-toggle">
      <input id="durationIncludeUpgrade" type="checkbox" checked>
      <span>含升级</span>
    </label>
  </div>
  <div id="durationNotice" class="duration-notice" hidden></div>
  <div id="durationBreakdown" class="duration-breakdown" hidden></div>
</div>
```

3. **脚本引入**（在 `tag-selector.html` 底部紧接 `data/suite-tags.js` 之后）：

```html
<script src="data/duration-baseline.js"></script>
```

#### 20.4.2 各状态展示与交互规则（`script.js`）

- **加载时机**：初始化时与 `loadSuiteTags()` 并行或在其后调用 `api.loadDurationBaseline()`，用 `RFEngine.compileDurationModel(data, this.model)` 编译。若结果为 `null`（空占位符或无数据），`#durationCard` 与 `#liveDurationHint` 均保持 `hidden`，页面与 v1.2 外观完全一致。
- **Job 选择优先级与记忆**：
  1. 读 `localStorage['ts.duration.job']`，若存在于 `durationModel.jobsByName` 则采用；
  2. 否则采用 `APP_CONFIG.duration.defaultJob`（`'at_1100N_236'`，若存在）；
  3. 否则采用 `durationModel.defaultJob` → `durationModel.jobList[0].name`。
  4. 用户切换 `#durationJobSelect` 时写回 `localStorage['ts.duration.job']`，并**立即纯内存重算**更新 `#durationCard` 与 `#liveDurationHint`（无需重新执行 `evaluateRules`）。
- **下拉选项格式**：按 `job.group` 分 `<optgroup>`（顺序：`AT CI_Night`、`AT Regression`、`Data1`、`Data2`、其他）；每项文字 `{jobName} · {matchedRunnable.toLocaleString()} 基准`（例：`at_1100N_236 · 7,400 基准`）。
- **「含升级」开关（`#durationIncludeUpgrade`）**：
  - 初始读 `localStorage['ts.duration.includeUpgrade']`（`'false'` 为假，其余默认为真）；用户切换时写回并立即重算。
  - 按当前选中 job 的 Root 能力动态控制状态（D-20 坑 2）：
    - `canToggleUpgrade === true`：可点击，`checked = state.includeUpgrade`，`title = "切换 Root 初始化是否包含版本升级（ftp_version=true / false）"`；
    - `hasRootDefault && !hasRootFtpFalse`：禁用、`checked = true`，`title = "该基准仅有含升级（default）的 Root 初始化记录"`；
    - `!hasRootDefault && !hasRootFtpFalse`：禁用、`checked = false`，`title = "该基准暂无 Root 初始化/升级耗时记录"`。
- **7 种状态文案与显示**：

| `estimate.status` | `#durationCard` | `#durationValue` | `#durationCoverage` | `#durationNotice` | `#liveDurationHint` |
|---|---|---|---|---|---|
| `unavailable` | `hidden` | — | — | — | `hidden` |
| `stale` | 显示（隐藏控制行和明细按钮） | `基准待同步` | `hidden` | `--warn-fg`：「耗时基准与当前用例树快照不一致，待重新采集刷新」 | `hidden` |
| `empty` | `hidden`（0 命中时不占空间） | — | — | — | `hidden` |
| `no_coverage` | 显示（隐藏明细按钮） | `暂无基准`（`--warn-fg`） | `0/{total}` | `--warn-fg`：「当前基准未运行过所选 {total} 条用例」+（有 `suggestedJob` 时附行内按钮 `切换至 {job}（覆盖 {pct}%）`） | `hidden` |
| `low_coverage` | 显示 | `≥ {formatDuration(totalMs)}`（`--warn-fg`） | `{matched}/{total} · {pct}%` | `--warn-fg`：「仅覆盖 {pct}%，当前仅为局部下界」+（有 `suggestedJob` 时附行内按钮 `切至 {job}（{pct}%）`） | `≥ {formatDuration}` |
| `partial` | 显示 | `≥ {formatDuration(totalMs)}` | `{matched}/{total} · {pct}%` | 无 Root 时示次要说明「不含 Root 初始化/升级耗时」；`skipZeroCount / matchedCaseCount >= 0.2` 时追加「含 {SZ} 条历史 SKIP(0s)」 | `≥ {formatDuration}` |
| `complete` | 显示 | `约 {formatDuration(totalMs)}` | `100% 覆盖` | 同上（仅当 `skipZeroCount / matchedCaseCount >= 0.2` 时提醒） | `约 {formatDuration}` |

- **`#btnDurationDetail` 与 `#durationBreakdown`**：默认收起；点击切换 `hidden` 与 `aria-expanded`，文案在 `明细 ▾` / `收起 ▴` 之间切换。展开后以紧凑键值行（全用 `document.createElement`，零 `innerHTML`）展示：
  - `用例耗时`：`{formatDuration(caseMs)}`（`{matchedCaseCount} / {totalCases}` 条）
  - `Root 初始化`：`{hasRootSetup ? formatDuration(rootSetupMs) + (effectiveIncludeUpgrade ? ' · 含升级' : ' · 不含升级') : '无基准'}`
  - `套件 Setup / Teardown`：`{formatDuration(nonRootOverheadMs + rootTdMs)}`（`{matchedSuiteCount} / {usedSuiteCount}` 层）
  - 仅非 0 时展示：`历史 SKIP (0s)` `{skipZeroCount} 条`、`FAIL 参考` `{failFallbackCount} 条`、`无历史基准` `{missingCaseCount} 条`
  - 底部一行 12px `--ink-3`：`基准刷新 {MM-DD HH:mm} · 按当前规则估算（未叠加测试床 YAML 固有排除）`
- **点击 `#liveDurationHint`**：若右栏收起则展开右栏（复用 `#liveHitPill` 同款展开逻辑）。
- **样式规范（`styles.css`）**：
  - `.duration-card`：底色 `--bg-rail`、边框 `1px solid var(--border-hairline)`、圆角 `var(--r-md)`、内边距 `10px 12px`、上下间距 `8px`。
  - 所有颜色必须引用 `tokens.css` 变量（**不得出现裸十六进制颜色**，保持 A10 通过）。

---

### 20.5 txt 页逐环境预估展示（`txt-generator.html` / `config-generator.js` / `config-generator.css`）

#### 20.5.1 DOM 结构（`txt-generator.html`）

1. **右栏预览区逐环境预估耗时卡片**（插在 `#yamlStatsLine` 与 `.output-cta-row` 之间）：

```html
<div id="txtDurationBox" class="txt-duration-box" hidden>
  <div class="txt-duration-head">
    <span class="txt-duration-title">按环境预估耗时</span>
    <label class="duration-upgrade-toggle">
      <input id="txtDurationIncludeUpgrade" type="checkbox" checked>
      <span>含升级</span>
    </label>
  </div>
  <div id="txtDurationList" class="txt-duration-list"></div>
  <div id="txtDurationFoot" class="txt-duration-foot"></div>
</div>
```

2. **脚本引入**（在 `txt-generator.html` 底部紧接 `data/suite-tags.js` 之后）：

```html
<script src="data/duration-baseline.js"></script>
```

#### 20.5.2 渲染与联动规则（`config-generator.js`）

- **加载时机**：在 `_loadSnapshotOptional()` 加载并构建 `this.model` 后，调用 `api.loadDurationBaseline()` 并通过 `RFEngine.compileDurationModel(data, this.model)` 保存为 `this.durationModel`，随后触发一次 `_renderTxtDurationBox()`。
- **隐藏条件**：以下任一成立时 `#txtDurationBox.hidden = true`：
  - `!this.model || !this.durationModel`（空占位符或无快照）；
  - `this.selectedFiles.length === 0`；
  - 合并后的 `args` 为空（`merged.all.length === 0`，此时无过滤规则，不误算全树耗时）。
- **`stale` 态**：若 `this.durationModel.staleMismatch` 为真，显示 `#txtDurationBox`，`#txtDurationList` 清空，`#txtDurationFoot` 以 `--warn-fg` 展示「耗时基准与当前用例树快照不一致，待重新采集刷新」。
- **正常渲染**：
  1. 用 `RFEngine.normalizeConfig({ args: merged.all }).rules` 转成规则对象，调用 `RFEngine.evaluateRules(this.model, rules)` 得 `evalRes`；
  2. 若 `evalRes.matchedCount === 0`：`#txtDurationList` 清空，`#txtDurationFoot` 显示「当前合并参数命中 0 条可执行用例」；
  3. 否则调用 `RFEngine.estimateForTxtFiles(evalRes, this.durationModel, this.selectedFiles, { includeUpgrade })`，逐行渲染：
     - `kind === 'test_suite'`：
       - 左：`fileName`（等宽）+ 副标 `jobName`（若有备选机且超过 1 台，追加 `+{n}`，`title` 逐行列出全部备选 job 及其估算结果）；
       - 右：按 `estimate.status` 展示 `约/≥ {formatDuration(totalMs)}` + `{pct}%`（`no_coverage` 显 `暂无基准` 并 `--warn-fg`；`low_coverage` 显 `≥ {formatDuration} · {pct}%` 并 `--warn-fg`；无 Root 基准时在 `title` 注明「不含 Root 初始化/升级耗时」）；
     - `kind === 'non_test_suite'`：左 `fileName`，右 `--ink-3` 静音文字 `非 test_suite（{label}）`（如 `非 test_suite（Sanity_V8）`、`非 test_suite（legacy）`）；
     - `kind === 'unmapped'`：左 `fileName`，右 `--ink-3` 静音文字 `未映射测试床`。
  4. `#txtDurationFoot` 展示 `命中 {evalRes.matchedCount.toLocaleString()} 用例 · 未叠加测试床 YAML 固有排除`。
- **联动触发点**：勾选/取消配置、草稿变更、增删临时参数、勾选/取消环境文件、添加/移除自定义文件、清空文件、保存环境文件列表、切换 `#txtDurationIncludeUpgrade`（与选择器页共享 `localStorage['ts.duration.includeUpgrade']`）时均自动刷新 `#txtDurationBox`。

---

### 20.6 存储键、部署清单与 `check_frontend.js`

#### 20.6.1 新增 `localStorage` 键

| 键 | 值 | 说明 |
|---|---|---|
| `ts.duration.job` | 字符串（如 `'at_1100N_236'`） | 选择器页用户偏好的参考测试床 job |
| `ts.duration.includeUpgrade` | `'true'` \| `'false'` | 两页共享的「含升级」开关状态（默认 `'true'`） |

#### 20.6.2 部署脚本更新

- `deploy/deploy-to-jenkins.sh`：
  - 将 `JENKINS_HOME` 默认值由 `/var/lib/jenkins` 修正为 `/home/enm/jenkins`（与 109 实际路径一致）；
  - 将 `data/duration-baseline.json` 与 `data/duration-baseline.js` 加入 `required_files`（仓库已自带空占位符，部署零失败，办公网覆盖真实文件后无缝生效）。
- `deploy/jenkins-deploy.yml`：同步将 `data/duration-baseline.json` 与 `data/duration-baseline.js` 加入必需文件校验与复制命令。

#### 20.6.3 `scripts/check_frontend.js` 扩展

- **A4（更新）**：
  - `tag-selector.html` 新增必需 ID：`liveDurationHint`、`durationCard`、`durationValue`、`durationCoverage`、`btnDurationDetail`、`durationJobSelect`、`durationUpgradeWrap`、`durationIncludeUpgrade`、`durationNotice`、`durationBreakdown`；
  - `txt-generator.html` 新增必需 ID：`txtDurationBox`、`txtDurationIncludeUpgrade`、`txtDurationList`、`txtDurationFoot`。
- **A14（更新）**：`python -m py_compile` 范围扩至 `server/api_server.py`、`server/test_api_local.py`、`scripts/fetch_duration_baseline.py`、`scripts/test_fetch_duration_baseline.py`。
- **A17（新增）**：验证 `RFEngine.buildModel(rawSnapshot)` 的确定性下标与 `treeHash`：
  - `model.suiteCount === 1 + 19 + 142 + 1105`（`1267`）；`model.allCases.length === 8963`；每个 case 的 `caseIdx === i` 且 `ancestorSuiteIdxs[0] === 0`；
  - `model.treeHash` 为 8 位小写十六进制，且与 `RFEngine.computeTreeHash(rawSnapshot)` 完全相等；
  - 用系统 `python` 调用 `scripts/fetch_duration_baseline.py` 内的 `compute_tree_hash` 对 `data/suite-tags.json` 计算哈希，断言 **Python 与 JS 的 `treeHash` 逐字符相等**。
- **A18（新增）**：`RFEngine.compileDurationModel`、`estimateDuration` 与 `formatDuration` 全边界单测（构造基于真实 `model.treeHash` 的内存 fixture）：
  - Atomic P 守恒求和（case + root setup/teardown + non-root setup/teardown，不双算共享祖先 suite）；
  - `0ms` 与 `skip_zero` 计为已覆盖（不进 missing）；`fail_fallback` 计入耗时与 `failFallbackCount`；
  - `matchedCaseCount === 0` 返回 `status: 'no_coverage'`、`totalMs: null`、且 `suggestedJob` 指向有覆盖 job（**验证不返回虚假 Root Setup 时长**）；
  - `0 < coveragePct < 0.5` 返回 `status: 'low_coverage'`、`isLowerBound: true` 与 `suggestedJob`；
  - `includeUpgrade: false` 在同时有 `default`/`ftp:false` 的 job 上切换到 `ftp:false`，在无 `ftp:false` 时安全回退；
  - `root: [null, null]` 时 `hasRootSetup === false`、`isLowerBound === true`；
  - `treeHash` 不一致时返回 `status: 'stale'`；
  - `formatDuration` 覆盖 `null`、`0`、`500`、`42000`、`1399000`、`3599600`、`20318000`、`7200000`。
- **A19（新增）**：`RFEngine.estimateForTxtFiles` 单测：
  - 多机映射（如 `2100.txt` → `[data1_2100A_228, data2_2100A_245]`）自动选出高覆盖测试床并在 `alternatives` 保留全部；
  - `105.txt`/`106.txt` 返回 `kind: 'non_test_suite', framework: 'sanity_v8'`；`CES.txt`/`PTP1588.txt` 返回 `kind: 'non_test_suite', framework: 'legacy'`；自定义 `108.txt` 返回 `kind: 'unmapped'`。
- **A20（新增）**：
  - 验证仓库内 `data/duration-baseline.json` 与 `data/duration-baseline.js` 可正常解析，空占位符经 `compileDurationModel` 返回 `null`；
  - 调用系统 `python -m unittest discover -s scripts -p "test_fetch_duration_baseline.py"` 全部通过（F1–F6）。

---

### 20.7 执行步骤（接在 19.8 第 21 步之后）

**每一步完成后先跑该步检查，通过后再进入下一步。**

#### 第 22 步：准备

1. 通读第 20 节；运行 `git -C "b:\company_workspace\TagSelector\TagSelector" status --short` 确认工作区状态。
2. 确认两个 Python 环境各自就绪（**不要混用**）：
   - 系统 `python`（含 `robotframework`，供 `scripts/fetch_duration_baseline.py` 与 `test_fetch_duration_baseline.py`）：`python -c "import robot; print(robot.__version__)"`；
   - 后端虚拟环境 `server\venv\Scripts\python.exe`（含 `flask` / `flask_cors` / `requests`，供后端测试）：`& "b:\company_workspace\TagSelector\TagSelector\server\venv\Scripts\python.exe" -c "import flask, flask_cors, requests"`。

#### 第 23 步：空占位符、采集脚本与离线单测

1. 新增空占位符 `data/duration-baseline.json` 与 `data/duration-baseline.js`（20.2.2）。
2. 新增 `scripts/fetch_duration_baseline.py`（20.2.3）与 `scripts/test_fetch_duration_baseline.py`（20.8.4 F1–F6）。

**检查**：`python -m py_compile scripts/fetch_duration_baseline.py scripts/test_fetch_duration_baseline.py` 通过；`python -m unittest discover -s scripts -p "test_fetch_duration_baseline.py" -v` 全部通过（F1–F6）。

#### 第 24 步：核心估算引擎（`rf-engine.js`）与配置（`config.js`）

1. `config.js` 按 20.2.4 新增 `durationDataUrl` 与 `duration` 配置块。
2. `rf-engine.js` 按 20.3.1–20.3.5 扩展 `buildModel()` 并新增 `computeTreeHash`、`compileDurationModel`、`estimateDuration`、`estimateForTxtFiles`、`formatDuration`。

**检查**：`node scripts/check_frontend.js` 中 A1、A7、A8、A9、A11、A12、A13 全部零回退；并用 Node 核对 `RFEngine.computeTreeHash` 与 Python `fetch_duration_baseline.compute_tree_hash` 在真实 `data/suite-tags.json` 上输出完全一致。

#### 第 25 步：后端兜底接口与前端加载层

1. `server/api_server.py` 按 20.2.5 新增 `DURATION_BASELINE_FILE`、`GET /jenkins/109/api/durationBaseline` 与 `/status` 增补字段。
2. `server/test_api_local.py` 新增 D1–D3（20.8.3）。
3. `api-client.js` 按 20.2.6 新增 `loadDurationBaseline()`。

**检查**：在临时隔离 `DATA_DIR` 下用 `server\venv\Scripts\python.exe` 运行全套后端用例（含原有用例 + B1–B10 + C1–C9 + D1–D3）全部通过；确认 `server/data/` 未被污染。

#### 第 26 步：选择器页（`tag-selector.html` / `script.js` / `styles.css`）

按 20.4 新增 DOM、`<script src="data/duration-baseline.js">`、样式（零裸 hex）与交互逻辑（零 `innerHTML`）。

**检查**：S1–S24 不回退；S25–S32 全部通过。

#### 第 27 步：txt 页（`txt-generator.html` / `config-generator.js` / `config-generator.css`）

按 20.5 新增 DOM、`<script src="data/duration-baseline.js">`、样式（零裸 hex）与逐环境估算逻辑（零 `innerHTML`）。

**检查**：T1–T25 不回退；T26–T30 全部通过。

#### 第 28 步：部署脚本、自检与文档

1. 更新 `deploy/deploy-to-jenkins.sh`、`deploy/jenkins-deploy.yml`（20.6.2）。
2. 更新 `scripts/check_frontend.js`：更新 A4、A14，新增 A17–A20（20.6.3）。
3. 更新 `README.md` 与 `docs/DEPLOYMENT.md`（增补采集脚本、环境变量 `DURATION_BASELINE_FILE`、`/durationBaseline` 接口与部署文件清单）。

**检查**：`node scripts/check_frontend.js`（A1–A20）全部通过；`suite-tag-tree.html` 未被改动（R1–R6 不回退）。

#### 第 29 步：总验收

在 `scratch/` 中编写独立 E2E 驱动脚本（不提交进仓库），分别在 **HTTP（连本机真实 Flask 后端）** 与 **`file://`** 两种模式下跑完：
- 空占位符态（验证 S25 / T26：0 报错且耗时区隐藏）；
- 注入真实形态 fixture（匹配当前 `suite-tags.json` 的 `treeHash`，涵盖 `at_1100N_236`、`233_setup`、`data1_2100A_228`、`data2_2400A_227`、`data2_vdp_88`、`data1_2120_117`）跑完 S26–S32 与 T27–T30，同时回归原有 S1–S24、T1–T25、R1–R6、G1–G4；
- 跑完全套后端用例（B1–B10、C1–C9、D1–D3）与采集脚本单测（F1–F6）；
- 按 15.3 + 18.11.4 + 19.9.4 + 20.8.5 输出交付说明。

---

### 20.8 v1.3 验收清单

#### 20.8.1 自动检查

A1–A16 不回退；A4、A14 按 20.6.3 更新；新增 A17–A20（20.6.3）。

#### 20.8.2 浏览器场景

**选择器页**

| # | 操作 | 期望 |
|---|---|---|
| S25 | 保持仓库初始空占位符 `data/duration-baseline.{json,js}` 打开选择器页并添加规则 `--include ci_nightANDL2ACL` | `#durationCard` 与 `#liveDurationHint` 均为 `hidden`；0 条 JS 异常、0 条 404/console.error；既有功能与 v1.2 完全一致 |
| S26 | 注入有效 fixture 后打开选择器页，输入 `--include ci_nightANDL2ACL` | `#durationCard` 显示默认基准 `at_1100N_236` 的耗时与覆盖率，`#liveDurationHint` 同步显示；`#durationJobSelect` 按组展示有效 `test_suite` job 且不含 `104`/`105`/`106`/`ces`/`ptp`/`data2_2300` |
| S27 | 切换 `#durationJobSelect` 至 `data2_2400A_227` → 切换「含升级」复选框 → 刷新页面 | 切 job 瞬间重算耗时变化；取消「含升级」后总耗时按 `ftp:false` 减少；刷新后仍保持选中的 `data2_2400A_227` 与取消升级状态（`localStorage` 记忆） |
| S28 | 切换至无 Root 基准的 `233_setup` | `#durationIncludeUpgrade` 禁用且未勾选（`title` 说明无 Root 记录）；`#durationNotice` 显示「不含 Root 初始化/升级耗时」；展开「明细 ▾」看到用例耗时、`Root 初始化: 无基准`、套件 Setup/Teardown 及刷新时间 |
| S29 | 输入 `--include regressionANDL2ACL`，切至 CI 专用床 `data1_2100A_228`（0 覆盖） | `#durationValue` 显示 `暂无基准`（**不得显示 Root Setup 时长**），`#liveDurationHint` 隐藏，`#durationNotice` 提示未运行过并出现一键切换按钮；点击该按钮立即切到高覆盖推荐 job 并展示真实预估耗时 |
| S30 | 输入 `--include regressionANDL2ACL`，切至低覆盖床（覆盖 `< 50%`） | `#durationValue` 以 `≥` 前缀警示展示，`#durationNotice` 标「仅覆盖 X%，当前仅为局部下界」并提供一键切换按钮 |
| S31 | 命中集合含大量 `skip_zero`（≥ 20%）及 `fail_fallback`（如切至 `data2_2400A_227`） | `#durationNotice` 出现 `SKIP(0s)` 提醒；展开明细准确列出 `历史 SKIP (0s)` 与 `FAIL 参考` 条数 |
| S32 | 注入 `treeHash` 不匹配的过期 fixture 打开页面 | `#durationCard` 显示 `基准待同步` 与版本不一致警告，隐藏 job 下拉和明细按钮，不输出错误估算数字 |

**txt 页**

| # | 操作 | 期望 |
|---|---|---|
| T26 | 空占位符状态下勾选配置与 `2100.txt` | `#txtDurationBox` 保持 `hidden`；0 条 JS 异常与 console.error |
| T27 | 注入有效 fixture 后勾选含 `--include ci_nightANDdata1` 的配置，并同时勾选 `105.txt`、`2100.txt`、`2400.txt`、`CES.txt` + 自定义 `108.txt` | `#txtDurationBox` 显示 5 行：`2100.txt` 与 `2400.txt` 显示对应 `test_suite` 测试床耗时与覆盖率；`105.txt` 显示 `非 test_suite（Sanity_V8）`；`CES.txt` 显示 `非 test_suite（legacy）`；`108.txt` 显示 `未映射测试床` |
| T28 | 取消「含升级」勾选 | `2400.txt`（具备 `ftp:false`）预估耗时随之减少，刷新后状态保留，切回选择器页同步保持取消态 |
| T29 | 勾选 `regressionANDL2ACL` 配置 + `2100.txt`（CI 床 0 覆盖） | `2100.txt` 行显示 `暂无基准`（不得吐出虚假 Root 时长） |
| T30 | 取消勾选所有配置且清空临时参数（0 条合并 args），或点击 `Clear All` 清空已选文件 | `#txtDurationBox` 立即隐藏 |

#### 20.8.3 后端用例（`server/test_api_local.py`）

| # | 用例 | 期望 |
|---|---|---|
| D1 | 临时环境 `DURATION_BASELINE_FILE` 指向不存在路径，调用 `GET /durationBaseline` 与 `GET /status` | `/durationBaseline` 返回 `404`；`/status` 返回 `200` 且 `durationBaselineExists: false` |
| D2 | 写入合法 `duration-baseline.json` 后调用 `GET /durationBaseline` 与 `GET /status` | `/durationBaseline` 返回 `200 { success: true, data: ... }`；`/status` 中 `durationBaselineExists: true` |
| D3 | 验证新增字段不影响既有 `/suiteTags`、`/loadConfigs`、`/loadSnippets`、`/loadSettings`、`/backup` | 原有用例与 B1–B10、C1–C9 全部通过 |

#### 20.8.4 采集脚本单测（`scripts/test_fetch_duration_baseline.py`）

| # | 用例 | 期望 |
|---|---|---|
| F1 | 临时迷你 RF 套件目录（含多层目录、全小写与含大写文件名、`__init__.robot`、`AI_36_TP_Service`、`001_debug.robot`、1 组同文件重名 case）跑完整 `extract_suite_tags` → `build_suite_tag_tree` → `fetch_duration_baseline`（连本地 mock HTTP） | 生成合法 `duration-baseline.{json,js}`；大小写混合与全小写文件 100% 精准对齐；重名 case 两个 `caseIdx` 均有值；排除目录/文件不污染结果 |
| F2 | mock API 返回含 `default`/`ftp:false` root setup、`0ms` 合法观测、`fail_fallback`、`skip_zero`、及一个 0 匹配 job（模拟 `data2_2300`） | `data2_2300` 被自动剔除出 `jobs` 与 `txtJobMap`；`root`、`s`、`c`、`ff`、`sz` 字段完全符合 20.2.2；`0ms` 保留未丢弃 |
| F3 | `txtJobMap` 与 `nonTestSuiteTxts` 生成校验 | `2100.txt` 按 `seq` 排序；`105.txt`/`CES.txt` 进 `nonTestSuiteTxts` 而绝不进 `jobs` 或 `txtJobMap` |
| F4 | `--keep-on-error` 容错验证：已有旧输出文件时指向不可达本地端口 | 旧的 `duration-baseline.{json,js}` 字节级完好保留，进程退出码为 `2` |
| F5 | 未传 `--keep-on-error` 且 API 不可达 | 进程退出码为 `1`，且不破坏旧文件 |
| F6 | 跨语言哈希校验：对仓库真实 `data/suite-tags.json` 分别由 Python 与 Node `RFEngine.computeTreeHash` 计算 `treeHash` | 两者 8 位十六进制完全相等 |

#### 20.8.5 交付说明追加项

1. F1–F6、D1–D3、A1–A20 的运行结果与实际命令。
2. 20.8.2 每个场景在 HTTP 与 `file://` 下的验证结果，如实标明「已验证 / 部分验证 / 未验证」。
3. 确认仓库内 `data/duration-baseline.{json,js}` 为 20.2.2 规定的**空占位符**（**不得**把测试用 mock fixture 留存在 `data/` 中）；用 `git status` 确认无临时文件、无 `server/data/`、无 scratch 脚本进入跟踪。

### 20.9 v1.3 新增禁止事项

1. **不得**把测试 mock 耗时数据提交进 `data/duration-baseline.{json,js}`（仓库只保留空占位符，真实数据在办公网/109 采集生成）。
2. **不得**在 `matchedCaseCount === 0` 时展示 Root Setup 或任何非空耗时数字（D-20 坑 1）。
3. **不得**把 `sanity_v8`（`104`/`105`/`106`）或 `legacy`（`ces`/`ptp1588`）纳入 `test_suite` job 下拉或强行套算耗时（D-17）。
4. **不得**跨 job 合并或平均不同测试床的耗时基准（D-18）。
5. **不得**在 `treeHash` 不一致时仍按整数下标估算耗时（D-21）。
6. **不得**改动 `data/suite-tags.{json,js}` 结构、`suite-tag-tree.html`、`tokens.css`、既有后端接口和 `DataAPIServlet.java`。
7. **不得**在本轮创建或修改 109 定时同步 Jenkins Job（该任务在另一会话单独跟进）。
