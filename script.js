/**
 * TagSelector v2 — Composer Workbench Main Controller (tag-selector.html).
 * Implements docs/DESIGN_SYSTEM.md Section 8 specifications.
 */
(function () {
    'use strict';

    const RF = window.RFEngine;
    const UI = window.UI;
    const el = UI.el;
    const CONFIG = window.APP_CONFIG || {};
    const TAX = CONFIG.tagTaxonomy || RF.DEFAULT_TAXONOMY;

    const DRAFT_SESSION_KEY = 'ts.selector.draft';
    const HANDOFF_SESSION_KEY = 'ts.handoff.toTxt';
    const DURATION_JOB_KEY = 'ts.duration.job';
    const DURATION_UPGRADE_KEY = 'ts.duration.includeUpgrade';
    const RECENT_COLLAPSED_KEY = 'ts.recentCollapsed';

    function deepClone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    function formatSnippetTitle(snp) {
        const lines = Array.isArray(snp.args) ? [...snp.args] : [];
        const createdBy = snp.createdBy || '匿名';
        const dateStr = UI.shortDate(snp.createdAt || snp.updatedAt);
        let footer = `创建：${createdBy}${dateStr ? ' · ' + dateStr : ''}`;
        if (snp.updatedBy && snp.updatedBy !== createdBy) {
            footer += ` · 最后修改：${snp.updatedBy}`;
        }
        return lines.concat(['', footer]).join('\n');
    }

    function truncateSnippetName(name) {
        const s = String(name || '');
        return s.length > 16 ? `${s.slice(0, 16)}…` : s;
    }

    function ownerInitials(name) {
        const clean = String(name || '').trim();
        if (!clean) return '?';
        const parts = clean.split(/[\s_\-]+/).filter(Boolean);
        if (parts.length >= 2) {
            return (parts[0][0] + parts[1][0]).toUpperCase();
        }
        const caps = clean.match(/[A-Z]/g);
        if (caps && caps.length >= 2) {
            return (caps[0] + caps[1]).toUpperCase();
        }
        return clean.slice(0, 2).toUpperCase();
    }

    class TagSelectorWorkbench {
        constructor() {
            this.api = new window.TagSelectorAPI(CONFIG);
            this.model = null;

            // Explorer state (Section 8.2: tree collapsed by default, All team, no owner, muted hidden)
            this.teamFilter = 'all';
            this.ownerFilter = '';
            this.searchTerm = '';
            this.showMutedTags = false;
            this.expandedIds = new Set();
            this.focusedNodeId = null;

            // Rule state & evaluation
            this.rules = this._emptyRules();
            this.evalResult = null;
            this.outputFormat = 'txt';
            this.matchedFilter = '';
            this.expandedMatchedSuites = new Set();
            this.displayedHitCount = 0;
            this.animFrame = null;

            // Config management & performance cache (Section 8.8 & 8.11)
            this.savedConfigs = [];
            this.pinnedConfigs = [];
            this.cfgSearchTerm = '';
            this.manageSearchTerm = '';
            this.recentCollapsedPref = UI.storage.getString(RECENT_COLLAPSED_KEY, '');
            this.activeConfig = null; // { id, name, originalArgs, originalRules }
            this.hasUnsavedChanges = false;
            this.pendingReplaceConfigId = null;
            this.pendingDraftActiveId = null;
            this.configHitCache = new Map(); // argsKey -> cases count

            // Shared snippets (read-only usage on selector page, Section 18.7.4)
            this.snippets = [];
            this.snippetsSource = 'cache';
            this.snippetsErrorStatus = null;

            // Shared team default settings (quickPresets section, Section 19.2 & 19.4)
            this.quickPresetsSec = null;
            this.settingsHistory = [];
            this.settingsSource = 'cache';
            this.settingsErrorStatus = null;

            // Runtime duration baseline estimation (Section 20.4)
            this.durationModel = null;
            this.durationDetailOpen = false;
            this.selectedDurationJob = UI.storage.getString(DURATION_JOB_KEY, '');
            this.durationIncludeUpgrade = UI.storage.getString(DURATION_UPGRADE_KEY, 'true') !== 'false';
            this.durationCrossEnv = false;

            this.els = this._cacheDom();
            this._initShell();
            this._restoreSessionDraft();
            this._bindEvents();
            this.init();
        }

        _emptyRules() {
            return {
                includes: [],
                excludes: [...(TAX.defaultExcludes || [])],
                suites: [],
                tests: [],
                customArgs: []
            };
        }

        _cacheDom() {
            const ids = [
                'app', 'leftRail', 'btnToggleLeft', 'btnNewBlank', 'btnOpenManage',
                'cfgSearch', 'btnClearCfgSearch', 'cfgList', 'snapshotStamp', 'apiStatus',
                'teamTabs', 'ownerSelect', 'treeSearch', 'btnClearTreeSearch',
                'btnOpenPalette', 'btnToggleMuted', 'btnExpandTop', 'btnTheme',
                'btnToggleRight', 'rightBadge', 'shortcutStrip', 'btnDismissStrip',
                'treeScroll', 'composerDock', 'composerHint', 'composerBox',
                'autocompleteMenu', 'composerTokens', 'composerModePrefix', 'composerInput',
                'composerModeSwitch', 'composerPresets', 'btnEditPresets', 'snippetBar', 'btnSnippetMore',
                'btnClearComposer', 'liveDurationHint', 'liveHitPill', 'liveHitNumber', 'btnComposerSubmit',
                'rightPanel', 'btnCloseRight', 'fmtSwitch', 'outputCode', 'outputStats',
                'durationCard', 'durationValue', 'durationCoverage', 'btnDurationDetail',
                'durationJobSelect', 'durationUpgradeWrap', 'durationIncludeUpgrade',
                'durationCrossEnvRow', 'durationCrossEnv', 'durationCrossEnvLabel',
                'durationNotice', 'durationBreakdown',
                'btnCopyOutput', 'btnSaveConfig', 'btnSendToTxt',
                'matchedCount', 'matchedFilter', 'matchedList',
                'importAllInput', 'importSingleInput', 'importReplaceInput'
            ];
            const out = {};
            ids.forEach(id => { out[id] = document.getElementById(id); });
            out.treeSearchKbd = this.els ? null : document.querySelector('#treeSearch + .kbd-hint');
            out.durationControlsRow = out.durationCard ? out.durationCard.querySelector('.duration-controls-row') : null;
            return out;
        }

        _initShell() {
            UI.nav.bindShellLinks(this.els.leftRail);
            UI.theme.init(this.els.btnTheme);
            UI.shortcutStrip.init(this.els.shortcutStrip, this.els.btnDismissStrip);

            // Responsive defaults applied once on load (Section 6.6)
            const w = window.innerWidth;
            if (w < 1080) this.els.app.classList.add('left-collapsed');
            if (w < 1280) this.els.app.classList.add('right-collapsed');

            this.composer = new UI.Composer({
                inputEl: this.els.composerInput,
                tokensEl: this.els.composerTokens,
                menuEl: this.els.autocompleteMenu,
                submitBtn: this.els.btnComposerSubmit,
                clearBtn: this.els.btnClearComposer,
                modeSwitchEl: this.els.composerModeSwitch,
                modePrefixEl: this.els.composerModePrefix,
                placeholders: {
                    include: '输入 Tag、RF 表达式（如 ci_nightANDBGP）或 --exclude / --suite 参数，回车添加；可多行粘贴…',
                    exclude: '输入要排除的 Tag 或表达式，回车加入 --exclude（Alt+X 切回包含）'
                },
                getModel: () => this.model,
                showMuted: () => this.showMutedTags,
                mode: 'selector',
                onCommit: (text) => this._commitComposerRule(text),
                onCommitBatch: (lines) => this._commitComposerBatch(lines),
                onBackspaceEmpty: () => this._removeLastRuleToken(),
                onClear: () => this._resetBlank()
            });

            this.palette = new UI.CommandPalette({
                getModel: () => this.model,
                showMuted: () => this.showMutedTags,
                getRuleMode: () => this.composer.getRuleMode(),
                onPick: (tagDisplay, mode) => {
                    if (mode === 'exclude') this._addRule('excludes', tagDisplay);
                    else if (mode === 'ci') this._addRule('includes', `ci_nightAND${tagDisplay}`);
                    else if (mode === 'reg') this._addRule('includes', `regressionAND${tagDisplay}`);
                    else this._addRule('includes', tagDisplay);
                }
            });
        }

        _restoreSessionDraft() {
            const draft = UI.storage.getJSON(DRAFT_SESSION_KEY, null, 'session');
            if (!draft || draft.version !== 1 || !draft.rules || typeof draft.rules !== 'object') {
                return;
            }
            const r = draft.rules;
            this.rules = {
                includes: Array.isArray(r.includes) ? r.includes.map(String) : [],
                excludes: Array.isArray(r.excludes) ? r.excludes.map(String) : [],
                suites: Array.isArray(r.suites) ? r.suites.map(String) : [],
                tests: Array.isArray(r.tests) ? r.tests.map(String) : [],
                customArgs: Array.isArray(r.customArgs) ? r.customArgs.map(String) : []
            };
            if (typeof draft.activeConfigId === 'string' && draft.activeConfigId) {
                this.pendingDraftActiveId = draft.activeConfigId;
            }
        }

        _saveSessionDraft() {
            UI.storage.setJSON(DRAFT_SESSION_KEY, {
                version: 1,
                rules: this.rules,
                activeConfigId: this.activeConfig ? this.activeConfig.id : null
            }, 'session');
        }

        async init() {
            // Hydrate cached localStorage configs, snippets & settings immediately so offline / slow-VPN startup is instant
            const cachedCfgs = UI.storage.getJSON('testConfigs', []);
            const cachedPins = UI.storage.getJSON('pinnedConfigs', []);
            const cachedSnps = UI.storage.getJSON('ts.snippets.cache', null);
            const cachedSets = UI.storage.getJSON('ts.settings.cache', null);
            if (Array.isArray(cachedCfgs) && cachedCfgs.length > 0) {
                this.savedConfigs = cachedCfgs.map(c => RF.normalizeConfig(c)).filter(Boolean);
            }
            if (Array.isArray(cachedPins)) {
                this.pinnedConfigs = cachedPins;
            }
            if (cachedSnps && cachedSnps.version === 1 && Array.isArray(cachedSnps.snippets)) {
                this.snippets = cachedSnps.snippets;
                this.snippetsSource = 'cache';
            }
            if (cachedSets && cachedSets.version === 1 && cachedSets.sections && typeof cachedSets.sections === 'object') {
                this.quickPresetsSec = cachedSets.sections.quickPresets || null;
                this.settingsHistory = Array.isArray(cachedSets.history) ? cachedSets.history : [];
                this.settingsSource = 'cache';
            }
            this._renderConfigList();
            this._renderQuickPresetsBar();
            this._renderSnippetBar();

            try {
                const [suiteRes, durRes] = await Promise.all([
                    this.api.loadSuiteTags(),
                    this.api.loadDurationBaseline()
                ]);
                this.model = RF.buildModel(suiteRes.data, TAX);
                this.durationModel = RF.compileDurationModel(durRes && durRes.data, this.model);
                this._initDurationControls();
                this._renderSnapshotMeta();
                this._populateOwners();
                this._renderTeamTabCounts();
                this._recomputeAndRender(false);
            } catch (err) {
                this.els.treeScroll.textContent = '';
                this.els.treeScroll.appendChild(el('div', 'empty-state', `加载快照失败：${err.message}`));
                this.els.snapshotStamp.textContent = '快照加载失败';
                UI.toast(`加载快照失败：${err.message}`, 'error');
            }

            await this._loadServerConfigs();
        }

        async _loadServerConfigs() {
            const [cfgRes, pinRes, snpRes, setRes] = await Promise.all([
                this.api.loadConfigs(),
                this.api.loadPinnedConfigs(),
                this.api.loadSnippets(),
                this.api.loadSettings()
            ]);

            this.savedConfigs = (cfgRes.configs || []).map(c => RF.normalizeConfig(c)).filter(Boolean);
            this.pinnedConfigs = Array.isArray(pinRes.pinnedConfigs) ? pinRes.pinnedConfigs : [];
            this.snippets = Array.isArray(snpRes && snpRes.snippets) ? snpRes.snippets : [];
            this.snippetsSource = (snpRes && snpRes.source) || 'cache';
            this.snippetsErrorStatus = (snpRes && snpRes.error && snpRes.error.status) || null;
            this.quickPresetsSec = (setRes && setRes.sections && setRes.sections.quickPresets)
                ? setRes.sections.quickPresets
                : null;
            this.settingsHistory = (setRes && Array.isArray(setRes.history)) ? setRes.history : [];
            this.settingsSource = (setRes && setRes.source) || 'cache';
            this.settingsErrorStatus = (setRes && setRes.error && setRes.error.status) || null;

            // Link pending active config from session draft if it still exists
            if (this.pendingDraftActiveId) {
                const matchedCfg = this.savedConfigs.find(c => c.id === this.pendingDraftActiveId);
                this.pendingDraftActiveId = null;
                if (matchedCfg) {
                    this.activeConfig = {
                        id: matchedCfg.id,
                        name: matchedCfg.name,
                        originalArgs: [...(matchedCfg.args || RF.rulesToArgs(matchedCfg.rules))],
                        originalRules: deepClone(matchedCfg.rules)
                    };
                    this._detectActiveChanges();
                } else {
                    this._saveSessionDraft();
                }
            }

            this._updateApiStatus(cfgRes.source === 'server');
            this._renderConfigList();
            this._renderQuickPresetsBar();
            this._renderSnippetBar();
            this._renderOutputPanel();
        }

        _updateApiStatus(online) {
            const box = this.els.apiStatus;
            const outdated = online && (this.settingsErrorStatus === 404 || this.snippetsErrorStatus === 404);
            box.className = `api-status${(online && !outdated) ? ' online' : ''}`;
            box.textContent = '';
            box.appendChild(el('span', 'status-dot'));
            if (outdated) {
                box.appendChild(el('span', '', '后端需更新'));
                box.title = '已连接旧版后端：缺少常用参数组或团队默认设置接口，请更新并重启 server/api_server.py';
            } else {
                box.appendChild(el('span', '', online ? '已连接服务器' : '本地缓存'));
                box.title = '';
            }
        }

        _renderSnapshotMeta() {
            const s = this.model.stats;
            const ts = this.model.generated ? this.model.generated.slice(0, 16).replace('T', ' ') : '未知';
            this.els.snapshotStamp.textContent = `${s.suites} Suites · ${s.cases.toLocaleString()} 用例`;
            this.els.snapshotStamp.title =
                `${s.suites} Suites · ${s.subSuites} 次级 Suite · ${s.files.toLocaleString()} 文件 · ${s.cases.toLocaleString()} 用例（含 ${s.debugCases} debug） · ${s.uniqueTags} Tag\n快照时间: ${ts}`;
        }

        _populateOwners() {
            const sel = this.els.ownerSelect;
            sel.textContent = '';
            const allOpt = el('option', '', '全部负责人');
            allOpt.value = '';
            sel.appendChild(allOpt);
            this.model.owners.forEach(o => {
                const opt = el('option', '', `${o.display} (${o.caseCount})`);
                opt.value = o.key;
                sel.appendChild(opt);
            });
        }

        _renderTeamTabCounts() {
            const counts = { all: 0, data1: 0, data2: 0, unassigned: 0 };
            this.model.allCases.forEach(c => {
                counts.all += 1;
                if (c.teams.includes('data1')) counts.data1 += 1;
                if (c.teams.includes('data2')) counts.data2 += 1;
                if (c.teams.length === 0) counts.unassigned += 1;
            });
            this.els.teamTabs.querySelectorAll('.team-btn').forEach(btn => {
                const key = btn.dataset.team;
                const label = key === 'all' ? 'All' : (key === 'unassigned' ? 'Other' : key);
                btn.textContent = '';
                btn.appendChild(document.createTextNode(label + ' '));
                btn.appendChild(el('span', 'team-cnt', String(counts[key] || 0)));
            });
        }

        /* ==================== Suite Tree Filtering & Lazy Rendering ==================== */
        _passesFilters(node) {
            if (this.teamFilter !== 'all') {
                if (node.type === 'case') {
                    if (this.teamFilter === 'unassigned') {
                        if (node.teams.length > 0) return false;
                    } else if (!node.teams.includes(this.teamFilter)) {
                        return false;
                    }
                } else {
                    if (this.teamFilter === 'unassigned') {
                        if (!node.hasUnassignedTeam) return false;
                    } else if (!node.teams.has(this.teamFilter)) {
                        return false;
                    }
                }
            }

            if (this.ownerFilter) {
                if (node.type === 'case') {
                    if (!node.owners.includes(this.ownerFilter)) return false;
                } else if (!node.owners.has(this.ownerFilter)) {
                    return false;
                }
            }

            const q = this.searchTerm.trim().toLowerCase();
            if (!q) return true;
            return this._matchesSearch(node, q);
        }

        _matchesSearch(node, q) {
            if (node.name.toLowerCase().includes(q)) return true;
            if ((node.ownTags || []).some(t => t.toLowerCase().includes(q))) return true;
            if (node.children && node.children.length) {
                return node.children.some(ch => this._matchesSearch(ch, q));
            }
            return false;
        }

        _computeMatchedAncestors() {
            const set = new Set();
            if (!this.model || !this.evalResult || !this.evalResult.hasPositiveFilter) return set;
            this.evalResult.matchedFileIds.forEach(fid => {
                let cur = this.model.nodesById.get(fid);
                while (cur && cur.parentId) {
                    set.add(cur.parentId);
                    cur = this.model.nodesById.get(cur.parentId);
                }
            });
            return set;
        }

        _renderTree() {
            const container = this.els.treeScroll;
            if (!this.model) return;
            const prevScroll = container.scrollTop;
            container.textContent = '';

            this.matchedAncestorIds = this._computeMatchedAncestors();

            const ul = el('ul', 'tree-ul');
            const frag = document.createDocumentFragment();
            let visibleCount = 0;

            this.model.rootNodes.forEach(rn => {
                if (!this._passesFilters(rn)) return;
                visibleCount += 1;
                frag.appendChild(this._buildTreeNode(rn));
            });

            if (visibleCount === 0) {
                container.appendChild(el('div', 'tree-empty-state', '未找到符合当前筛选条件的 Suite 或 Tag。'));
            } else {
                ul.appendChild(frag);
                container.appendChild(ul);
            }

            container.scrollTop = prevScroll;
        }

        _buildTreeNode(node) {
            const li = el('li', 'tree-li');
            li.dataset.nodeId = node.id;

            const hasChildren = Array.isArray(node.children) && node.children.length > 0;
            const autoOpen = Boolean(this.searchTerm.trim()) && node.type !== 'file';
            const isExpanded = hasChildren && (autoOpen || this.expandedIds.has(node.id));

            li.appendChild(this._buildTreeRow(node, hasChildren, isExpanded));

            if (hasChildren) {
                const childUl = el('ul', 'tree-children');
                childUl.hidden = !isExpanded;
                if (isExpanded) {
                    const cFrag = document.createDocumentFragment();
                    node.children.forEach(ch => {
                        if (this._passesFilters(ch)) cFrag.appendChild(this._buildTreeNode(ch));
                    });
                    childUl.appendChild(cFrag);
                }
                li.appendChild(childUl);
            }
            return li;
        }

        _shortSuiteExpr(node) {
            const segs = node.suiteSegments.slice(1).map(s => s.replace(/\.robot$/i, ''));
            return segs.length >= 2 ? `${segs[segs.length - 2]}.${segs[segs.length - 1]}` : segs.join('.');
        }

        _shortTestExpr(caseNode) {
            return `${caseNode.fileName.replace(/\.robot$/i, '')}.${caseNode.name}`;
        }

        _isLevelActiveOnNode(node, levelKey) {
            const ownF = node.ownFeatureTags || [];
            return ownF.length > 0 && ownF.some(ft => this.rules.includes.includes(`${levelKey}AND${ft}`));
        }

        _buildTreeRow(node, hasChildren, isExpanded) {
            const row = el('div', 'tree-row');
            row.dataset.nodeId = node.id;

            const hasOwnDebug = (node.ownTags || []).some(t => RF.classifyTag(t, this.model.taxonomy) === 'debug');
            if ((node.type === 'case' && node.isDebug) || (node.type !== 'case' && hasOwnDebug)) {
                row.classList.add('is-debug-row');
            }
            if (this.focusedNodeId === node.id) {
                row.classList.add('is-kb-focus');
            }
            if (this.evalResult && this.evalResult.hasPositiveFilter) {
                if (node.type === 'file' && this.evalResult.matchedFileIds.has(node.id)) {
                    row.classList.add('is-matched');
                } else if ((node.type === 'suite' || node.type === 'subsuite') && !isExpanded && this.matchedAncestorIds.has(node.id)) {
                    row.classList.add('is-matched');
                }
            }

            // Left cluster
            const left = el('div', 'row-left');
            if (hasChildren) {
                const chev = el('button', 'chev-btn');
                chev.type = 'button';
                chev.dataset.action = 'toggle-expand';
                chev.dataset.nodeId = node.id;
                chev.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
                chev.appendChild(UI.chevronSvg(isExpanded));
                left.appendChild(chev);
            } else {
                left.appendChild(el('span', 'leaf-dot', '·'));
            }

            const title = el('span', `node-title is-${node.type}`, node.name);
            title.dataset.action = hasChildren ? 'toggle-expand' : 'row-focus';
            title.dataset.nodeId = node.id;
            const effList = node.effectiveTags && node.effectiveTags.length ? node.effectiveTags.join(', ') : '(无)';
            title.title = node.type === 'case'
                ? `Line ${node.line} · 生效 Tag: ${effList}`
                : `${node.rfFullPath}\n可执行 ${node.runnableCases}/${node.totalCases} 用例 · 生效 Tag: ${effList}`;
            left.appendChild(title);

            const normIncs = new Set(this.rules.includes.map(RF.normalizeRF));
            const normExcs = new Set(this.rules.excludes.map(RF.normalizeRF));
            const ownOwners = [];

            (node.ownTags || []).forEach(tag => {
                const cat = RF.classifyTag(tag, this.model.taxonomy);
                if (cat === 'owner') {
                    ownOwners.push(tag);
                    return;
                }
                if (cat === 'level') return; // Represented by CI / Reg buttons on row right
                if (cat === 'muted' && !this.showMutedTags) return;

                const tok = el('button', `tag-token cat-${cat}`, tag);
                tok.type = 'button';
                tok.dataset.action = 'click-tag';
                tok.dataset.tag = tag;
                tok.dataset.nodeId = node.id;

                const norm = RF.normalizeRF(tag);
                if (normIncs.has(norm)) tok.classList.add('is-inc');
                else if (normExcs.has(norm)) tok.classList.add('is-exc');

                const info = this.model.tagIndex.get(norm);
                if (info) {
                    const sc = info.topSuites.size;
                    tok.title = `${tag} · ${info.runnableCases} 可执行用例 (${info.totalCases} 总计) · 跨 ${sc} 个一级 Suite\n点击按编辑框当前模式加入（包含 / 排除），Shift+点击反向`;
                    if (cat === 'feature' && sc > 1) {
                        tok.appendChild(el('span', 'cross-sup', `×${sc}`));
                    }
                }
                left.appendChild(tok);
            });

            row.appendChild(left);

            // Right cluster: Owner avatars + hover action pills + persistent counts
            const right = el('div', 'row-right');

            ownOwners.forEach(ot => {
                const disp = RF.extractOwnerDisplay(ot, TAX.ownerPrefix);
                const oKey = RF.canonicalOwnerKey(disp);
                const av = el('button', `owner-avatar${this.ownerFilter === oKey ? ' active' : ''}`, ownerInitials(disp));
                av.type = 'button';
                av.dataset.action = 'toggle-owner';
                av.dataset.ownerKey = oKey;
                av.title = `负责人: ${disp}（点击按该负责人筛选）`;
                right.appendChild(av);
            });

            const acts = el('div', 'row-actions');
            let anyActive = false;

            if (node.type !== 'case') {
                const ciActive = this._isLevelActiveOnNode(node, 'ci_night');
                const regActive = this._isLevelActiveOnNode(node, 'regression');
                if (ciActive || regActive) anyActive = true;

                const ciBtn = el('button', `act-pill${ciActive ? ' active' : ''}`, 'CI');
                ciBtn.type = 'button';
                ciBtn.disabled = node.ciCount === 0;
                ciBtn.dataset.action = 'quick-level';
                ciBtn.dataset.level = 'ci_night';
                ciBtn.dataset.nodeId = node.id;
                ciBtn.title = node.ciCount > 0 ? `加入 CI 规则 (${node.ciCount} 条可执行用例)` : '无 ci_night 可执行用例';
                acts.appendChild(ciBtn);

                const regBtn = el('button', `act-pill${regActive ? ' active' : ''}`, 'Reg');
                regBtn.type = 'button';
                regBtn.disabled = node.regCount === 0;
                regBtn.dataset.action = 'quick-level';
                regBtn.dataset.level = 'regression';
                regBtn.dataset.nodeId = node.id;
                regBtn.title = node.regCount > 0 ? `加入 Regression 规则 (${node.regCount} 条可执行用例)` : '无 regression 可执行用例';
                acts.appendChild(regBtn);

                if (node.type === 'file') {
                    const sExpr = this._shortSuiteExpr(node);
                    const sActive = this.rules.suites.includes(sExpr);
                    if (sActive) anyActive = true;
                    const sBtn = el('button', `act-pill${sActive ? ' active' : ''}`, '--suite');
                    sBtn.type = 'button';
                    sBtn.dataset.action = 'toggle-suite';
                    sBtn.dataset.nodeId = node.id;
                    sBtn.title = `按文件精准运行: --suite ${sExpr}`;
                    acts.appendChild(sBtn);
                }
            } else {
                const tExpr = this._shortTestExpr(node);
                const tActive = this.rules.tests.includes(tExpr);
                if (tActive) anyActive = true;
                const tBtn = el('button', `act-pill${tActive ? ' active' : ''}`, '--test');
                tBtn.type = 'button';
                tBtn.dataset.action = 'toggle-test';
                tBtn.dataset.nodeId = node.id;
                tBtn.title = `单独运行此用例: --test ${tExpr}`;
                acts.appendChild(tBtn);
            }

            if (anyActive) acts.classList.add('has-active');
            right.appendChild(acts);

            const cnt = el('span', 'row-counts');
            if (node.type !== 'case') {
                cnt.appendChild(el('span', node.ciCount > 0 ? 'cnt-nonzero' : '', String(node.ciCount)));
                cnt.appendChild(document.createTextNode(' · '));
                cnt.appendChild(el('span', node.regCount > 0 ? 'cnt-nonzero' : '', String(node.regCount)));
                const dbgPart = node.debugCases > 0 ? `（另含 ${node.debugCases} 条 debug 已扣除）` : '';
                cnt.title = `CI Night: ${node.ciCount} · Regression: ${node.regCount} 可执行用例${dbgPart}`;
            } else {
                cnt.textContent = `L${node.line}`;
            }
            right.appendChild(cnt);

            row.appendChild(right);
            return row;
        }

        /* ==================== Contextual Popover Actions (8.3.3 – 8.3.4) ==================== */
        _collectSubtreeFeatureTags(node) {
            const found = new Map();
            const walk = (n) => {
                if (n.type === 'case') return;
                (n.ownFeatureTags || []).forEach(t => {
                    const k = RF.normalizeRF(t);
                    if (!found.has(k)) found.set(k, t);
                });
                (n.children || []).forEach(walk);
            };
            (node.children || []).forEach(walk);
            return Array.from(found.values());
        }

        _findNearestScopeTags(node) {
            let cur = node;
            while (cur) {
                if (cur.ownFeatureTags && cur.ownFeatureTags.length > 0) {
                    return [...cur.ownFeatureTags];
                }
                cur = cur.parentId ? this.model.nodesById.get(cur.parentId) : null;
            }
            return [];
        }

        _comboHits(expr) {
            const res = RF.evaluateRules(this.model, {
                includes: [expr],
                excludes: this.rules.excludes,
                suites: [],
                tests: [],
                customArgs: []
            });
            return { count: res.matchedCount, suites: res.matchedSuitesCount };
        }

        _handleQuickLevel(nodeId, level, anchorEl) {
            const node = this.model.nodesById.get(nodeId);
            if (!node) return;
            const ownF = node.ownFeatureTags || [];

            if (ownF.length === 1) {
                this._toggleRule('includes', `${level}AND${ownF[0]}`);
                return;
            }

            if (ownF.length > 1) {
                const options = ownF.map(tag => {
                    const expr = `${level}AND${tag}`;
                    const hit = this._comboHits(expr);
                    return {
                        code: expr,
                        meta: `${hit.count} 用例 · ${hit.suites} Suite`,
                        onSelect: () => this._toggleRule('includes', expr)
                    };
                });
                UI.popover.open(anchorEl, {
                    title: `${node.name} 并存多个特征 Tag`,
                    subtitle: '兼容新旧自动化标签，请选择要组合的特征 Tag：',
                    options
                });
                return;
            }

            if (node.type === 'file') {
                const suiteExpr = this._shortSuiteExpr(node);
                const options = [{
                    code: `--suite ${suiteExpr}`,
                    meta: `仅此文件 (${node.runnableCases} 用例)`,
                    onSelect: () => this._addRule('suites', suiteExpr)
                }];
                this._findNearestScopeTags(node).forEach(st => {
                    const expr = `${level}AND${st}`;
                    const hit = this._comboHits(expr);
                    options.push({
                        code: expr,
                        meta: `上级 Tag (${hit.count} 用例)`,
                        onSelect: () => this._addRule('includes', expr)
                    });
                });
                UI.popover.open(anchorEl, {
                    title: `${node.name} 无自有特征 Tag`,
                    subtitle: '可按 --suite 精确运行此文件，或使用继承的上级 Tag：',
                    options
                });
                return;
            }

            const childTags = this._collectSubtreeFeatureTags(node);
            if (childTags.length > 0) {
                const options = childTags.slice(0, 10).map(tag => {
                    const expr = `${level}AND${tag}`;
                    const hit = this._comboHits(expr);
                    return {
                        code: expr,
                        meta: `${hit.count} 用例`,
                        onSelect: () => this._addRule('includes', expr)
                    };
                });
                options.push({
                    code: '展开下级目录查看',
                    meta: `${node.children.length} 项`,
                    onSelect: () => {
                        this.expandedIds.add(node.id);
                        this._renderTree();
                    }
                });
                UI.popover.open(anchorEl, {
                    title: `${node.name} 的特征 Tag 在下层`,
                    subtitle: '下层发现以下特征 Tag，请选择：',
                    options
                });
            } else {
                const suiteExpr = this._shortSuiteExpr(node);
                this._addRule('suites', suiteExpr);
                UI.toast(`该目录无特征 Tag，已按 --suite ${suiteExpr} 添加`, 'info');
            }
        }

        _handleTagClick(tag, nodeId, anchorEl, shiftKey) {
            const baseMode = this.composer.getRuleMode();
            const effectiveMode = shiftKey
                ? (baseMode === 'exclude' ? 'include' : 'exclude')
                : baseMode;

            if (effectiveMode === 'exclude') {
                this._toggleRule('excludes', tag);
                return;
            }

            const cat = RF.classifyTag(tag, this.model.taxonomy);
            const normTag = RF.normalizeRF(tag);
            const info = this.model.tagIndex.get(normTag);
            const node = this.model.nodesById.get(nodeId);

            if (cat === 'feature' && info && info.topSuites.size > 1 && node) {
                const scopes = [];
                const pushScope = (t) => {
                    const nk = RF.normalizeRF(t);
                    if (nk !== normTag && !scopes.some(x => RF.normalizeRF(x) === nk)) {
                        scopes.push(t);
                    }
                };
                this._findNearestScopeTags(node).forEach(pushScope);
                const topSuite = this.model.rootNodes.find(s => s.name === node.topSuiteName);
                if (topSuite) {
                    (topSuite.ownFeatureTags || []).forEach(pushScope);
                }

                const topScopes = scopes.slice(0, 4);
                if (topScopes.length > 0) {
                    const gHit = this._comboHits(tag);
                    const options = [{
                        code: tag,
                        meta: `全局跨 ${info.topSuites.size} Suite (${gHit.count} 用例)`,
                        onSelect: () => this._toggleRule('includes', tag)
                    }];
                    topScopes.forEach(st => {
                        const expr = `${st}AND${tag}`;
                        const h = this._comboHits(expr);
                        options.push({
                            code: expr,
                            meta: `限定于 ${st} (${h.count} 用例)`,
                            onSelect: () => this._addRule('includes', expr)
                        });
                    });
                    UI.popover.open(anchorEl, {
                        title: `跨套件标签 "${tag}"`,
                        subtitle: `该 Tag 出现在 ${info.topSuites.size} 个一级 Suite，请选择范围：`,
                        options
                    });
                    return;
                }
            }

            this._toggleRule('includes', tag);
        }

        /* ==================== Rule Mutations & Recompute ==================== */
        _ingestSingleRuleSilent(rawText) {
            const trimmed = String(rawText || '').trim();
            if (!trimmed) return false;

            const m = trimmed.match(/^(--include|-i|--exclude|-e|--suite|-s|--test|-t)\s+(.+)$/i);
            if (m) {
                const flag = m[1].toLowerCase();
                let val = m[2].trim();
                if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                    val = val.slice(1, -1);
                }
                if (!val) return false;
                let bucket = 'includes';
                if (flag === '--exclude' || flag === '-e') bucket = 'excludes';
                else if (flag === '--suite' || flag === '-s') bucket = 'suites';
                else if (flag === '--test' || flag === '-t') bucket = 'tests';
                if (this.rules[bucket].includes(val)) return false;
                this.rules[bucket].push(val);
                return true;
            }

            if (trimmed.startsWith('-')) {
                if (this.rules.customArgs.includes(trimmed)) return false;
                this.rules.customArgs.push(trimmed);
                return true;
            }

            // Verbatim include expression (never simplify ci_nightANDci_night!)
            if (this.rules.includes.includes(trimmed)) return false;
            this.rules.includes.push(trimmed);
            return true;
        }

        _commitComposerRule(rawText) {
            if (this._ingestSingleRuleSilent(rawText)) {
                this._recomputeAndRender(true);
            }
        }

        _commitComposerBatch(lines) {
            let added = 0;
            let skipped = 0;
            (lines || []).forEach(line => {
                const cleaned = String(line || '').trim();
                if (!cleaned) return;
                if (this._ingestSingleRuleSilent(cleaned)) added += 1;
                else skipped += 1;
            });
            if (added > 0) {
                this._recomputeAndRender(true);
            }
            return { added, skipped };
        }

        _applySnippet(snp) {
            if (!snp || !Array.isArray(snp.args)) return;
            const { added, skipped } = this._commitComposerBatch(snp.args);
            UI.toast(skipped > 0 ? `已加入 ${added} 条，跳过 ${skipped} 条重复` : `已加入 ${added} 条`, 'info');
        }

        _renderSnippetBar() {
            const bar = this.els.snippetBar;
            const moreBtn = this.els.btnSnippetMore;
            if (!bar || !moreBtn) return;

            Array.from(bar.children).forEach(ch => {
                if (ch !== moreBtn) ch.remove();
            });

            if (!this.snippets.length) {
                bar.hidden = true;
                moreBtn.hidden = true;
                return;
            }

            bar.hidden = false;
            if (this.snippetsSource === 'cache') {
                bar.title = this.snippetsErrorStatus === 404
                    ? '后端服务版本未更新（缺少 /loadSnippets 接口）：显示的是上次缓存的常用参数组'
                    : '服务器不可用：显示的是上次缓存的常用参数组';
            } else {
                bar.title = '';
            }

            bar.insertBefore(el('span', 'snippet-sep'), moreBtn);
            bar.insertBefore(el('span', 'snippet-label', '常用：'), moreBtn);

            const direct = this.snippets.slice(0, 3);
            direct.forEach(snp => {
                const wrap = el('span', 'snippet-wrap');
                const btn = el('button', 'preset-pill snippet-pill', truncateSnippetName(snp.name));
                btn.type = 'button';
                btn.dataset.snippetId = snp.id;
                btn.title = formatSnippetTitle(snp);
                btn.addEventListener('click', () => this._applySnippet(snp));
                wrap.appendChild(btn);
                bar.insertBefore(wrap, moreBtn);
            });

            const rest = this.snippets.slice(3);
            moreBtn.hidden = rest.length === 0;
        }

        /* ==================== Team Editable Quick Presets (Section 19.4) ==================== */
        _getBuiltinQuickPresets() {
            const list = Array.isArray(CONFIG.defaultQuickPresets) ? CONFIG.defaultQuickPresets : [];
            return deepClone(list);
        }

        _getEffectiveQuickPresets() {
            if (this.quickPresetsSec && Array.isArray(this.quickPresetsSec.value)) {
                return this.quickPresetsSec.value;
            }
            return this._getBuiltinQuickPresets();
        }

        _formatPresetLabel(expr) {
            return '+ ' + String(expr || '').replace(/AND/g, '&');
        }

        _renderQuickPresetsBar() {
            const pBox = this.els.composerPresets;
            if (!pBox) return;
            Array.from(pBox.querySelectorAll('.preset-quick')).forEach(n => n.remove());

            const editBtn = this.els.btnEditPresets;
            const anchor = editBtn || this.els.snippetBar || null;
            const effective = this._getEffectiveQuickPresets();

            effective.forEach(item => {
                const expr = String((item && item.expr) || '').trim();
                if (!expr) return;
                const active = this.rules.includes.includes(expr);
                const btn = el('button', `preset-pill preset-quick${active ? ' active' : ''}`, this._formatPresetLabel(expr));
                btn.type = 'button';
                btn.dataset.presetExpr = expr;
                btn.addEventListener('click', () => this._toggleRule('includes', expr));
                pBox.insertBefore(btn, anchor);
            });

            if (editBtn) {
                const editable = this.settingsSource === 'server';
                editBtn.disabled = !editable;
                if (!editable) {
                    editBtn.title = this.settingsErrorStatus === 404
                        ? '后端服务版本未更新（缺少 /loadSettings 接口），请更新并重启 server/api_server.py'
                        : '服务器不可用，无法编辑团队默认设置';
                } else if (this.quickPresetsSec && this.quickPresetsSec.revision > 0) {
                    editBtn.title =
                        `编辑快捷预设（全组共用）\n` +
                        `最后修改：${this.quickPresetsSec.updatedBy || '匿名'} · ${UI.shortDateTime(this.quickPresetsSec.updatedAt)}\n` +
                        `原因：${this.quickPresetsSec.reason || ''}`;
                } else {
                    editBtn.title = '编辑快捷预设（全组共用，当前为内置默认）';
                }
            }
        }

        _inspectPresetExpr(rawExpr) {
            const expr = String(rawExpr || '').trim();
            if (!expr || /\s/.test(expr) || expr.startsWith('-')) {
                return { hitText: '', warnings: [] };
            }

            let hitText = '';
            let matchedCount = null;
            if (this.model) {
                const evalRes = RF.evaluateRules(this.model, {
                    includes: [expr],
                    excludes: [],
                    suites: [],
                    tests: [],
                    customArgs: []
                });
                matchedCount = evalRes.matchedCount;
                hitText = `${matchedCount} 用例`;
            }

            const warnings = [];
            if (this.model && matchedCount === 0) {
                warnings.push('当前快照命中 0 条可执行用例');
            }

            const parts = expr.split(/AND|OR|NOT|&/).map(s => s.trim()).filter(Boolean);
            const envPart = parts.find(seg => RF.classifyTag(seg, TAX) === 'env');
            if (envPart) {
                warnings.push(`包含环境约束 Tag ${envPart}（各测试床已默认配置），请确认已通知团队`);
            }
            const hasDebug = parts.some(seg => RF.classifyTag(seg, TAX) === 'debug');
            if (hasDebug) {
                warnings.push('包含 debug（流水线默认跳过 debug 用例），请确认已通知团队');
            }

            return { hitText, warnings };
        }

        _openEditPresetsDialog() {
            if (this.settingsSource !== 'server') return;

            let baseRevision = (this.quickPresetsSec && typeof this.quickPresetsSec.revision === 'number')
                ? this.quickPresetsSec.revision
                : 0;
            let rows = this._getEffectiveQuickPresets().map(p => ({ expr: String((p && p.expr) || '') }));
            let conflictReloadMode = false;
            let dlgRef = null;

            const intro = el('div', 'field-note', '快捷预设为全组共用，保存后所有人刷新页面即可看到。');
            const listWrap = el('div', 'settings-editor-list');

            const toolbar = el('div', 'settings-editor-toolbar');
            const addBtn = el('button', 'btn-secondary', '＋ 添加预设');
            addBtn.type = 'button';
            const maxNote = el('span', 'field-note', '（最多 8 个）');
            toolbar.appendChild(addBtn);
            toolbar.appendChild(maxNote);

            const auditGrid = el('div', 'settings-audit-grid');
            const modGroup = el('div', 'field-group');
            modGroup.appendChild(el('label', 'field-label', '修改人 *'));
            const modInput = el('input', 'field-input');
            modInput.type = 'text';
            modInput.maxLength = 40;
            modInput.placeholder = '姓名或工号';
            modInput.value = UI.storage.getString('lastModifierName', '');
            modGroup.appendChild(modInput);

            const rsnGroup = el('div', 'field-group');
            rsnGroup.appendChild(el('label', 'field-label', '原因 *'));
            const rsnInput = el('input', 'field-input');
            rsnInput.type = 'text';
            rsnInput.maxLength = 200;
            rsnInput.placeholder = '说明新增、删除或调序原因';
            rsnGroup.appendChild(rsnInput);

            auditGrid.appendChild(modGroup);
            auditGrid.appendChild(rsnGroup);

            const errorLine = el('div', 'settings-error-line');
            errorLine.hidden = true;

            const renderRows = (focusIndex) => {
                listWrap.textContent = '';
                if (rows.length === 0) {
                    listWrap.appendChild(el('div', 'field-note', '当前无快捷预设，可点击「＋ 添加预设」或直接保存清空。'));
                } else {
                    rows.forEach((rowObj, idx) => {
                        const itemWrap = el('div', 'preset-edit-item');
                        const rowEl = el('div', 'preset-edit-row');

                        rowEl.appendChild(el('span', 'preset-row-idx', String(idx + 1)));

                        const inp = el('input', 'field-input mono');
                        inp.type = 'text';
                        inp.style.flex = '1';
                        inp.maxLength = 200;
                        inp.autocomplete = 'off';
                        inp.spellcheck = false;
                        inp.placeholder = '如 VDP_CI 或 ci_nightANDdata1';
                        inp.value = rowObj.expr;

                        const hitSpan = el('span', 'preset-row-hit');
                        const warnWrap = el('div', '');

                        const syncMeta = () => {
                            const info = this._inspectPresetExpr(rowObj.expr);
                            hitSpan.textContent = info.hitText;
                            warnWrap.textContent = '';
                            info.warnings.forEach(w => {
                                warnWrap.appendChild(el('div', 'settings-warn-line', `⚠ ${w}`));
                            });
                        };

                        inp.addEventListener('input', () => {
                            rowObj.expr = inp.value;
                            if (!conflictReloadMode) errorLine.hidden = true;
                            syncMeta();
                        });

                        const moveBox = el('span', 'row-move-btns');
                        const upBtn = el('button', 'btn-row-act', '↑');
                        upBtn.type = 'button';
                        upBtn.title = '上移';
                        upBtn.disabled = idx === 0;
                        upBtn.addEventListener('click', () => {
                            if (idx <= 0) return;
                            const tmp = rows[idx - 1];
                            rows[idx - 1] = rows[idx];
                            rows[idx] = tmp;
                            renderRows(idx - 1);
                        });

                        const downBtn = el('button', 'btn-row-act', '↓');
                        downBtn.type = 'button';
                        downBtn.title = '下移';
                        downBtn.disabled = idx === rows.length - 1;
                        downBtn.addEventListener('click', () => {
                            if (idx >= rows.length - 1) return;
                            const tmp = rows[idx + 1];
                            rows[idx + 1] = rows[idx];
                            rows[idx] = tmp;
                            renderRows(idx + 1);
                        });

                        const rmBtn = el('button', 'btn-row-act', '×');
                        rmBtn.type = 'button';
                        rmBtn.title = '删除此行';
                        rmBtn.addEventListener('click', () => {
                            rows.splice(idx, 1);
                            renderRows();
                        });

                        moveBox.appendChild(upBtn);
                        moveBox.appendChild(downBtn);
                        moveBox.appendChild(rmBtn);

                        rowEl.appendChild(inp);
                        rowEl.appendChild(hitSpan);
                        rowEl.appendChild(moveBox);

                        itemWrap.appendChild(rowEl);
                        itemWrap.appendChild(warnWrap);
                        listWrap.appendChild(itemWrap);

                        syncMeta();

                        if (focusIndex === idx) {
                            setTimeout(() => inp.focus(), 0);
                        }
                    });
                }
                addBtn.disabled = rows.length >= 8;
            };

            addBtn.addEventListener('click', () => {
                if (rows.length >= 8) return;
                rows.push({ expr: '' });
                if (!conflictReloadMode) errorLine.hidden = true;
                renderRows(rows.length - 1);
            });

            renderRows();

            dlgRef = UI.dialog.open({
                title: '编辑快捷预设',
                width: 560,
                body: [intro, listWrap, toolbar, auditGrid, errorLine],
                leftActions: [
                    {
                        label: '恢复内置默认',
                        keepOpen: true,
                        onClick: () => {
                            rows = this._getBuiltinQuickPresets().map(p => ({ expr: String((p && p.expr) || '') }));
                            if (!conflictReloadMode) errorLine.hidden = true;
                            renderRows();
                            return false;
                        }
                    },
                    {
                        label: '修改记录',
                        keepOpen: true,
                        onClick: () => {
                            UI.settingsHistoryDialog({
                                title: '快捷预设修改记录',
                                history: this.settingsHistory,
                                section: 'quickPresets',
                                sectionLabel: '快捷预设'
                            });
                            return false;
                        }
                    }
                ],
                actions: [
                    { label: '取消', kind: 'secondary' },
                    {
                        label: '保存',
                        kind: 'primary',
                        keepOpen: true,
                        onClick: async () => {
                            if (conflictReloadMode) {
                                if (dlgRef && dlgRef.primaryBtn) dlgRef.primaryBtn.disabled = true;
                                try {
                                    const fresh = await this.api.loadSettings();
                                    if (fresh.source !== 'server') {
                                        errorLine.textContent = '重新载入失败：服务器当前不可用';
                                        errorLine.hidden = false;
                                        return false;
                                    }
                                    this.quickPresetsSec = fresh.sections.quickPresets || null;
                                    this.settingsHistory = Array.isArray(fresh.history) ? fresh.history : [];
                                    this.settingsSource = 'server';
                                    this._renderQuickPresetsBar();

                                    baseRevision = this.quickPresetsSec ? (this.quickPresetsSec.revision || 0) : 0;
                                    rows = this._getEffectiveQuickPresets().map(p => ({ expr: String((p && p.expr) || '') }));
                                    conflictReloadMode = false;
                                    errorLine.hidden = true;
                                    if (dlgRef && dlgRef.primaryBtn) {
                                        dlgRef.primaryBtn.textContent = '保存';
                                        dlgRef.primaryBtn.title = '';
                                    }
                                    renderRows();
                                    UI.toast('已重新载入最新快捷预设', 'info');
                                } finally {
                                    if (dlgRef && dlgRef.primaryBtn) dlgRef.primaryBtn.disabled = false;
                                }
                                return false;
                            }

                            const seenRow = new Map();
                            for (let i = 0; i < rows.length; i += 1) {
                                const n = i + 1;
                                const trimmed = String(rows[i].expr || '').trim();
                                if (!trimmed) {
                                    errorLine.textContent = `第 ${n} 行为空`;
                                    errorLine.hidden = false;
                                    return false;
                                }
                                if (/\s/.test(trimmed)) {
                                    errorLine.textContent = `第 ${n} 行不能包含空格`;
                                    errorLine.hidden = false;
                                    return false;
                                }
                                if (trimmed.startsWith('-')) {
                                    errorLine.textContent = `第 ${n} 行只需填写 Tag 表达式，不要加 --include`;
                                    errorLine.hidden = false;
                                    return false;
                                }
                                if (seenRow.has(trimmed)) {
                                    errorLine.textContent = `第 ${n} 行与第 ${seenRow.get(trimmed)} 行重复`;
                                    errorLine.hidden = false;
                                    return false;
                                }
                                seenRow.set(trimmed, n);
                            }

                            const modVal = modInput.value.trim();
                            const rsnVal = rsnInput.value.trim();
                            if (!modVal || !rsnVal) {
                                errorLine.textContent = '请填写修改人和原因';
                                errorLine.hidden = false;
                                return false;
                            }

                            const payload = {
                                section: 'quickPresets',
                                value: rows.map(r => ({ expr: r.expr.trim() })),
                                baseRevision,
                                modifier: modVal,
                                reason: rsnVal
                            };
                            if (baseRevision === 0) {
                                payload.previousValue = this._getBuiltinQuickPresets();
                            }

                            if (dlgRef && dlgRef.primaryBtn) dlgRef.primaryBtn.disabled = true;
                            try {
                                const res = await this.api.saveSettings(payload);
                                UI.storage.setString('lastModifierName', modVal);
                                this.quickPresetsSec = {
                                    revision: res.revision,
                                    updatedAt: res.updatedAt,
                                    updatedBy: res.updatedBy,
                                    reason: res.reason,
                                    value: res.value
                                };
                                if (Array.isArray(res.history)) {
                                    this.settingsHistory = res.history;
                                }
                                this._renderQuickPresetsBar();
                                UI.toast('快捷预设已更新', 'success');
                                UI.dialog.close();
                                return true;
                            } catch (err) {
                                if (err && err.status === 409) {
                                    const cur = err.current || {};
                                    const who = cur.updatedBy || '其他成员';
                                    const when = UI.shortDateTime(cur.updatedAt) || '刚刚';
                                    const why = cur.reason || '未填写';
                                    errorLine.textContent = `${who} 于 ${when} 已修改快捷预设（原因：${why}），为避免覆盖，请重新载入后再编辑（点击下方按钮重新载入将放弃本次修改）`;
                                    errorLine.hidden = false;
                                    conflictReloadMode = true;
                                    if (dlgRef && dlgRef.primaryBtn) {
                                        dlgRef.primaryBtn.textContent = '重新载入最新';
                                        dlgRef.primaryBtn.title = '重新从服务器拉取最新版本，本次未保存的修改会丢失';
                                    }
                                    return false;
                                }
                                errorLine.textContent = (err && err.message) ? err.message : '保存失败，请检查服务器连接';
                                errorLine.hidden = false;
                                return false;
                            } finally {
                                if (dlgRef && dlgRef.primaryBtn) dlgRef.primaryBtn.disabled = false;
                            }
                        }
                    }
                ]
            });
        }

        _removeLastRuleToken() {
            for (const bucket of ['customArgs', 'tests', 'suites', 'excludes', 'includes']) {
                if (this.rules[bucket].length > 0) {
                    this.rules[bucket].pop();
                    this._recomputeAndRender(true);
                    return;
                }
            }
        }

        _addRule(bucket, value) {
            const val = String(value || '').trim();
            if (!val) return;
            if (!this.rules[bucket].includes(val)) {
                this.rules[bucket].push(val);
                this._recomputeAndRender(true);
            }
        }

        _removeRule(bucket, value) {
            this.rules[bucket] = this.rules[bucket].filter(v => v !== value);
            this._recomputeAndRender(true);
        }

        _toggleRule(bucket, value) {
            const list = this.rules[bucket];
            if (list.includes(value)) {
                this.rules[bucket] = list.filter(v => v !== value);
            } else {
                list.push(value);
            }
            this._recomputeAndRender(true);
        }

        _resetBlank() {
            this.rules = this._emptyRules();
            this.activeConfig = null;
            this.hasUnsavedChanges = false;
            this._recomputeAndRender(true);
            this.composer.focus();
        }

        _detectActiveChanges() {
            if (!this.activeConfig) {
                this.hasUnsavedChanges = false;
                return;
            }
            const curArgs = RF.rulesToArgs(this.rules);
            this.hasUnsavedChanges = RF.diffArgs(this.activeConfig.originalArgs, curArgs).hasChanges;
        }

        _recomputeAndRender(animateHit) {
            this._detectActiveChanges();
            this._saveSessionDraft();

            if (!this.model) return;
            this.evalResult = RF.evaluateRules(this.model, this.rules);

            this._renderComposerSection(animateHit);
            this._renderOutputPanel();
            this._renderConfigList();
            this._renderTree();
        }

        /* ==================== Composer, Hints & Rolling Hit Counter (8.5 – 8.6) ==================== */
        _renderComposerSection(animateHit) {
            const res = this.evalResult;
            const incHitMap = new Map((res.includeStats || []).map(s => [s.expr, s.count]));
            const tokens = [];

            this.rules.includes.forEach(expr => {
                const hit = incHitMap.get(expr) ?? 0;
                tokens.push({
                    prefix: '--include',
                    text: expr,
                    hit,
                    variant: hit === 0 ? 'zero' : '',
                    onRemove: () => this._removeRule('includes', expr)
                });
            });
            this.rules.excludes.forEach(expr => {
                tokens.push({
                    prefix: '--exclude',
                    text: expr,
                    hit: null,
                    variant: 'exc',
                    onRemove: () => this._removeRule('excludes', expr)
                });
            });
            this.rules.suites.forEach(expr => {
                tokens.push({
                    prefix: '--suite',
                    text: expr,
                    hit: null,
                    variant: '',
                    onRemove: () => this._removeRule('suites', expr)
                });
            });
            this.rules.tests.forEach(expr => {
                tokens.push({
                    prefix: '--test',
                    text: expr,
                    hit: null,
                    variant: '',
                    onRemove: () => this._removeRule('tests', expr)
                });
            });
            this.rules.customArgs.forEach(expr => {
                tokens.push({
                    prefix: '',
                    text: expr,
                    hit: null,
                    variant: '',
                    onRemove: () => this._removeRule('customArgs', expr)
                });
            });

            this.composer.renderTokens(tokens);

            // Quick presets (Section 8.5 & 19.4, unaffected by include/exclude mode)
            this._renderQuickPresetsBar();
            this._renderSnippetBar();

            // Priority hint line (Section 8.6)
            const hintEl = this.els.composerHint;
            const warnByType = new Map((res.warnings || []).map(w => [w.type, w]));
            let hintText = '';
            let isWarn = false;

            if (warnByType.has('zero_total_hit')) {
                hintText = '当前规则命中 0 条可执行用例，请核对 Tag 组合或 --suite 范围。';
                isWarn = true;
            } else if (warnByType.has('zero_include_hit')) {
                const zeroList = (res.includeStats || []).filter(s => s.count === 0).map(s => s.expr);
                hintText = `以下 --include 规则命中 0 条可执行用例：${zeroList.join(', ')}`;
                isWarn = true;
            } else if (res.hasAnyFilter && !res.hasPositiveFilter) {
                hintText = `当前只设置了 --exclude，直接运行将执行其余全部 ${res.matchedCount.toLocaleString()} 条用例（${res.matchedFilesCount} 个文件）。`;
                isWarn = false;
            } else if (warnByType.has('suite_include_intersection')) {
                hintText = '同时使用了 --suite 和 --include，Robot Framework 会对两者取交集。';
                isWarn = false;
            }

            if (hintText) {
                hintEl.hidden = false;
                hintEl.className = `composer-hint${isWarn ? ' is-warn' : ''}`;
                hintEl.textContent = hintText;
            } else {
                hintEl.hidden = true;
            }

            // Live Hit Capsule
            this.els.liveHitPill.classList.toggle('has-hits', res.matchedCount > 0);
            this._animateHitCount(res.matchedCount, Boolean(animateHit));
        }

        _animateHitCount(target, animate) {
            if (this.animFrame) cancelAnimationFrame(this.animFrame);
            const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

            if (!animate || reduced || this.displayedHitCount === target) {
                this.displayedHitCount = target;
                this.els.liveHitNumber.textContent = target.toLocaleString();
                this.els.rightBadge.textContent = target.toLocaleString();
                return;
            }

            const start = this.displayedHitCount;
            const diff = target - start;
            const duration = 140;
            const t0 = performance.now();

            const tick = (now) => {
                const p = Math.min(1, (now - t0) / duration);
                const eased = 1 - Math.pow(1 - p, 3);
                const cur = Math.round(start + diff * eased);
                this.displayedHitCount = cur;
                this.els.liveHitNumber.textContent = cur.toLocaleString();
                this.els.rightBadge.textContent = cur.toLocaleString();
                if (p < 1) this.animFrame = requestAnimationFrame(tick);
            };
            this.animFrame = requestAnimationFrame(tick);
        }

        /* ==================== Right Output Panel & Matched Inspector (8.7 & 7.15) ==================== */
        _renderOutputPanel() {
            const args = RF.rulesToArgs(this.rules);
            const hasArgs = args.length > 0;

            this.els.btnCopyOutput.disabled = !hasArgs;
            this.els.btnSaveConfig.disabled = !hasArgs && !(this.activeConfig && this.hasUnsavedChanges);
            this.els.btnSaveConfig.textContent = (this.activeConfig && this.hasUnsavedChanges) ? '更新配置' : '保存配置';

            const codeEl = this.els.outputCode;
            codeEl.textContent = '';
            if (!hasArgs) {
                codeEl.appendChild(el('span', 'code-empty', '在左侧树中点击 [CI] / [Reg] / Tag，或在底部编辑框输入规则以生成参数。'));
            } else {
                codeEl.textContent = this.outputFormat === 'txt'
                    ? RF.argsToTxtBlock(args)
                    : RF.argsToRobotCli(args);
            }

            const statsEl = this.els.outputStats;
            statsEl.textContent = '';
            if (this.evalResult) {
                const r = this.evalResult;
                const left = el('span', '');
                left.appendChild(el('strong', '', r.matchedCount.toLocaleString()));
                left.appendChild(document.createTextNode(' 用例 · '));
                left.appendChild(el('strong', '', String(r.matchedFilesCount)));
                left.appendChild(document.createTextNode(' 文件 · '));
                left.appendChild(el('strong', '', String(r.matchedSuitesCount)));
                left.appendChild(document.createTextNode(' Suite'));
                statsEl.appendChild(left);

                if (r.excludedByDebugCount > 0) {
                    statsEl.appendChild(el('span', '', `(已扣 ${r.excludedByDebugCount} debug)`));
                }
            }

            this._renderDurationUI();
            this._renderMatchedInspector();
        }

        /* ==================== Runtime Duration Estimation Card (Section 20.4) ==================== */
        _initDurationControls() {
            const sel = this.els.durationJobSelect;
            if (!sel) return;
            sel.textContent = '';

            this.durationIncludeUpgrade = UI.storage.getString(DURATION_UPGRADE_KEY, 'true') !== 'false';
            if (this.els.durationIncludeUpgrade) {
                this.els.durationIncludeUpgrade.checked = this.durationIncludeUpgrade;
            }

            const dm = this.durationModel;
            if (!dm || dm.staleMismatch || !Array.isArray(dm.jobList) || dm.jobList.length === 0) {
                return;
            }

            const savedJob = UI.storage.getString(DURATION_JOB_KEY, '');
            const cfgDefaultJob = (CONFIG.duration && CONFIG.duration.defaultJob) ? CONFIG.duration.defaultJob : '';
            if (savedJob && dm.jobsByName.has(savedJob)) {
                this.selectedDurationJob = savedJob;
            } else if (cfgDefaultJob && dm.jobsByName.has(cfgDefaultJob)) {
                this.selectedDurationJob = cfgDefaultJob;
            } else if (dm.defaultJob && dm.jobsByName.has(dm.defaultJob)) {
                this.selectedDurationJob = dm.defaultJob;
            } else {
                this.selectedDurationJob = dm.jobList[0].name;
            }

            const byGroup = new Map();
            dm.jobList.forEach(jm => {
                const grpName = jm.group || 'Other';
                if (!byGroup.has(grpName)) byGroup.set(grpName, []);
                byGroup.get(grpName).push(jm);
            });

            byGroup.forEach((jobs, grpName) => {
                const optGroup = document.createElement('optgroup');
                optGroup.label = grpName;
                jobs.forEach(jm => {
                    const matchedCnt = (jm.stats && typeof jm.stats.matchedRunnable === 'number')
                        ? jm.stats.matchedRunnable
                        : 0;
                    const badge = (jm.scope && jm.scope.badge) ? jm.scope.badge : `${matchedCnt.toLocaleString()} 基准`;
                    const opt = el('option', '', `${jm.name} [${badge}]`);
                    opt.value = jm.name;
                    if (jm.scope && jm.scope.summary) opt.title = jm.scope.summary;
                    optGroup.appendChild(opt);
                });
                sel.appendChild(optGroup);
            });

            sel.value = this.selectedDurationJob;
        }

        _switchDurationJob(jobName) {
            if (!this.durationModel || !this.durationModel.jobsByName.has(jobName)) return;
            this.selectedDurationJob = jobName;
            UI.storage.setString(DURATION_JOB_KEY, jobName);
            if (this.els.durationJobSelect) {
                this.els.durationJobSelect.value = jobName;
            }
            this._renderDurationUI();
            this._renderMatchedInspector();
        }

        _renderDurationUI() {
            const card = this.els.durationCard;
            const hint = this.els.liveDurationHint;
            if (!card || !hint) return;

            if (!this.model || !this.durationModel) {
                card.hidden = true;
                hint.hidden = true;
                return;
            }

            const lowThreshold = (CONFIG.duration && typeof CONFIG.duration.lowCoverageThreshold === 'number')
                ? CONFIG.duration.lowCoverageThreshold
                : 0.5;
            const est = RF.estimateDuration(this.evalResult, this.durationModel, {
                jobName: this.selectedDurationJob,
                includeUpgrade: this.durationIncludeUpgrade,
                crossEnvFallback: this.durationCrossEnv,
                lowCoverageThreshold: lowThreshold
            });

            if (est.status === 'unavailable' || est.status === 'empty') {
                card.hidden = true;
                hint.hidden = true;
                return;
            }

            if (est.status === 'stale') {
                card.hidden = false;
                if (this.els.durationControlsRow) this.els.durationControlsRow.hidden = true;
                if (this.els.durationCrossEnvRow) this.els.durationCrossEnvRow.hidden = true;
                this.els.btnDurationDetail.hidden = true;
                this.els.durationBreakdown.hidden = true;
                this.els.durationValue.className = 'duration-value mono tabular is-warn';
                this.els.durationValue.textContent = '基准待同步';
                this.els.durationCoverage.hidden = true;
                this.els.durationCoverage.textContent = '';
                this.els.durationNotice.hidden = false;
                this.els.durationNotice.className = 'duration-notice is-warn';
                this.els.durationNotice.textContent = '耗时基准与当前用例树快照不一致，待重新采集刷新';
                hint.hidden = true;
                return;
            }

            card.hidden = false;
            if (this.els.durationControlsRow) this.els.durationControlsRow.hidden = false;
            this.selectedDurationJob = est.jobName;
            if (this.els.durationJobSelect) {
                if (this.els.durationJobSelect.value !== est.jobName) {
                    this.els.durationJobSelect.value = est.jobName;
                }
                const jmTip = est.jobMeta && est.jobMeta.scope && est.jobMeta.scope.summary;
                this.els.durationJobSelect.title = jmTip || '';
            }

            if (this.els.durationCrossEnvRow && this.els.durationCrossEnv) {
                const cand = est.borrowCandidate;
                const canBorrow = Boolean(cand && cand.borrowableCount > 0);
                this.els.durationCrossEnvRow.hidden = !(canBorrow || this.durationCrossEnv);
                this.els.durationCrossEnv.checked = this.durationCrossEnv;
                if (this.els.durationCrossEnvLabel) {
                    this.els.durationCrossEnvLabel.textContent = canBorrow
                        ? `缺项借参考（借 ${cand.jobName} 补 ${cand.borrowableCount} 条）`
                        : '缺项借跨环境参考';
                }
            }

            const jm = est.jobMeta;
            const scopeKind = (jm && jm.scope) ? jm.scope.kind : '';
            const buildMissingReason = () => {
                if (scopeKind === 'ci_only' && est.missingPureRegCount > 0) {
                    return `${est.jobName} 仅含 ci_night 历史，缺少 ${est.missingPureRegCount} 条纯 regression 基准`;
                }
                if (est.missingPureRegCount > 0) {
                    return `缺少 ${est.missingCaseCount} 条基准（含 ${est.missingPureRegCount} 条纯 regression）`;
                }
                return `缺少 ${est.missingCaseCount} 条用例基准，当前为下限估算`;
            };

            const chk = this.els.durationIncludeUpgrade;
            const wrap = this.els.durationUpgradeWrap;
            if (jm && chk && wrap) {
                if (jm.canToggleUpgrade) {
                    chk.disabled = false;
                    chk.checked = this.durationIncludeUpgrade;
                    wrap.classList.remove('is-disabled');
                    wrap.title = '切换 Root 初始化是否包含版本升级（ftp_version=true / false）';
                } else if (jm.hasRootDefault && !jm.hasRootFtpFalse) {
                    chk.disabled = true;
                    chk.checked = true;
                    wrap.classList.add('is-disabled');
                    wrap.title = '该基准仅有含升级（default）的 Root 初始化记录';
                } else if (!jm.hasRootDefault && jm.hasRootFtpFalse) {
                    chk.disabled = true;
                    chk.checked = false;
                    wrap.classList.add('is-disabled');
                    wrap.title = '该基准仅有不含升级（ftp:false）的 Root 初始化记录';
                } else {
                    chk.disabled = true;
                    chk.checked = false;
                    wrap.classList.add('is-disabled');
                    wrap.title = '该基准暂无 Root 初始化/升级耗时记录';
                }
            }

            if (est.status === 'no_coverage') {
                this.els.btnDurationDetail.hidden = true;
                this.els.durationBreakdown.hidden = true;
                this.els.durationValue.className = 'duration-value mono tabular is-warn';
                this.els.durationValue.textContent = '暂无基准';
                this.els.durationCoverage.hidden = false;
                this.els.durationCoverage.textContent = `已覆盖 0/${est.totalCases}`;
                this.els.durationNotice.hidden = false;
                this.els.durationNotice.className = 'duration-notice is-warn';
                this.els.durationNotice.textContent = '';
                const noCovMsg = (scopeKind === 'ci_only' && est.missingPureRegCount > 0)
                    ? `${est.jobName} 仅含 ci_night 历史，未包含这 ${est.missingPureRegCount} 条纯 regression 用例`
                    : `当前基准未运行过所选 ${est.totalCases} 条用例`;
                this.els.durationNotice.appendChild(el('span', '', noCovMsg));
                if (est.suggestedJob) {
                    const sugPct = Math.max(1, Math.round(est.suggestedJob.coveragePct * 100));
                    const btn = el('button', 'duration-suggest-btn', `切至 ${est.suggestedJob.jobName}（覆盖 ${sugPct}%）`);
                    btn.type = 'button';
                    btn.addEventListener('click', () => this._switchDurationJob(est.suggestedJob.jobName));
                    this.els.durationNotice.appendChild(btn);
                }
                hint.hidden = true;
                return;
            }

            const fmtTotal = RF.formatDuration(est.totalMs);
            const rawPct = Math.round(est.coveragePct * 100);
            const pct = est.matchedCaseCount === est.totalCases ? 100 : Math.min(99, Math.max(1, rawPct));
            const highSkipZero = est.matchedCaseCount > 0 && (est.skipZeroCount / est.matchedCaseCount) >= 0.2;

            if (est.status === 'cross_env') {
                const stillMissing = est.unmatchedAfterBorrowCount || 0;
                const pfx = stillMissing > 0 ? '≥' : '≈';
                this.els.durationValue.className = 'duration-value mono tabular';
                this.els.durationValue.textContent = `${pfx} ${fmtTotal}`;
                this.els.durationCoverage.hidden = false;
                this.els.durationCoverage.textContent = `含 ${est.borrowedCaseCount} 条跨环境参考`;
                this.els.durationNotice.hidden = false;
                this.els.durationNotice.className = 'duration-notice';
                this.els.durationNotice.textContent = '';
                const parts = [`本机覆盖 ${est.matchedCaseCount}/${est.totalCases} 条 + 借用 ${est.borrowedFromJob} 参考 ${est.borrowedCaseCount} 条`];
                if (stillMissing > 0) parts.push(`仍缺 ${stillMissing} 条`);
                this.els.durationNotice.appendChild(el('span', '', parts.join(' · ')));
                hint.hidden = false;
                hint.className = 'live-duration-hint mono tabular';
                hint.textContent = `${pfx} ${fmtTotal}`;
            } else if (est.status === 'low_coverage' || est.coveragePct < 0.95) {
                const isLow = est.status === 'low_coverage';
                const missing = Math.max(0, est.totalCases - est.matchedCaseCount);
                this.els.durationValue.className = `duration-value mono tabular${isLow ? ' is-warn' : ''}`;
                this.els.durationValue.textContent = `≥ ${fmtTotal}`;
                this.els.durationCoverage.hidden = false;
                this.els.durationCoverage.textContent = `仅计 ${est.matchedCaseCount} 条`;
                this.els.durationCoverage.title = `仅计 ${est.matchedCaseCount} 条 · ${missing} 条无历史耗时（未计入，实际耗时可能更长）`;
                this.els.durationNotice.hidden = false;
                this.els.durationNotice.className = `duration-notice${isLow ? ' is-warn' : ''}`;
                this.els.durationNotice.textContent = '';
                const warnParts = [buildMissingReason()];
                if (!est.hasRootSetup) warnParts.push('不含 Root 初始化/升级耗时');
                if (highSkipZero) warnParts.push(`含 ${est.skipZeroCount} 条历史 SKIP(0s)`);
                this.els.durationNotice.appendChild(el('span', '', warnParts.join(' · ')));
                if (est.suggestedJob) {
                    const sugPct = Math.max(1, Math.round(est.suggestedJob.coveragePct * 100));
                    const btn = el('button', 'duration-suggest-btn', `切至 ${est.suggestedJob.jobName}（计 ${est.suggestedJob.matchedCaseCount} 条）`);
                    btn.type = 'button';
                    btn.title = `覆盖 ${est.suggestedJob.matchedCaseCount}/${est.suggestedJob.totalCases} 条（${sugPct}%）`;
                    btn.addEventListener('click', () => this._switchDurationJob(est.suggestedJob.jobName));
                    this.els.durationNotice.appendChild(btn);
                }
                hint.hidden = false;
                hint.className = `live-duration-hint mono tabular${isLow ? ' is-warn' : ''}`;
                hint.textContent = `≥ ${fmtTotal}`;
            } else if (est.status === 'partial') {
                const missing = Math.max(0, est.totalCases - est.matchedCaseCount);
                this.els.durationValue.className = 'duration-value mono tabular';
                this.els.durationValue.textContent = `≥ ${fmtTotal}`;
                this.els.durationCoverage.hidden = false;
                this.els.durationCoverage.textContent = missing > 0 ? `计 ${est.matchedCaseCount} 条` : `全部 ${est.totalCases} 条`;
                this.els.durationCoverage.title = missing > 0
                    ? `仅计 ${est.matchedCaseCount} 条 · ${missing} 条无历史耗时`
                    : `全部 ${est.totalCases} 条用例均有历史耗时`;
                const notes = [];
                if (!est.hasRootSetup) notes.push('不含 Root 初始化/升级耗时');
                if (highSkipZero) notes.push(`含 ${est.skipZeroCount} 条历史 SKIP(0s)`);
                if (notes.length > 0) {
                    this.els.durationNotice.hidden = false;
                    this.els.durationNotice.className = 'duration-notice';
                    this.els.durationNotice.textContent = notes.join(' · ');
                } else {
                    this.els.durationNotice.hidden = true;
                    this.els.durationNotice.textContent = '';
                }
                hint.hidden = false;
                hint.className = 'live-duration-hint mono tabular';
                hint.textContent = `≥ ${fmtTotal}`;
            } else {
                this.els.durationValue.className = 'duration-value mono tabular';
                this.els.durationValue.textContent = `约 ${fmtTotal}`;
                this.els.durationCoverage.hidden = false;
                this.els.durationCoverage.textContent = `全量 ${est.totalCases} 条`;
                this.els.durationCoverage.title = `全部 ${est.totalCases} 条用例均有历史耗时`;
                if (highSkipZero) {
                    this.els.durationNotice.hidden = false;
                    this.els.durationNotice.className = 'duration-notice';
                    this.els.durationNotice.textContent = `含 ${est.skipZeroCount} 条历史 SKIP(0s)`;
                } else {
                    this.els.durationNotice.hidden = true;
                    this.els.durationNotice.textContent = '';
                }
                hint.hidden = false;
                hint.className = 'live-duration-hint mono tabular';
                hint.textContent = `约 ${fmtTotal}`;
            }

            this.els.btnDurationDetail.hidden = false;
            this.els.btnDurationDetail.setAttribute('aria-expanded', this.durationDetailOpen ? 'true' : 'false');
            this.els.btnDurationDetail.textContent = this.durationDetailOpen ? '收起 ▴' : '明细 ▾';
            this._renderDurationBreakdown(est);
            this.els.durationBreakdown.hidden = !this.durationDetailOpen;
        }

        _renderDurationBreakdown(est) {
            const box = this.els.durationBreakdown;
            if (!box) return;
            box.textContent = '';

            const addRow = (label, value) => {
                const row = el('div', 'duration-bd-row');
                row.appendChild(el('span', 'duration-bd-k', label));
                row.appendChild(el('span', 'duration-bd-v mono tabular', value));
                box.appendChild(row);
            };

            if (est.jobMeta && est.jobMeta.scope && est.jobMeta.scope.summary) {
                const pRow = el('div', 'duration-bd-row');
                pRow.appendChild(el('span', 'duration-bd-k', '环境基准画像'));
                pRow.appendChild(el('span', 'duration-bd-v', est.jobMeta.scope.summary));
                box.appendChild(pRow);
            }

            addRow('本机用例耗时', `${RF.formatDuration(est.caseMs)}（${est.matchedCaseCount} / ${est.totalCases} 条）`);
            if (est.borrowedCaseCount > 0) {
                addRow(`跨环境参考 (${est.borrowedFromJob})`, `${RF.formatDuration(est.borrowedCaseMs)}（${est.borrowedCaseCount} 条）`);
            }
            addRow(
                'Root 初始化',
                est.hasRootSetup
                    ? `${RF.formatDuration(est.rootSetupMs)}${est.effectiveIncludeUpgrade ? ' · 含升级' : ' · 不含升级'}`
                    : '无基准'
            );
            addRow(
                '套件 Setup / Teardown',
                `${RF.formatDuration(est.nonRootOverheadMs + est.rootTdMs)}（${est.matchedSuiteCount} / ${est.usedSuiteCount} 层）`
            );

            if (est.skipZeroCount > 0) {
                addRow('历史 SKIP (0s)', `${est.skipZeroCount} 条`);
            }
            if (est.failFallbackCount > 0) {
                addRow('FAIL 参考', `${est.failFallbackCount} 条`);
            }
            const remainMissing = typeof est.unmatchedAfterBorrowCount === 'number'
                ? est.unmatchedAfterBorrowCount
                : est.missingCaseCount;
            if (remainMissing > 0) {
                const regDetail = (!est.borrowedCaseCount && est.missingPureRegCount > 0)
                    ? `（含 ${est.missingPureRegCount} 条纯 reg）`
                    : '';
                addRow('无历史基准', `${remainMissing} 条${regDetail}`);
            }

            const rawTs = (est.jobMeta && est.jobMeta.recomputedAt) || (this.durationModel && this.durationModel.generated) || '';
            const tsText = UI.shortDateTime(rawTs) || '未知';
            box.appendChild(el('div', 'duration-bd-foot', `基准刷新 ${tsText} · 按当前规则估算（未叠加测试床 YAML 固有排除）`));
        }

        _renderMatchedInspector() {
            const listEl = this.els.matchedList;
            listEl.textContent = '';
            if (!this.evalResult) return;

            const allCases = this.evalResult.matchedCases;
            const q = this.matchedFilter.trim().toLowerCase();
            const filtered = q
                ? allCases.filter(c =>
                    c.name.toLowerCase().includes(q) ||
                    c.fileName.toLowerCase().includes(q) ||
                    c.topSuiteName.toLowerCase().includes(q))
                : allCases;

            this.els.matchedCount.textContent = `${filtered.length.toLocaleString()} 条`;

            if (!filtered.length) {
                listEl.appendChild(el('div', 'empty-state', allCases.length === 0 ? '暂无命中用例' : '没有匹配的筛选结果'));
                return;
            }

            const bySuite = new Map();
            filtered.forEach(c => {
                let sm = bySuite.get(c.topSuiteName);
                if (!sm) { sm = { count: 0, files: new Map() }; bySuite.set(c.topSuiteName, sm); }
                sm.count += 1;
                let fl = sm.files.get(c.fileId);
                if (!fl) { fl = { fileName: c.fileName, fileId: c.fileId, cases: [] }; sm.files.set(c.fileId, fl); }
                fl.cases.push(c);
            });

            const MAX_RENDER = 600;
            let rendered = 0;
            const frag = document.createDocumentFragment();

            for (const [suiteName, sData] of bySuite.entries()) {
                if (rendered >= MAX_RENDER) break;
                const grp = el('div', 'm-suite-group');
                const open = Boolean(q) || bySuite.size <= 2 || this.expandedMatchedSuites.has(suiteName);

                const head = el('button', 'm-suite-head');
                head.type = 'button';
                head.appendChild(el('span', '', `${open ? '▾' : '▸'} ${suiteName}`));
                head.appendChild(el('span', 'mono tabular', String(sData.count)));
                head.addEventListener('click', () => {
                    if (open) this.expandedMatchedSuites.delete(suiteName);
                    else this.expandedMatchedSuites.add(suiteName);
                    this._renderMatchedInspector();
                });
                grp.appendChild(head);

                if (open) {
                    const hasDurModel = Boolean(this.durationModel && !this.durationModel.staleMismatch);
                    for (const fObj of sData.files.values()) {
                        if (rendered >= MAX_RENDER) break;
                        const fb = el('div', 'm-file-block');
                        const ft = el('button', 'm-file-title');
                        ft.type = 'button';
                        ft.title = '点击在左侧树中定位该文件';
                        ft.appendChild(el('span', 'm-file-title-name', `${fObj.fileName} (${fObj.cases.length})`));

                        if (hasDurModel) {
                            let fHit = 0;
                            let fSum = 0;
                            for (const fc of fObj.cases) {
                                const d = RF.lookupCaseDuration(this.durationModel, this.selectedDurationJob, fc.caseIdx);
                                if (d.hasBaseline) {
                                    fHit += 1;
                                    fSum += d.ms;
                                }
                            }
                            if (fHit === 0) {
                                ft.appendChild(el('span', 'm-file-dur is-muted', '— 无基准'));
                            } else if (fHit < fObj.cases.length) {
                                ft.appendChild(el('span', 'm-file-dur tabular', `≥ ${RF.formatDuration(fSum)} (${fHit}/${fObj.cases.length})`));
                            } else {
                                ft.appendChild(el('span', 'm-file-dur tabular', RF.formatDuration(fSum)));
                            }
                        }

                        ft.addEventListener('click', () => this._revealNodeInTree(fObj.fileId));
                        fb.appendChild(ft);

                        const slice = fObj.cases.slice(0, 25);
                        for (const c of slice) {
                            if (rendered >= MAX_RENDER) break;
                            rendered += 1;
                            const ci = el('div', 'm-case-item');
                            ci.appendChild(el('span', 'm-case-name', c.name));

                            const meta = el('span', 'm-case-meta mono tabular');
                            if (hasDurModel) {
                                const d = RF.lookupCaseDuration(this.durationModel, this.selectedDurationJob, c.caseIdx);
                                if (!d.hasBaseline) {
                                    meta.appendChild(el('span', 'm-case-dur is-muted', '— 无基准'));
                                } else if (d.flag === 2 && d.ms === 0) {
                                    meta.appendChild(el('span', 'm-case-dur is-muted', 'SKIP 0s'));
                                } else {
                                    meta.appendChild(el('span', 'm-case-dur', RF.formatDuration(d.ms)));
                                }
                            }
                            meta.appendChild(el('span', 'm-case-line', `L${c.line}`));
                            ci.appendChild(meta);
                            ci.addEventListener('click', () => this._revealNodeInTree(c.id));
                            fb.appendChild(ci);
                        }
                        if (fObj.cases.length > 25 && rendered < MAX_RENDER) {
                            fb.appendChild(el('div', 'm-case-item', `… 其余 ${fObj.cases.length - 25} 条用例`));
                        }
                        grp.appendChild(fb);
                    }
                }
                frag.appendChild(grp);
            }

            if (filtered.length > MAX_RENDER) {
                frag.appendChild(el('div', 'empty-state', `仅展示前 ${MAX_RENDER} 条（共 ${filtered.length} 条），请用筛选框缩小范围`));
            }

            listEl.appendChild(frag);
        }

        _revealNodeInTree(nodeId) {
            if (!this.model) return;
            const node = this.model.nodesById.get(nodeId);
            if (!node) return;
            let p = node.parentId ? this.model.nodesById.get(node.parentId) : null;
            while (p) {
                this.expandedIds.add(p.id);
                p = p.parentId ? this.model.nodesById.get(p.parentId) : null;
            }
            this.focusedNodeId = nodeId;
            this._renderTree();

            const selector = `.tree-row[data-node-id="${CSS.escape ? CSS.escape(nodeId) : nodeId}"]`;
            const rowEl = this.els.treeScroll.querySelector(selector);
            if (rowEl) {
                rowEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
                rowEl.classList.add('is-flash');
                setTimeout(() => rowEl.classList.remove('is-flash'), 900);
            }
        }

        /* ==================== Configuration Management (Section 8.8) ==================== */
        _getConfigCaseCount(cfg) {
            if (cfg.hitSummary && typeof cfg.hitSummary.cases === 'number') {
                return cfg.hitSummary.cases;
            }
            if (!this.model) return null;
            const args = cfg.args || RF.rulesToArgs(cfg.rules);
            const key = args.join('\n');
            if (this.configHitCache.has(key)) {
                return this.configHitCache.get(key);
            }
            const count = RF.evaluateRules(this.model, cfg.rules).matchedCount;
            this.configHitCache.set(key, count);
            return count;
        }

        _getFilteredConfigs(term) {
            const q = String(term || '').trim().toLowerCase();
            return this.savedConfigs.filter(cfg => {
                if (!q) return true;
                return (
                    (cfg.name || '').toLowerCase().includes(q) ||
                    (cfg.description || '').toLowerCase().includes(q) ||
                    (cfg.args || []).some(a => a.toLowerCase().includes(q))
                );
            });
        }

        _isRecentCollapsed(pinnedCount, activeInRecent) {
            if (this.cfgSearchTerm.trim()) return false;
            if (pinnedCount === 0) return false;
            if (this.recentCollapsedPref === '0') return false;
            if (this.recentCollapsedPref === '1') return true;
            if (activeInRecent) return false;
            return true;
        }

        _toggleRecentCollapsed(pinnedCount, activeInRecent) {
            const nextCollapsed = !this._isRecentCollapsed(pinnedCount, activeInRecent);
            this.recentCollapsedPref = nextCollapsed ? '1' : '0';
            UI.storage.setString(RECENT_COLLAPSED_KEY, this.recentCollapsedPref);
            this._renderConfigList();
        }

        _renderConfigList() {
            const box = this.els.cfgList;
            box.textContent = '';

            if (this.savedConfigs.length === 0) {
                box.appendChild(el('div', 'empty-state', '还没有保存的配置'));
                return;
            }

            const filtered = this._getFilteredConfigs(this.cfgSearchTerm);
            if (filtered.length === 0) {
                box.appendChild(el('div', 'empty-state', '没有匹配的配置'));
                return;
            }

            const sortByUpdatedDesc = (a, b) =>
                new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime();

            const pinned = filtered.filter(c => this.pinnedConfigs.includes(c.id)).sort(sortByUpdatedDesc);
            const recent = filtered.filter(c => !this.pinnedConfigs.includes(c.id)).sort(sortByUpdatedDesc);

            const renderItems = (list) => {
                list.forEach(cfg => {
                    const isActive = Boolean(this.activeConfig && this.activeConfig.id === cfg.id);
                    const isPinned = this.pinnedConfigs.includes(cfg.id);
                    const isDirty = isActive && this.hasUnsavedChanges;

                    const item = el('div', `cfg-item${isActive ? ' active' : ''}`);
                    const top = el('div', 'cfg-item-top');

                    const nameWrap = el('div', 'cfg-name');
                    nameWrap.appendChild(el('span', '', cfg.name));
                    if (cfg.schemaVersion === 1) nameWrap.appendChild(el('span', 'tiny-badge', 'v1'));
                    if (isDirty) nameWrap.appendChild(el('span', 'cfg-dirty-mark', '*'));
                    top.appendChild(nameWrap);

                    const tools = el('div', 'cfg-hover-tools');
                    const pinBtn = el('button', `btn-tool${isPinned ? ' pinned' : ''}`, isPinned ? '★' : '☆');
                    pinBtn.type = 'button';
                    pinBtn.title = isPinned ? '取消置顶' : '置顶';
                    pinBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        this._togglePin(cfg.id);
                    });
                    tools.appendChild(pinBtn);

                    const renBtn = el('button', 'btn-tool', '改名');
                    renBtn.type = 'button';
                    renBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        this._openRenameDialog(cfg);
                    });
                    tools.appendChild(renBtn);

                    if (Array.isArray(cfg.modificationHistory) && cfg.modificationHistory.length > 0) {
                        const histBtn = el('button', 'btn-tool', '记录');
                        histBtn.type = 'button';
                        histBtn.addEventListener('click', (e) => {
                            e.stopPropagation();
                            this._openHistoryDialog(cfg);
                        });
                        tools.appendChild(histBtn);
                    }

                    const delBtn = el('button', 'btn-tool', '×');
                    delBtn.type = 'button';
                    delBtn.title = '删除配置';
                    delBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        this._openDeleteDialog(cfg);
                    });
                    tools.appendChild(delBtn);

                    top.appendChild(tools);
                    item.appendChild(top);

                    if (cfg.description) {
                        item.appendChild(el('div', 'cfg-desc-line', cfg.description));
                    }

                    const argLen = (cfg.args || []).length;
                    const casesNum = this._getConfigCaseCount(cfg);
                    const leftMeta = casesNum != null ? `${argLen} args · ${casesNum} 用例` : `${argLen} args`;
                    const meta = el('div', 'cfg-meta');
                    meta.appendChild(el('span', '', leftMeta));
                    meta.appendChild(el('span', '', UI.shortDate(cfg.updatedAt || cfg.createdAt)));
                    item.appendChild(meta);

                    if (isDirty) {
                        const dirtyBar = el('div', 'cfg-dirty-bar');
                        dirtyBar.appendChild(el('span', '', '已修改'));
                        const acts = el('div', 'cfg-dirty-actions');

                        const btnUpd = el('button', 'btn-micro primary', '更新');
                        btnUpd.type = 'button';
                        btnUpd.addEventListener('click', (e) => {
                            e.stopPropagation();
                            this._openUpdateDialog();
                        });

                        const btnSaveAs = el('button', 'btn-micro', '另存为');
                        btnSaveAs.type = 'button';
                        btnSaveAs.addEventListener('click', (e) => {
                            e.stopPropagation();
                            this._openSaveNewDialog();
                        });

                        const btnRev = el('button', 'btn-micro', '还原');
                        btnRev.type = 'button';
                        btnRev.addEventListener('click', (e) => {
                            e.stopPropagation();
                            this._revertActiveConfig();
                        });

                        acts.appendChild(btnUpd);
                        acts.appendChild(btnSaveAs);
                        acts.appendChild(btnRev);
                        dirtyBar.appendChild(acts);
                        item.appendChild(dirtyBar);
                    }

                    item.addEventListener('click', () => this._loadConfig(cfg.id));
                    box.appendChild(item);
                });
            };

            if (pinned.length > 0) {
                const pinnedHeader = el('div', 'rail-section-label');
                pinnedHeader.appendChild(el('span', '', `置顶 (${pinned.length})`));
                box.appendChild(pinnedHeader);
                renderItems(pinned);
            }

            if (recent.length > 0) {
                const activeInRecent = Boolean(this.activeConfig && recent.some(c => c.id === this.activeConfig.id));
                const collapsed = this._isRecentCollapsed(pinned.length, activeInRecent);

                const toggleBtn = el('button', 'rail-section-toggle');
                toggleBtn.type = 'button';
                toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
                toggleBtn.title = collapsed ? '点击展开最近配置' : '点击折叠最近配置';

                const tLeft = el('span', 'rail-section-toggle-left');
                tLeft.appendChild(el('span', 'rail-section-chevron', collapsed ? '▸' : '▾'));
                tLeft.appendChild(el('span', '', `最近 (${recent.length})`));
                toggleBtn.appendChild(tLeft);

                if (activeInRecent) {
                    toggleBtn.appendChild(el(
                        'span',
                        'rail-section-badge is-accent',
                        this.hasUnsavedChanges ? '编辑中' : '当前'
                    ));
                }

                toggleBtn.addEventListener('click', () => this._toggleRecentCollapsed(pinned.length, activeInRecent));
                box.appendChild(toggleBtn);

                if (!collapsed) {
                    renderItems(recent);
                }
            }
        }

        _loadConfig(configId) {
            const cfg = this.savedConfigs.find(c => c.id === configId);
            if (!cfg) return;
            this.rules = deepClone(cfg.rules);
            this.activeConfig = {
                id: cfg.id,
                name: cfg.name,
                originalArgs: [...(cfg.args || RF.rulesToArgs(cfg.rules))],
                originalRules: deepClone(cfg.rules)
            };
            this._recomputeAndRender(true);
            UI.toast(`已加载配置 "${cfg.name}"`, 'success');
        }

        _revertActiveConfig() {
            if (!this.activeConfig) return;
            this.rules = deepClone(this.activeConfig.originalRules);
            this._recomputeAndRender(true);
            UI.toast('已还原到原配置状态', 'info');
        }

        async _togglePin(configId) {
            if (this.pinnedConfigs.includes(configId)) {
                this.pinnedConfigs = this.pinnedConfigs.filter(id => id !== configId);
            } else {
                this.pinnedConfigs.push(configId);
            }
            await this.api.savePinnedConfigs(this.pinnedConfigs);
            this._renderConfigList();
        }

        _generateSmartConfigName() {
            const today = new Date().toISOString().slice(0, 10);
            const parts = ['cfg', today];
            if (this.teamFilter !== 'all' && this.teamFilter !== 'unassigned') {
                parts.push(this.teamFilter);
            }
            if (this.evalResult && this.evalResult.suiteBreakdown.length === 1) {
                parts.push(this.evalResult.suiteBreakdown[0].name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 18));
            }
            const base = parts.join('-');
            if (!this.savedConfigs.some(c => c.name === base)) return base;
            let idx = 1;
            while (this.savedConfigs.some(c => c.name === `${base}-${idx}`)) idx += 1;
            return `${base}-${idx}`;
        }

        _openSaveNewDialog() {
            const args = RF.rulesToArgs(this.rules);
            if (!args.length) {
                UI.toast('请先选择至少一条规则', 'warning');
                return;
            }

            const gName = el('div', 'field-group');
            gName.appendChild(el('label', 'field-label', '配置名称'));
            const nameRow = el('div', 'rail-btn-row');
            const nameInput = el('input', 'field-input mono');
            nameInput.style.flex = '1';
            nameInput.value = this._generateSmartConfigName();
            const regenBtn = el('button', 'btn-secondary', '重新生成');
            regenBtn.type = 'button';
            regenBtn.addEventListener('click', () => {
                nameInput.value = this._generateSmartConfigName();
                nameInput.focus();
                nameInput.select();
            });
            nameRow.appendChild(nameInput);
            nameRow.appendChild(regenBtn);
            gName.appendChild(nameRow);

            const gDesc = el('div', 'field-group');
            gDesc.appendChild(el('label', 'field-label', '描述说明（可选）'));
            const descInput = el('input', 'field-input');
            descInput.placeholder = '例如：L2ACL + BFD 夜间门禁';
            gDesc.appendChild(descInput);

            const gPre = el('div', 'field-group');
            gPre.appendChild(el('label', 'field-label', '参数预览'));
            const preBox = el('pre', 'diff-box', RF.argsToTxtBlock(args));
            gPre.appendChild(preBox);

            const confirmSave = async () => {
                const name = nameInput.value.trim();
                if (!name) {
                    UI.toast('请输入配置名称', 'warning');
                    nameInput.focus();
                    return false;
                }
                if (this.savedConfigs.some(c => c.name === name)) {
                    UI.toast(`配置名称 "${name}" 已存在，请更换名称`, 'warning');
                    nameInput.focus();
                    return false;
                }

                const now = new Date().toISOString();
                const newCfg = {
                    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                    schemaVersion: 2,
                    name,
                    description: descInput.value.trim(),
                    rules: deepClone(this.rules),
                    args,
                    hitSummary: {
                        cases: this.evalResult ? this.evalResult.matchedCount : 0,
                        files: this.evalResult ? this.evalResult.matchedFilesCount : 0,
                        suites: this.evalResult ? this.evalResult.matchedSuitesCount : 0
                    },
                    createdAt: now,
                    updatedAt: now,
                    modificationHistory: []
                };

                this.savedConfigs.unshift(newCfg);
                this.activeConfig = {
                    id: newCfg.id,
                    name: newCfg.name,
                    originalArgs: [...args],
                    originalRules: deepClone(this.rules)
                };
                this.hasUnsavedChanges = false;
                this._saveSessionDraft();

                const res = await this.api.saveConfigs(this.savedConfigs);
                this._updateApiStatus(res.source === 'server');
                this._renderConfigList();
                this._renderOutputPanel();
                UI.toast(`配置 "${name}" 已保存${res.source === 'local' ? '（仅本地缓存）' : ''}`, 'success');
                return true;
            };

            nameInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    confirmSave().then(ok => { if (ok) UI.dialog.close(); });
                }
            });

            UI.dialog.open({
                title: '保存配置',
                body: [gName, gDesc, gPre],
                actions: [
                    { label: '取消', kind: 'secondary' },
                    { label: '确认保存', kind: 'primary', onClick: confirmSave }
                ]
            });
            nameInput.select();
        }

        _openUpdateDialog() {
            if (!this.activeConfig) return;
            const cfg = this.savedConfigs.find(c => c.id === this.activeConfig.id);
            if (!cfg) return;

            const curArgs = RF.rulesToArgs(this.rules);
            const diff = RF.diffArgs(this.activeConfig.originalArgs, curArgs);

            const diffBox = el('div', 'diff-box');
            if (!diff.hasChanges) {
                diffBox.appendChild(el('div', 'field-note', '没有检测到改动'));
            } else {
                diff.added.forEach(a => diffBox.appendChild(el('div', 'diff-add', `+ ${a}`)));
                diff.removed.forEach(r => diffBox.appendChild(el('div', 'diff-rem', `- ${r}`)));
            }

            const gMod = el('div', 'field-group');
            gMod.appendChild(el('label', 'field-label', '修改人'));
            const modInput = el('input', 'field-input');
            modInput.value = UI.storage.getString('lastModifierName', '');
            modInput.placeholder = '输入姓名或工号…';
            gMod.appendChild(modInput);

            const gReason = el('div', 'field-group');
            gReason.appendChild(el('label', 'field-label', '修改原因'));
            const reasonInput = el('input', 'field-input');
            reasonInput.placeholder = '简要说明本次参数调整原因…';
            gReason.appendChild(reasonInput);

            UI.dialog.open({
                title: `更新配置 — ${cfg.name}`,
                body: [diffBox, gMod, gReason],
                actions: [
                    { label: '取消', kind: 'secondary' },
                    {
                        label: '确认更新',
                        kind: 'primary',
                        onClick: async () => {
                            const modifier = modInput.value.trim();
                            const reason = reasonInput.value.trim();
                            if (modifier) UI.storage.setString('lastModifierName', modifier);

                            const now = new Date().toISOString();
                            if (!Array.isArray(cfg.modificationHistory)) cfg.modificationHistory = [];
                            cfg.modificationHistory.unshift({
                                id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                                timestamp: now,
                                modifier: modifier || 'User',
                                reason,
                                addedArgs: diff.added,
                                removedArgs: diff.removed,
                                beforeCount: this.activeConfig.originalArgs.length,
                                afterCount: curArgs.length,
                                matchedCases: this.evalResult ? this.evalResult.matchedCount : 0
                            });
                            cfg.modificationHistory = cfg.modificationHistory.slice(0, 50);

                            cfg.schemaVersion = 2;
                            cfg.rules = deepClone(this.rules);
                            cfg.args = curArgs;
                            cfg.hitSummary = {
                                cases: this.evalResult ? this.evalResult.matchedCount : 0,
                                files: this.evalResult ? this.evalResult.matchedFilesCount : 0,
                                suites: this.evalResult ? this.evalResult.matchedSuitesCount : 0
                            };
                            cfg.updatedAt = now;
                            cfg.lastModifier = modifier || 'User';
                            cfg.lastModificationReason = reason;

                            this.activeConfig.originalArgs = [...curArgs];
                            this.activeConfig.originalRules = deepClone(this.rules);
                            this.hasUnsavedChanges = false;
                            this._saveSessionDraft();

                            const res = await this.api.saveConfigs(this.savedConfigs);
                            this._updateApiStatus(res.source === 'server');
                            this._renderConfigList();
                            this._renderOutputPanel();
                            UI.toast(`配置 "${cfg.name}" 已更新${res.source === 'local' ? '（仅本地缓存）' : ''}`, 'success');
                            return true;
                        }
                    }
                ]
            });
        }

        _openRenameDialog(cfg) {
            const g = el('div', 'field-group');
            g.appendChild(el('label', 'field-label', '新配置名称'));
            const input = el('input', 'field-input mono');
            input.value = cfg.name;
            g.appendChild(input);

            const doRename = async () => {
                const trimmed = input.value.trim();
                if (!trimmed) {
                    UI.toast('配置名称不能为空', 'warning');
                    input.focus();
                    return false;
                }
                if (trimmed === cfg.name) return true;
                if (this.savedConfigs.some(c => c.name === trimmed && c.id !== cfg.id)) {
                    UI.toast('该配置名称已存在', 'warning');
                    input.focus();
                    return false;
                }
                cfg.name = trimmed;
                cfg.updatedAt = new Date().toISOString();
                if (this.activeConfig && this.activeConfig.id === cfg.id) {
                    this.activeConfig.name = trimmed;
                }
                const res = await this.api.saveConfigs(this.savedConfigs);
                this._updateApiStatus(res.source === 'server');
                this._renderConfigList();
                UI.toast(`配置名称已更新${res.source === 'local' ? '（仅本地缓存）' : ''}`, 'success');
                return true;
            };

            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    doRename().then(ok => { if (ok) UI.dialog.close(); });
                }
            });

            UI.dialog.open({
                title: `重命名配置 — ${cfg.name}`,
                body: g,
                actions: [
                    { label: '取消', kind: 'secondary' },
                    { label: '确认', kind: 'primary', onClick: doRename }
                ]
            });
            input.select();
        }

        _openDeleteDialog(cfg, reopenManageAfter) {
            const msg = el('p', '', `确定要删除配置 "${cfg.name}" 吗？此操作无法撤销。`);
            UI.dialog.open({
                title: '删除配置',
                body: msg,
                actions: [
                    {
                        label: '取消',
                        kind: 'secondary',
                        onClick: () => {
                            if (reopenManageAfter) {
                                setTimeout(() => this._openManageDialog(), 0);
                            }
                        }
                    },
                    {
                        label: '确认删除',
                        kind: 'primary',
                        onClick: async () => {
                            this.savedConfigs = this.savedConfigs.filter(c => c.id !== cfg.id);
                            this.pinnedConfigs = this.pinnedConfigs.filter(id => id !== cfg.id);
                            if (this.activeConfig && this.activeConfig.id === cfg.id) {
                                this.activeConfig = null;
                                this.hasUnsavedChanges = false;
                                this._saveSessionDraft();
                            }
                            const [res] = await Promise.all([
                                this.api.saveConfigs(this.savedConfigs),
                                this.api.savePinnedConfigs(this.pinnedConfigs)
                            ]);
                            this._updateApiStatus(res.source === 'server');
                            this._renderConfigList();
                            this._renderOutputPanel();
                            UI.toast(`配置 "${cfg.name}" 已删除`, 'info');
                            if (reopenManageAfter) {
                                setTimeout(() => this._openManageDialog(), 0);
                            }
                            return true;
                        }
                    }
                ]
            });
        }

        _openHistoryDialog(cfg) {
            const wrap = el('div', '');
            wrap.style.display = 'flex';
            wrap.style.flexDirection = 'column';
            wrap.style.gap = '8px';

            const history = cfg.modificationHistory || [];
            if (!history.length) {
                wrap.appendChild(el('div', 'empty-state', '暂无修改历史'));
            } else {
                history.forEach(rec => {
                    const card = el('div', 'timeline-item');
                    const head = el('div', 'timeline-head');
                    head.appendChild(el('span', '', rec.modifier || 'User'));
                    const tSpan = el('span', 'timeline-time', UI.formatTimeAgo(rec.timestamp));
                    if (rec.timestamp) tSpan.title = new Date(rec.timestamp).toLocaleString();
                    head.appendChild(tSpan);
                    card.appendChild(head);

                    if (rec.reason) {
                        card.appendChild(el('div', 'timeline-reason', rec.reason));
                    }

                    const diffBox = el('div', 'diff-box');
                    const added = rec.addedArgs || (rec.changes && rec.changes.addedItems
                        ? rec.changes.addedItems.map(i => `--include ${i.testType ? `${i.testType}AND` : ''}${i.featureName}`)
                        : []);
                    const removed = rec.removedArgs || (rec.changes && rec.changes.removedItems
                        ? rec.changes.removedItems.map(i => `--include ${i.testType ? `${i.testType}AND` : ''}${i.featureName}`)
                        : []);

                    added.forEach(a => diffBox.appendChild(el('div', 'diff-add', `+ ${a}`)));
                    removed.forEach(r => diffBox.appendChild(el('div', 'diff-rem', `- ${r}`)));
                    if (!added.length && !removed.length) {
                        diffBox.appendChild(el('div', 'field-note', `参数数量：${rec.beforeCount ?? '?'} → ${rec.afterCount ?? '?'}`));
                    }
                    card.appendChild(diffBox);
                    wrap.appendChild(card);
                });
            }

            UI.dialog.open({
                title: `修改记录 — ${cfg.name}`,
                body: wrap,
                actions: [{ label: '关闭', kind: 'primary' }]
            });
        }

        /* ==================== Manage / Import / Export Dialog (8.8.6) ==================== */
        _openManageDialog() {
            const topRow = el('div', 'rail-btn-row');
            const searchIn = el('input', 'field-input');
            searchIn.style.flex = '1';
            searchIn.placeholder = '搜索配置名称、描述或参数…';
            searchIn.value = this.manageSearchTerm;

            const btnExpAll = el('button', 'btn-secondary', '导出全部');
            btnExpAll.type = 'button';
            btnExpAll.addEventListener('click', () => this._exportAllConfigs());

            const btnImpMerge = el('button', 'btn-secondary', '导入合并');
            btnImpMerge.type = 'button';
            btnImpMerge.addEventListener('click', () => this.els.importAllInput.click());

            const btnImpNew = el('button', 'btn-secondary', '导入为新配置');
            btnImpNew.type = 'button';
            btnImpNew.addEventListener('click', () => this.els.importSingleInput.click());

            topRow.appendChild(searchIn);
            topRow.appendChild(btnExpAll);
            topRow.appendChild(btnImpMerge);
            topRow.appendChild(btnImpNew);

            const listWrap = el('div', '');
            listWrap.style.display = 'flex';
            listWrap.style.flexDirection = 'column';
            listWrap.style.gap = '6px';

            const renderRows = () => {
                listWrap.textContent = '';
                const items = this._getFilteredConfigs(this.manageSearchTerm);
                if (!items.length) {
                    listWrap.appendChild(el('div', 'empty-state', this.savedConfigs.length ? '没有匹配的配置' : '还没有保存的配置'));
                    return;
                }
                items.forEach(cfg => {
                    const row = el('div', 'manage-row');
                    const info = el('div', 'manage-info');
                    const nm = el('div', 'manage-name');
                    nm.appendChild(el('span', '', cfg.name));
                    if (cfg.schemaVersion === 1) nm.appendChild(el('span', 'tiny-badge', 'v1'));
                    info.appendChild(nm);
                    if (cfg.description) info.appendChild(el('div', 'manage-meta', cfg.description));
                    const dt = new Date(cfg.updatedAt || cfg.createdAt || Date.now()).toLocaleString();
                    info.appendChild(el('div', 'manage-meta', `${(cfg.args || []).length} args · 更新于 ${dt}`));

                    const acts = el('div', 'cfg-dirty-actions');
                    const bLoad = el('button', 'btn-micro primary', '加载');
                    bLoad.type = 'button';
                    bLoad.addEventListener('click', () => {
                        UI.dialog.close();
                        this._loadConfig(cfg.id);
                    });

                    const bExp = el('button', 'btn-micro', '导出');
                    bExp.type = 'button';
                    bExp.addEventListener('click', () => this._exportSingleConfig(cfg.id));

                    const bRep = el('button', 'btn-micro', '覆盖导入');
                    bRep.type = 'button';
                    bRep.addEventListener('click', () => {
                        UI.dialog.open({
                            title: '覆盖导入确认',
                            body: el('p', '', `确定用导入文件覆盖配置 "${cfg.name}" 吗？`),
                            actions: [
                                {
                                    label: '取消',
                                    kind: 'secondary',
                                    onClick: () => setTimeout(() => this._openManageDialog(), 0)
                                },
                                {
                                    label: '选择文件覆盖',
                                    kind: 'primary',
                                    onClick: () => {
                                        this.pendingReplaceConfigId = cfg.id;
                                        this.els.importReplaceInput.click();
                                    }
                                }
                            ]
                        });
                    });

                    const bDel = el('button', 'btn-micro', '删除');
                    bDel.type = 'button';
                    bDel.addEventListener('click', () => this._openDeleteDialog(cfg, true));

                    acts.appendChild(bLoad);
                    acts.appendChild(bExp);
                    acts.appendChild(bRep);
                    acts.appendChild(bDel);

                    row.appendChild(info);
                    row.appendChild(acts);
                    listWrap.appendChild(row);
                });
            };

            searchIn.addEventListener('input', () => {
                this.manageSearchTerm = searchIn.value;
                renderRows();
            });

            renderRows();

            UI.dialog.open({
                title: '配置管理与导入导出',
                width: 600,
                body: [topRow, listWrap],
                actions: [{ label: '完成', kind: 'primary' }]
            });
        }

        _downloadJson(filename, payload) {
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }

        _exportAllConfigs() {
            if (!this.savedConfigs.length) {
                UI.toast('还没有保存的配置可导出', 'warning');
                return;
            }
            this._downloadJson(`rf-tag-configs-${new Date().toISOString().slice(0, 10)}.json`, {
                version: '2.0',
                exportDate: new Date().toISOString(),
                configs: this.savedConfigs
            });
            UI.toast('已导出全部配置', 'success');
        }

        _exportSingleConfig(configId) {
            const cfg = this.savedConfigs.find(c => c.id === configId);
            if (!cfg) return;
            const safe = cfg.name.replace(/[^a-zA-Z0-9_-]/g, '_');
            this._downloadJson(`config-${safe}-${new Date().toISOString().slice(0, 10)}.json`, {
                version: '2.0',
                type: 'single_config',
                exportDate: new Date().toISOString(),
                config: cfg
            });
            UI.toast(`已导出 "${cfg.name}"`, 'success');
        }

        async _handleImportFile(file, mode) {
            if (!file) return;
            try {
                const parsed = JSON.parse(await file.text());
                if (mode === 'all') {
                    const arr = Array.isArray(parsed.configs) ? parsed.configs : (parsed.config ? [parsed.config] : null);
                    if (!arr) throw new Error('无效的配置文件格式');
                    let added = 0;
                    arr.forEach(raw => {
                        const cfg = RF.normalizeConfig(raw);
                        if (!cfg || !cfg.name) return;
                        if (!this.savedConfigs.some(c => c.name === cfg.name)) {
                            cfg.id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
                            cfg.updatedAt = new Date().toISOString();
                            this.savedConfigs.push(cfg);
                            added += 1;
                        }
                    });
                    if (added > 0) {
                        const res = await this.api.saveConfigs(this.savedConfigs);
                        this._updateApiStatus(res.source === 'server');
                        this._renderConfigList();
                    }
                    UI.toast(added > 0 ? `成功导入 ${added} 个新配置` : '没有新增配置（同名已跳过）', 'info');
                    if (UI.dialog.isOpen()) this._openManageDialog();
                } else {
                    const rawSingle = parsed.config || (Array.isArray(parsed.configs) && parsed.configs.length === 1 ? parsed.configs[0] : null);
                    if (!rawSingle) throw new Error('请选择单个配置文件');
                    const cfg = RF.normalizeConfig(rawSingle);

                    if (mode === 'replace' && this.pendingReplaceConfigId) {
                        const idx = this.savedConfigs.findIndex(c => c.id === this.pendingReplaceConfigId);
                        if (idx === -1) throw new Error('目标配置不存在');
                        cfg.id = this.savedConfigs[idx].id;
                        cfg.createdAt = this.savedConfigs[idx].createdAt;
                        cfg.updatedAt = new Date().toISOString();
                        this.savedConfigs[idx] = cfg;
                        if (this.activeConfig && this.activeConfig.id === this.pendingReplaceConfigId) {
                            this.activeConfig = null;
                            this.hasUnsavedChanges = false;
                            this._saveSessionDraft();
                        }
                        this.pendingReplaceConfigId = null;
                    } else {
                        const baseName = cfg.name || 'imported-config';
                        let name = baseName;
                        let n = 1;
                        while (this.savedConfigs.some(c => c.name === name)) {
                            name = `${baseName} (${n++})`;
                        }
                        cfg.name = name;
                        cfg.id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
                        cfg.createdAt = new Date().toISOString();
                        cfg.updatedAt = cfg.createdAt;
                        this.savedConfigs.unshift(cfg);
                    }
                    const res = await this.api.saveConfigs(this.savedConfigs);
                    this._updateApiStatus(res.source === 'server');
                    this._renderConfigList();
                    this._renderOutputPanel();
                    UI.toast(`配置 "${cfg.name}" 导入成功`, 'success');
                    this._openManageDialog();
                }
            } catch (err) {
                UI.toast(`导入失败：${err.message}`, 'error');
            }
        }

        /* ==================== Handoff to TXT Generator (Section 8.9) ==================== */
        _sendToTxtGenerator() {
            const args = RF.rulesToArgs(this.rules);
            this._saveSessionDraft();

            if (this.activeConfig && !this.hasUnsavedChanges) {
                UI.storage.setJSON(HANDOFF_SESSION_KEY, {
                    version: 1,
                    createdAt: new Date().toISOString(),
                    sourceConfigId: this.activeConfig.id,
                    sourceConfigName: this.activeConfig.name,
                    isDirty: false,
                    args
                }, 'session');
            } else if (args.length > 0) {
                UI.storage.setJSON(HANDOFF_SESSION_KEY, {
                    version: 1,
                    createdAt: new Date().toISOString(),
                    sourceConfigId: this.activeConfig ? this.activeConfig.id : null,
                    sourceConfigName: this.activeConfig ? this.activeConfig.name : null,
                    isDirty: true,
                    args
                }, 'session');
            }

            UI.nav.go('txt-generator.html');
        }

        /* ==================== Event Binding & Keyboard Navigation (8.10) ==================== */
        _bindEvents() {
            this.els.btnToggleLeft.addEventListener('click', () => {
                this.els.app.classList.toggle('left-collapsed');
            });

            this.els.btnNewBlank.addEventListener('click', () => this._resetBlank());
            this.els.btnOpenManage.addEventListener('click', () => {
                this.manageSearchTerm = '';
                this._openManageDialog();
            });

            this.els.cfgSearch.addEventListener('input', () => {
                this.cfgSearchTerm = this.els.cfgSearch.value;
                this.els.btnClearCfgSearch.hidden = !this.cfgSearchTerm;
                this._renderConfigList();
            });
            this.els.btnClearCfgSearch.addEventListener('click', () => {
                this.els.cfgSearch.value = '';
                this.cfgSearchTerm = '';
                this.els.btnClearCfgSearch.hidden = true;
                this._renderConfigList();
            });

            // Top bar controls
            this.els.teamTabs.addEventListener('click', (e) => {
                const btn = e.target.closest('.team-btn');
                if (!btn) return;
                this.teamFilter = btn.dataset.team;
                this.els.teamTabs.querySelectorAll('.team-btn').forEach(b => b.classList.toggle('active', b === btn));
                this._renderTree();
            });

            this.els.ownerSelect.addEventListener('change', () => {
                this.ownerFilter = this.els.ownerSelect.value;
                this._renderTree();
            });

            const kbdHintEl = this.els.treeSearch.parentElement.querySelector('.kbd-hint');
            const syncTreeSearchClear = () => {
                const has = Boolean(this.searchTerm);
                if (kbdHintEl) kbdHintEl.hidden = has;
                this.els.btnClearTreeSearch.hidden = !has;
            };

            this.els.treeSearch.addEventListener('input', () => {
                this.searchTerm = this.els.treeSearch.value;
                syncTreeSearchClear();
                this._renderTree();
            });
            this.els.treeSearch.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    this.els.treeSearch.value = '';
                    this.searchTerm = '';
                    syncTreeSearchClear();
                    this._renderTree();
                    this.els.treeSearch.blur();
                }
            });
            this.els.btnClearTreeSearch.addEventListener('click', () => {
                this.els.treeSearch.value = '';
                this.searchTerm = '';
                syncTreeSearchClear();
                this._renderTree();
            });

            this.els.btnOpenPalette.addEventListener('click', () => this.palette.open());

            this.els.btnToggleMuted.addEventListener('click', () => {
                this.showMutedTags = !this.showMutedTags;
                this.els.btnToggleMuted.classList.toggle('active', this.showMutedTags);
                this._renderTree();
            });

            this.els.btnExpandTop.addEventListener('click', () => {
                if (!this.model) return;
                const allTopOpen = this.model.rootNodes.every(n => this.expandedIds.has(n.id));
                if (allTopOpen) {
                    this.expandedIds.clear();
                    this.els.btnExpandTop.textContent = '展开一级';
                } else {
                    this.model.rootNodes.forEach(n => this.expandedIds.add(n.id));
                    this.els.btnExpandTop.textContent = '收起全部';
                }
                this._renderTree();
            });

            this.els.btnToggleRight.addEventListener('click', () => {
                this.els.app.classList.toggle('right-collapsed');
            });
            this.els.btnCloseRight.addEventListener('click', () => {
                this.els.app.classList.add('right-collapsed');
            });

            this.els.liveHitPill.addEventListener('click', () => {
                this.els.app.classList.remove('right-collapsed');
                this.els.matchedFilter.focus();
            });

            if (this.els.liveDurationHint) {
                this.els.liveDurationHint.addEventListener('click', () => {
                    this.els.app.classList.remove('right-collapsed');
                    if (this.els.durationCard && !this.els.durationCard.hidden) {
                        this.els.durationCard.scrollIntoView({ block: 'nearest' });
                    }
                });
            }

            if (this.els.durationJobSelect) {
                this.els.durationJobSelect.addEventListener('change', () => {
                    this._switchDurationJob(this.els.durationJobSelect.value);
                });
            }

            if (this.els.durationIncludeUpgrade) {
                this.els.durationIncludeUpgrade.addEventListener('change', () => {
                    this.durationIncludeUpgrade = Boolean(this.els.durationIncludeUpgrade.checked);
                    UI.storage.setString(DURATION_UPGRADE_KEY, this.durationIncludeUpgrade ? 'true' : 'false');
                    this._renderDurationUI();
                });
            }

            if (this.els.durationCrossEnv) {
                this.els.durationCrossEnv.addEventListener('change', () => {
                    this.durationCrossEnv = Boolean(this.els.durationCrossEnv.checked);
                    this._renderDurationUI();
                });
            }

            if (this.els.btnDurationDetail) {
                this.els.btnDurationDetail.addEventListener('click', () => {
                    this.durationDetailOpen = !this.durationDetailOpen;
                    this._renderDurationUI();
                });
            }

            window.addEventListener('storage', (e) => {
                if (e.key === DURATION_UPGRADE_KEY) {
                    this.durationIncludeUpgrade = UI.storage.getString(DURATION_UPGRADE_KEY, 'true') !== 'false';
                    this._renderDurationUI();
                } else if (e.key === DURATION_JOB_KEY) {
                    const nextJob = UI.storage.getString(DURATION_JOB_KEY, '');
                    if (nextJob && this.durationModel && this.durationModel.jobsByName.has(nextJob)) {
                        this.selectedDurationJob = nextJob;
                        this._renderDurationUI();
                    }
                } else if (e.key === RECENT_COLLAPSED_KEY) {
                    this.recentCollapsedPref = UI.storage.getString(RECENT_COLLAPSED_KEY, '');
                    this._renderConfigList();
                }
            });

            // Tree delegated clicks
            this.els.treeScroll.addEventListener('click', (e) => {
                const target = e.target.closest('[data-action]');
                if (!target || !this.model) return;
                const action = target.dataset.action;
                const nodeId = target.dataset.nodeId;
                if (nodeId) this.focusedNodeId = nodeId;

                if (action === 'toggle-expand') {
                    if (this.expandedIds.has(nodeId)) this.expandedIds.delete(nodeId);
                    else this.expandedIds.add(nodeId);
                    this._renderTree();
                } else if (action === 'row-focus') {
                    this._renderTree();
                } else if (action === 'click-tag') {
                    e.stopPropagation();
                    this._handleTagClick(target.dataset.tag, nodeId, target, e.shiftKey);
                } else if (action === 'toggle-owner') {
                    e.stopPropagation();
                    const ok = target.dataset.ownerKey;
                    this.ownerFilter = this.ownerFilter === ok ? '' : ok;
                    this.els.ownerSelect.value = this.ownerFilter;
                    this._renderTree();
                } else if (action === 'quick-level') {
                    e.stopPropagation();
                    this._handleQuickLevel(nodeId, target.dataset.level, target);
                } else if (action === 'toggle-suite') {
                    e.stopPropagation();
                    const node = this.model.nodesById.get(nodeId);
                    if (node) this._toggleRule('suites', this._shortSuiteExpr(node));
                } else if (action === 'toggle-test') {
                    e.stopPropagation();
                    const node = this.model.nodesById.get(nodeId);
                    if (node) this._toggleRule('tests', this._shortTestExpr(node));
                }
            });

            // Right output controls
            this.els.fmtSwitch.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-fmt]');
                if (!btn) return;
                this.outputFormat = btn.dataset.fmt;
                this.els.fmtSwitch.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b === btn));
                this._renderOutputPanel();
            });

            this.els.btnCopyOutput.addEventListener('click', () => this._copyCurrentOutput());
            this.els.btnSaveConfig.addEventListener('click', () => {
                if (this.activeConfig && this.hasUnsavedChanges) this._openUpdateDialog();
                else this._openSaveNewDialog();
            });
            this.els.btnSendToTxt.addEventListener('click', () => this._sendToTxtGenerator());

            if (this.els.btnEditPresets) {
                this.els.btnEditPresets.addEventListener('click', () => this._openEditPresetsDialog());
            }

            if (this.els.btnSnippetMore) {
                this.els.btnSnippetMore.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const rest = this.snippets.slice(3);
                    if (!rest.length) return;
                    UI.popover.open(this.els.btnSnippetMore, {
                        title: '更多常用参数组',
                        options: rest.map(snp => ({
                            code: snp.name,
                            meta: `${(snp.args || []).length} 条`,
                            onSelect: () => this._applySnippet(snp)
                        }))
                    });
                });
            }

            this.els.matchedFilter.addEventListener('input', () => {
                this.matchedFilter = this.els.matchedFilter.value;
                this._renderMatchedInspector();
            });

            // Import file inputs
            this.els.importAllInput.addEventListener('change', (e) => {
                this._handleImportFile(e.target.files[0], 'all');
                e.target.value = '';
            });
            this.els.importSingleInput.addEventListener('change', (e) => {
                this._handleImportFile(e.target.files[0], 'single');
                e.target.value = '';
            });
            this.els.importReplaceInput.addEventListener('change', (e) => {
                this._handleImportFile(e.target.files[0], 'replace');
                e.target.value = '';
            });

            // Global Keyboard Shortcuts (Section 8.10)
            document.addEventListener('keydown', (e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    this._copyCurrentOutput();
                    return;
                }

                if (UI.dialog.isOpen() || this.palette.isOpen()) return;

                if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'x' || e.key === 'X' || e.code === 'KeyX')) {
                    e.preventDefault();
                    this.composer.toggleRuleMode();
                    return;
                }

                const tagName = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
                if (tagName === 'input' || tagName === 'textarea' || tagName === 'select') return;

                if (e.key === '/') {
                    e.preventDefault();
                    this.els.treeSearch.focus();
                    this.els.treeSearch.select();
                    return;
                }

                if (!this.model) return;
                const rows = Array.from(this.els.treeScroll.querySelectorAll('.tree-row'));
                if (!rows.length) return;
                const curIdx = rows.findIndex(r => r.dataset.nodeId === this.focusedNodeId);

                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    const next = rows[Math.min(rows.length - 1, curIdx + 1)];
                    if (next) this._focusTreeRow(next);
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    const prev = rows[Math.max(0, curIdx <= 0 ? 0 : curIdx - 1)];
                    if (prev) this._focusTreeRow(prev);
                } else if (e.key === 'ArrowRight' && curIdx >= 0) {
                    e.preventDefault();
                    const nid = rows[curIdx].dataset.nodeId;
                    const node = this.model.nodesById.get(nid);
                    if (node && node.children && node.children.length && !this.expandedIds.has(nid)) {
                        this.expandedIds.add(nid);
                        this._renderTree();
                    }
                } else if (e.key === 'ArrowLeft' && curIdx >= 0) {
                    e.preventDefault();
                    const nid = rows[curIdx].dataset.nodeId;
                    const node = this.model.nodesById.get(nid);
                    if (this.expandedIds.has(nid)) {
                        this.expandedIds.delete(nid);
                        this._renderTree();
                    } else if (node && node.parentId) {
                        this.focusedNodeId = node.parentId;
                        this._renderTree();
                    }
                } else if (e.key === 'c' || e.key === 'C' || e.key === 'r' || e.key === 'R') {
                    const targetRow = curIdx >= 0 ? rows[curIdx] : document.querySelector('.tree-row:hover');
                    if (!targetRow) return;
                    const nid = targetRow.dataset.nodeId;
                    const node = this.model.nodesById.get(nid);
                    if (!node || node.type === 'case') return;
                    const lvl = (e.key === 'c' || e.key === 'C') ? 'ci_night' : 'regression';
                    if ((lvl === 'ci_night' && node.ciCount === 0) || (lvl === 'regression' && node.regCount === 0)) return;
                    e.preventDefault();
                    this._handleQuickLevel(nid, lvl, targetRow);
                }
            });
        }

        _focusTreeRow(rowEl) {
            this.focusedNodeId = rowEl.dataset.nodeId;
            this.els.treeScroll.querySelectorAll('.tree-row.is-kb-focus').forEach(r => r.classList.remove('is-kb-focus'));
            rowEl.classList.add('is-kb-focus');
            rowEl.scrollIntoView({ block: 'nearest' });
        }

        _copyCurrentOutput() {
            const args = RF.rulesToArgs(this.rules);
            if (!args.length) return;
            const text = this.outputFormat === 'txt' ? RF.argsToTxtBlock(args) : RF.argsToRobotCli(args);
            UI.copyText(text, '参数已复制到剪贴板');
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        window.tagSelectorApp = new TagSelectorWorkbench();
    });
})();
