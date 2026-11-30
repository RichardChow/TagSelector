#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Offline unit tests F1–F6 for scripts/fetch_duration_baseline.py (DESIGN_SYSTEM.md 20.8.4)."""
import http.server
import json
import os
import shutil
import socketserver
import subprocess
import sys
import tempfile
import threading
import urllib.parse
import unittest

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import fetch_duration_baseline as F  # noqa: E402


def _write(path, content):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(content)


def _read(path):
    with open(path, encoding="utf-8") as fh:
        return fh.read()


class _MockAtomServer:
    def __init__(self, fixtures_by_job, fail_all=False):
        self.fixtures = fixtures_by_job
        self.fail_all = fail_all
        self._httpd = None
        self._thread = None
        self.port = None

    def __enter__(self):
        fixtures = self.fixtures
        fail_all = self.fail_all

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                if fail_all:
                    self.send_response(503)
                    self.end_headers()
                    return
                parsed = urllib.parse.urlparse(self.path)
                qs = urllib.parse.parse_qs(parsed.query)
                job = (qs.get("job_name") or [""])[0]
                if job not in fixtures:
                    self.send_response(404)
                    self.end_headers()
                    return
                payload = json.dumps(fixtures[job]).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

            def log_message(self, fmt, *args):
                return

        class ReusableTCPServer(socketserver.TCPServer):
            allow_reuse_address = True

        self._httpd = ReusableTCPServer(("127.0.0.1", 0), Handler)
        self.port = self._httpd.server_address[1]
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)
        self._thread.start()
        return self

    def __exit__(self, exc_type, exc, tb):
        if self._httpd:
            self._httpd.shutdown()
            self._httpd.server_close()


