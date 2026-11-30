#!/usr/bin/env node
/**
 * TagSelector Frontend Automated Verification Suite (docs/DESIGN_SYSTEM.md Sections 15.1, 18.11.1, 19.7 & 20.6.3 A1–A20).
 * Exits with code 0 when all checks pass, or non-zero on failure.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { execFileSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
    return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function runCheck(code, description, fn) {
    try {
        fn();
        console.log(`[PASS] ${code}: ${description}`);
    } catch (err) {
        console.error(`[FAIL] ${code}: ${description}\n       ${err.message}`);
        process.exitCode = 1;
    }
}

// A1: JS syntax parsing for all 6 external JS files
runCheck('A1', 'All 6 external JS files parse cleanly via vm.Script', () => {
    const jsFiles = [
        'config.js',
        'rf-engine.js',
        'api-client.js',
        'ui-common.js',
        'script.js',
        'config-generator.js'
    ];
    jsFiles.forEach(f => {
        const src = readRepoFile(f);
        new vm.Script(src, { filename: f });
    });
});

// A2: suite-tag-tree.html inline script syntax + single valid JSON data block
runCheck('A2', 'suite-tag-tree.html has exactly 1 valid JSON data block and valid inline JS', () => {
    const html = readRepoFile('suite-tag-tree.html');
    const marker = '<script id="suite-tag-data" type="application/json">';
    const occurrences = html.split(marker).length - 1;
    assert.strictEqual(occurrences, 1, `Expected 1 data marker, found ${occurrences}`);

    const start = html.indexOf(marker) + marker.length;
    const end = html.indexOf('</script>', start);
    assert(end > start, 'Missing closing </script> after suite-tag-data');
    const parsed = JSON.parse(html.slice(start, end));
    assert(Array.isArray(parsed.t) && parsed.t.length > 0, 'Parsed snapshot t array is empty');

    const jsStart = html.lastIndexOf('<script>') + '<script>'.length;
    const jsEnd = html.lastIndexOf('</script>');
    assert(jsEnd > jsStart, 'Could not locate inline main <script> in suite-tag-tree.html');
    new vm.Script(html.slice(jsStart, jsEnd), { filename: 'suite-tag-tree-inline.js' });
});

// A3: suite-tag-tree.html TOKENS:BEGIN..TOKENS:END matches tokens.css verbatim
runCheck('A3', 'suite-tag-tree.html inline TOKENS block matches tokens.css verbatim', () => {
    const tokensCss = readRepoFile('tokens.css').trim();
    const html = readRepoFile('suite-tag-tree.html');
    const beginTag = '/* === TOKENS:BEGIN — copied verbatim from tokens.css, keep identical === */';
    const endTag = '/* === TOKENS:END === */';
    const bIdx = html.indexOf(beginTag);
    const eIdx = html.indexOf(endTag);
    assert(bIdx >= 0 && eIdx > bIdx, 'Missing TOKENS:BEGIN or TOKENS:END markers');
    const extracted = html.slice(bIdx + beginTag.length, eIdx).trim();
    assert.strictEqual(extracted, tokensCss, 'Inline tokens block differs from tokens.css');
});

function loadAppConfigInVm() {
    const win = {
        location: { search: '', hostname: 'localhost', port: '5000', protocol: 'http:' },
        localStorage: { getItem: () => null, setItem: () => {} }
    };
    const sandbox = { window: win, URLSearchParams };
    vm.runInNewContext(readRepoFile('config.js'), sandbox, { filename: 'config.js' });
    return JSON.parse(JSON.stringify(sandbox.window.APP_CONFIG));
}

