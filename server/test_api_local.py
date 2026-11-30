#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
本地 API 测试脚本
验证 Python API 服务器的功能、v2 配置格式、置顶、快照读取、常用参数组（B1–B10）与 /saveFile 路径安全校验。
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
import sys
import requests

DEFAULT_API_BASE_URL = 'http://localhost:5000/jenkins/109/api'

TEST_CONFIGS = [
    {
        "id": "test_config_v2",
        "schemaVersion": 2,
        "name": "ci-data1-acl-bfd",
        "description": "v2 RF 规则配置测试",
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
        "createdAt": "2026-11-25T10:00:00.000Z",
        "updatedAt": "2026-11-25T10:00:00.000Z"
    }
]


def check(name, cond, detail=''):
    icon = '✅' if cond else '❌'
    print(f"{icon} {name}" + (f" ({detail})" if detail else ''))
    return bool(cond)


def run_tests(base_url):
    results = []

    r = requests.get(f"{base_url}/status")
    results.append(check("GET /status", r.status_code == 200 and r.json().get('status') == 'healthy', f"HTTP {r.status_code}"))

    r = requests.get(f"{base_url}/suiteTags")
    ok_suite = r.status_code == 200 and bool(r.json().get('data', {}).get('t'))
    results.append(check("GET /suiteTags", ok_suite, f"HTTP {r.status_code}"))

    r = requests.post(f"{base_url}/saveConfigs", json={"configs": TEST_CONFIGS})
    results.append(check("POST /saveConfigs (v2)", r.status_code == 200 and r.json().get('success'), f"HTTP {r.status_code}"))

    r = requests.get(f"{base_url}/loadConfigs")
    loaded = r.json().get('configs', []) if r.status_code == 200 else []
    results.append(check("GET /loadConfigs", len(loaded) == 1 and loaded[0].get('schemaVersion') == 2, f"count={len(loaded)}"))

    r = requests.post(f"{base_url}/savePinnedConfigs", json={"pinnedConfigs": ["test_config_v2"]})
    results.append(check("POST /savePinnedConfigs", r.status_code == 200 and r.json().get('success'), f"HTTP {r.status_code}"))

    r = requests.get(f"{base_url}/loadPinnedConfigs")
    results.append(check("GET /loadPinnedConfigs", r.status_code == 200 and r.json().get('pinnedConfigs') == ["test_config_v2"]))

    # ==================== v1.1 Snippets API Tests (B1–B10) ====================
    # B1: Initial GET /loadSnippets
    r_b1 = requests.get(f"{base_url}/loadSnippets")
    b1_json = r_b1.json() if r_b1.status_code == 200 else {}
    results.append(check(
        "B1 GET /loadSnippets (initial)",
        r_b1.status_code == 200 and b1_json.get('success') is True and isinstance(b1_json.get('snippets'), list),
        f"HTTP {r_b1.status_code}"
    ))

    # B2: POST /saveSnippet valid request with duplicate args -> deduplicated in order
    r_b2 = requests.post(f"{base_url}/saveSnippet", json={
        "name": "NightlyExcludeGroup",
        "args": ["--exclude VDP_NA", "--exclude VDP_TBD", "--exclude VDP_NA", "  --variable ENV:at  "],
        "modifier": "Alice"
    })
    b2_json = r_b2.json() if r_b2.status_code == 200 else {}
    b2_snp = b2_json.get('snippet') or {}
    b2_id = b2_snp.get('id', '')
    b2_created_at = b2_snp.get('createdAt')
    results.append(check(
        "B2 POST /saveSnippet (create + dedup order)",
        r_b2.status_code == 200
        and b2_json.get('created') is True
        and b2_id.startswith('snp_')
        and b2_snp.get('args') == ["--exclude VDP_NA", "--exclude VDP_TBD", "--variable ENV:at"]
        and b2_snp.get('createdBy') == "Alice",
        f"HTTP {r_b2.status_code}, id={b2_id}"
    ))

    # B3: Same name (case-insensitive) without overwrite -> 409 with conflict.id == b2_id
    r_b3 = requests.post(f"{base_url}/saveSnippet", json={
        "name": "nightlyexcludegroup",
        "args": ["--exclude sanity"],
        "modifier": "Bob"
    })
    b3_json = r_b3.json() if r_b3.headers.get('Content-Type', '').startswith('application/json') else {}
    results.append(check(
        "B3 POST /saveSnippet (case-insensitive conflict -> 409)",
        r_b3.status_code == 409 and (b3_json.get('conflict') or {}).get('id') == b2_id,
        f"HTTP {r_b3.status_code}, conflict_id={(b3_json.get('conflict') or {}).get('id')}"
    ))

    # B4: Same name with overwrite: true -> 200, created: false, preserves id/createdBy/createdAt
    r_b4 = requests.post(f"{base_url}/saveSnippet", json={
        "name": "nightlyExcludeGroup",
        "args": ["--exclude VDP_NA", "--exclude not_trex"],
        "modifier": "Bob",
        "overwrite": True
    })
    b4_json = r_b4.json() if r_b4.status_code == 200 else {}
    b4_snp = b4_json.get('snippet') or {}
    results.append(check(
        "B4 POST /saveSnippet (overwrite: true)",
        r_b4.status_code == 200
        and b4_json.get('created') is False
        and b4_snp.get('id') == b2_id
        and b4_snp.get('createdBy') == "Alice"
        and b4_snp.get('createdAt') == b2_created_at
        and b4_snp.get('updatedBy') == "Bob"
        and b4_snp.get('name') == "nightlyExcludeGroup"
        and b4_snp.get('args') == ["--exclude VDP_NA", "--exclude not_trex"],
        f"HTTP {r_b4.status_code}"
    ))

    # B5: Invalid names (empty; 41 chars) -> both 400
    r_b5_empty = requests.post(f"{base_url}/saveSnippet", json={"name": "   ", "args": ["--include BGP"]})
    r_b5_long = requests.post(f"{base_url}/saveSnippet", json={"name": "x" * 41, "args": ["--include BGP"]})
    results.append(check(
        "B5 POST /saveSnippet (invalid name empty & 41 chars -> 400)",
        r_b5_empty.status_code == 400 and r_b5_long.status_code == 400,
        f"empty={r_b5_empty.status_code}, long={r_b5_long.status_code}"
    ))

    # B6: Invalid args (empty array; non-string item; 301-char item; 31 unique items) -> all 400
    r_b6_empty = requests.post(f"{base_url}/saveSnippet", json={"name": "bad1", "args": []})
    r_b6_type = requests.post(f"{base_url}/saveSnippet", json={"name": "bad2", "args": [123]})
    r_b6_len = requests.post(f"{base_url}/saveSnippet", json={"name": "bad3", "args": ["a" * 301]})
    r_b6_cnt = requests.post(f"{base_url}/saveSnippet", json={"name": "bad4", "args": [f"--include T_{i}" for i in range(31)]})
    results.append(check(
        "B6 POST /saveSnippet (invalid args empty/non-str/301ch/31items -> 400)",
        all(x.status_code == 400 for x in (r_b6_empty, r_b6_type, r_b6_len, r_b6_cnt)),
        f"{r_b6_empty.status_code}/{r_b6_type.status_code}/{r_b6_len.status_code}/{r_b6_cnt.status_code}"
    ))

    # B7: Arg containing newline -> 400
    r_b7 = requests.post(f"{base_url}/saveSnippet", json={"name": "bad_nl", "args": ["--include BGP\n--exclude VDP_NA"]})
    r_b7_trail = requests.post(f"{base_url}/saveSnippet", json={"name": "bad_nl2", "args": ["--include BGP\n"]})
    results.append(check(
        "B7 POST /saveSnippet (arg with newline -> 400)",
        r_b7.status_code == 400 and r_b7_trail.status_code == 400,
        f"{r_b7.status_code}/{r_b7_trail.status_code}"
    ))

    # B8: Delete existing id -> 200 & gone; delete again -> 404; missing id -> 400
    r_b8_ok = requests.post(f"{base_url}/deleteSnippet", json={"id": b2_id})
    b8_rem_ids = [s.get('id') for s in (r_b8_ok.json().get('snippets', []) if r_b8_ok.status_code == 200 else [])]
    r_b8_404 = requests.post(f"{base_url}/deleteSnippet", json={"id": b2_id})
    r_b8_400 = requests.post(f"{base_url}/deleteSnippet", json={})
    results.append(check(
        "B8 POST /deleteSnippet (200 gone / 404 repeat / 400 missing id)",
        r_b8_ok.status_code == 200 and (b2_id not in b8_rem_ids) and r_b8_404.status_code == 404 and r_b8_400.status_code == 400,
        f"{r_b8_ok.status_code}/{r_b8_404.status_code}/{r_b8_400.status_code}"
    ))

    # B9: GET /status contains snippetsExists; POST /backup contains snippets_ file
    r_b9_status = requests.get(f"{base_url}/status")
    s_json = r_b9_status.json() if r_b9_status.status_code == 200 else {}
    r_b9_backup = requests.post(f"{base_url}/backup")
    bk_json = r_b9_backup.json() if r_b9_backup.status_code == 200 else {}
    bk_files = bk_json.get('backupFiles') or []
    has_snp_backup = any(os.path.basename(p).startswith('snippets_') for p in bk_files)
    results.append(check(
        "B9 GET /status (snippetsExists) & POST /backup (snippets_*)",
        r_b9_status.status_code == 200
        and ('snippetsExists' in s_json)
        and s_json.get('snippetsExists') is True
        and r_b9_backup.status_code == 200
        and bk_json.get('success') is True
        and has_snp_backup,
        f"snippetsExists={s_json.get('snippetsExists')}, backups={len(bk_files)}"
    ))

    # B10: 10 concurrent threads each creating 1 distinct snippet -> all 200 and all 10 present
    def _create_worker(idx):
        resp = requests.post(f"{base_url}/saveSnippet", json={
            "name": f"conc_snp_{idx:02d}",
            "args": [f"--include TAG_CONC_{idx}"],
            "modifier": f"Worker{idx}"
        })
        return idx, resp.status_code, (resp.json() if resp.status_code == 200 else {})

    with ThreadPoolExecutor(max_workers=10) as pool:
        conc_outcomes = list(pool.map(_create_worker, range(10)))

    all_200 = all(code == 200 for _, code, _ in conc_outcomes)
    r_after = requests.get(f"{base_url}/loadSnippets")
    loaded_names = {s.get('name') for s in (r_after.json().get('snippets', []) if r_after.status_code == 200 else [])}
    expected_names = {f"conc_snp_{idx:02d}" for idx in range(10)}
    results.append(check(
        "B10 10-thread concurrent POST /saveSnippet",
        all_200 and expected_names.issubset(loaded_names),
        f"all_200={all_200}, present={len(expected_names & loaded_names)}/10"
    ))

    # Clean up the 10 concurrent test snippets
    for _, code, body in conc_outcomes:
        cid = (body.get('snippet') or {}).get('id')
        if code == 200 and cid:
            requests.post(f"{base_url}/deleteSnippet", json={"id": cid})

    # ==================== v1.2 Team Settings API Tests (C1–C9) ====================
    default_presets = [
        {"expr": "VDP_CI"},
        {"expr": "ci_nightANDdata1"},
        {"expr": "ci_nightANDdata2"},
        {"expr": "regressionANDdata1"}
    ]
    default_env_groups = [
        {
            "id": "at", "name": "AT Environment", "batch": "default", "expanded": True,
            "files": [
                {"name": "104.txt", "isDefault": True, "variant": False},
                {"name": "105.txt", "isDefault": True, "variant": False},
                {"name": "106.txt", "isDefault": True, "variant": False},
                {"name": "104_25_4bmr.txt", "isDefault": False, "variant": True},
                {"name": "1022l_105.txt", "isDefault": False, "variant": True},
                {"name": "106_sec.txt", "isDefault": False, "variant": True},
                {"name": "1022m_106.txt", "isDefault": False, "variant": True}
            ]
        },
        {
            "id": "data", "name": "Data Environment", "batch": "all", "expanded": False,
            "files": [
                {"name": "2100.txt", "isDefault": False, "variant": False},
                {"name": "2300.txt", "isDefault": False, "variant": False},
                {"name": "2400.txt", "isDefault": False, "variant": False},
                {"name": "2507.txt", "isDefault": False, "variant": False},
                {"name": "2714.txt", "isDefault": False, "variant": False},
                {"name": "2120.txt", "isDefault": False, "variant": False},
                {"name": "vdp88.txt", "isDefault": False, "variant": False}
            ]
        },
        {
            "id": "ces-ptp", "name": "CES | PTP Environment", "batch": "all", "expanded": False,
            "files": [
                {"name": "CES.txt", "isDefault": False, "variant": False},
                {"name": "PTP1588.txt", "isDefault": False, "variant": False},
                {"name": "CES(10).txt", "isDefault": False, "variant": False},
                {"name": "PTP1588(10).txt", "isDefault": False, "variant": False},
                {"name": "PTP1588_2104.txt", "isDefault": False, "variant": False}
            ]
        }
    ]

    # C1: Initial GET /loadSettings -> both sections null, history []
    r_c1 = requests.get(f"{base_url}/loadSettings")
    c1_json = r_c1.json() if r_c1.status_code == 200 else {}
    c1_sec = c1_json.get('sections') or {}
    results.append(check(
        "C1 GET /loadSettings (initial null sections & empty history)",
        r_c1.status_code == 200
        and c1_json.get('success') is True
        and c1_sec.get('quickPresets') is None
        and c1_sec.get('envGroups') is None
        and c1_json.get('history') == [],
        f"HTTP {r_c1.status_code}"
    ))

    # C2: Save quickPresets (baseRevision: 0, previousValue = 4 defaults, remove ci_nightANDdata2 & add VDP_NA)
    c2_new_val = [
        {"expr": "VDP_CI"},
        {"expr": "VDP_NA"},
        {"expr": "ci_nightANDdata1"},
        {"expr": "regressionANDdata1"}
    ]
    r_c2 = requests.post(f"{base_url}/saveSettings", json={
        "section": "quickPresets",
        "baseRevision": 0,
        "previousValue": default_presets,
        "value": c2_new_val,
        "modifier": "Richard",
        "reason": "新增 VDP_NA 排查预设"
    })
    c2_json = r_c2.json() if r_c2.status_code == 200 else {}
    c2_hist0 = (c2_json.get('history') or [{}])[0]
    results.append(check(
        "C2 POST /saveSettings quickPresets (rev 1 + diff added/removed)",
        r_c2.status_code == 200
        and c2_json.get('revision') == 1
        and c2_hist0.get('added') == ["VDP_NA"]
        and c2_hist0.get('removed') == ["ci_nightANDdata2"]
        and c2_hist0.get('modifier') == "Richard"
        and c2_hist0.get('reason') == "新增 VDP_NA 排查预设",
        f"HTTP {r_c2.status_code}, rev={c2_json.get('revision')}"
    ))

    # C3: Save quickPresets again with stale baseRevision: 0 -> 409, server data unchanged
    r_c3 = requests.post(f"{base_url}/saveSettings", json={
        "section": "quickPresets",
        "baseRevision": 0,
        "value": [{"expr": "BGP"}],
        "modifier": "OtherUser",
        "reason": "过期提交"
    })
    c3_json = r_c3.json() if r_c3.headers.get('Content-Type', '').startswith('application/json') else {}
    r_c3_verify = requests.get(f"{base_url}/loadSettings").json()
    results.append(check(
        "C3 POST /saveSettings stale baseRevision -> 409 & data intact",
        r_c3.status_code == 409
        and (c3_json.get('current') or {}).get('revision') == 1
        and ((r_c3_verify.get('sections') or {}).get('quickPresets') or {}).get('value') == c2_new_val,
        f"HTTP {r_c3.status_code}"
    ))

    # C4: Invalid quickPresets (9 items; empty expr; expr with space; starts with '-'; duplicate expr) -> all 400
    c4_cases = [
        [{"expr": f"TAG_{i}"} for i in range(9)],
        [{"expr": "   "}],
        [{"expr": "ci_night BGP"}],
        [{"expr": "--include BGP"}],
        [{"expr": "VDP_CI"}, {"expr": "VDP_CI"}]
    ]
    c4_codes = [
        requests.post(f"{base_url}/saveSettings", json={
            "section": "quickPresets",
            "baseRevision": 1,
            "value": val,
            "modifier": "Richard",
            "reason": "bad"
        }).status_code
        for val in c4_cases
    ]
    results.append(check(
        "C4 POST /saveSettings invalid quickPresets (9/empty/space/dash/dup -> 400)",
        all(code == 400 for code in c4_codes),
        f"codes={c4_codes}"
    ))

    # C5: quickPresets containing VDP_NA and ci_nightANDdebug -> 200 (allowed, not blocked)
    r_c5 = requests.post(f"{base_url}/saveSettings", json={
        "section": "quickPresets",
        "baseRevision": 1,
        "value": [{"expr": "VDP_NA"}, {"expr": "ci_nightANDdebug"}],
        "modifier": "Richard",
        "reason": "允许环境约束与 debug"
    })
    c5_rev = r_c5.json().get('revision') if r_c5.status_code == 200 else None
    results.append(check(
        "C5 POST /saveSettings quickPresets allows env tag & debug -> 200",
        r_c5.status_code == 200 and c5_rev == 2,
        f"HTTP {r_c5.status_code}, rev={c5_rev}"
    ))

    # C6: Valid envGroups save (baseRevision: 0, add 2800.txt to Data group) -> 200, rev 1, history added
    import copy
    c6_groups = copy.deepcopy(default_env_groups)
    c6_groups[1]["files"].append({"name": "2800.txt", "isDefault": False, "variant": False})
    r_c6 = requests.post(f"{base_url}/saveSettings", json={
        "section": "envGroups",
        "baseRevision": 0,
        "previousValue": default_env_groups,
        "value": c6_groups,
        "modifier": "Richard",
        "reason": "Data 组新增 2800.txt"
    })
    c6_json = r_c6.json() if r_c6.status_code == 200 else {}
    c6_hist0 = (c6_json.get('history') or [{}])[0]
    results.append(check(
        "C6 POST /saveSettings envGroups valid save (rev 1 + history added)",
        r_c6.status_code == 200
        and c6_json.get('revision') == 1
        and "Data Environment / 2800.txt" in (c6_hist0.get('added') or []),
        f"HTTP {r_c6.status_code}, added={c6_hist0.get('added')}"
    ))

    # C7: Invalid envGroups -> all 400
    c7_bad_path = copy.deepcopy(default_env_groups)
    c7_bad_path[0]["files"][0]["name"] = "a/b.txt"

    c7_dotdot_file = copy.deepcopy(default_env_groups)
    c7_dotdot_file[0]["files"][0]["name"] = "foo..txt"

    c7_dup_file = copy.deepcopy(default_env_groups)
    c7_dup_file[1]["files"].append({"name": "104.TXT", "isDefault": False, "variant": False})

    c7_empty_files = copy.deepcopy(default_env_groups)
    c7_empty_files[1]["files"] = []

    c7_no_default = copy.deepcopy(default_env_groups)
    for f_obj in c7_no_default[0]["files"]:
        f_obj["isDefault"] = False

    c7_bad_batch = copy.deepcopy(default_env_groups)
    c7_bad_batch[0]["batch"] = "xyz"

    c7_dup_gname = copy.deepcopy(default_env_groups)
    c7_dup_gname[1]["name"] = "at environment"

    c7_11_groups = [
        {
            "id": f"grp-{i}",
            "name": f"Group {i}",
            "batch": "all",
            "expanded": False,
            "files": [{"name": f"g{i}.txt", "isDefault": False, "variant": False}]
        }
        for i in range(11)
    ]

    c7_codes = [
        requests.post(f"{base_url}/saveSettings", json={
            "section": "envGroups",
            "baseRevision": 1,
            "value": bad_val,
            "modifier": "Richard",
            "reason": "bad env"
        }).status_code
        for bad_val in (
            c7_bad_path, c7_dotdot_file, c7_dup_file, c7_empty_files,
            c7_no_default, c7_bad_batch, c7_dup_gname, c7_11_groups
        )
    ]
    results.append(check(
        "C7 POST /saveSettings invalid envGroups (8 cases -> 400)",
        all(code == 400 for code in c7_codes),
        f"codes={c7_codes}"
    ))

    # C8: Missing modifier; missing reason; invalid section 'foo' -> all 400
    r_c8_mod = requests.post(f"{base_url}/saveSettings", json={
        "section": "quickPresets", "baseRevision": 2, "value": default_presets, "modifier": "  ", "reason": "ok"
    })
    r_c8_rsn = requests.post(f"{base_url}/saveSettings", json={
        "section": "quickPresets", "baseRevision": 2, "value": default_presets, "modifier": "Richard", "reason": ""
    })
    r_c8_sec = requests.post(f"{base_url}/saveSettings", json={
        "section": "foo", "baseRevision": 0, "value": [], "modifier": "Richard", "reason": "ok"
    })
    results.append(check(
        "C8 POST /saveSettings missing modifier/reason & invalid section -> 400",
        r_c8_mod.status_code == 400 and r_c8_rsn.status_code == 400 and r_c8_sec.status_code == 400,
        f"{r_c8_mod.status_code}/{r_c8_rsn.status_code}/{r_c8_sec.status_code}"
    ))

    # C9: Section independence, 30-item history cap (newest first), /status settingsExists, /backup settings_*
    r_c9_pre = requests.get(f"{base_url}/loadSettings").json()
    qp_rev_still_c5 = ((r_c9_pre.get('sections') or {}).get('quickPresets') or {}).get('revision') == c5_rev

    cur_rev = c5_rev
    c9_all_ok = True
    for idx in range(31):
        resp_loop = requests.post(f"{base_url}/saveSettings", json={
            "section": "quickPresets",
            "baseRevision": cur_rev,
            "value": [{"expr": f"VDP_CI"}, {"expr": f"LOOP_{idx}"}],
            "modifier": "Richard",
            "reason": f"history_cap_step_{idx}"
        })
        if resp_loop.status_code != 200:
            c9_all_ok = False
            break
        cur_rev = resp_loop.json().get('revision')

    r_c9_after = requests.get(f"{base_url}/loadSettings").json()
    c9_hist = r_c9_after.get('history') or []
    r_c9_status = requests.get(f"{base_url}/status").json()
    r_c9_backup = requests.post(f"{base_url}/backup").json()
    c9_bk_files = r_c9_backup.get('backupFiles') or []
    has_set_backup = any(os.path.basename(p).startswith('settings_') for p in c9_bk_files)

    results.append(check(
        "C9 Section independence + 30-item history cap + /status & /backup settings",
        qp_rev_still_c5
        and c9_all_ok
        and len(c9_hist) == 30
        and c9_hist[0].get('reason') == "history_cap_step_30"
        and r_c9_status.get('settingsExists') is True
        and has_set_backup,
        f"qp_indep={qp_rev_still_c5}, hist_len={len(c9_hist)}, latest={c9_hist[0].get('reason') if c9_hist else None}, settingsExists={r_c9_status.get('settingsExists')}"
    ))

    # 安全测试：拒绝路径穿越文件名
    for bad_name in ["../evil.txt", "..\\evil.txt", "/etc/passwd", "a/b.txt", "no_ext"]:
        r = requests.post(f"{base_url}/saveFile", json={"fileName": bad_name, "content": "ftp_path: x"})
        results.append(check(f"Reject unsafe fileName {bad_name!r}", r.status_code == 400, f"HTTP {r.status_code}"))

    # ==================== v1.3 耗时基准兜底接口测试 (D1–D3) ====================
    dur_test_file = os.environ.get('TEST_DURATION_BASELINE_FILE', '').strip()
    if dur_test_file:
        if os.path.exists(dur_test_file):
            os.remove(dur_test_file)
        r_d1_get = requests.get(f"{base_url}/durationBaseline")
        r_d1_st = requests.get(f"{base_url}/status").json()
        results.append(check(
            "D1 GET /durationBaseline 404 & /status durationBaselineExists=False when file missing",
            r_d1_get.status_code == 404 and r_d1_st.get('durationBaselineExists') is False,
            f"status={r_d1_get.status_code}, exists={r_d1_st.get('durationBaselineExists')}"
        ))

        sample_dur = {"schemaVersion": 1, "defaultJob": "at_1100N_236", "jobs": {"at_1100N_236": {"c": [0, 1000]}}}
        os.makedirs(os.path.dirname(os.path.abspath(dur_test_file)), exist_ok=True)
        with open(dur_test_file, 'w', encoding='utf-8') as fh:
            json.dump(sample_dur, fh)

        r_d2_get = requests.get(f"{base_url}/durationBaseline")
        r_d2_body = r_d2_get.json() if r_d2_get.status_code == 200 else {}
        r_d2_st = requests.get(f"{base_url}/status").json()
        results.append(check(
            "D2 GET /durationBaseline 200 & /status durationBaselineExists=True when file present",
            r_d2_get.status_code == 200
            and r_d2_body.get('success') is True
            and (r_d2_body.get('data') or {}).get('defaultJob') == 'at_1100N_236'
            and r_d2_st.get('durationBaselineExists') is True,
            f"status={r_d2_get.status_code}, exists={r_d2_st.get('durationBaselineExists')}"
        ))
    else:
        r_st = requests.get(f"{base_url}/status").json()
        exists_flag = r_st.get('durationBaselineExists')
        r_db = requests.get(f"{base_url}/durationBaseline")
        if exists_flag:
            results.append(check(
                "D1/D2 GET /durationBaseline matches /status durationBaselineExists=True",
                r_db.status_code == 200 and (r_db.json() or {}).get('success') is True,
                f"HTTP {r_db.status_code}"
            ))
        else:
            results.append(check(
                "D1/D2 GET /durationBaseline matches /status durationBaselineExists=False",
                r_db.status_code == 404,
                f"HTTP {r_db.status_code}"
            ))

    r_d3_st = requests.get(f"{base_url}/suiteTags")
    r_d3_cfg = requests.get(f"{base_url}/loadConfigs")
    r_d3_snp = requests.get(f"{base_url}/loadSnippets")
    r_d3_set = requests.get(f"{base_url}/loadSettings")
    r_d3_bk = requests.post(f"{base_url}/backup")
    bk_names = [os.path.basename(p) for p in (r_d3_bk.json().get('backupFiles') or [])] if r_d3_bk.status_code == 200 else []
    results.append(check(
        "D3 Existing endpoints & /backup unaffected by durationBaseline addition",
        r_d3_st.status_code in (200, 404)
        and r_d3_cfg.status_code == 200
        and r_d3_snp.status_code == 200
        and r_d3_set.status_code == 200
        and r_d3_bk.status_code == 200
        and not any(n.startswith('duration') for n in bk_names),
        f"codes={r_d3_cfg.status_code}/{r_d3_snp.status_code}/{r_d3_set.status_code}/{r_d3_bk.status_code}"
    ))

    passed = sum(results)
    total = len(results)
    print(f"\n📊 结果：{passed}/{total} 通过")
    return 0 if passed == total else 1


def main():
    parser = argparse.ArgumentParser(description='测试 TagSelector Python API')
    parser.add_argument('--base-url', default=DEFAULT_API_BASE_URL)
    parser.add_argument('--yes', action='store_true', help='跳过交互确认')
    args = parser.parse_args()

    if not args.yes:
        input(f"将测试 {args.base_url}，按 Enter 开始...")
    sys.exit(run_tests(args.base_url.rstrip('/')))


if __name__ == '__main__':
    main()