class TestFetchDurationBaseline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base_tmp = tempfile.mkdtemp(prefix="ts_fdb_cls_")
        cls.suite_dir = os.path.join(cls.base_tmp, "test_suite")
        out_extract = os.path.join(cls.base_tmp, "extract")
        base_data = os.path.join(cls.base_tmp, "base_data")
        dummy_html = os.path.join(cls.base_tmp, "dummy.html")
        _write(
            dummy_html,
            '<!doctype html><script id="suite-tag-data" type="application/json">{}</script>',
        )

        _write(os.path.join(cls.suite_dir, "__init__.robot"), "*** Settings ***\nForce Tags    root_tag\n")
        _write(
            os.path.join(cls.suite_dir, "001_debug.robot"),
            "*** Test Cases ***\nShould Be Excluded\n    No Operation\n",
        )
        _write(
            os.path.join(cls.suite_dir, "AI_36_TP_Service", "ai.robot"),
            "*** Test Cases ***\nAI Excluded Case\n    No Operation\n",
        )
        _write(
            os.path.join(cls.suite_dir, "09_ACL", "__init__.robot"),
            "*** Settings ***\nForce Tags    ACL_all    regression\n",
        )
        _write(
            os.path.join(cls.suite_dir, "09_ACL", "009_l3_user_acl", "0902_l3_basic_acl.robot"),
            (
                "*** Settings ***\nForce Tags    ci_night    L3ACL\n"
                "*** Test Cases ***\n"
                "1.create_acl\n    No Operation\n"
                "2.zero_skip_case\n    No Operation\n"
                "3.dbg_case\n    [Tags]    debug\n    No Operation\n"
            ),
        )
        _write(
            os.path.join(cls.suite_dir, "09_ACL", "009_l3_user_acl", "0909_l3_acl_on_VRF.robot"),
            (
                "*** Settings ***\nForce Tags    L3ACL\n"
                "*** Test Cases ***\n"
                "1.vrf_fail_fb\n    No Operation\n"
                "dup_case\n    No Operation\n"
                "dup_case\n    [Tags]    ci_night\n    No Operation\n"
            ),
        )

        subprocess.run(
            [sys.executable, os.path.join(SCRIPT_DIR, "extract_suite_tags.py"),
             "--suite-dir", cls.suite_dir, "--out-dir", out_extract],
            check=True,
            capture_output=True,
            text=True,
        )
        subprocess.run(
            [sys.executable, os.path.join(SCRIPT_DIR, "build_suite_tag_tree.py"),
             "--json", os.path.join(out_extract, "test_suite_tags.json"),
             "--html", dummy_html,
             "--out-data-dir", base_data],
            check=True,
            capture_output=True,
            text=True,
        )
        cls.suite_tags_path = os.path.join(base_data, "suite-tags.json")
        cls.reg_path = os.path.join(cls.base_tmp, "registry_snapshot.json")
        cls.cfg_path = os.path.join(cls.base_tmp, "job_config.json")
        _write(
            cls.reg_path,
            json.dumps({
                "jobs": [
                    {"name": "at_1100N_236", "suite_framework": "test_suite", "group": "AT CI_Night", "env": "236", "test_level": "ci_night"},
                    {"name": "data1_2100A_228", "suite_framework": "test_suite", "group": "Data1&2 CI_Night", "env": "data1", "test_level": "ci_night"},
                    {"name": "data2_2100A_245", "suite_framework": "test_suite", "group": "Data1&2 CI_Night", "env": "data2", "test_level": "ci_night"},
                    {"name": "data2_2300", "suite_framework": "test_suite", "group": "Data1&2 CI_Night", "env": "data2", "test_level": "ci_night"},
                    {"name": "105_setup", "suite_framework": "sanity_v8", "group": "AT Sanity", "env": "105", "test_level": "sanity"},
                    {"name": "ces_sanity", "suite_framework": "legacy", "group": "Data3 Sanity&Regression", "env": "ces", "test_level": "sanity"},
                ]
            }),
        )
        _write(
            cls.cfg_path,
            json.dumps({
                "jobs": [
                    {"job": "at_1100N_236", "txt": "1100N.txt", "test_level": "ci_night"},
                    {"job": "data1_2100A_228", "txt": "2100.txt", "seq": 1, "test_level": "ci_night"},
                    {"job": "data2_2100A_245", "txt": "2100.txt", "seq": 2, "test_level": "ci_night"},
                    {"job": "data2_2300", "txt": "2300.txt", "test_level": "ci_night"},
                    {"job": "105_setup", "txt": "105.txt", "seq": 1, "test_level": "sanity"},
                    {"job": "ces_sanity", "txt": "CES.txt", "seq": 1, "test_level": "sanity"},
                ]
            }),
        )

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.base_tmp, ignore_errors=True)

    def setUp(self):
        self.out_data = tempfile.mkdtemp(prefix="ts_fdb_out_")

    def tearDown(self):
        shutil.rmtree(self.out_data, ignore_errors=True)

    def _mock_fixtures(self):
        p_root = "Test Suite"
        p_acl = "Test Suite\x1f09 ACL"
        p_sub = "Test Suite\x1f09 ACL\x1f009 L3 User Acl"
        p_f1 = f"{p_sub}\x1f0902 L3 Basic Acl"
        p_f2 = f"{p_sub}\x1f0909 l3 acl on VRF"
        p_ai = "Test Suite\x1fAI 36 TP Service\x1fAi"

        at_rows = [
            {"suite_path": p_root, "atom_kind": "suite_setup", "atom_name": "", "condition_key": "default", "baseline_ms": 1200000, "source_kind": "pass", "recomputed_at": "2026-11-30T03:40:00Z"},
            {"suite_path": p_root, "atom_kind": "suite_teardown", "atom_name": "", "condition_key": "default", "baseline_ms": 1000, "source_kind": "pass", "recomputed_at": "2026-11-30T03:40:00Z"},
            {"suite_path": p_acl, "atom_kind": "suite_setup", "atom_name": "", "condition_key": "default", "baseline_ms": 0, "source_kind": "partial_pass", "recomputed_at": "2026-11-30T03:40:00Z"},
            {"suite_path": p_f1, "atom_kind": "case", "atom_name": "1.create_acl", "condition_key": "default", "baseline_ms": 15000, "source_kind": "pass", "recomputed_at": "2026-11-30T03:41:00Z"},
            {"suite_path": p_f1, "atom_kind": "case", "atom_name": "2.zero_skip_case", "condition_key": "default", "baseline_ms": 0, "source_kind": "skip_zero", "recomputed_at": "2026-11-30T03:41:00Z"},
            {"suite_path": p_f2, "atom_kind": "case", "atom_name": "1.vrf_fail_fb", "condition_key": "default", "baseline_ms": 42000, "source_kind": "fail_fallback", "recomputed_at": "2026-11-30T03:41:00Z"},
            {"suite_path": p_f2, "atom_kind": "case", "atom_name": "dup_case", "condition_key": "default", "baseline_ms": 8000, "source_kind": "pass", "recomputed_at": "2026-11-30T03:41:00Z"},
            {"suite_path": p_ai, "atom_kind": "case", "atom_name": "AI Excluded Case", "condition_key": "default", "baseline_ms": 99000, "source_kind": "pass", "recomputed_at": "2026-11-30T03:41:00Z"},
        ]
        d1_rows = [
            {"suite_path": p_f1, "atom_kind": "case", "atom_name": "1.create_acl", "condition_key": "default", "baseline_ms": 12000, "source_kind": "pass", "recomputed_at": "2026-11-30T03:40:00Z"},
        ]
        d2_rows = [
            {"suite_path": p_root, "atom_kind": "suite_setup", "atom_name": "", "condition_key": "default", "baseline_ms": 900000, "source_kind": "pass", "recomputed_at": "2026-11-30T03:40:00Z"},
            {"suite_path": p_root, "atom_kind": "suite_setup", "atom_name": "", "condition_key": "ftp:false", "baseline_ms": 35000, "source_kind": "pass", "recomputed_at": "2026-11-30T03:40:00Z"},
            {"suite_path": p_f2, "atom_kind": "case", "atom_name": "1.vrf_fail_fb", "condition_key": "default", "baseline_ms": 40000, "source_kind": "pass", "recomputed_at": "2026-11-30T03:40:00Z"},
        ]
        orphan_rows = [
            {"suite_path": "Old Root\x1fLegacy Suite", "atom_kind": "case", "atom_name": "old_case", "condition_key": "default", "baseline_ms": 5000, "source_kind": "pass", "recomputed_at": "2026-10-01T00:00:00Z"},
        ]
        return {
            "at_1100N_236": at_rows,
            "data1_2100A_228": d1_rows,
            "data2_2100A_245": d2_rows,
            "data2_2300": orphan_rows,
        }

    def test_f1_f2_f3_alignment_encoding_and_filtering(self):
        """F1 + F2 + F3: RF case/suite alignment, dup_case, skip_zero/fail_fallback, 0-match filter, txt maps."""
        with _MockAtomServer(self._mock_fixtures()) as srv:
            api_url = f"http://127.0.0.1:{srv.port}/api/live/atom-baseline"
            rc = F.main([
                "--suite-dir", self.suite_dir,
                "--suite-tags", self.suite_tags_path,
                "--out-data-dir", self.out_data,
                "--api-base", api_url,
                "--registry", self.reg_path,
                "--job-config", self.cfg_path,
            ])
            self.assertEqual(rc, 0)

        out_json = os.path.join(self.out_data, "duration-baseline.json")
        out_js = os.path.join(self.out_data, "duration-baseline.js")
        self.assertTrue(os.path.isfile(out_json))
        self.assertTrue(os.path.isfile(out_js))

        data = json.loads(_read(out_json))
        self.assertEqual(data["schemaVersion"], 1)
        self.assertEqual(data["defaultJob"], "at_1100N_236")
        self.assertEqual(data["snapshotRef"]["suiteCount"], 5)
        self.assertEqual(data["snapshotRef"]["caseCount"], 6)
        self.assertEqual(data["snapshotRef"]["runnableCount"], 5)

        self.assertEqual(set(data["jobs"].keys()), {"at_1100N_236", "data1_2100A_228", "data2_2100A_245"})

        at = data["jobs"]["at_1100N_236"]
        self.assertEqual(at["stats"]["matchedRunnable"], 5)
        self.assertEqual(at["stats"]["failFallbackCount"], 1)
        self.assertEqual(at["stats"]["skipZeroCount"], 1)
        self.assertEqual(at["root"], [1200000, None])

        c_pairs = dict(zip(at["c"][0::2], at["c"][1::2]))
        self.assertEqual(len(c_pairs), 5)
        self.assertEqual(c_pairs[1], 0)
        self.assertEqual(c_pairs[4], 8000)
        self.assertEqual(c_pairs[5], 8000)
        self.assertEqual(at["sz"], [1])
        self.assertEqual(at["ff"], [3])

        d2 = data["jobs"]["data2_2100A_245"]
        self.assertEqual(d2["group"], "Data2")
        self.assertEqual(d2["root"], [900000, 35000])
        self.assertEqual(data["jobs"]["data1_2100A_228"]["group"], "Data1")

        self.assertEqual(data["txtJobMap"]["2100.txt"], ["data1_2100A_228", "data2_2100A_245"])
        self.assertNotIn("2300.txt", data["txtJobMap"])
        self.assertEqual(data["nonTestSuiteTxts"]["105.txt"], "sanity_v8")
        self.assertEqual(data["nonTestSuiteTxts"]["ces.txt"], "legacy")
        self.assertEqual(data["nonTestSuiteTxts"]["ces(10).txt"], "legacy")

    def test_f4_keep_on_error_preserves_existing_files_with_exit_2(self):
        """F4: --keep-on-error preserves existing duration-baseline.{json,js} byte-for-byte and returns 2."""
        out_json = os.path.join(self.out_data, "duration-baseline.json")
        out_js = os.path.join(self.out_data, "duration-baseline.js")
        sentinel_json = '{"sentinel":123}\n'
        sentinel_js = 'window.DURATION_BASELINE_DATA = {"sentinel":123};\n'
        _write(out_json, sentinel_json)
        _write(out_js, sentinel_js)

        with _MockAtomServer({}, fail_all=True) as srv:
            rc = F.main([
                "--suite-dir", self.suite_dir,
                "--suite-tags", self.suite_tags_path,
                "--out-data-dir", self.out_data,
                "--api-base", f"http://127.0.0.1:{srv.port}/api/live/atom-baseline",
                "--registry", self.reg_path,
                "--timeout", "2",
                "--keep-on-error",
            ])
        self.assertEqual(rc, 2)
        self.assertEqual(_read(out_json), sentinel_json)
        self.assertEqual(_read(out_js), sentinel_js)

    def test_f5_without_keep_on_error_returns_exit_1_and_keeps_files(self):
        """F5: Without --keep-on-error, failed API returns 1 and still does not corrupt existing files."""
        out_json = os.path.join(self.out_data, "duration-baseline.json")
        sentinel_json = '{"sentinel":456}\n'
        _write(out_json, sentinel_json)

        with _MockAtomServer({}, fail_all=True) as srv:
            rc = F.main([
                "--suite-dir", self.suite_dir,
                "--suite-tags", self.suite_tags_path,
                "--out-data-dir", self.out_data,
                "--api-base", f"http://127.0.0.1:{srv.port}/api/live/atom-baseline",
                "--registry", self.reg_path,
                "--timeout", "2",
            ])
        self.assertEqual(rc, 1)
        self.assertEqual(_read(out_json), sentinel_json)

    def test_f6_cross_language_tree_hash_matches_js_reference(self):
        """F6: Python compute_tree_hash matches Node JS FNV-1a UTF-8 and RFEngine.computeTreeHash."""
        real_snapshot_path = os.path.join(REPO_ROOT, "data", "suite-tags.json")
        raw = json.loads(_read(real_snapshot_path))
        py_hash = F.compute_tree_hash(raw)
        self.assertRegex(py_hash, r"^[0-9a-f]{8}$")

        node_code = r"""
const fs = require('fs');
const raw = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
const RF = require(process.argv[2]);
const enc = new TextEncoder();
let h = 0x811c9dc5;
function feed(str) {
  const bytes = enc.encode(str);
  for (let i = 0; i < bytes.length; i++) {
    h = Math.imul(h ^ bytes[i], 0x01000193) >>> 0;
  }
}
const pool = (raw.p || '').split('\n');
feed('R:' + (raw.source || 'test_suite') + '\n');
function walk(n) {
  feed('S:' + pool[n[0]] + '\n');
  if (n.length >= 4) {
    (n[2] || []).forEach(c => feed('C:' + pool[c[0]] + '\n'));
  } else {
    (n[2] || []).forEach(walk);
  }
}
(raw.t || []).forEach(walk);
const refHash = h.toString(16).padStart(8, '0');
if (typeof RF.computeTreeHash === 'function') {
  const rfHash = RF.computeTreeHash(raw);
  if (rfHash !== refHash) {
    process.stderr.write(`RF.computeTreeHash mismatch: ${rfHash} !== ${refHash}\n`);
    process.exit(2);
  }
}
process.stdout.write(refHash);
"""
        proc = subprocess.run(
            ["node", "-e", node_code, real_snapshot_path, os.path.join(REPO_ROOT, "rf-engine.js")],
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertEqual(py_hash, proc.stdout.strip())


if __name__ == "__main__":
    unittest.main()
