# Robot Framework Tag 规范与配置结构说明

## 1. 扫描排除范围

在 [scripts/extract_suite_tags.py](../scripts/extract_suite_tags.py) 与 [scripts/verify_suite_tags.py](../scripts/verify_suite_tags.py) 中默认排除：
- **目录**：`config`、`resource`、`resources`、`profile`、`Test case design`、`__pycache__`、`AI_36_TP_Service`
- **根目录文件**：`001_debug.robot`、`002_Test_pre_post.robot`

## 2. Tag 语义分类（配置位于 `config.js`）

所有匹配均遵循 Robot Framework 规则：**不区分大小写，忽略空格与下划线**。

| 分类 | 代表 Tag | 页面行为 |
|---|---|---|
| **Test Level** | `ci_night`、`regression` | 仅此两类作为标准级别，在树节点行尾提供 `[CI N]` / `[Reg N]` 快捷选择 |
| **Team 分组** | `data1`、`data2`（兼容 `Data2`） | 顶部一级分组筛选 Tab，亦可用于组合标签（如 `ci_nightANDdata1`） |
| **大套件级 Tag** | `*_all`（如 `ACL_all`、`BFD_all`） | 独立颜色标识汇总级 Tag |
| **Feature Tag** | 所有其他业务 Tag（含历史/新旧并存 Tag） | 全部完整显示；多 Tag 并存节点点击 `[CI]`/`[Reg]` 时弹出选择；跨 Suite Tag（如 `lag`）提供「全局 vs 限定当前模块」选择 |
| **VDP 与环境约束** | `VDP_CI`、`VDP_NA`、`VDP_TBD`、`not_trex`、`not_ixia`、`not_spt`、`not2714`、`1022m-notrun`、`2NE`、`4NE` | 正常保留展示；`VDP_CI` 放入快捷预设（设备/环境默认排除由各测试床自动配置，不放进默认排除） |
| **`debug`（不跑）** | `debug` | 标识该用例不运行（测试流程自动排除）；树内醒目标记，命中模拟与 `[CI]`/`[Reg]` 统计自动扣除，但不向生成的 `args:` 中重复输出 `--exclude debug` |
| **Owner** | `owner:*` | 顶部按负责人下拉筛选，树内显示为附属徽章 |
| **弱化标签** | `sanity`、`sanity1`、`ci_night2`、`my_test`、`fufu`、`pass`、`fail`、`ai_suite` | 默认隐藏，可通过「显示临时/弱化标签」开关以淡灰虚线样式显示 |

## 3. 前端 RF 模拟匹配语义（`rf-engine.js`）

- 支持完整 RF `TagPatterns`：`OR`（最低优先级） < `NOT` < `AND` / `&`（最高优先级），支持 `*` 与 `?` 通配符。
- 支持 `--suite`（匹配短名、点分后缀或父目录名，自动去除 `.robot` 后缀与 `NN__` 排序前缀）与 `--test`。
- 当同时存在 `--suite` 与 `--include` 时，按 RF 真实行为取交集，并在界面发出明确提醒。

## 4. 配置数据结构（`schemaVersion: 2`）

```json
{
  "id": "1732510000000_a1b2c",
  "schemaVersion": 2,
  "name": "cfg-2026-11-25-data1",
  "description": "L2ACL + BFD nightly",
  "rules": {
    "includes": ["ci_nightANDL2ACL", "BFD_IP"],
    "excludes": ["debug", "VDP_NA"],
    "suites": [],
    "tests": [],
    "customArgs": []
  },
  "args": [
    "--include ci_nightANDL2ACL",
    "--include BFD_IP",
    "--exclude debug",
    "--exclude VDP_NA"
  ],
  "hitSummary": { "cases": 32, "files": 5, "suites": 2 },
  "createdAt": "2026-11-25T07:00:00.000Z",
  "updatedAt": "2026-11-25T07:00:00.000Z",
  "lastModifier": "User",
  "lastModificationReason": "",
  "modificationHistory": []
}
```

- **向后兼容**：旧版 v1 配置（仅含 `tests: [{ featureName, testType, ... }]`）加载时会由 `RFEngine.normalizeConfig()` 自动转换为 `includes` 与 `args`，无需手动迁移旧 `configs.json`。