// A4: Required DOM IDs in tag-selector.html (8.1 + 18.11.1 + 19.7) and txt-generator.html (9.2 + 18.11.1 + 19.7)
runCheck('A4', 'All required DOM IDs exist in tag-selector.html and txt-generator.html', () => {
    const selHtml = readRepoFile('tag-selector.html');
    const txtHtml = readRepoFile('txt-generator.html');

    const composerIds = [
        'composerDock', 'composerHint', 'composerBox', 'autocompleteMenu',
        'composerTokens', 'composerModePrefix', 'composerInput',
        'composerModeSwitch', 'composerPresets', 'snippetBar', 'btnSnippetMore',
        'btnClearComposer', 'liveHitPill', 'btnComposerSubmit'
    ];

    const selRequired = [
        'app',
        'leftRail', 'btnToggleLeft', 'btnNewBlank', 'btnOpenManage', 'cfgSearch', 'btnClearCfgSearch', 'cfgList', 'snapshotStamp', 'apiStatus',
        'teamTabs', 'ownerSelect', 'treeSearch', 'btnClearTreeSearch', 'btnOpenPalette', 'btnToggleMuted', 'btnExpandTop', 'btnTheme', 'btnToggleRight', 'rightBadge',
        'shortcutStrip', 'btnDismissStrip',
        'treeScroll',
        ...composerIds, 'btnEditPresets', 'liveDurationHint',
        'rightPanel', 'btnCloseRight', 'fmtSwitch', 'outputCode', 'outputStats',
        'durationCard', 'durationValue', 'durationCoverage', 'btnDurationDetail',
        'durationJobSelect', 'durationUpgradeWrap', 'durationIncludeUpgrade', 'durationNotice', 'durationBreakdown',
        'btnCopyOutput', 'btnSaveConfig', 'btnSendToTxt', 'matchedCount', 'matchedFilter', 'matchedList',
        'popover', 'paletteBackdrop', 'paletteInput', 'paletteList', 'dialogBackdrop', 'toastWrap',
        'importAllInput', 'importSingleInput', 'importReplaceInput'
    ];

    const txtRequired = [
        'app',
        'leftRail', 'btnToggleLeft', 'txtSelectedBadge', 'btnRefreshConfigs', 'cfgSearch', 'btnClearCfgSearch', 'cfgSort', 'cfgList', 'cfgPagination', 'snapshotStamp', 'apiStatus', 'totalConfigs',
        'txtMergeStatus', 'btnOpenPalette', 'btnTheme', 'btnToggleRight', 'rightBadge',
        'ftpPath', 'patchPath', 'ftpRing', 'fileType',
        'argsCountBadge', 'mergeWarning', 'mergedArgs', 'btnArgsAddHint',
        'envUpdatedNote', 'btnEditEnvFiles',
        'environmentSelector', 'customFileName', 'btnAddCustomFile', 'selectedFilesCount', 'btnClearAllFiles', 'selectedFiles',
        ...composerIds, 'btnSaveSnippet',
        'rightPanel', 'btnCloseRight', 'previewStatus', 'yamlPreview', 'yamlStatsLine',
        'txtDurationBox', 'txtDurationIncludeUpgrade', 'txtDurationList', 'txtDurationFoot',
        'btnCopyYaml', 'btnGenerate', 'generateHint',
        'paletteBackdrop', 'paletteInput', 'paletteList', 'dialogBackdrop', 'toastWrap'
    ];

    const missingSel = selRequired.filter(id => !new RegExp(`id="${id}"`).test(selHtml));
    assert.strictEqual(missingSel.length, 0, 'tag-selector.html missing IDs: ' + missingSel.join(', '));

    const missingTxt = txtRequired.filter(id => !new RegExp(`id="${id}"`).test(txtHtml));
    assert.strictEqual(missingTxt.length, 0, 'txt-generator.html missing IDs: ' + missingTxt.join(', '));
});

// A5: config.js defaultEnvGroups matches all 19 files & metadata; txt-generator.html has no static data-file=" (Section 19.7)
runCheck('A5', 'config.js defaultEnvGroups matches all 19 predefined environment .txt files & metadata; txt-generator.html has no static data-file', () => {
    const appCfg = loadAppConfigInVm();
    assert(appCfg && Array.isArray(appCfg.defaultEnvGroups), 'APP_CONFIG.defaultEnvGroups missing');

    const groups = appCfg.defaultEnvGroups;
    const flatFiles = [];
    const variantFiles = [];
    groups.forEach(g => {
        (g.files || []).forEach(f => {
            flatFiles.push(f.name);
            if (f.variant) variantFiles.push(f.name);
        });
    });

    const expected = [
        '104.txt', '105.txt', '106.txt', '104_25_4bmr.txt', '1022l_105.txt', '106_sec.txt', '1022m_106.txt',
        '2100.txt', '2300.txt', '2400.txt', '2507.txt', '2714.txt', '2120.txt', 'vdp88.txt',
        'CES.txt', 'PTP1588.txt', 'CES(10).txt', 'PTP1588(10).txt', 'PTP1588_2104.txt'
    ];
    assert.deepStrictEqual(flatFiles, expected, 'Flattened defaultEnvGroups file names/order mismatch');

    const atGrp = groups.find(g => g.id === 'at');
    const dataGrp = groups.find(g => g.id === 'data');
    const cesGrp = groups.find(g => g.id === 'ces-ptp');
    assert(atGrp && dataGrp && cesGrp, 'Missing built-in group id (at / data / ces-ptp)');

    assert.strictEqual(atGrp.batch, 'default');
    assert.strictEqual(atGrp.expanded, true);
    assert.deepStrictEqual(
        atGrp.files.filter(f => f.isDefault).map(f => f.name),
        ['104.txt', '105.txt', '106.txt']
    );
    assert.deepStrictEqual(
        variantFiles,
        ['104_25_4bmr.txt', '1022l_105.txt', '106_sec.txt', '1022m_106.txt']
    );

    assert.strictEqual(dataGrp.batch, 'all');
    assert.strictEqual(dataGrp.expanded, false);
    assert.strictEqual(cesGrp.batch, 'all');
    assert.strictEqual(cesGrp.expanded, false);

    const txtHtml = readRepoFile('txt-generator.html');
    assert(!txtHtml.includes('data-file="'), 'txt-generator.html still contains hardcoded data-file="');
});

