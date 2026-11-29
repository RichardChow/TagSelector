#!/usr/bin/env node
/**
 * TagSelector Frontend Automated Verification Suite (docs/DESIGN_SYSTEM.md Sections 15.1, 18.11.1 & 19.7 A1–A16).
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
        ...composerIds, 'btnEditPresets',
        'rightPanel', 'btnCloseRight', 'fmtSwitch', 'outputCode', 'outputStats', 'btnCopyOutput', 'btnSaveConfig', 'btnSendToTxt', 'matchedCount', 'matchedFilter', 'matchedList',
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
        'rightPanel', 'btnCloseRight', 'previewStatus', 'yamlPreview', 'btnCopyYaml', 'btnGenerate', 'generateHint',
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

// A14: Python backend & test script syntax check (Section 18.11.1)
runCheck('A14', 'python -m py_compile server/api_server.py server/test_api_local.py', () => {
    execFileSync('python', [
        '-m', 'py_compile',
        path.join(REPO_ROOT, 'server', 'api_server.py'),
        path.join(REPO_ROOT, 'server', 'test_api_local.py')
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

if (!process.exitCode) {
    console.log('\nAll A1–A16 automated checks passed!');
}
