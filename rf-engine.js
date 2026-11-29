/**
 * Robot Framework Tag & Suite Simulation Engine (pure JS, browser + Node compatible).
 * Implements RF tag normalization, TagPatterns (OR / NOT / AND / & / * / ?),
 * --suite / --test matching, taxonomy classification, hit simulation, and v1/v2 config compatibility.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.RFEngine = factory();
    }
})(typeof window !== 'undefined' ? window : globalThis, function () {
    'use strict';

    const DEFAULT_TAXONOMY = {
        testLevels: [
            { key: 'ci_night', label: 'CI Night', shortLabel: 'CI' },
            { key: 'regression', label: 'Regression', shortLabel: 'Reg' }
        ],
        teamTags: ['data1', 'data2'],
        debugTags: ['debug'],
        vdpSpecialTags: ['VDP_CI'],
        envConstraintTags: [
            'VDP_NA', 'VDP_TBD', 'not_trex', 'not_ixia', 'not_spt',
            'not2714', '1022m-notrun', 'not_fix', '2NE', '4NE', '3NE'
        ],
        mutedTags: [
            'sanity', 'sanity1', 'ci_night2', 'my_test',
            'fufu', 'pass', 'fail', 'ai_suite'
        ],
        ownerPrefix: 'owner:',
        suiteAllSuffix: '_all',
        defaultExcludes: []
    };

    /** Robot Framework tag/name normalization: lowercase, remove spaces and underscores */
    function normalizeRF(str) {
        return String(str || '').toLowerCase().replace(/[\s_]+/g, '');
    }

    /** Convert RF wildcard pattern (* and ?) into anchored RegExp on normalized strings */
    function wildcardToRegExp(normPattern) {
        const escaped = normPattern.replace(/[.+^${}()|[\]\\]/g, '\\$&');
        const regexStr = '^' + escaped.replace(/\*/g, '.*').replace(/\?/g, '.') + '$';
        return new RegExp(regexStr);
    }

    /** Match a single tag token (may contain * or ?) against an array/Set of normalized tags */
    function matchSingleTag(token, normTagList) {
        const normToken = normalizeRF(token);
        if (!normToken) return false;
        if (!normToken.includes('*') && !normToken.includes('?')) {
            return normTagList.has(normToken);
        }
        const re = wildcardToRegExp(normToken);
        for (const t of normTagList) {
            if (re.test(t)) return true;
        }
        return false;
    }

    /** Match an AND-expression (supports uppercase AND or &) */
    function matchAndExpr(expr, normTagSet) {
        const parts = expr.split(/AND|&/).map(s => s.trim()).filter(Boolean);
        if (!parts.length) return false;
        return parts.every(part => matchSingleTag(part, normTagSet));
    }

    /**
     * Match a full Robot Framework TagPattern:
     * Precedence (low -> high): OR  <  NOT  <  AND (&)
     * - "aORb"          => match(a) || match(b)
     * - "aNOTbNOTc"     => match(a) && !match(b) && !match(c)
     * - "NOTa"          => !match(a)
     * - "aANDb" / "a&b" => match(a) && match(b)
     */
    function matchTagPattern(pattern, normTagSet) {
        const raw = String(pattern || '').trim();
        if (!raw) return false;

        const orBranches = raw.split('OR');
        for (const branch of orBranches) {
            const trimmed = branch.trim();
            if (!trimmed) continue;

            if (trimmed.includes('NOT')) {
                const notParts = trimmed.split('NOT');
                const positive = notParts[0].trim();
                const negatives = notParts.slice(1).map(s => s.trim()).filter(Boolean);

                const posOk = positive ? matchAndExpr(positive, normTagSet) : true;
                if (!posOk) continue;
                const negHit = negatives.some(neg => matchAndExpr(neg, normTagSet));
                if (!negHit) return true;
            } else {
                if (matchAndExpr(trimmed, normTagSet)) return true;
            }
        }
        return false;
    }

    /** Strip RF ordering prefix (digits + double underscore) & .robot extension */
    function toRFSuiteSegment(name) {
        let s = String(name || '');
        s = s.replace(/\.robot$/i, '');
        s = s.replace(/^\d+__/, '');
        return s;
    }

    /**
     * Match RF --suite pattern against a suite's path segments (e.g. ['test_suite', '35_TP_Tunnel', '024_TP_Tunnels', '0241Non_diff head_tail_tunnel']).
     * RF matches short name or any dot-separated parent suffix.
     */
    function matchSuitePattern(pattern, suiteSegments) {
        const raw = String(pattern || '').trim();
        if (!raw) return false;
        const patParts = raw.split('.').map(p => normalizeRF(toRFSuiteSegment(p)));
        const segNorms = suiteSegments.map(s => normalizeRF(toRFSuiteSegment(s)));

        if (patParts.length > segNorms.length) {
            // Also allow wildcard spanning dots on full normalized dot path
            const fullNorm = segNorms.join('.');
            const fullPat = patParts.join('.');
            return wildcardToRegExp(fullPat).test(fullNorm);
        }

        // Check if pattern matches any contiguous suffix (or any ancestor directory suite!)
        // In RF, --suite ParentSuite selects all child suites & test cases under ParentSuite.
        for (let end = patParts.length; end <= segNorms.length; end++) {
            const start = end - patParts.length;
            let allOk = true;
            for (let k = 0; k < patParts.length; k++) {
                if (!wildcardToRegExp(patParts[k]).test(segNorms[start + k])) {
                    allOk = false;
                    break;
                }
            }
            if (allOk) return true;
        }
        return false;
    }

    /** Match RF --test pattern against test case name or suite.test long name */
    function matchTestPattern(pattern, testCase) {
        const raw = String(pattern || '').trim();
        if (!raw) return false;
        const normCase = normalizeRF(testCase.name);
        if (!raw.includes('.')) {
            return wildcardToRegExp(normalizeRF(raw)).test(normCase);
        }
        const parts = raw.split('.');
        const testPat = normalizeRF(parts[parts.length - 1]);
        const suitePat = parts.slice(0, -1).join('.');
        return wildcardToRegExp(testPat).test(normCase) && matchSuitePattern(suitePat, testCase.suiteSegments);
    }

    function compileTaxonomy(customTaxonomy) {
        const t = Object.assign({}, DEFAULT_TAXONOMY, customTaxonomy || {});
        const levelKeys = new Set((t.testLevels || []).map(l => normalizeRF(typeof l === 'string' ? l : l.key)));
        const teamKeys = new Set((t.teamTags || []).map(normalizeRF));
        const debugKeys = new Set((t.debugTags || []).map(normalizeRF));
        const vdpKeys = new Set((t.vdpSpecialTags || []).map(normalizeRF));
        const envKeys = new Set((t.envConstraintTags || []).map(normalizeRF));
        const mutedKeys = new Set((t.mutedTags || []).map(normalizeRF));
        const ownerPrefix = (t.ownerPrefix || 'owner:').toLowerCase();
        const suiteAllSuffix = (t.suiteAllSuffix || '_all').toLowerCase();

        return {
            raw: t,
            levelKeys,
            teamKeys,
            debugKeys,
            vdpKeys,
            envKeys,
            mutedKeys,
            ownerPrefix,
            suiteAllSuffix
        };
    }

    function classifyTag(tag, compiledTax) {
        const tax = compiledTax && compiledTax.levelKeys ? compiledTax : compileTaxonomy(compiledTax);
        const lower = String(tag || '').trim().toLowerCase();
        const norm = normalizeRF(tag);

        if (lower.startsWith(tax.ownerPrefix)) return 'owner';
        if (tax.levelKeys.has(norm)) return 'level';
        if (tax.teamKeys.has(norm)) return 'team';
        if (tax.debugKeys.has(norm)) return 'debug';
        if (tax.vdpKeys.has(norm)) return 'vdp';
        if (tax.envKeys.has(norm)) return 'env';
        if (tax.mutedKeys.has(norm)) return 'muted';
        if (lower.endsWith(tax.suiteAllSuffix)) return 'suite_all';
        return 'feature';
    }

    function extractOwnerDisplay(tag, ownerPrefix) {
        const prefixLen = (ownerPrefix || 'owner:').length;
        return String(tag || '').slice(prefixLen).trim();
    }

    function canonicalOwnerKey(ownerDisplay) {
        return normalizeRF(ownerDisplay);
    }

    /**
     * Decode compact snapshot ({ generated, source, r, p, t }) into a rich, indexed model.
     */
    function buildModel(rawData, customTaxonomy) {
        const tax = compileTaxonomy(customTaxonomy);
        const pool = (rawData.p || '').split('\n');
        const rootName = rawData.source || 'test_suite';
        const rootForceTags = Array.isArray(rawData.r) ? rawData.r.map(i => pool[i]) : [];

        const nodesById = new Map();
        const allCases = [];
        const allFiles = [];
        const tagIndex = new Map(); // norm -> { norm, display, category, totalCases, runnableCases, topSuites: Map, ownNodesCount }
        const ownerIndex = new Map(); // ownerKey -> { key, display, counts }

        function registerTag(tag, topSuiteName, isCaseLevel, isRunnable, isOwnNode) {
            const norm = normalizeRF(tag);
            const cat = classifyTag(tag, tax);
            let entry = tagIndex.get(norm);
            if (!entry) {
                entry = {
                    norm,
                    display: tag,
                    variants: new Set([tag]),
                    category: cat,
                    totalCases: 0,
                    runnableCases: 0,
                    topSuites: new Map(),
                    ownNodesCount: 0
                };
                tagIndex.set(norm, entry);
            } else {
                entry.variants.add(tag);
                // Prefer cleaner capitalization (e.g. 'data2' over 'Data2')
                if (cat === 'team' && tag === tag.toLowerCase()) {
                    entry.display = tag;
                }
            }
            if (isOwnNode) {
                entry.ownNodesCount += 1;
            }
            if (isCaseLevel) {
                entry.totalCases += 1;
                if (isRunnable) entry.runnableCases += 1;
                entry.topSuites.set(topSuiteName, (entry.topSuites.get(topSuiteName) || 0) + 1);
            }
        }

        function registerOwner(tag) {
            const display = extractOwnerDisplay(tag, tax.raw.ownerPrefix);
            const key = canonicalOwnerKey(display);
            if (!key) return null;
            let entry = ownerIndex.get(key);
            if (!entry) {
                entry = { key, display, caseCount: 0 };
                ownerIndex.set(key, entry);
            }
            return entry;
        }

        function decodeTags(ids) {
            return Array.isArray(ids) ? ids.map(i => pool[i]) : [];
        }

        function unionTags(a, b) {
            const seen = new Set();
            const out = [];
            for (const list of [a, b]) {
                for (const t of list) {
                    const k = normalizeRF(t);
                    if (!seen.has(k)) {
                        seen.add(k);
                        out.push(t);
                    }
                }
            }
            return out;
        }

        function buildNode(rawNode, pathId, depth, inheritedTags, parentSegments, topSuiteName, parentId) {
            const name = pool[rawNode[0]];
            const ownTags = decodeTags(rawNode[1]);
            const isFile = rawNode.length >= 4;
            const curTop = topSuiteName || name;
            const segments = parentSegments.concat([name]);
            const effTags = unionTags(inheritedTags, ownTags);
            const effNormSet = new Set(effTags.map(normalizeRF));

            ownTags.forEach(t => registerTag(t, curTop, false, false, true));

            const ownFeatureTags = ownTags.filter(t => {
                const c = classifyTag(t, tax);
                return c === 'feature' || c === 'suite_all';
            });

            const node = {
                id: pathId,
                parentId: parentId || null,
                type: isFile ? 'file' : (depth === 0 ? 'suite' : 'subsuite'),
                depth,
                name,
                rfSegment: toRFSuiteSegment(name),
                suiteSegments: segments,
                rfFullPath: segments.map(toRFSuiteSegment).join('.'),
                topSuiteName: curTop,
                ownTags,
                defaultTags: isFile && rawNode.length >= 5 ? decodeTags(rawNode[4]) : [],
                effectiveTags: effTags,
                effectiveNormSet: effNormSet,
                ownFeatureTags,
                children: [],
                // Aggregated subtree metrics
                totalCases: 0,
                debugCases: 0,
                runnableCases: 0,
                ciCount: 0,
                regCount: 0,
                ciAllCount: 0,
                regAllCount: 0,
                vdpCiCount: 0,
                teams: new Set(),
                owners: new Set(),
                hasUnassignedTeam: false
            };

            nodesById.set(pathId, node);

            if (isFile) {
                allFiles.push(node);
                const rawCases = rawNode[2] || [];
                rawCases.forEach((rc, ci) => {
                    const cId = `${pathId}.${ci}`;
                    const cName = pool[rc[0]];
                    const cOwn = decodeTags(rc[1]);
                    const cLine = rc[2];
                    const applied = cOwn.length ? cOwn : node.defaultTags;
                    const cEff = unionTags(effTags, applied);
                    const cNormSet = new Set(cEff.map(normalizeRF));

                    cOwn.forEach(t => registerTag(t, curTop, false, false, true));

                    const isDebug = Array.from(tax.debugKeys).some(k => cNormSet.has(k));
                    const isRunnable = !isDebug;
                    const hasCi = cNormSet.has('cinight');
                    const hasReg = cNormSet.has('regression');
                    const hasVdpCi = cNormSet.has('vdpci');

                    const caseTeams = [];
                    tax.teamKeys.forEach(tk => {
                        if (cNormSet.has(tk)) caseTeams.push(tk);
                    });

                    const caseOwners = [];
                    cEff.forEach(t => {
                        registerTag(t, curTop, true, isRunnable, false);
                        if (classifyTag(t, tax) === 'owner') {
                            const o = registerOwner(t);
                            if (o) {
                                o.caseCount += 1;
                                caseOwners.push(o.key);
                            }
                        }
                    });

                    const caseNode = {
                        id: cId,
                        parentId: pathId,
                        type: 'case',
                        depth: depth + 1,
                        name: cName,
                        line: cLine,
                        fileName: name,
                        fileId: pathId,
                        topSuiteName: curTop,
                        suiteSegments: segments,
                        rfFullPath: node.rfFullPath + '.' + cName,
                        ownTags: cOwn,
                        effectiveTags: cEff,
                        effectiveNormSet: cNormSet,
                        isDebug,
                        isRunnable,
                        hasCi,
                        hasReg,
                        hasVdpCi,
                        teams: caseTeams,
                        owners: caseOwners
                    };

                    node.children.push(caseNode);
                    nodesById.set(cId, caseNode);
                    allCases.push(caseNode);

                    // Accumulate file metrics
                    node.totalCases += 1;
                    if (isDebug) node.debugCases += 1;
                    else node.runnableCases += 1;
                    if (hasCi) {
                        node.ciAllCount += 1;
                        if (isRunnable) node.ciCount += 1;
                    }
                    if (hasReg) {
                        node.regAllCount += 1;
                        if (isRunnable) node.regCount += 1;
                    }
                    if (hasVdpCi && isRunnable) node.vdpCiCount += 1;
                    if (caseTeams.length === 0) node.hasUnassignedTeam = true;
                    caseTeams.forEach(tk => node.teams.add(tk));
                    caseOwners.forEach(ok => node.owners.add(ok));
                });
            } else {
                const rawChildren = rawNode[2] || [];
                rawChildren.forEach((ch, idx) => {
                    const childNode = buildNode(ch, `${pathId}.${idx}`, depth + 1, effTags, segments, curTop, pathId);
                    node.children.push(childNode);

                    node.totalCases += childNode.totalCases;
                    node.debugCases += childNode.debugCases;
                    node.runnableCases += childNode.runnableCases;
                    node.ciCount += childNode.ciCount;
                    node.regCount += childNode.regCount;
                    node.ciAllCount += childNode.ciAllCount;
                    node.regAllCount += childNode.regAllCount;
                    node.vdpCiCount += childNode.vdpCiCount;
                    if (childNode.hasUnassignedTeam) node.hasUnassignedTeam = true;
                    childNode.teams.forEach(tk => node.teams.add(tk));
                    childNode.owners.forEach(ok => node.owners.add(ok));
                });
            }

            return node;
        }

        const rootNodes = (rawData.t || []).map((rn, idx) =>
            buildNode(rn, String(idx), 0, rootForceTags, [rootName], null, null)
        );

        const ownersSorted = Array.from(ownerIndex.values()).sort((a, b) =>
            a.display.localeCompare(b.display, 'en', { sensitivity: 'base' })
        );

        let totalSuites = 0;
        let totalSubSuites = 0;
        nodesById.forEach(n => {
            if (n.type === 'suite') totalSuites += 1;
            else if (n.type === 'subsuite') totalSubSuites += 1;
        });

        return {
            generated: rawData.generated || '',
            source: rootName,
            rootForceTags,
            taxonomy: tax,
            rootNodes,
            nodesById,
            allFiles,
            allCases,
            tagIndex,
            owners: ownersSorted,
            stats: {
                suites: totalSuites,
                subSuites: totalSubSuites,
                files: allFiles.length,
                cases: allCases.length,
                debugCases: allCases.filter(c => c.isDebug).length,
                runnableCases: allCases.filter(c => c.isRunnable).length,
                uniqueTags: tagIndex.size
            }
        };
    }

    /** Parse custom RF CLI lines into structured filter tokens (for live simulation) */
    function parseCustomArgLine(line) {
        const trimmed = String(line || '').trim();
        if (!trimmed) return null;
        // Support "--include foo", "-i foo", "--exclude bar", "-e bar", "--suite s", "-s s", "--test t", "-t t"
        const m = trimmed.match(/^(--include|-i|--exclude|-e|--suite|-s|--test|-t)\s+(.+)$/i);
        if (!m) return { flag: 'other', raw: trimmed, value: trimmed };
        const f = m[1].toLowerCase();
        let val = m[2].trim();
        // Strip matching outer quotes if user pasted quoted arg
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1);
        }
        if (f === '--include' || f === '-i') return { flag: 'include', value: val, raw: trimmed };
        if (f === '--exclude' || f === '-e') return { flag: 'exclude', value: val, raw: trimmed };
        if (f === '--suite' || f === '-s') return { flag: 'suite', value: val, raw: trimmed };
        if (f === '--test' || f === '-t') return { flag: 'test', value: val, raw: trimmed };
        return { flag: 'other', raw: trimmed, value: val };
    }

    /**
     * Simulate exact Robot Framework test selection for given rules.
     * Rules: { includes: string[], excludes: string[], suites: string[], tests: string[], customArgs: string[] }
     * Options: { implicitExcludeDebug?: boolean } (default true, mirroring pipeline behavior unless user explicitly targets debug)
     */
    function evaluateRules(model, rules, options) {
        const r = rules || {};
        const opts = options || {};
        const includes = [...(r.includes || [])];
        const excludes = [...(r.excludes || [])];
        const suites = [...(r.suites || [])];
        const tests = [...(r.tests || [])];

        (r.customArgs || []).forEach(line => {
            const parsed = parseCustomArgLine(line);
            if (!parsed) return;
            if (parsed.flag === 'include') includes.push(parsed.value);
            else if (parsed.flag === 'exclude') excludes.push(parsed.value);
            else if (parsed.flag === 'suite') suites.push(parsed.value);
            else if (parsed.flag === 'test') tests.push(parsed.value);
        });

        const hasPositiveFilter = includes.length > 0 || suites.length > 0 || tests.length > 0;
        const hasAnyFilter = hasPositiveFilter || excludes.length > 0;

        const explicitlyIncludesDebug = includes.some(expr => /(^|AND|OR|&)debug($|AND|OR|&)/i.test(expr.replace(/[\s_]+/g, '')));
        const explicitDebugExcluded = excludes.some(e => normalizeRF(e) === 'debug');
        const effectiveExcludeDebug = opts.implicitExcludeDebug !== false
            ? !explicitlyIncludesDebug
            : explicitDebugExcluded;
        const excludesWithoutDebug = excludes.filter(e => normalizeRF(e) !== 'debug');

        const matchedCases = [];
        const matchedFileIds = new Set();
        const matchedSuiteBreakdown = new Map(); // topSuiteName -> count
        let excludedByDebugCount = 0;
        let matchedDebugCount = 0;

        // Per-include hit counts
        const includeStats = includes.map(expr => ({
            expr,
            count: 0,
            suites: new Map()
        }));

        if (hasAnyFilter) {
            for (const c of model.allCases) {
                if (suites.length > 0 && !suites.some(sp => matchSuitePattern(sp, c.suiteSegments))) {
                    continue;
                }
                if (tests.length > 0 && !tests.some(tp => matchTestPattern(tp, c))) {
                    continue;
                }

                const excludedExplicit = excludes.some(ep => matchTagPattern(ep, c.effectiveNormSet));
                const skippedByDebug = effectiveExcludeDebug && c.isDebug;
                if (excludedExplicit || skippedByDebug) {
                    if (skippedByDebug) {
                        const excludedOther = excludesWithoutDebug.some(ep => matchTagPattern(ep, c.effectiveNormSet));
                        const incOk = includes.length === 0 || includes.some(ip => matchTagPattern(ip, c.effectiveNormSet));
                        if (!excludedOther && incOk) {
                            excludedByDebugCount += 1;
                        }
                    }
                    continue;
                }

                if (includes.length > 0) {
                    let anyInc = false;
                    for (let idx = 0; idx < includes.length; idx++) {
                        if (matchTagPattern(includes[idx], c.effectiveNormSet)) {
                            anyInc = true;
                            includeStats[idx].count += 1;
                            const st = includeStats[idx].suites;
                            st.set(c.topSuiteName, (st.get(c.topSuiteName) || 0) + 1);
                        }
                    }
                    if (!anyInc) continue;
                }

                matchedCases.push(c);
                matchedFileIds.add(c.fileId);
                matchedSuiteBreakdown.set(c.topSuiteName, (matchedSuiteBreakdown.get(c.topSuiteName) || 0) + 1);
                if (c.isDebug) matchedDebugCount += 1;
            }
        }

        // Build warnings
        const warnings = [];
        if (suites.length > 0 && includes.length > 0) {
            warnings.push({
                type: 'suite_include_intersection',
                severity: 'warning',
                message: '同时使用了 --suite 与 --include：Robot Framework 会对两者取交集（仅运行指定 Suite 内且满足 Tag 的用例）。'
            });
        }
        if (hasPositiveFilter && matchedCases.length === 0) {
            warnings.push({
                type: 'zero_total_hit',
                severity: 'error',
                message: '当前规则命中 0 个可执行用例，请检查 Tag 组合或 --suite / --include 是否冲突。'
            });
        } else {
            const zeroIncs = includeStats.filter(s => s.count === 0).map(s => s.expr);
            if (zeroIncs.length > 0) {
                warnings.push({
                    type: 'zero_include_hit',
                    severity: 'warning',
                    message: `以下 --include 规则当前命中 0 个可执行用例：${zeroIncs.join(', ')}`
                });
            }
        }

        const suiteBreakdown = Array.from(matchedSuiteBreakdown.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

        return {
            hasAnyFilter,
            hasPositiveFilter,
            matchedCases,
            matchedCount: matchedCases.length,
            matchedFilesCount: matchedFileIds.size,
            matchedFileIds,
            matchedSuitesCount: suiteBreakdown.length,
            suiteBreakdown,
            excludedByDebugCount,
            matchedDebugCount,
            includeStats,
            warnings
        };
    }

    /** Convert structured rules into canonical RF args array */
    function rulesToArgs(rules) {
        const r = rules || {};
        const args = [];
        const seen = new Set();

        const pushUnique = (line) => {
            const cleaned = String(line || '').trim();
            if (!cleaned || seen.has(cleaned)) return;
            seen.add(cleaned);
            args.push(cleaned);
        };

        (r.includes || []).forEach(v => pushUnique(`--include ${v}`));
        (r.excludes || []).forEach(v => pushUnique(`--exclude ${v}`));
        (r.suites || []).forEach(v => pushUnique(`--suite ${v}`));
        (r.tests || []).forEach(v => pushUnique(`--test ${v}`));
        (r.customArgs || []).forEach(v => pushUnique(v));

        return args;
    }

    /** Format RF CLI argument with quotes when value contains spaces or shell special chars */
    function formatArgForCli(argLine) {
        const m = String(argLine || '').trim().match(/^(-{1,2}[A-Za-z0-9_-]+)\s+(.+)$/);
        if (!m) return argLine;
        const flag = m[1];
        const val = m[2].trim();
        if (/[\s&|*?<>]/.test(val) && !((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))) {
            return `${flag} "${val.replace(/"/g, '\\"')}"`;
        }
        return `${flag} ${val}`;
    }

    /** Convert args array to TXT YAML args block */
    function argsToTxtBlock(args) {
        if (!args || !args.length) return '';
        return args.map(a => `- ${a}`).join('\n');
    }

    /** Convert args array to single-line Robot Framework CLI command */
    function argsToRobotCli(args, targetDir) {
        if (!args || !args.length) return '';
        const dir = targetDir || 'test_suite/';
        return `robot ${args.map(formatArgForCli).join(' ')} ${dir}`;
    }

    /** Normalize legacy v1 config (tests: [{featureName, testType}]) or v2 config into unified shape */
    function normalizeConfig(config) {
        if (!config) return null;

        if (config.rules || Array.isArray(config.args)) {
            const rules = Object.assign(
                { includes: [], excludes: [], suites: [], tests: [], customArgs: [] },
                config.rules || {}
            );
            // If only args was provided without rules, parse args back into rules
            if (!config.rules && Array.isArray(config.args)) {
                config.args.forEach(line => {
                    const p = parseCustomArgLine(line);
                    if (!p) return;
                    if (p.flag === 'include') rules.includes.push(p.value);
                    else if (p.flag === 'exclude') rules.excludes.push(p.value);
                    else if (p.flag === 'suite') rules.suites.push(p.value);
                    else if (p.flag === 'test') rules.tests.push(p.value);
                    else rules.customArgs.push(p.raw);
                });
            }
            const args = Array.isArray(config.args) && config.args.length ? config.args : rulesToArgs(rules);
            return Object.assign({}, config, {
                schemaVersion: 2,
                rules,
                args
            });
        }

        // Legacy v1 config migration (in-memory compatible)
        const includes = [];
        const seen = new Set();
        (config.tests || []).forEach(t => {
            if (!t || !t.featureName) return;
            const expr = t.testType ? `${t.testType}AND${t.featureName}` : t.featureName;
            if (!seen.has(expr)) {
                seen.add(expr);
                includes.push(expr);
            }
        });
        const rules = { includes, excludes: [], suites: [], tests: [], customArgs: [] };
        return Object.assign({}, config, {
            schemaVersion: 1,
            rules,
            args: rulesToArgs(rules)
        });
    }

    /** Diff two args arrays for modification history tracking */
    function diffArgs(oldArgs, newArgs) {
        const oldSet = new Set(oldArgs || []);
        const newSet = new Set(newArgs || []);
        const added = (newArgs || []).filter(a => !oldSet.has(a));
        const removed = (oldArgs || []).filter(a => !newSet.has(a));
        return {
            added,
            removed,
            hasChanges: added.length > 0 || removed.length > 0
        };
    }

    /**
     * Search & rank tags in model.tagIndex with exact-match-first priority.
     * @param {object} model  buildModel() return value
     * @param {string} query  User query fragment (may be empty)
     * @param {object} [opts] { includeMuted = false, limit = 8 }
     * @returns {Array} Matching tagIndex entries
     */
    function searchTags(model, query, opts) {
        if (!model || !model.tagIndex) return [];
        const options = opts || {};
        const includeMuted = Boolean(options.includeMuted);
        const limit = typeof options.limit === 'number' ? options.limit : 8;
        const qRaw = String(query || '').trim();
        const qLow = qRaw.toLowerCase();
        const qNorm = normalizeRF(qRaw);

        const matches = [];
        model.tagIndex.forEach(entry => {
            if (entry.category === 'owner') return;
            if (!includeMuted && entry.category === 'muted') return;
            if (!qLow || entry.display.toLowerCase().includes(qLow) || (qNorm && entry.norm.includes(qNorm))) {
                matches.push(entry);
            }
        });

        // Precompute prefix-family roots across ALL prefix matches before slicing limit (Section 18.2)
        const familyRoot = new Map();
        if (qLow) {
            const prefixMatches = matches.filter(e => e.display.toLowerCase().startsWith(qLow));
            for (let i = 0; i < prefixMatches.length; i++) {
                const item = prefixMatches[i];
                const itemLow = item.display.toLowerCase();
                let root = item;
                let rootLen = itemLow.length;
                for (let j = 0; j < prefixMatches.length; j++) {
                    const cand = prefixMatches[j];
                    const candLow = cand.display.toLowerCase();
                    if (itemLow.startsWith(candLow)) {
                        if (candLow.length < rootLen ||
                            (candLow.length === rootLen && cand.display.localeCompare(root.display) < 0)) {
                            root = cand;
                            rootLen = candLow.length;
                        }
                    }
                }
                familyRoot.set(item, root);
            }
        }

        matches.sort((a, b) => {
            if (qLow) {
                const aExact = (a.display.toLowerCase() === qLow || (qNorm && a.norm === qNorm)) ? 0 : 1;
                const bExact = (b.display.toLowerCase() === qLow || (qNorm && b.norm === qNorm)) ? 0 : 1;
                if (aExact !== bExact) return aExact - bExact;

                const aStarts = a.display.toLowerCase().startsWith(qLow) ? 0 : 1;
                const bStarts = b.display.toLowerCase().startsWith(qLow) ? 0 : 1;
                if (aStarts !== bStarts) return aStarts - bStarts;

                if (aStarts === 0 && bStarts === 0) {
                    const ra = familyRoot.get(a) || a;
                    const rb = familyRoot.get(b) || b;
                    if (rb.runnableCases !== ra.runnableCases) {
                        return rb.runnableCases - ra.runnableCases;
                    }
                    const rootCmp = ra.display.localeCompare(rb.display);
                    if (rootCmp !== 0) return rootCmp;

                    const aIsRoot = a === ra ? 0 : 1;
                    const bIsRoot = b === rb ? 0 : 1;
                    if (aIsRoot !== bIsRoot) return aIsRoot - bIsRoot;
                }
            }
            if (b.runnableCases !== a.runnableCases) {
                return b.runnableCases - a.runnableCases;
            }
            return a.display.localeCompare(b.display);
        });

        return matches.slice(0, limit);
    }

    /**
     * Parse pasted multi-line / comma-separated / YAML snippet text into raw RF arg/tag items (Section 18.5.1).
     * Preserves order, does NOT deduplicate, and does NOT simplify expressions.
     * @param {string} text
     * @returns {string[]}
     */
    function parseArgList(text) {
        if (text == null) return [];
        const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
        const out = [];

        for (let i = 0; i < lines.length; i++) {
            let line = lines[i].trim();
            if (!line) continue;

            // Strip leading YAML list marker "- " while keeping "--include ..." intact
            line = line.replace(/^-\s+(?=\S)/, '').trim();
            if (!line) continue;

            // Skip YAML key lines such as "args:" or "ftp_path: \\host\x" (keep "owner:abc")
            if (/^[A-Za-z_][A-Za-z0-9_]*:(\s|$)/.test(line)) continue;

            // Lines starting with '-' stay intact as a single item (values may contain commas)
            if (line.startsWith('-')) {
                out.push(line);
                continue;
            }

            // Otherwise split by ASCII/fullwidth commas and semicolons
            const parts = line.split(/[,，;；]/);
            for (let j = 0; j < parts.length; j++) {
                let seg = parts[j].trim();
                if (seg.length >= 2 &&
                    ((seg.startsWith('"') && seg.endsWith('"')) || (seg.startsWith("'") && seg.endsWith("'")))) {
                    seg = seg.slice(1, -1);
                }
                if (seg) out.push(seg);
            }
        }

        return out;
    }

    return {
        DEFAULT_TAXONOMY,
        normalizeRF,
        matchTagPattern,
        matchSuitePattern,
        matchTestPattern,
        compileTaxonomy,
        classifyTag,
        extractOwnerDisplay,
        canonicalOwnerKey,
        buildModel,
        parseCustomArgLine,
        evaluateRules,
        rulesToArgs,
        argsToTxtBlock,
        argsToRobotCli,
        normalizeConfig,
        diffArgs,
        searchTags,
        parseArgList
    };
});