// A6: Zero external http(s) assets on all 3 pages; zero <link> / <script src> on suite-tag-tree.html
runCheck('A6', 'Zero external CDN links across all 3 pages and suite-tag-tree.html is self-contained', () => {
    for (const page of ['tag-selector.html', 'txt-generator.html', 'suite-tag-tree.html']) {
        const html = readRepoFile(page);
        assert(!/<(script|link)\b[^>]+(src|href)=["']https?:\/\//i.test(html), `${page} contains external http(s) asset`);
    }
    const treeHtml = readRepoFile('suite-tag-tree.html');
    assert(!/<link\b/i.test(treeHtml), 'suite-tag-tree.html contains <link>');
    assert(!/<script\b[^>]+src=/i.test(treeHtml), 'suite-tag-tree.html contains <script src>');
});

// Load RFEngine & build model once for A7–A9
const RF = require(path.join(REPO_ROOT, 'rf-engine.js'));
const rawSnapshot = JSON.parse(readRepoFile('data/suite-tags.json'));
const model = RF.buildModel(rawSnapshot);

// A7: searchTags exact-match-first unit test
runCheck('A7', 'RFEngine.searchTags ranks exact matches #1 (EVPN, evpn, BGP, lag, L2ACL, MTU)', () => {
    assert.strictEqual(typeof RF.searchTags, 'function', 'RFEngine.searchTags is not exported');
    for (const q of ['EVPN', 'evpn', 'BGP', 'lag', 'L2ACL', 'MTU']) {
        const results = RF.searchTags(model, q, { includeMuted: false, limit: 8 });
        assert(results.length > 0, `No results for ${q}`);
        assert.strictEqual(
            results[0].display.toLowerCase(),
            q.toLowerCase(),
            `For query "${q}", expected exact match first, got "${results[0].display}"`
        );
    }
});

// A8: Snapshot model stats regression
runCheck('A8', 'Snapshot buildModel stats match 19/142/1105/8963/905/8058/456', () => {
    assert.deepStrictEqual(model.stats, {
        suites: 19,
        subSuites: 142,
        files: 1105,
        cases: 8963,
        debugCases: 905,
        runnableCases: 8058,
        uniqueTags: 456
    });
});

// A9: RF rule simulation regression counts (49 / 867 / 20)
runCheck('A9', 'evaluateRules regression counts match 49, 867, and 20', () => {
    const r1 = RF.evaluateRules(model, { includes: ['ci_nightANDL2ACL', 'ci_nightANDBFD_all'], excludes: [], suites: [], tests: [], customArgs: [] });
    assert.strictEqual(r1.matchedCount, 49, `Expected 49, got ${r1.matchedCount}`);

    const r2 = RF.evaluateRules(model, { includes: ['ci_nightANDci_night'], excludes: [], suites: [], tests: [], customArgs: [] });
    assert.strictEqual(r2.matchedCount, 867, `Expected 867, got ${r2.matchedCount}`);

    const r3 = RF.evaluateRules(model, { includes: ['regressionANDlsp11'], excludes: [], suites: [], tests: [], customArgs: [] });
    assert.strictEqual(r3.matchedCount, 20, `Expected 20, got ${r3.matchedCount}`);
});

// A10: Zero bare hex colors in styles.css and config-generator.css
runCheck('A10', 'styles.css and config-generator.css contain zero bare hex colors', () => {
    for (const cssFile of ['styles.css', 'config-generator.css']) {
        const content = readRepoFile(cssFile);
        const matches = content.match(/#[0-9A-Fa-f]{3,8}\b/g) || [];
        assert.strictEqual(matches.length, 0, `${cssFile} contains bare hex colors: ${matches.join(', ')}`);
    }
});

// A11: Zero innerHTML usage across all JS files and inline scripts
runCheck('A11', 'Zero innerHTML usage across all frontend JS files and inline scripts', () => {
    const jsSources = [
        'config.js',
        'rf-engine.js',
        'api-client.js',
        'ui-common.js',
        'script.js',
        'config-generator.js'
    ];
    jsSources.forEach(f => {
        const src = readRepoFile(f);
        assert(!/\binnerHTML\b/.test(src), `${f} uses innerHTML`);
        assert(!/\b(prompt|confirm|alert)\s*\(/.test(src), `${f} uses prompt/confirm/alert`);
    });
    const treeHtml = readRepoFile('suite-tag-tree.html');
    const jsStart = treeHtml.lastIndexOf('<script>') + '<script>'.length;
    const jsEnd = treeHtml.lastIndexOf('</script>');
    const inlineJs = treeHtml.slice(jsStart, jsEnd);
    assert(!/\binnerHTML\b/.test(inlineJs), 'suite-tag-tree.html inline JS uses innerHTML');
});

// A12: searchTags prefix-family ranking (Section 18.2)
runCheck('A12', 'RFEngine.searchTags prefix-family ranking matches Section 18.2 (EV, BG, la, BF)', () => {
    const ev = RF.searchTags(model, 'EV', { includeMuted: false, limit: 8 }).map(e => e.display);
    assert.deepStrictEqual(ev.slice(0, 3), ['EVPN', 'EVPN_all', 'EVPN_CFM'], `EV top 3 mismatch: ${ev.slice(0, 3).join(', ')}`);

    const bg = RF.searchTags(model, 'BG', { includeMuted: false, limit: 8 }).map(e => e.display);
    assert.deepStrictEqual(bg.slice(0, 2), ['BGP', 'BGP_all'], `BG top 2 mismatch: ${bg.slice(0, 2).join(', ')}`);

    const la = RF.searchTags(model, 'la', { includeMuted: false, limit: 8 }).map(e => e.display);
    assert.strictEqual(la[0], 'lag', `la #1 mismatch: ${la[0]}`);

    const bf = RF.searchTags(model, 'BF', { includeMuted: false, limit: 8 }).map(e => e.display);
    assert.strictEqual(bf[0], 'BFD_all', `BF #1 mismatch: ${bf[0]}`);
});

// A13: parseArgList unit tests (Section 18.5.1)
runCheck('A13', 'RFEngine.parseArgList passes all Section 18.5.1 unit tests', () => {
    assert.strictEqual(typeof RF.parseArgList, 'function', 'RFEngine.parseArgList is not exported');
    assert.deepStrictEqual(RF.parseArgList('VDP_NA, VDP_TBD'), ['VDP_NA', 'VDP_TBD']);
    assert.deepStrictEqual(
        RF.parseArgList('args:\n- --include ci_nightANDBGP\n- --exclude VDP_NA'),
        ['--include ci_nightANDBGP', '--exclude VDP_NA']
    );
    assert.deepStrictEqual(RF.parseArgList('--variable LIST:a,b'), ['--variable LIST:a,b']);
    assert.deepStrictEqual(RF.parseArgList('ftp_path: \\\\host\\x\nci_nightANDci_night'), ['ci_nightANDci_night']);
    assert.deepStrictEqual(RF.parseArgList('"EVPN"；\'BGP\''), ['EVPN', 'BGP']);
    assert.deepStrictEqual(RF.parseArgList('owner:ZhaoGaoLei'), ['owner:ZhaoGaoLei']);
    assert.deepStrictEqual(RF.parseArgList('  \n \r\n '), []);
});

// A14: Python backend, fetcher & test scripts syntax check (Section 18.11.1 & 20.6.3)
runCheck('A14', 'python -m py_compile server/api_server.py server/test_api_local.py scripts/fetch_duration_baseline.py scripts/test_fetch_duration_baseline.py', () => {
    execFileSync('python', [
        '-m', 'py_compile',
        path.join(REPO_ROOT, 'server', 'api_server.py'),
        path.join(REPO_ROOT, 'server', 'test_api_local.py'),
        path.join(REPO_ROOT, 'scripts', 'fetch_duration_baseline.py'),
        path.join(REPO_ROOT, 'scripts', 'test_fetch_duration_baseline.py')
    ], { stdio: 'pipe' });
});

// A15: Lowercase "txt 生成" shell tab across all 3 pages & no topbar "TXT Generator" heading (Section 18.11.1)
runCheck('A15', 'All 3 pages use "txt 生成" tab label and txt-generator.html has no topbar "TXT Generator" heading', () => {
    for (const page of ['tag-selector.html', 'txt-generator.html', 'suite-tag-tree.html']) {
        const html = readRepoFile(page);
        assert(/>txt 生成</.test(html), `${page} is missing ">txt 生成<" tab label`);
        assert(!/>TXT 生成</.test(html), `${page} still contains uppercase ">TXT 生成<"`);
    }
    const txtHtml = readRepoFile('txt-generator.html');
    assert(!/TXT Generator<\/strong>/.test(txtHtml), 'txt-generator.html still contains "TXT Generator</strong>"');
});

// A16: defaultQuickPresets, removal of hardcoded QUICK_PRESETS, monospace include/exclude & .composer-sep (Section 19.7)
runCheck('A16', 'defaultQuickPresets matches built-in 4 items; script.js has no QUICK_PRESETS; both pages use include/exclude + .composer-sep', () => {
    const appCfg = loadAppConfigInVm();
    assert(appCfg && Array.isArray(appCfg.defaultQuickPresets), 'APP_CONFIG.defaultQuickPresets missing');
    assert.deepStrictEqual(
        appCfg.defaultQuickPresets.map(p => p.expr),
        ['VDP_CI', 'ci_nightANDdata1', 'ci_nightANDdata2', 'regressionANDdata1']
    );

    const scriptJs = readRepoFile('script.js');
    assert(!scriptJs.includes('QUICK_PRESETS'), 'script.js still contains QUICK_PRESETS');

    for (const page of ['tag-selector.html', 'txt-generator.html']) {
        const html = readRepoFile(page);
        const switchMatch = html.match(/<div id="composerModeSwitch"[^>]*>([\s\S]*?)<\/div>/);
        assert(switchMatch, `${page} missing #composerModeSwitch block`);
        const btnLabels = Array.from(switchMatch[1].matchAll(/<button\b[^>]*>([^<]+)<\/button>/g)).map(m => m[1].trim());
        assert.deepStrictEqual(btnLabels, ['include', 'exclude'], `${page} #composerModeSwitch labels mismatch: ${btnLabels.join(', ')}`);
        assert(html.includes('class="composer-sep"'), `${page} missing class="composer-sep"`);
        assert(!html.includes('+ 包含') && !html.includes('− 排除'), `${page} still contains old "+ 包含" / "− 排除" labels`);
    }
});

// A17: Deterministic buildModel indices & cross-language treeHash parity (Section 20.6.3)
runCheck('A17', 'RFEngine.buildModel deterministic indices (suiteCount=1267, caseIdx) & Python/JS treeHash parity', () => {
    assert.strictEqual(model.suiteCount, 1 + 19 + 142 + 1105, `Expected suiteCount 1267, got ${model.suiteCount}`);
    assert.strictEqual(model.allCases.length, 8963, `Expected 8963 cases, got ${model.allCases.length}`);
    for (let i = 0; i < model.allCases.length; i++) {
        const c = model.allCases[i];
        assert.strictEqual(c.caseIdx, i, `Case ${i} caseIdx mismatch: ${c.caseIdx}`);
        assert(
            Array.isArray(c.ancestorSuiteIdxs) && c.ancestorSuiteIdxs.length === c.suiteSegments.length,
            `Case ${i} invalid ancestorSuiteIdxs`
        );
        assert.strictEqual(c.ancestorSuiteIdxs[0], 0, `Case ${i} root suiteIdx must be 0`);
        const leafSuiteIdx = c.ancestorSuiteIdxs[c.ancestorSuiteIdxs.length - 1];
        assert(leafSuiteIdx > 0 && leafSuiteIdx < model.suiteCount, `Case ${i} file suiteIdx out of bounds`);
    }
    assert(/^[0-9a-f]{8}$/.test(model.treeHash), `Invalid treeHash format: ${model.treeHash}`);
    assert.strictEqual(model.treeHash, RF.computeTreeHash(rawSnapshot), 'model.treeHash !== RF.computeTreeHash(rawSnapshot)');

    const pyHash = execFileSync('python', [
        '-c',
        'import json, sys; sys.path.insert(0, "scripts"); import fetch_duration_baseline as f; ' +
        'raw = json.load(open("data/suite-tags.json", encoding="utf-8")); print(f.compute_tree_hash(raw), end="")'
    ], { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    assert.strictEqual(model.treeHash, pyHash, `JS treeHash (${model.treeHash}) !== Python treeHash (${pyHash})`);
});

// A18: compileDurationModel, estimateDuration & formatDuration unit tests (Section 20.6.3)
runCheck('A18', 'RFEngine.compileDurationModel, estimateDuration & formatDuration pass all Section 20.6.3 unit tests', () => {
    // Format duration boundary assertions
    assert.strictEqual(RF.formatDuration(null), '—');
    assert.strictEqual(RF.formatDuration(-1), '—');
    assert.strictEqual(RF.formatDuration(NaN), '—');
    assert.strictEqual(RF.formatDuration(0), '0s');
    assert.strictEqual(RF.formatDuration(500), '< 1s');
    assert.strictEqual(RF.formatDuration(42000), '42s');
    assert.strictEqual(RF.formatDuration(1399000), '23m 19s');
    assert.strictEqual(RF.formatDuration(3599600), '1h');
    assert.strictEqual(RF.formatDuration(20318000), '5h 39m');
    assert.strictEqual(RF.formatDuration(7200000), '2h');

    const evalHit = RF.evaluateRules(model, {
        includes: ['regressionANDlsp11'],
        excludes: [],
        suites: [],
        tests: [],
        customArgs: []
    });
    assert.strictEqual(evalHit.matchedCount, 20);
    const cases = evalHit.matchedCases;
    // Collect unique non-root ancestor suite indices across the 20 matched cases
    const uniqueNonRootSuites = new Set();
    cases.forEach(c => {
        c.ancestorSuiteIdxs.forEach(sid => {
            if (sid > 0) uniqueNonRootSuites.add(sid);
        });
    });
    assert(uniqueNonRootSuites.size < cases.length * 3, 'Expected shared ancestor suites across sibling cases');

    const fullC = [];
    cases.forEach((c, idx) => {
        // idx 0: 0ms normal; idx 1: 0ms skip_zero; idx 2: 5000ms fail_fallback; rest: 1000ms
        let ms = 1000;
        if (idx === 0 || idx === 1) ms = 0;
        else if (idx === 2) ms = 5000;
        fullC.push(c.caseIdx, ms);
    });
    const expectedCaseMs = 5000 + (cases.length - 3) * 1000;
    const suiteRows = [[0, 1399000, 4000]];
    uniqueNonRootSuites.forEach(sid => {
        suiteRows.push([sid, 200, 100]);
    });
    const expectedNonRootMs = uniqueNonRootSuites.size * 300;

    // Pick an unrelated case index not in evalHit for 0-coverage job
    const hitSet = new Set(cases.map(c => c.caseIdx));
    const otherCase = model.allCases.find(c => !hitSet.has(c.caseIdx));
    assert(otherCase, 'Could not find unrelated case');

    const fixture = {
        schemaVersion: 1,
        generated: '2026-11-30T06:00:00Z',
        snapshotRef: {
            generated: model.generated,
            caseCount: model.allCases.length,
            suiteCount: model.suiteCount,
            treeHash: model.treeHash
        },
        defaultJob: 'at_1100N_236',
        txtJobMap: {
            '2100.txt': ['data1_2100A_228', 'data2_2100A_245'],
            '2400.txt': ['data2_2400A_227'],
            '2300.txt': ['data2_2300']
        },
        nonTestSuiteTxts: {
            '105.txt': 'sanity_v8',
            '106.txt': 'sanity_v8',
            'ces.txt': 'legacy',
            'ptp1588.txt': 'legacy'
        },
        jobs: {
            at_1100N_236: {
                group: 'AT',
                testLevel: 'regression',
                recomputedAt: '2026-11-30T05:00:00Z',
                stats: { matchedRunnable: 6026, totalRunnable: 8058, matchedSuites: 877, totalSuites: 1267 },
                root: [1399000, null],
                s: suiteRows,
                c: fullC,
                ff: [cases[2].caseIdx],
                sz: [cases[1].caseIdx]
            },
            data2_2400A_227: {
                group: 'Data2',
                testLevel: 'ci_night',
                txt: '2400.txt',
                seq: 2,
                recomputedAt: '2026-11-30T05:00:00Z',
                stats: { matchedRunnable: 4947, totalRunnable: 8058, matchedSuites: 598, totalSuites: 1267 },
                root: [935000, 35000],
                s: [[0, 935000, 1000]],
                c: [cases[0].caseIdx, 2000, cases[1].caseIdx, 3000], // 2/20 = 10% (< 50%)
                ff: [],
                sz: []
            },
            '233_setup': {
                group: 'AT',
                testLevel: 'regression',
                recomputedAt: '2026-11-30T05:00:00Z',
                stats: { matchedRunnable: 6077, totalRunnable: 8058, matchedSuites: 872, totalSuites: 1267 },
                root: [null, null],
                s: [],
                c: fullC,
                ff: [],
                sz: []
            },
            data1_2100A_228: {
                group: 'Data1',
                testLevel: 'ci_night',
                txt: '2100.txt',
                seq: 1,
                recomputedAt: '2026-11-30T05:00:00Z',
                stats: { matchedRunnable: 480, totalRunnable: 8058, matchedSuites: 129, totalSuites: 1267 },
                root: [3331000, null],
                s: [[0, 3331000, 2000]],
                c: [otherCase.caseIdx, 8000],
                ff: [],
                sz: []
            },
            data2_2100A_245: {
                group: 'Data2',
                testLevel: 'ci_night',
                txt: '2100.txt',
                seq: 2,
                recomputedAt: '2026-11-30T05:00:00Z',
                stats: { matchedRunnable: 565, totalRunnable: 8058, matchedSuites: 153, totalSuites: 1267 },
                root: [1185000, 1291000],
                s: [[0, 1185000, 0]],
                c: fullC.slice(0, 24), // 12/20 = 60%
                ff: [],
                sz: []
            },
            data2_2300: {
                group: 'Data2',
                testLevel: 'ci_night',
                txt: '2300.txt',
                stats: { matchedRunnable: 0, totalRunnable: 8058 },
                root: [null, null],
                s: [],
                c: []
            }
        }
    };

    const dm = RF.compileDurationModel(fixture, model);
    assert(dm && !dm.staleMismatch, 'Expected valid compiled duration model');
    assert(!dm.jobsByName.has('data2_2300'), '0-match job data2_2300 must be filtered out');

    // 1. Atomic P conservation + 0ms & skip_zero covered + fail_fallback + safe upgrade fallback
    const estFull = RF.estimateDuration(evalHit, dm, { jobName: 'at_1100N_236', includeUpgrade: false });
    assert.strictEqual(estFull.status, 'complete');
    assert.strictEqual(estFull.isLowerBound, false);
    assert.strictEqual(estFull.matchedCaseCount, 20);
    assert.strictEqual(estFull.missingCaseCount, 0);
    assert.strictEqual(estFull.skipZeroCount, 1);
    assert.strictEqual(estFull.failFallbackCount, 1);
    assert.strictEqual(estFull.caseMs, expectedCaseMs);
    assert.strictEqual(estFull.rootSetupMs, 1399000);
    assert.strictEqual(estFull.effectiveIncludeUpgrade, true);
    assert.strictEqual(estFull.rootTdMs, 4000);
    assert.strictEqual(estFull.nonRootOverheadMs, expectedNonRootMs);
    assert.strictEqual(estFull.totalMs, expectedCaseMs + 1399000 + 4000 + expectedNonRootMs);

    // 2. 0-coverage guardrail: never return root setup overhead when matchedCaseCount === 0
    const estZero = RF.estimateDuration(evalHit, dm, { jobName: 'data1_2100A_228', includeUpgrade: true });
    assert.strictEqual(estZero.status, 'no_coverage');
    assert.strictEqual(estZero.totalMs, null);
    assert(estZero.suggestedJob && estZero.suggestedJob.jobName === 'at_1100N_236', 'Expected suggestedJob at_1100N_236');

    // 3. Low coverage (< 50%) + dual root includeUpgrade toggle
    const estLowUp = RF.estimateDuration(evalHit, dm, { jobName: 'data2_2400A_227', includeUpgrade: true });
    const estLowNoUp = RF.estimateDuration(evalHit, dm, { jobName: 'data2_2400A_227', includeUpgrade: false });
    assert.strictEqual(estLowUp.status, 'low_coverage');
    assert.strictEqual(estLowUp.isLowerBound, true);
    assert(estLowUp.suggestedJob && estLowUp.suggestedJob.jobName === 'at_1100N_236');
    assert.strictEqual(estLowUp.rootSetupMs, 935000);
    assert.strictEqual(estLowNoUp.rootSetupMs, 35000);
    assert.strictEqual(estLowUp.totalMs - estLowNoUp.totalMs, 900000);

    // 4. Missing root setup -> hasRootSetup === false, isLowerBound === true, status === 'partial'
    const estNoRoot = RF.estimateDuration(evalHit, dm, { jobName: '233_setup', includeUpgrade: true });
    assert.strictEqual(estNoRoot.hasRootSetup, false);
    assert.strictEqual(estNoRoot.isLowerBound, true);
    assert.strictEqual(estNoRoot.status, 'partial');

    // 5. Stale treeHash mismatch -> status === 'stale'
    const staleFixture = JSON.parse(JSON.stringify(fixture));
    staleFixture.snapshotRef.treeHash = 'deadbeef';
    const dmStale = RF.compileDurationModel(staleFixture, model);
    assert(dmStale && dmStale.staleMismatch === true);
    assert.strictEqual(RF.estimateDuration(evalHit, dmStale, {}).status, 'stale');

    // Save dm & evalHit on global for A19 reuse
    global.__a18Fixture = { dm, evalHit };
});

// A19: estimateForTxtFiles multi-machine & non-test_suite / unmapped classification (Section 20.6.3)
runCheck('A19', 'RFEngine.estimateForTxtFiles handles multi-job selection, Sanity_V8, legacy & unmapped files', () => {
    const { dm, evalHit } = global.__a18Fixture;
    const rows = RF.estimateForTxtFiles(
        evalHit,
        dm,
        ['2100.txt', '105.txt', '106.txt', 'CES.txt', 'PTP1588.txt', '108.txt', '2300.txt'],
        { includeUpgrade: true }
    );
    assert.strictEqual(rows.length, 7);

    // 2100.txt picks higher-coverage data2_2100A_245 (12 hits vs 0 hits) and retains both alternatives
    assert.strictEqual(rows[0].kind, 'test_suite');
    assert.strictEqual(rows[0].jobName, 'data2_2100A_245');
    assert.strictEqual(rows[0].alternatives.length, 2);

    assert.strictEqual(rows[1].kind, 'non_test_suite');
    assert.strictEqual(rows[1].framework, 'sanity_v8');
    assert.strictEqual(rows[1].label, 'Sanity_V8');

    assert.strictEqual(rows[2].kind, 'non_test_suite');
    assert.strictEqual(rows[2].framework, 'sanity_v8');

    assert.strictEqual(rows[3].kind, 'non_test_suite');
    assert.strictEqual(rows[3].framework, 'legacy');
    assert.strictEqual(rows[3].label, 'legacy');

    assert.strictEqual(rows[4].kind, 'non_test_suite');
    assert.strictEqual(rows[4].framework, 'legacy');

    assert.strictEqual(rows[5].kind, 'unmapped');
    // 2300.txt had only retired 0-match job data2_2300 -> filtered out -> unmapped
    assert.strictEqual(rows[6].kind, 'unmapped');
    delete global.__a18Fixture;
});

// A20: Repo empty placeholders & Python fetch_duration_baseline offline unit tests F1–F6 (Section 20.6.3)
runCheck('A20', 'Repo data/duration-baseline.{json,js} are valid empty placeholders and Python F1–F6 unit tests pass', () => {
    const jsonRaw = JSON.parse(readRepoFile('data/duration-baseline.json'));
    assert.strictEqual(jsonRaw.empty, true, 'data/duration-baseline.json must have empty: true');
    assert.deepStrictEqual(jsonRaw.jobs, {}, 'data/duration-baseline.json jobs must be empty {}');
    assert.strictEqual(RF.compileDurationModel(jsonRaw, model), null, 'Empty placeholder JSON must compile to null');

    const sandbox = { window: {} };
    vm.runInNewContext(readRepoFile('data/duration-baseline.js'), sandbox, { filename: 'data/duration-baseline.js' });
    const jsRaw = sandbox.window.DURATION_BASELINE_DATA
        ? JSON.parse(JSON.stringify(sandbox.window.DURATION_BASELINE_DATA))
        : null;
    assert(jsRaw && jsRaw.empty === true, 'data/duration-baseline.js must set window.DURATION_BASELINE_DATA.empty = true');
    assert.deepStrictEqual(jsRaw.jobs, {}, 'data/duration-baseline.js jobs must be empty {}');
    assert.strictEqual(RF.compileDurationModel(jsRaw, model), null, 'Empty placeholder JS must compile to null');

    execFileSync('python', [
        '-m', 'unittest', 'discover', '-s', 'scripts', '-p', 'test_fetch_duration_baseline.py'
    ], { cwd: REPO_ROOT, stdio: 'pipe' });
});

if (!process.exitCode) {
    console.log('\nAll A1–A20 automated checks passed!');
}
