#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""拉取 rf-insight Atomic P 原子耗时基准并对齐压缩为 TagSelector 静态耗时包。

唯一主数据源：GET <api-base>?job_name=<job>（live.eta_atom_baseline）
仅纳入 suite_framework == 'test_suite' 的受控 job，严格排除 sanity_v8 与 legacy，
并自动剔除 matchedRunnable == 0 的退役/空匹配 job。

依赖：Python 3 标准库 + robotframework（零新增第三方包）
输出：<out-data-dir>/duration-baseline.json 与 duration-baseline.js（原子替换写入）
"""
import argparse
import collections
import contextlib
import datetime
import io
import json
import os
import re
import sys
import tempfile
import time
import urllib.parse
import urllib.request

from robot.running import TestSuite

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_SUITE_DIR = os.path.normpath(os.path.join(REPO_ROOT, "..", "..", "Case", "test_suite"))
DEFAULT_SUITE_TAGS = os.path.join(REPO_ROOT, "data", "suite-tags.json")
DEFAULT_OUT_DATA_DIR = os.path.join(REPO_ROOT, "data")
DEFAULT_API_BASE = "http://10.91.90.27:18080/api/live/atom-baseline"
DEFAULT_PRIMARY_JOB = "at_1100N_236"
PATH_SEP = "\x1f"

# 内置 33-job 受控元数据兜底（与 rf-insight config/job_config.json 及 scripts/registry_snapshot.json 一致；
# 运行时可通过 --registry 与 --job-config 传入最新权威文件覆盖）
BUILTIN_JOBS = [
    {"name": "104_setup",           "suite_framework": "sanity_v8",  "group": "AT Sanity",               "env": "104",     "test_level": "sanity",     "txt": "104.txt",          "seq": 1},
    {"name": "104_setup_25_4bmr",   "suite_framework": "sanity_v8",  "group": "AT Sanity",               "env": "104",     "test_level": "sanity",     "txt": "104_25_4bmr.txt",  "seq": 1},
    {"name": "105_setup",           "suite_framework": "sanity_v8",  "group": "AT Sanity",               "env": "105",     "test_level": "sanity",     "txt": "105.txt",          "seq": 1},
    {"name": "105_setup_1022l",     "suite_framework": "sanity_v8",  "group": "AT Sanity",               "env": "105",     "test_level": "sanity",     "txt": "1022l_105.txt",    "seq": 1},
    {"name": "105_setup_patch",     "suite_framework": "sanity_v8",  "group": "AT Sanity",               "env": "105",     "test_level": "sanity",     "txt": "105_patch.txt",    "seq": None},
    {"name": "106_setup",           "suite_framework": "sanity_v8",  "group": "AT Sanity",               "env": "106",     "test_level": "sanity",     "txt": "106.txt",          "seq": 1},
    {"name": "106_setup_1022m",     "suite_framework": "sanity_v8",  "group": "AT Sanity",               "env": "106",     "test_level": "sanity",     "txt": "1022m_106.txt",    "seq": 1},
    {"name": "106_setup_macsec",    "suite_framework": "sanity_v8",  "group": "AT Sanity",               "env": "106",     "test_level": "sanity",     "txt": "106_sec.txt",      "seq": 1},
    {"name": "106_setup_patch",     "suite_framework": "sanity_v8",  "group": "AT Sanity",               "env": "106",     "test_level": "sanity",     "txt": "106_patch.txt",    "seq": None},
    {"name": "at_1100N_236",        "suite_framework": "test_suite", "group": "AT CI_Night",             "env": "236",     "test_level": "ci_night",   "txt": "1100N.txt",        "seq": None},
    {"name": "at_1022M_237",        "suite_framework": "test_suite", "group": "AT CI_Night",             "env": "237",     "test_level": "ci_night",   "txt": "1022M.txt",        "seq": None},
    {"name": "233_setup",           "suite_framework": "test_suite", "group": "AT Regression",           "env": "233",     "test_level": "regression", "txt": "233.txt",          "seq": None},
    {"name": "234_setup",           "suite_framework": "test_suite", "group": "AT Regression",           "env": "234",     "test_level": "regression", "txt": "234.txt",          "seq": None},
    {"name": "249_setup",           "suite_framework": "test_suite", "group": "AT Regression",           "env": "249",     "test_level": "regression", "txt": "249.txt",          "seq": None},
    {"name": "data1_2100A_228",     "suite_framework": "test_suite", "group": "Data1",                   "env": "data1",   "test_level": "ci_night",   "txt": "2100.txt",         "seq": 1},
    {"name": "data1_2300_232",      "suite_framework": "test_suite", "group": "Data1",                   "env": "data1",   "test_level": "ci_night",   "txt": "2300.txt",         "seq": 3},
    {"name": "data1_2714A_241",     "suite_framework": "test_suite", "group": "Data1",                   "env": "data1",   "test_level": "ci_night",   "txt": "2714.txt",         "seq": 1},
    {"name": "data1_2120_117",      "suite_framework": "test_suite", "group": "Data1",                   "env": "data1",   "test_level": "ci_night",   "txt": "2120.txt",         "seq": 1},
    {"name": "data2_2100A_245",     "suite_framework": "test_suite", "group": "Data2",                   "env": "data2",   "test_level": "ci_night",   "txt": "2100.txt",         "seq": 2},
    {"name": "data2_2300_167",      "suite_framework": "test_suite", "group": "Data2",                   "env": "data2",   "test_level": "ci_night",   "txt": "2300.txt",         "seq": 1},
    {"name": "data2_2300_230",      "suite_framework": "test_suite", "group": "Data2",                   "env": "data2",   "test_level": "ci_night",   "txt": "2300.txt",         "seq": 2},
    {"name": "data2_2400A_227",     "suite_framework": "test_suite", "group": "Data2",                   "env": "data2",   "test_level": "ci_night",   "txt": "2400.txt",         "seq": 1},
    {"name": "data2_2400A_221",     "suite_framework": "test_suite", "group": "Data2",                   "env": "data2",   "test_level": "ci_night",   "txt": "2400.txt",         "seq": 2},
    {"name": "data2_2507A_222",     "suite_framework": "test_suite", "group": "Data2",                   "env": "data2",   "test_level": "ci_night",   "txt": "2507.txt",         "seq": 1},
    {"name": "data2_vdp_88",        "suite_framework": "test_suite", "group": "Data2",                   "env": "data2",   "test_level": "ci_night",   "txt": "vdp88.txt",        "seq": 1},
    {"name": "data2_2100A_231",     "suite_framework": "test_suite", "group": "Data2",                   "env": "data2",   "test_level": "ci_night",   "txt": "2100.txt",         "seq": None},
    {"name": "data2_2300",          "suite_framework": "test_suite", "group": "Data2",                   "env": "data2",   "test_level": "ci_night",   "txt": "2300.txt",         "seq": None},
    {"name": "data2_2714A_229",     "suite_framework": "test_suite", "group": "Data2",                   "env": "data2",   "test_level": "ci_night",   "txt": "2714.txt",         "seq": None},
    {"name": "ces_sanity",          "suite_framework": "legacy",     "group": "Data3 Sanity&Regression", "env": "ces",     "test_level": "sanity",     "txt": "CES.txt",          "seq": 1},
    {"name": "ces_regression",      "suite_framework": "legacy",     "group": "Data3 Sanity&Regression", "env": "ces",     "test_level": "regression", "txt": "CES.txt",          "seq": None},
    {"name": "ptp1588_sanity",      "suite_framework": "legacy",     "group": "Data3 Sanity&Regression", "env": "ptp1588", "test_level": "sanity",     "txt": "PTP1588.txt",      "seq": 1},
    {"name": "ptp1588_2104_sanity", "suite_framework": "legacy",     "group": "Data3 Sanity&Regression", "env": "ptp1588", "test_level": "sanity",     "txt": "PTP1588_2104.txt", "seq": 1},
    {"name": "ptp1588_regression",  "suite_framework": "legacy",     "group": "Data3 Sanity&Regression", "env": "ptp1588", "test_level": "regression", "txt": "PTP1588.txt",      "seq": None},
]

# job_config.json 里按 (N)>=10 触发升级为 regression 的已知变体文件名
EXTRA_NON_TEST_SUITE_TXTS = {
    "ces(10).txt": "legacy",
    "ptp1588(10).txt": "legacy",
}


def normalize_rf(text):
    return re.sub(r"[\s_]+", "", str(text or "").lower())


def _fnv1a_feed(h, text):
    for b in text.encode("utf-8"):
        h = ((h ^ b) * 0x01000193) & 0xFFFFFFFF
    return h


def compute_tree_hash(raw_suite_tags):
    """按 DESIGN_SYSTEM.md 20.2.1 计算与前端 RFEngine 完全一致的 8 位十六进制 FNV-1a 哈希。"""
    pool = (raw_suite_tags.get("p") or "").split("\n")
    root_name = raw_suite_tags.get("source") or "test_suite"
    h = 0x811C9DC5
    h = _fnv1a_feed(h, f"R:{root_name}\n")

    def walk(raw_node):
        nonlocal h
        name = pool[raw_node[0]]
        h = _fnv1a_feed(h, f"S:{name}\n")
        if len(raw_node) >= 4:
            for rc in (raw_node[2] or []):
                cname = pool[rc[0]]
                h = _fnv1a_feed(h, f"C:{cname}\n")
        else:
            for ch in (raw_node[2] or []):
                walk(ch)

    for rn in (raw_suite_tags.get("t") or []):
        walk(rn)
    return f"{h:08x}"


def _display_group(raw_group, env_val, job_name):
    ev = str(env_val or "").lower()
    jn = str(job_name or "").lower()
    if ev == "data1" or jn.startswith("data1_"):
        return "Data1"
    if ev == "data2" or jn.startswith("data2_"):
        return "Data2"
    return raw_group or "Other"


def resolve_controlled_jobs(registry_path=None, job_config_path=None):
    """合并内置兜底与可选的外部 registry_snapshot.json / job_config.json。"""
    by_name = {j["name"]: dict(j) for j in BUILTIN_JOBS}

    if registry_path:
        with open(registry_path, encoding="utf-8") as f:
            reg_jobs = json.load(f).get("jobs", [])
        new_map = {}
        for item in reg_jobs:
            name = item["name"]
            base = dict(by_name.get(name, {}))
            base.update({
                "name": name,
                "suite_framework": item.get("suite_framework"),
                "group": _display_group(item.get("group"), item.get("env"), name),
                "env": item.get("env"),
                "test_level": item.get("test_level") or base.get("test_level"),
            })
            new_map[name] = base
        by_name = new_map

    if job_config_path:
        with open(job_config_path, encoding="utf-8") as f:
            cfg_jobs = json.load(f).get("jobs", [])
        for item in cfg_jobs:
            name = item.get("job") or item.get("name")
            if not name:
                continue
            if name in by_name:
                by_name[name]["txt"] = item.get("txt")
                by_name[name]["seq"] = item.get("seq")
                if item.get("test_level"):
                    by_name[name]["test_level"] = item.get("test_level")
            else:
                # 新出现在 job_config 但不在旧兜底中的条目（默认按 view 推断框架仅在未给 registry 时启用）
                if not registry_path:
                    view = str(item.get("view") or "").lower()
                    if view in ("at_trex", "data1", "data2"):
                        fw = "test_suite"
                    elif view.startswith("at_10"):
                        fw = "sanity_v8"
                    else:
                        fw = "legacy"
                    by_name[name] = {
                        "name": name,
                        "suite_framework": fw,
                        "group": _display_group(view, view, name),
                        "env": view,
                        "test_level": item.get("test_level") or "ci_night",
                        "txt": item.get("txt"),
                        "seq": item.get("seq"),
                    }

    for entry in by_name.values():
        entry["group"] = _display_group(entry.get("group"), entry.get("env"), entry.get("name"))

    return list(by_name.values())


def build_rf_relpath_map(suite_dir):
    """用 RF TestSuite.from_file_system 构造磁盘相对路径 -> RF suite_path ('\\x1f' 分隔) 映射。"""
    suite_dir_abs = os.path.abspath(suite_dir)
    buf_out, buf_err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(buf_out), contextlib.redirect_stderr(buf_err):
        root = TestSuite.from_file_system(suite_dir_abs)

    rel_to_rf_path = {".": root.name}

    def walk(s, parts):
        src = getattr(s, "source", None)
        if src:
            rel = os.path.relpath(os.path.abspath(str(src)), suite_dir_abs).replace("\\", "/")
            rel_to_rf_path[rel] = PATH_SEP.join(parts)
        for child in s.suites:
            walk(child, parts + [child.name])

    walk(root, [root.name])
    return root.name, rel_to_rf_path


def index_suite_tags(raw_suite_tags):
    """按 DESIGN_SYSTEM.md 20.2.1 严格先序遍历 suite-tags.json，生成确定性下标与相对路径索引。"""
    pool = (raw_suite_tags.get("p") or "").split("\n")
    root_name = raw_suite_tags.get("source") or "test_suite"
    root_force_tags = [pool[i] for i in (raw_suite_tags.get("r") or [])]

    suites = [{"suite_idx": 0, "rel_path": ".", "name": root_name}]
    cases = []

    def decode_tags(ids):
        return [pool[i] for i in ids] if isinstance(ids, list) else []

    def union_norm(a_set, tag_list):
        out = set(a_set)
        for t in tag_list:
            out.add(normalize_rf(t))
        return out

    root_norm = union_norm(set(), root_force_tags)

    def walk(raw_node, parent_rel, inherited_norm):
        name = pool[raw_node[0]]
        rel_path = f"{parent_rel}/{name}" if parent_rel else name
        own_tags = decode_tags(raw_node[1])
        eff_norm = union_norm(inherited_norm, own_tags)
        is_file = len(raw_node) >= 4

        s_idx = len(suites)
        suites.append({"suite_idx": s_idx, "rel_path": rel_path, "name": name})

        if is_file:
            default_tags = decode_tags(raw_node[4]) if len(raw_node) >= 5 else []
            for rc in (raw_node[2] or []):
                cname = pool[rc[0]]
                c_own = decode_tags(rc[1])
                applied = c_own if c_own else default_tags
                c_norm = union_norm(eff_norm, applied)
                is_debug = "debug" in c_norm
                has_ci = "cinight" in c_norm
                has_pure_reg = ("regression" in c_norm) and not has_ci
                c_idx = len(cases)
                cases.append({
                    "case_idx": c_idx,
                    "suite_idx": s_idx,
                    "rel_path": rel_path,
                    "name": cname,
                    "is_runnable": not is_debug,
                    "bucket": 0 if is_debug else (1 if has_ci else (2 if has_pure_reg else 3)),
                })
        else:
            for ch in (raw_node[2] or []):
                walk(ch, rel_path, eff_norm)

    for rn in (raw_suite_tags.get("t") or []):
        walk(rn, "", root_norm)

    tree_hash = compute_tree_hash(raw_suite_tags)
    runnable_count = sum(1 for c in cases if c["is_runnable"])
    ci_count = sum(1 for c in cases if c["bucket"] == 1)
    pure_reg_count = sum(1 for c in cases if c["bucket"] == 2)
    return {
        "source": root_name,
        "generated": raw_suite_tags.get("generated") or "",
        "tree_hash": tree_hash,
        "suite_count": len(suites),
        "case_count": len(cases),
        "runnable_count": runnable_count,
        "ci_count": ci_count,
        "pure_reg_count": pure_reg_count,
        "suites": suites,
        "cases": cases,
    }


def fetch_job_atoms(opener, api_base, job_name, timeout):
    sep = "&" if "?" in api_base else "?"
    url = f"{api_base}{sep}job_name={urllib.parse.quote(job_name)}"
    with opener.open(url, timeout=timeout) as resp:
        status = getattr(resp, "status", 200)
        if status != 200:
            raise RuntimeError(f"HTTP {status} for {url}")
        body = resp.read().decode("utf-8")
    data = json.loads(body)
    if not isinstance(data, list):
        raise ValueError(f"Expected JSON list for {job_name}, got {type(data).__name__}")
    return data


def build_job_entry(job_meta, rows, rf_suite_to_sidx, rf_case_to_cidxs, suite_index_meta):
    """将单个 job 的 atom-baseline 行集压缩为 20.2.2 协议对象。"""
    case_atoms = {}          # (suite_path, atom_name) -> (ms, source_kind)
    suite_setup = {}         # (suite_path, cond) -> ms
    suite_td = {}            # (suite_path, cond) -> ms
    roots_seen = set()
    max_recomputed = ""

    for r in rows:
        sp = r.get("suite_path") or ""
        ak = r.get("atom_kind") or ""
        an = r.get("atom_name") or ""
        ck = r.get("condition_key") or ""
        ms = r.get("baseline_ms")
        sk = r.get("source_kind") or ""
        rec_at = str(r.get("recomputed_at") or "")
        if rec_at and rec_at > max_recomputed:
            max_recomputed = rec_at

        if ms is None or int(ms) < 0 or not sp:
            continue
        ms_int = int(ms)
        is_root = PATH_SEP not in sp
        if is_root:
            roots_seen.add(sp)

        if ak == "case":
            if ck == "default" or (sp, an) not in case_atoms:
                case_atoms[(sp, an)] = (ms_int, sk)
        elif ak == "suite_setup":
            if is_root and ck in ("default", "ftp:false"):
                suite_setup[(sp, ck)] = ms_int
            elif not is_root and ck == "default":
                suite_setup[(sp, "default")] = ms_int
        elif ak == "suite_teardown":
            if ck == "default":
                suite_td[(sp, "default")] = ms_int

    # Root setup (default & ftp:false)
    root_def_ms = None
    root_ftpf_ms = None
    root_rf_candidates = []
    for sp, sidx in rf_suite_to_sidx.items():
        if sidx == 0:
            root_rf_candidates.append(sp)
    for rname in root_rf_candidates + sorted(roots_seen):
        if (rname, "default") in suite_setup and root_def_ms is None:
            root_def_ms = suite_setup[(rname, "default")]
        if (rname, "ftp:false") in suite_setup and root_ftpf_ms is None:
            root_ftpf_ms = suite_setup[(rname, "ftp:false")]

    # Suites array: [suiteIdx, setup_ms | null, teardown_ms | null]
    s_rows = []
    matched_suites = 0
    for sp, sidx in sorted(rf_suite_to_sidx.items(), key=lambda kv: kv[1]):
        st_val = root_def_ms if sidx == 0 else suite_setup.get((sp, "default"))
        td_val = suite_td.get((sp, "default"))
        if st_val is not None or td_val is not None or (sidx == 0 and root_ftpf_ms is not None):
            s_rows.append([sidx, st_val, td_val])
            if st_val is not None or td_val is not None:
                matched_suites += 1

    # Cases flat array & special source index arrays
    c_map = {}   # cidx -> (ms, sk)
    for (sp, an), (ms_int, sk) in case_atoms.items():
        targets = rf_case_to_cidxs.get((sp, an))
        if not targets:
            continue
        for tinfo in targets:
            c_map[tinfo["case_idx"]] = (ms_int, sk, tinfo["is_runnable"])

    c_flat = []
    ff_list = []
    sz_list = []
    matched_runnable = 0
    ff_runnable = 0
    sz_runnable = 0

    for cidx in sorted(c_map.keys()):
        ms_int, sk, is_runnable = c_map[cidx]
        c_flat.append(cidx)
        c_flat.append(ms_int)
        if sk == "fail_fallback":
            ff_list.append(cidx)
            if is_runnable:
                ff_runnable += 1
        elif sk == "skip_zero":
            sz_list.append(cidx)
            if is_runnable:
                sz_runnable += 1
        if is_runnable:
            matched_runnable += 1

    entry = {
        "group": job_meta.get("group") or "Other",
        "testLevel": job_meta.get("test_level") or "",
        "txt": job_meta.get("txt"),
        "seq": job_meta.get("seq"),
        "recomputedAt": max_recomputed,
        "stats": {
            "matchedRunnable": matched_runnable,
            "totalRunnable": suite_index_meta["runnable_count"],
            "matchedSuites": matched_suites,
            "totalSuites": suite_index_meta["suite_count"],
            "failFallbackCount": ff_runnable,
            "skipZeroCount": sz_runnable,
        },
        "root": [root_def_ms, root_ftpf_ms],
        "s": s_rows,
        "c": c_flat,
    }
    if ff_list:
        entry["ff"] = ff_list
    if sz_list:
        entry["sz"] = sz_list
    return entry


def atomic_write_text(target_path, content):
    parent = os.path.dirname(os.path.abspath(target_path))
    os.makedirs(parent, exist_ok=True)
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            newline="\n",
            dir=parent,
            prefix=".tmp_dur_",
            delete=False,
        ) as tf:
            tf.write(content)
            tf.flush()
            os.fsync(tf.fileno())
            tmp_path = tf.name
        os.replace(tmp_path, target_path)
    except Exception:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass
        raise


def generate_duration_baseline(
    suite_dir,
    suite_tags_path,
    out_data_dir,
    api_base=DEFAULT_API_BASE,
    registry_path=None,
    job_config_path=None,
    default_job=DEFAULT_PRIMARY_JOB,
    timeout=60,
):
    """执行完整对齐与拉取，返回结果字典（不直接 sys.exit，便于单测调用）。"""
    if not os.path.isdir(suite_dir):
        raise FileNotFoundError(f"测试套件目录不存在: {suite_dir}")
    if not os.path.isfile(suite_tags_path):
        raise FileNotFoundError(f"suite-tags.json 不存在: {suite_tags_path}")

    with open(suite_tags_path, encoding="utf-8") as f:
        raw_suite_tags = json.load(f)

    idx_meta = index_suite_tags(raw_suite_tags)
    _, rel_to_rf = build_rf_relpath_map(suite_dir)

    rf_suite_to_sidx = {}
    missing_rel = 0
    for s in idx_meta["suites"]:
        rf_p = rel_to_rf.get(s["rel_path"])
        if rf_p is None:
            missing_rel += 1
            continue
        rf_suite_to_sidx[rf_p] = s["suite_idx"]

    rf_case_to_cidxs = collections.defaultdict(list)
    for c in idx_meta["cases"]:
        rf_p = rel_to_rf.get(c["rel_path"])
        if rf_p is None:
            continue
        rf_case_to_cidxs[(rf_p, c["name"])].append({
            "case_idx": c["case_idx"],
            "is_runnable": c["is_runnable"],
        })

    if missing_rel:
        print(f"[warn] {missing_rel} suite node(s) in suite-tags.json not found in {suite_dir}", file=sys.stderr)

    controlled_jobs = resolve_controlled_jobs(registry_path, job_config_path)
    ts_jobs = [j for j in controlled_jobs if j.get("suite_framework") == "test_suite"]
    non_ts_jobs = [j for j in controlled_jobs if j.get("suite_framework") in ("sanity_v8", "legacy")]

    non_ts_txts = dict(EXTRA_NON_TEST_SUITE_TXTS)
    for j in non_ts_jobs:
        txt = str(j.get("txt") or "").strip().lower()
        if txt:
            non_ts_txts[txt] = j["suite_framework"]

    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    jobs_out = {}
    fetch_errors = {}
    skipped_zero_jobs = []

    for jm in ts_jobs:
        jname = jm["name"]
        try:
            rows = fetch_job_atoms(opener, api_base, jname, timeout)
        except Exception as exc:
            fetch_errors[jname] = str(exc)
            print(f"[warn] fetch failed for {jname}: {exc}", file=sys.stderr)
            continue

        entry = build_job_entry(jm, rows, rf_suite_to_sidx, rf_case_to_cidxs, idx_meta)
        if entry["stats"]["matchedRunnable"] == 0:
            skipped_zero_jobs.append(jname)
            print(f"[skip] {jname}: matchedRunnable=0")
            continue

        jobs_out[jname] = entry
        st = entry["stats"]
        c_flat = entry.get("c") or []
        cases_list = idx_meta["cases"]
        ci_hit = 0
        pure_reg_hit = 0
        for ci_i in range(0, len(c_flat) - 1, 2):
            cidx = c_flat[ci_i]
            if 0 <= cidx < len(cases_list):
                bk = cases_list[cidx].get("bucket", 0)
                if bk == 1:
                    ci_hit += 1
                elif bk == 2:
                    pure_reg_hit += 1
        ci_tot = idx_meta.get("ci_count") or 0
        pr_tot = idx_meta.get("pure_reg_count") or 0
        ci_pct = int(round(ci_hit * 100.0 / ci_tot)) if ci_tot > 0 else 0
        pr_pct = int(round(pure_reg_hit * 100.0 / pr_tot)) if pr_tot > 0 else 0
        if ci_hit > 0 and (pure_reg_hit / pr_tot if pr_tot > 0 else 0.0) < 0.20:
            scope_tag = "仅 ci_night"
        elif ci_hit > 0:
            scope_tag = "ci + reg"
        elif pure_reg_hit > 0:
            scope_tag = "仅 reg"
        else:
            scope_tag = "局部"
        print(
            f"[ok] {jname} [{scope_tag}]: ci={ci_hit}/{ci_tot}({ci_pct}%) "
            f"pure_reg={pure_reg_hit}/{pr_tot}({pr_pct}%) total={st['matchedRunnable']} "
            f"suites={st['matchedSuites']}/{st['totalSuites']} ff={st['failFallbackCount']} sz={st['skipZeroCount']}"
        )

    if not jobs_out:
        raise RuntimeError(
            f"未能生成任何有效 test_suite 耗时基准（请求错误={len(fetch_errors)}，0匹配={len(skipped_zero_jobs)}）"
        )

    # txtJobMap：只收录有效 jobs_out，按 (seq is None, seq, name) 排序
    txt_buckets = collections.defaultdict(list)
    for jname, entry in jobs_out.items():
        txt = str(entry.get("txt") or "").strip()
        if txt:
            seq = entry.get("seq")
            txt_buckets[txt.lower()].append((seq is None, seq if seq is not None else 999, jname))

    txt_job_map = {
        txt_low: [item[2] for item in sorted(items)]
        for txt_low, items in sorted(txt_buckets.items())
    }

    chosen_default = default_job if default_job in jobs_out else next(iter(jobs_out.keys()))
    payload = {
        "schemaVersion": 1,
        "generated": datetime.datetime.now().isoformat(timespec="seconds"),
        "sourceApi": api_base,
        "snapshotRef": {
            "generated": idx_meta["generated"],
            "source": idx_meta["source"],
            "suiteCount": idx_meta["suite_count"],
            "caseCount": idx_meta["case_count"],
            "runnableCount": idx_meta["runnable_count"],
            "treeHash": idx_meta["tree_hash"],
        },
        "defaultJob": chosen_default,
        "txtJobMap": txt_job_map,
        "nonTestSuiteTxts": dict(sorted(non_ts_txts.items())),
        "jobs": jobs_out,
    }

    blob = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    json.loads(blob)

    json_out = os.path.join(out_data_dir, "duration-baseline.json")
    js_out = os.path.join(out_data_dir, "duration-baseline.js")
    js_content = (
        "// Generated by scripts/fetch_duration_baseline.py — do not edit manually\n"
        f"window.DURATION_BASELINE_DATA = {blob};\n"
    )
    atomic_write_text(json_out, blob + "\n")
    atomic_write_text(js_out, js_content)

    return {
        "json_out": json_out,
        "js_out": js_out,
        "json_bytes": len(blob.encode("utf-8")),
        "jobs_count": len(jobs_out),
        "skipped_zero_jobs": skipped_zero_jobs,
        "fetch_errors": fetch_errors,
        "tree_hash": idx_meta["tree_hash"],
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description="采集 rf-insight 原子耗时基准并生成 TagSelector 静态包")
    parser.add_argument("--suite-dir", default=DEFAULT_SUITE_DIR, help="Case/test_suite 根目录路径")
    parser.add_argument("--suite-tags", default=DEFAULT_SUITE_TAGS, help="data/suite-tags.json 路径")
    parser.add_argument("--out-data-dir", default=DEFAULT_OUT_DATA_DIR, help="输出目录（默认 data/）")
    parser.add_argument("--api-base", default=DEFAULT_API_BASE, help="rf-insight atom-baseline API 地址")
    parser.add_argument("--registry", default=None, help="可选：registry_snapshot.json 路径")
    parser.add_argument("--job-config", default=None, help="可选：job_config.json 路径")
    parser.add_argument("--default-job", default=DEFAULT_PRIMARY_JOB, help="默认参考测试床 job")
    parser.add_argument("--timeout", type=int, default=60, help="单次 HTTP 请求超时秒数")
    parser.add_argument(
        "--keep-on-error",
        action="store_true",
        help="全部拉取失败时保留现有输出文件并以退出码 2 返回（供 Jenkins 标 UNSTABLE）",
    )
    args = parser.parse_args(argv)

    t0 = time.monotonic()
    try:
        res = generate_duration_baseline(
            suite_dir=args.suite_dir,
            suite_tags_path=args.suite_tags,
            out_data_dir=args.out_data_dir,
            api_base=args.api_base,
            registry_path=args.registry,
            job_config_path=args.job_config,
            default_job=args.default_job,
            timeout=args.timeout,
        )
    except Exception as exc:
        if args.keep_on_error:
            print(f"[WARN] 耗时基准更新失败，保留既有文件不变：{exc}", file=sys.stderr)
            return 2
        print(f"[ERROR] 耗时基准生成失败：{exc}", file=sys.stderr)
        return 1

    dt = time.monotonic() - t0
    print(
        f"完成：{res['jobs_count']} 个有效 job，treeHash={res['tree_hash']}，"
        f"大小={res['json_bytes'] / 1024:.1f} KB，耗时={dt:.1f}s -> {res['json_out']}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
