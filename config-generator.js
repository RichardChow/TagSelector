/**
 * TXT Deployment Configuration Generator v2.1 (txt-generator.html).
 * Implements docs/DESIGN_SYSTEM.md Sections 9 & 18 specifications with 1:1 original feature parity.
 */
(function () {
    'use strict';

    const RF = window.RFEngine;
    const UI = window.UI;
    const el = UI.el;
    const CONFIG = window.APP_CONFIG || {};
    const TAX = CONFIG.tagTaxonomy || RF.DEFAULT_TAXONOMY;

    const HANDOFF_SESSION_KEY = 'ts.handoff.toTxt';
    const DURATION_UPGRADE_KEY = 'ts.duration.includeUpgrade';
    const RECENT_COLLAPSED_KEY = 'ts.recentCollapsed';

    function deepClone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    function formatFileSize(bytes) {
        if (bytes < 1024) return `${bytes} B`;
        return `${(bytes / 1024).toFixed(1)} KB`;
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

    class TxtConfigGenerator {
        constructor() {
            this.api = new window.TagSelectorAPI(CONFIG);
            this.model = null;

            this.savedConfigs = [];
            this.filteredConfigs = [];
            this.selectedConfigIds = new Set();
            this.pinnedConfigs = [];

            // Explicit unsaved rules handoff item from Tag Selector (Section 9.3, 9.10 & 18.8)
            this.draftArgs = [];
            this.draftSelected = false;
            this.handoffHandled = false;
            this.pendingServerHandoff = null;

            this.extraArgs = [];
            this.selectedFiles = [];

            // Shared backend snippets (Section 18.7)
            this.snippets = [];
            this.snippetsSource = 'cache';
            this.snippetsErrorStatus = null;

            // Shared team default settings (envGroups section, Section 19.2 & 19.6)
            this.envGroupsSec = null;
            this.settingsHistory = [];
            this.settingsSource = 'cache';
            this.settingsErrorStatus = null;
            this.configsOnline = false;

            this.searchTerm = '';
            this.sortBy = 'updatedAt';
            this.sortOrder = 'desc';
            this.recentCollapsedPref = UI.storage.getString(RECENT_COLLAPSED_KEY, '');

            this.yamlContent = '';

            // Runtime duration baseline estimation per environment file (Section 20.5)
            this.durationModel = null;
            this.durationIncludeUpgrade = UI.storage.getString(DURATION_UPGRADE_KEY, 'true') !== 'false';
            this.durationCrossEnv = false;
            this.durationHelpOpen = false;
            this.collapsedDurationFiles = new Set();

            this.els = this._cacheDom();
            this._initShell();
            this._bindEvents();
            this.init();
        }

        _cacheDom() {
            const ids = [
                'app', 'leftRail', 'btnToggleLeft', 'txtSelectedBadge', 'btnRefreshConfigs',
                'cfgSearch', 'btnClearCfgSearch', 'cfgSort', 'cfgList', 'cfgPagination',
                'snapshotStamp', 'apiStatus', 'totalConfigs',
                'txtMergeStatus', 'btnOpenPalette', 'btnTheme', 'btnToggleRight', 'rightBadge',
                'shortcutStrip', 'btnDismissStrip',
                'ftpPath', 'patchPath', 'ftpRing', 'fileType',
                'argsCountBadge', 'mergeWarning', 'mergedArgs', 'btnArgsAddHint',
                'envUpdatedNote', 'btnEditEnvFiles',
                'environmentSelector', 'customFileName', 'btnAddCustomFile',
                'selectedFilesCount', 'btnClearAllFiles', 'selectedFiles',
                'composerDock', 'composerHint', 'composerBox', 'autocompleteMenu',
                'composerTokens', 'composerModePrefix', 'composerInput',
                'composerModeSwitch', 'composerPresets', 'snippetBar', 'btnSnippetMore', 'btnSaveSnippet',
                'btnClearComposer', 'liveHitPill', 'btnComposerSubmit',
                'rightPanel', 'btnCloseRight', 'previewStatus', 'yamlPreview',
                'yamlStatsLine', 'txtDurationBox', 'txtDurationIncludeUpgrade',
                'txtDurationCrossEnvWrap', 'txtDurationCrossEnv',
                'btnTxtDurationHelp', 'txtDurationHelpNote',
                'txtDurationList', 'txtDurationFoot',
                'btnCopyYaml', 'btnGenerate', 'generateHint'
            ];
            const out = {};
            ids.forEach(id => { out[id] = document.getElementById(id); });
            out.txtDurationUpgradeWrap = out.txtDurationIncludeUpgrade ? out.txtDurationIncludeUpgrade.closest('label') : null;
            return out;
        }

        _initShell() {
            UI.nav.bindShellLinks(this.els.leftRail);
            UI.theme.init(this.els.btnTheme);
            UI.shortcutStrip.init(this.els.shortcutStrip, this.els.btnDismissStrip);

            // Section 6.6: Right panel always starts expanded on TXT page; left collapses < 1080px
            if (window.innerWidth < 1080) {
                this.els.app.classList.add('left-collapsed');
            }

            if (this.els.txtDurationIncludeUpgrade) {
                this.els.txtDurationIncludeUpgrade.checked = this.durationIncludeUpgrade;
            }

            this.composer = new UI.Composer({
                inputEl: this.els.composerInput,
                tokensEl: this.els.composerTokens,
                menuEl: this.els.autocompleteMenu,
                submitBtn: this.els.btnComposerSubmit,
                clearBtn: this.els.btnClearComposer,
                modeSwitchEl: this.els.composerModeSwitch,
                modePrefixEl: this.els.composerModePrefix,
                placeholders: {
                    include: 'Extra RF Argument：临时参数，只作用于本次生成（如 --exclude VDP_NA 或 --variable ENV:at；支持 Tag 补全和多行粘贴，回车添加）',
                    exclude: '输入要排除的 Tag，回车加入 --exclude（Alt+X 切回包含）'
                },
                getModel: () => this.model,
                showMuted: () => false,
                mode: 'txt',
                onCommit: (text) => this._commitExtraArg(text),
                onCommitBatch: (lines) => this._commitExtraBatch(lines),
                onBackspaceEmpty: () => {
                    if (this.extraArgs.length > 0) {
                        this.extraArgs.pop();
                        this._renderExtraComposer();
                        this._renderArgsAndPreview();
                    }
                },
                onClear: () => {
                    this.extraArgs = [];
                    this._renderExtraComposer();
                    this._renderArgsAndPreview();
                }
            });

            this.palette = new UI.CommandPalette({
                getModel: () => this.model,
                showMuted: () => false,
                getRuleMode: () => this.composer.getRuleMode(),
                onPick: (tagDisplay, mode) => {
                    let arg = `--include ${tagDisplay}`;
                    if (mode === 'exclude') arg = `--exclude ${tagDisplay}`;
                    else if (mode === 'ci') arg = `--include ci_nightAND${tagDisplay}`;
                    else if (mode === 'reg') arg = `--include regressionAND${tagDisplay}`;
                    this._addNormalizedExtraArg(arg);
                }
            });
        }

        async init() {
            // Section 9.12: Load snapshot for Tag autocomplete/palette; failure never blocks TXT generation
            this._loadSnapshotOptional();

            // Section 18.8 Step 1 & 19.2.4: Hydrate local cache first
            const cachedCfgs = UI.storage.getJSON('testConfigs', []);
            const cachedPins = UI.storage.getJSON('pinnedConfigs', []);
            const cachedSnps = UI.storage.getJSON('ts.snippets.cache', null);
            const cachedSets = UI.storage.getJSON('ts.settings.cache', null);
            if (Array.isArray(cachedCfgs)) {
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
                this.envGroupsSec = cachedSets.sections.envGroups || null;
                this.settingsHistory = Array.isArray(cachedSets.history) ? cachedSets.history : [];
                this.settingsSource = 'cache';
            }

            // Section 18.8 Step 2: Process handoff if dirty or already in local cache; defer if clean & missing locally
            this._processInitialHandoff();
            this._renderEnvironmentGroups();
            this._renderConfigList();
            this._renderExtraComposer();
            this._renderSnippetBar();
            this._updateFileSummary();
            this._renderArgsAndPreview();

            // Section 18.7.6, 18.8 Step 3 & 19.2.4: Load server configs, snippets & settings in parallel
            await Promise.all([
                this.loadConfigs(),
                this.loadSnippets(),
                this.loadSettings()
            ]);
            this._updateApiStatus(this.configsOnline);
            this._resolveDeferredHandoff();
            this._renderEnvironmentGroups();
            this._renderConfigList();
            this._renderSnippetBar();
            this._renderArgsAndPreview();
        }

        async _loadSnapshotOptional() {
            try {
                const [suiteRes, durRes] = await Promise.all([
                    this.api.loadSuiteTags(),
                    this.api.loadDurationBaseline()
                ]);
                this.model = RF.buildModel(suiteRes.data, TAX);
                this.durationModel = RF.compileDurationModel(durRes && durRes.data, this.model);
                const s = this.model.stats;
                this.els.snapshotStamp.textContent = `${s.suites} Suites · ${s.cases.toLocaleString()} 用例`;
                this.els.snapshotStamp.title = `${s.suites} Suites · ${s.files} 文件 · ${s.cases} 用例 · ${s.uniqueTags} Tag`;
            } catch (_) {
                this.model = null;
                this.durationModel = null;
                this.els.snapshotStamp.textContent = '快照未加载';
            }
            this._renderTxtDurationBox();
        }

        async loadConfigs() {
            const [cfgRes, pinRes] = await Promise.all([
                this.api.loadConfigs(),
                this.api.loadPinnedConfigs()
            ]);

            this.savedConfigs = (cfgRes.configs || []).map(c => RF.normalizeConfig(c)).filter(Boolean);
            this.pinnedConfigs = Array.isArray(pinRes.pinnedConfigs) ? pinRes.pinnedConfigs : [];

            const validIds = new Set(this.savedConfigs.map(c => c.id));
            this.selectedConfigIds.forEach(id => {
                if (!validIds.has(id)) this.selectedConfigIds.delete(id);
            });
            const cleanedPins = this.pinnedConfigs.filter(id => validIds.has(id));
            if (cleanedPins.length !== this.pinnedConfigs.length) {
                this.pinnedConfigs = cleanedPins;
                this.api.savePinnedConfigs(this.pinnedConfigs);
            }

            this.configsOnline = cfgRes.source === 'server';
            this._updateApiStatus(this.configsOnline);
        }

        async loadSnippets() {
            const res = await this.api.loadSnippets();
            this.snippets = Array.isArray(res && res.snippets) ? res.snippets : [];
            this.snippetsSource = (res && res.source) || 'cache';
            this.snippetsErrorStatus = (res && res.error && res.error.status) || null;
        }

        async loadSettings() {
            const res = await this.api.loadSettings();
            this.envGroupsSec = (res && res.sections && res.sections.envGroups) ? res.sections.envGroups : null;
            this.settingsHistory = (res && Array.isArray(res.history)) ? res.history : [];
            this.settingsSource = (res && res.source) || 'cache';
            this.settingsErrorStatus = (res && res.error && res.error.status) || null;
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

        /* ==================== Handoff from Tag Selector (Section 9.10 & 18.8) ==================== */
        _applyDraftFromHandoff(handoff) {
            if (!Array.isArray(handoff.args) || handoff.args.length === 0) return;
            const cleaned = handoff.args.map(a => String(a || '').trim()).filter(Boolean);
            if (cleaned.length > 0) {
                this.draftArgs = cleaned;
                this.draftSelected = true;
                UI.toast('已带入标签选择器中的规则', 'info');
            }
        }

        _processInitialHandoff() {
            if (this.handoffHandled) return;
            const handoff = UI.storage.getJSON(HANDOFF_SESSION_KEY, null, 'session');
            if (!handoff || handoff.version !== 1 || typeof handoff !== 'object') {
                this.handoffHandled = true;
                return;
            }

            if (handoff.isDirty === false && typeof handoff.sourceConfigId === 'string' && handoff.sourceConfigId) {
                if (this.savedConfigs.some(c => c.id === handoff.sourceConfigId)) {
                    this.selectedConfigIds.add(handoff.sourceConfigId);
                    this.draftArgs = [];
                    this.draftSelected = false;
                    this.handoffHandled = true;
                } else {
                    // Defer until loadConfigs() resolves from server
                    this.pendingServerHandoff = handoff;
                }
                return;
            }

            this.handoffHandled = true;
            this._applyDraftFromHandoff(handoff);
        }

        _resolveDeferredHandoff() {
            if (this.handoffHandled || !this.pendingServerHandoff) return;
            const handoff = this.pendingServerHandoff;
            this.pendingServerHandoff = null;
            this.handoffHandled = true;

            if (handoff.sourceConfigId && this.savedConfigs.some(c => c.id === handoff.sourceConfigId)) {
                this.selectedConfigIds.add(handoff.sourceConfigId);
                this.draftArgs = [];
                this.draftSelected = false;
                return;
            }

            this._applyDraftFromHandoff(handoff);
        }

        _discardDraftHandoff() {
            this.draftArgs = [];
            this.draftSelected = false;
            this.pendingServerHandoff = null;
            this.handoffHandled = true;
            UI.storage.remove(HANDOFF_SESSION_KEY, 'session');
            this._renderConfigList();
            this._renderArgsAndPreview();
        }

        /* ==================== Left Rail: Filter / 6-Way Sort / Paginate / Pin (9.3) ==================== */
        _filterAndSortConfigs() {
            const q = this.searchTerm.trim().toLowerCase();
            this.filteredConfigs = this.savedConfigs.filter(cfg => {
                if (!q) return true;
                return (
                    (cfg.name || '').toLowerCase().includes(q) ||
                    (cfg.description || '').toLowerCase().includes(q) ||
                    (cfg.args || []).some(a => a.toLowerCase().includes(q))
                );
            });

            this.filteredConfigs.sort((a, b) => {
                const aPin = this.pinnedConfigs.includes(a.id);
                const bPin = this.pinnedConfigs.includes(b.id);
                if (aPin !== bPin) return aPin ? -1 : 1;

                let av, bv;
                if (this.sortBy === 'name') {
                    av = (a.name || '').toLowerCase();
                    bv = (b.name || '').toLowerCase();
                } else if (this.sortBy === 'argCount') {
                    av = (a.args || []).length;
                    bv = (b.args || []).length;
                } else {
                    av = new Date(a.updatedAt || a.createdAt || 0).getTime();
                    bv = new Date(b.updatedAt || b.createdAt || 0).getTime();
                }

                if (av === bv) return 0;
                return this.sortOrder === 'asc' ? (av > bv ? 1 : -1) : (av < bv ? 1 : -1);
            });
        }

        _getSelectedTotalCount() {
            return this.selectedConfigIds.size + (this.draftArgs.length > 0 && this.draftSelected ? 1 : 0);
        }

        _isRecentCollapsed(pinnedCount) {
            if (this.searchTerm.trim()) return false;
            if (pinnedCount === 0) return false;
            if (this.recentCollapsedPref === '0') return false;
            if (this.recentCollapsedPref === '1') return true;
            return true;
        }

        _toggleRecentCollapsed(pinnedCount) {
            const nextCollapsed = !this._isRecentCollapsed(pinnedCount);
            this.recentCollapsedPref = nextCollapsed ? '1' : '0';
            UI.storage.setString(RECENT_COLLAPSED_KEY, this.recentCollapsedPref);
            this._renderConfigList();
        }

        _renderConfigList() {
            this._filterAndSortConfigs();
            const totalAll = this.savedConfigs.length;
            const totalFiltered = this.filteredConfigs.length;
            const selectedTotal = this._getSelectedTotalCount();

            this.els.totalConfigs.textContent = totalFiltered === totalAll ? String(totalAll) : `${totalFiltered}/${totalAll}`;
            this.els.txtSelectedBadge.textContent = `已选 ${selectedTotal} 项`;
            this.els.txtMergeStatus.textContent = selectedTotal > 0
                ? `已合并 ${selectedTotal} 项配置`
                : '未选配置（可仅生成基础参数）';

            if (this.els.cfgPagination) {
                this.els.cfgPagination.hidden = true;
                this.els.cfgPagination.textContent = '';
            }

            const container = this.els.cfgList;
            container.textContent = '';

            // 1. Optional Handoff Draft Card at top (does not participate in search/sort)
            if (this.draftArgs.length > 0) {
                const draftCard = el('div', `cfg-item draft-handoff${this.draftSelected ? ' active' : ''}`);
                const top = el('div', 'cfg-item-top');
                const left = el('div', 'cfg-name');

                const cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.checked = this.draftSelected;
                cb.addEventListener('click', e => e.stopPropagation());
                cb.addEventListener('change', () => {
                    this.draftSelected = cb.checked;
                    this._renderConfigList();
                    this._renderArgsAndPreview();
                });

                left.appendChild(cb);
                left.appendChild(el('span', '', '当前未保存的规则'));
                left.appendChild(el('span', 'tiny-badge', '草稿'));
                top.appendChild(left);

                const discardBtn = el('button', 'btn-tool', '×');
                discardBtn.type = 'button';
                discardBtn.title = '丢弃此草稿';
                discardBtn.style.display = 'inline-flex';
                discardBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this._discardDraftHandoff();
                });
                top.appendChild(discardBtn);
                draftCard.appendChild(top);

                draftCard.appendChild(el('div', 'cfg-desc-line', '从标签选择器带入的临时规则'));
                draftCard.appendChild(el('div', 'cfg-meta', `${this.draftArgs.length} args`));

                draftCard.addEventListener('click', () => {
                    cb.checked = !cb.checked;
                    cb.dispatchEvent(new Event('change'));
                });
                container.appendChild(draftCard);
            }

            if (totalAll === 0) {
                container.appendChild(el('div', 'empty-state', '还没有保存的配置'));
                return;
            }
            if (totalFiltered === 0) {
                container.appendChild(el('div', 'empty-state', '没有匹配的配置'));
                return;
            }

            const pinned = this.filteredConfigs.filter(c => this.pinnedConfigs.includes(c.id));
            const recent = this.filteredConfigs.filter(c => !this.pinnedConfigs.includes(c.id));

            const buildCard = (cfg) => {
                const isSelected = this.selectedConfigIds.has(cfg.id);
                const isPinned = this.pinnedConfigs.includes(cfg.id);
                const card = el('div', `cfg-item${isSelected ? ' active' : ''}`);

                const top = el('div', 'cfg-item-top');
                const left = el('div', 'cfg-name');

                const cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.checked = isSelected;
                cb.addEventListener('click', e => e.stopPropagation());
                cb.addEventListener('change', () => {
                    if (cb.checked) this.selectedConfigIds.add(cfg.id);
                    else this.selectedConfigIds.delete(cfg.id);
                    this._renderConfigList();
                    this._renderArgsAndPreview();
                });

                left.appendChild(cb);
                left.appendChild(el('span', '', cfg.name));
                if (cfg.schemaVersion === 1) left.appendChild(el('span', 'tiny-badge', 'v1'));
                top.appendChild(left);

                const tools = el('div', 'cfg-hover-tools');
                const pinBtn = el('button', `btn-tool${isPinned ? ' pinned' : ''}`, isPinned ? '★' : '☆');
                pinBtn.type = 'button';
                pinBtn.title = isPinned ? '取消置顶' : '置顶';
                pinBtn.addEventListener('click', async (e) => {
                    e.stopPropagation();
                    if (this.pinnedConfigs.includes(cfg.id)) {
                        this.pinnedConfigs = this.pinnedConfigs.filter(id => id !== cfg.id);
                    } else {
                        this.pinnedConfigs.push(cfg.id);
                    }
                    await this.api.savePinnedConfigs(this.pinnedConfigs);
                    this._renderConfigList();
                });
                tools.appendChild(pinBtn);
                top.appendChild(tools);
                card.appendChild(top);

                if (cfg.description) {
                    card.appendChild(el('div', 'cfg-desc-line', cfg.description));
                }

                const leftStats = `${(cfg.args || []).length} args` +
                    (cfg.hitSummary && typeof cfg.hitSummary.cases === 'number' ? ` · ${cfg.hitSummary.cases} cases` : '');
                const meta = el('div', 'cfg-meta');
                meta.appendChild(el('span', '', leftStats));
                meta.appendChild(el('span', '', UI.shortDate(cfg.updatedAt || cfg.createdAt)));
                card.appendChild(meta);

                card.addEventListener('click', () => {
                    cb.checked = !cb.checked;
                    cb.dispatchEvent(new Event('change'));
                });
                return card;
            };

            const frag = document.createDocumentFragment();

            // Pinned section: always expanded
            if (pinned.length > 0) {
                const pinnedHeader = el('div', 'rail-section-label');
                pinnedHeader.appendChild(el('span', '', `置顶 (${pinned.length})`));
                frag.appendChild(pinnedHeader);
                pinned.forEach(cfg => frag.appendChild(buildCard(cfg)));
            }

            // Recent section: collapsible (default collapsed when pinned configs exist)
            if (recent.length > 0) {
                const collapsed = this._isRecentCollapsed(pinned.length);
                const selectedInRecent = recent.filter(c => this.selectedConfigIds.has(c.id)).length;
                const toggleBtn = el('button', 'rail-section-toggle');
                toggleBtn.type = 'button';
                toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
                toggleBtn.title = collapsed ? '点击展开最近配置' : '点击折叠最近配置';

                const tLeft = el('span', 'rail-section-toggle-left');
                tLeft.appendChild(el('span', 'rail-section-chevron', collapsed ? '▸' : '▾'));
                tLeft.appendChild(el('span', '', `最近 (${recent.length})`));
                toggleBtn.appendChild(tLeft);

                if (selectedInRecent > 0) {
                    toggleBtn.appendChild(el('span', 'rail-section-badge is-accent', `已选 ${selectedInRecent}`));
                }

                toggleBtn.addEventListener('click', () => this._toggleRecentCollapsed(pinned.length));
                frag.appendChild(toggleBtn);

                if (!collapsed) {
                    recent.forEach(cfg => frag.appendChild(buildCard(cfg)));
                }
            }

            container.appendChild(frag);
        }

        /* ==================== Temporary RF Arguments & Merged Args (Section 9.5, 9.6 & 18.6) ==================== */
        _normalizeExtraArgLine(rawText) {
            const trimmed = String(rawText || '').trim();
            if (!trimmed) return '';
            if (trimmed.startsWith('-')) {
                const parsed = RF.parseCustomArgLine(trimmed);
                if (parsed && (parsed.flag === 'include' || parsed.flag === 'exclude' || parsed.flag === 'suite' || parsed.flag === 'test')) {
                    return `--${parsed.flag} ${parsed.value}`;
                }
                return trimmed;
            }
            return `--include ${trimmed}`;
        }

        _commitExtraArg(rawText) {
            const normalized = this._normalizeExtraArgLine(rawText);
            if (!normalized) return;
            this._addNormalizedExtraArg(normalized);
        }

        _commitExtraBatch(lines) {
            let added = 0;
            let skipped = 0;
            (lines || []).forEach(line => {
                const norm = this._normalizeExtraArgLine(line);
                if (!norm) return;
                if (this.extraArgs.includes(norm)) {
                    skipped += 1;
                } else {
                    this.extraArgs.push(norm);
                    added += 1;
                }
            });
            if (added > 0) {
                this._renderExtraComposer();
                this._renderArgsAndPreview();
            }
            return { added, skipped };
        }

        _addNormalizedExtraArg(argLine) {
            if (!argLine || this.extraArgs.includes(argLine)) return;
            this.extraArgs.push(argLine);
            this._renderExtraComposer();
            this._renderArgsAndPreview();
        }

        _removeExtraArg(argLine) {
            this.extraArgs = this.extraArgs.filter(x => x !== argLine);
            this._renderExtraComposer();
            this._renderArgsAndPreview();
        }

        _renderExtraComposer() {
            const tokens = this.extraArgs.map(arg => ({
                prefix: '临时',
                text: arg,
                hit: null,
                variant: arg.startsWith('--exclude ') ? 'exc' : '',
                onRemove: () => this._removeExtraArg(arg)
            }));
            this.composer.renderTokens(tokens);
            this._updateSaveSnippetBtnState();
        }

        /* ==================== Shared Snippets Bar & CRUD Dialogs (Section 18.7) ==================== */
        _updateSaveSnippetBtnState() {
            const btn = this.els.btnSaveSnippet;
            if (!btn) return;
            const isOnline = this.snippetsSource === 'server';
            const hasTemp = this.extraArgs.length > 0;
            btn.disabled = !(isOnline && hasTemp);
            if (!isOnline) {
                btn.title = this.snippetsErrorStatus === 404
                    ? '后端服务版本未更新（缺少 /loadSnippets 接口），请更新并重启 server/api_server.py'
                    : '服务器不可用，无法保存常用参数组';
            } else if (!hasTemp) {
                btn.title = '先在下方添加临时参数';
            } else {
                btn.title = '将当前临时参数保存为共享常用参数组';
            }
        }

        _applySnippet(snp) {
            if (!snp || !Array.isArray(snp.args)) return;
            const { added, skipped } = this._commitExtraBatch(snp.args);
            UI.toast(skipped > 0 ? `已加入 ${added} 条，跳过 ${skipped} 条重复` : `已加入 ${added} 条`, 'info');
        }

        _renderSnippetBar() {
            const bar = this.els.snippetBar;
            const moreBtn = this.els.btnSnippetMore;
            if (!bar || !moreBtn) return;

            Array.from(bar.children).forEach(ch => {
                if (ch !== moreBtn) ch.remove();
            });

            const isOnline = this.snippetsSource === 'server';
            if (!isOnline) {
                bar.title = this.snippetsErrorStatus === 404
                    ? '后端服务版本未更新（缺少 /loadSnippets 接口）：显示的是上次缓存的常用参数组'
                    : '服务器不可用：显示的是上次缓存的常用参数组';
            } else {
                bar.title = '';
            }

            bar.insertBefore(el('span', 'snippet-label', '常用：'), moreBtn);

            if (!this.snippets.length) {
                bar.insertBefore(el('span', 'snippet-empty', '暂无'), moreBtn);
            } else {
                const direct = this.snippets.slice(0, 5);
                direct.forEach(snp => {
                    const wrap = el('span', 'snippet-wrap');
                    const btn = el('button', 'preset-pill snippet-pill', truncateSnippetName(snp.name));
                    btn.type = 'button';
                    btn.dataset.snippetId = snp.id;
                    btn.title = formatSnippetTitle(snp);
                    btn.addEventListener('click', () => this._applySnippet(snp));
                    wrap.appendChild(btn);

                    if (isOnline) {
                        const rm = el('button', 'snippet-rm', '×');
                        rm.type = 'button';
                        rm.title = `删除常用参数组「${snp.name}」`;
                        rm.addEventListener('click', (e) => {
                            e.stopPropagation();
                            this._confirmDeleteSnippet(snp);
                        });
                        wrap.appendChild(rm);
                    }
                    bar.insertBefore(wrap, moreBtn);
                });
            }

            moreBtn.hidden = false;
            this._updateSaveSnippetBtnState();
        }

        _openSaveSnippetDialog() {
            if (this.extraArgs.length === 0 || this.snippetsSource !== 'server') return;

            const snapshotArgs = [...this.extraArgs];
            const rawDef = snapshotArgs.length === 1
                ? snapshotArgs[0]
                : `${snapshotArgs[0]} 等 ${snapshotArgs.length} 条`;
            const defaultName = rawDef.slice(0, 40);

            const nameGroup = el('div', 'field-group');
            nameGroup.appendChild(el('label', 'field-label', '名称 *'));
            const nameInput = el('input', 'field-input mono');
            nameInput.type = 'text';
            nameInput.maxLength = 40;
            nameInput.value = defaultName;
            nameGroup.appendChild(nameInput);

            const conflictNote = el('div', 'field-note');
            conflictNote.style.color = 'var(--warn-fg)';
            conflictNote.hidden = true;
            nameGroup.appendChild(conflictNote);

            const modGroup = el('div', 'field-group');
            modGroup.appendChild(el('label', 'field-label', '创建 / 修改人'));
            const modInput = el('input', 'field-input');
            modInput.type = 'text';
            modInput.maxLength = 40;
            modInput.placeholder = '例如 Richard';
            modInput.value = UI.storage.getString('lastModifierName', '');
            modGroup.appendChild(modInput);

            const previewGroup = el('div', 'field-group');
            previewGroup.appendChild(el('label', 'field-label', `参数预览（共 ${snapshotArgs.length} 条临时参数）`));
            const pre = el('pre', 'code-block');
            pre.textContent = snapshotArgs.join('\n');
            previewGroup.appendChild(pre);

            const errorNote = el('div', 'field-note');
            errorNote.style.color = 'var(--warn-fg)';
            errorNote.hidden = true;

            let overwriteTargetKey = null;
            let dlgHandles = null;

            nameInput.addEventListener('input', () => {
                errorNote.hidden = true;
                if (overwriteTargetKey !== null && nameInput.value.trim().toLowerCase() !== overwriteTargetKey) {
                    overwriteTargetKey = null;
                    conflictNote.hidden = true;
                    if (dlgHandles && dlgHandles.primaryBtn) {
                        dlgHandles.primaryBtn.textContent = '保存';
                    }
                }
            });

            dlgHandles = UI.dialog.open({
                title: '存为常用参数组',
                body: [nameGroup, modGroup, previewGroup, errorNote],
                actions: [
                    { label: '取消', kind: 'secondary' },
                    {
                        label: '保存',
                        kind: 'primary',
                        keepOpen: true,
                        onClick: async () => {
                            const name = nameInput.value.trim();
                            if (!name || name.length > 40) {
                                errorNote.textContent = '名称不能为空且长度不得超过 40 个字符。';
                                errorNote.hidden = false;
                                return false;
                            }
                            errorNote.hidden = true;
                            const modifier = modInput.value.trim();
                            const useOverwrite = overwriteTargetKey !== null && name.toLowerCase() === overwriteTargetKey;

                            try {
                                const res = await this.api.saveSnippet({
                                    name,
                                    args: snapshotArgs,
                                    modifier: modifier || undefined,
                                    overwrite: useOverwrite
                                });
                                if (modifier) UI.storage.setString('lastModifierName', modifier);
                                if (res && Array.isArray(res.snippets)) {
                                    this.snippets = res.snippets;
                                }
                                this.snippetsSource = 'server';
                                this._renderSnippetBar();
                                UI.dialog.close();
                                const savedName = (res && res.snippet && res.snippet.name) || name;
                                UI.toast(`已保存常用参数组「${savedName}」`, 'success');
                                return true;
                            } catch (err) {
                                if (err && err.status === 409) {
                                    const c = err.conflict || {};
                                    const cBy = c.createdBy || '匿名';
                                    const cDate = UI.shortDate(c.updatedAt) || '近期';
                                    conflictNote.textContent = `已存在同名常用参数组（创建人 ${cBy}，${cDate} 更新）。`;
                                    conflictNote.hidden = false;
                                    overwriteTargetKey = name.toLowerCase();
                                    if (dlgHandles && dlgHandles.primaryBtn) {
                                        dlgHandles.primaryBtn.textContent = '覆盖';
                                    }
                                    return false;
                                }
                                errorNote.textContent = (err && err.message) ? err.message : '无法连接服务器，保存常用参数组失败';
                                errorNote.hidden = false;
                                return false;
                            }
                        }
                    }
                ]
            });
            nameInput.select();
        }

        _confirmDeleteSnippet(snp, onDeleted) {
            if (!snp) return;
            const msg = el(
                'p',
                '',
                `确定删除常用参数组「${snp.name}」吗？创建人：${snp.createdBy || '匿名'}。删除后所有人都看不到它，无法撤销。`
            );
            UI.dialog.open({
                title: '删除常用参数组',
                body: msg,
                actions: [
                    { label: '取消', kind: 'secondary' },
                    {
                        label: '删除',
                        kind: 'primary',
                        keepOpen: true,
                        onClick: async () => {
                            try {
                                const res = await this.api.deleteSnippet(snp.id);
                                if (res && Array.isArray(res.snippets)) {
                                    this.snippets = res.snippets;
                                } else {
                                    this.snippets = this.snippets.filter(x => x.id !== snp.id);
                                }
                                this._renderSnippetBar();
                                UI.dialog.close();
                                UI.toast(`已删除常用参数组「${snp.name}」`, 'info');
                                if (typeof onDeleted === 'function') onDeleted();
                                return true;
                            } catch (err) {
                                UI.dialog.close();
                                UI.toast((err && err.message) ? err.message : '删除失败', 'error');
                                return false;
                            }
                        }
                    }
                ]
            });
        }

        _openManageSnippetsDialog() {
            const wrap = el('div', '');
            wrap.style.display = 'flex';
            wrap.style.flexDirection = 'column';
            wrap.style.gap = '8px';

            if (!this.snippets.length) {
                wrap.appendChild(el('div', 'empty-state', '还没有常用参数组'));
            } else {
                const isOnline = this.snippetsSource === 'server';
                this.snippets.forEach(snp => {
                    const row = el('div', 'manage-row');
                    const info = el('div', 'manage-info');
                    info.appendChild(el('div', 'manage-name', snp.name));

                    const args = Array.isArray(snp.args) ? snp.args : [];
                    const dateStr = UI.shortDate(snp.updatedAt || snp.createdAt);
                    info.appendChild(el(
                        'div',
                        'manage-meta',
                        `${args.length} 条 · ${snp.createdBy || '匿名'}${dateStr ? ' · ' + dateStr : ''}`
                    ));

                    const prevList = el('div', 'snippet-preview-list');
                    args.slice(0, 3).forEach(line => prevList.appendChild(el('div', '', line)));
                    if (args.length > 3) {
                        prevList.appendChild(el('div', 'field-note', `… 共 ${args.length} 条`));
                    }
                    info.appendChild(prevList);
                    row.appendChild(info);

                    const btns = el('div', '');
                    btns.style.display = 'inline-flex';
                    btns.style.gap = '6px';
                    btns.style.flexShrink = '0';

                    const applyBtn = el('button', 'btn-secondary', '加入');
                    applyBtn.type = 'button';
                    applyBtn.addEventListener('click', () => {
                        this._applySnippet(snp);
                        UI.dialog.close();
                    });
                    btns.appendChild(applyBtn);

                    const delBtn = el('button', 'btn-secondary', '删除');
                    delBtn.type = 'button';
                    delBtn.disabled = !isOnline;
                    if (!isOnline) delBtn.title = '服务器不可用，无法删除';
                    delBtn.addEventListener('click', () => {
                        this._confirmDeleteSnippet(snp);
                    });
                    btns.appendChild(delBtn);

                    row.appendChild(btns);
                    wrap.appendChild(row);
                });
            }

            UI.dialog.open({
                title: '常用参数组',
                body: wrap,
                width: 560,
                actions: [{ label: '关闭', kind: 'primary' }]
            });
        }

        _collectMergedArgs() {
            const ordered = { include: [], exclude: [], suite: [], test: [], other: [] };
            const seen = new Set();
            const sources = new Map();

            const recordSource = (cleaned, srcLabel) => {
                if (!sources.has(cleaned)) sources.set(cleaned, []);
                const arr = sources.get(cleaned);
                if (!arr.includes(srcLabel)) arr.push(srcLabel);
            };

            const ingest = (argLine, srcLabel) => {
                const cleaned = String(argLine || '').trim();
                if (!cleaned) return;
                const parsed = RF.parseCustomArgLine(cleaned);
                if (!parsed) return;

                recordSource(cleaned, srcLabel);
                if (seen.has(cleaned)) return;
                seen.add(cleaned);

                if (parsed.flag === 'include') ordered.include.push(cleaned);
                else if (parsed.flag === 'exclude') ordered.exclude.push(cleaned);
                else if (parsed.flag === 'suite') ordered.suite.push(cleaned);
                else if (parsed.flag === 'test') ordered.test.push(cleaned);
                else ordered.other.push(cleaned);
            };

            // 1. Handoff draft ONLY if present AND checked
            if (this.draftArgs.length > 0 && this.draftSelected) {
                this.draftArgs.forEach(a => ingest(a, '草稿'));
            }

            // 2. Checked saved configs in original savedConfigs order
            this.savedConfigs.forEach(cfg => {
                if (!this.selectedConfigIds.has(cfg.id)) return;
                (cfg.args || []).forEach(a => ingest(a, cfg.name));
            });

            // 3. Temporary RF arguments
            this.extraArgs.forEach(a => ingest(a, '临时'));

            return {
                all: [
                    ...ordered.include,
                    ...ordered.exclude,
                    ...ordered.suite,
                    ...ordered.test,
                    ...ordered.other
                ],
                sources,
                hasSuiteAndInclude: ordered.suite.length > 0 && ordered.include.length > 0
            };
        }

        _generateYaml() {
            const ftpPath = this.els.ftpPath.value.trim();
            if (!ftpPath) return '';

            let yaml = `ftp_path: ${ftpPath}\n`;

            const patchPath = this.els.patchPath.value.trim();
            if (patchPath) yaml += `patch_path: ${patchPath}\n`;

            if (this.els.ftpRing.value === 'all') yaml += `ftp_ring: all\n`;
            if (this.els.fileType.value === 'bin') yaml += `file_type: bin\n`;

            const merged = this._collectMergedArgs();
            if (merged.all.length > 0) {
                yaml += `args:\n`;
                merged.all.forEach(arg => {
                    yaml += `- ${arg}\n`;
                });
            }
            return yaml;
        }

        _renderArgsAndPreview() {
            const merged = this._collectMergedArgs();
            this.els.argsCountBadge.textContent = `${merged.all.length} args`;
            this.els.mergeWarning.hidden = !merged.hasSuiteAndInclude;

            const box = this.els.mergedArgs;
            box.textContent = '';
            if (merged.all.length === 0) {
                box.appendChild(el(
                    'div',
                    'field-note',
                    '未勾选配置，也没有临时参数。可以只生成基础部署参数，或在左侧勾选配置、在下方输入框添加临时参数 ↓'
                ));
            } else {
                merged.all.forEach(arg => {
                    const srcList = merged.sources.get(arg) || [];
                    const hasTemp = srcList.includes('临时');
                    const row = el('div', `merged-arg-row${hasTemp ? ' is-extra' : ''}`);
                    row.appendChild(el('span', 'merged-arg-text', arg));

                    const metaWrap = el('span', 'merged-arg-meta');
                    if (srcList.length > 0) {
                        const badgeText = srcList.length > 1
                            ? `${srcList[0]} +${srcList.length - 1}`
                            : srcList[0];
                        const srcBadge = el('span', 'arg-source', badgeText);
                        srcBadge.title = srcList.join('\n');
                        metaWrap.appendChild(srcBadge);
                    }
                    if (hasTemp) {
                        const rm = el('button', 'rule-rm', '×');
                        rm.type = 'button';
                        rm.title = '移除此临时参数';
                        rm.addEventListener('click', () => this._removeExtraArg(arg));
                        metaWrap.appendChild(rm);
                    }
                    row.appendChild(metaWrap);
                    box.appendChild(row);
                });
            }

            this.yamlContent = this._generateYaml();
            const pre = this.els.yamlPreview;
            pre.textContent = '';
            if (!this.yamlContent) {
                pre.appendChild(el('span', 'code-empty', '请先填写必填项 ftp_path，即可实时预览生成的 .txt 内容'));
                this.els.btnCopyYaml.disabled = true;
                this.els.previewStatus.textContent = '请填写 ftp_path';
            } else {
                pre.textContent = this.yamlContent;
                this.els.btnCopyYaml.disabled = false;
                this.els.previewStatus.textContent = '预览就绪';
            }

            this._updateStatsAndValidation(merged.all.length);
        }

        _updateStatsAndValidation(mergedCount) {
            const argNum = typeof mergedCount === 'number' ? mergedCount : this._collectMergedArgs().all.length;
            const fileCount = this.selectedFiles.length;

            this.els.yamlStatsLine.textContent = `${argNum} 条合并参数 · 目标文件 ${fileCount} 个`;
            this.els.rightBadge.textContent = String(fileCount);

            const hasFtp = Boolean(this.els.ftpPath.value.trim());
            this.els.btnGenerate.disabled = !(hasFtp && fileCount > 0);

            if (!hasFtp) {
                this.els.generateHint.textContent = '请填写 ftp_path，并至少选择一个目标 .txt 文件。';
            } else if (fileCount === 0) {
                this.els.generateHint.textContent = '请至少勾选或添加一个环境 .txt 文件。';
            } else if (argNum > 0) {
                this.els.generateHint.textContent = `就绪：将生成 ${fileCount} 个 .txt 文件（含 ${argNum} 条合并 RF 参数）。`;
            } else {
                this.els.generateHint.textContent = `就绪：将生成 ${fileCount} 个 .txt 文件（只有基础参数，不含 args）。`;
            }

            this._renderTxtDurationBox();
        }

        _renderTxtDurationBox() {
            const box = this.els.txtDurationBox;
            const listEl = this.els.txtDurationList;
            const footEl = this.els.txtDurationFoot;
            if (!box || !listEl || !footEl) return;

            if (!this.model || !this.durationModel || this.selectedFiles.length === 0) {
                box.hidden = true;
                return;
            }

            const merged = this._collectMergedArgs();
            if (!merged.all || merged.all.length === 0) {
                box.hidden = true;
                return;
            }

            if (this.els.txtDurationIncludeUpgrade) {
                this.els.txtDurationIncludeUpgrade.checked = this.durationIncludeUpgrade;
            }

            if (this.durationModel.staleMismatch) {
                box.hidden = false;
                if (this.els.txtDurationUpgradeWrap) this.els.txtDurationUpgradeWrap.hidden = true;
                if (this.els.txtDurationCrossEnvWrap) this.els.txtDurationCrossEnvWrap.hidden = true;
                listEl.textContent = '';
                footEl.className = 'txt-duration-foot is-warn';
                footEl.textContent = '耗时基准与当前用例树快照不一致，待重新采集刷新';
                return;
            }

            if (this.els.txtDurationUpgradeWrap) this.els.txtDurationUpgradeWrap.hidden = false;
            const normalized = RF.normalizeConfig({ args: merged.all });
            const evalRes = RF.evaluateRules(this.model, normalized ? normalized.rules : {});

            box.hidden = false;
            listEl.textContent = '';

            if (!evalRes || evalRes.matchedCount === 0) {
                if (this.els.txtDurationCrossEnvWrap) this.els.txtDurationCrossEnvWrap.hidden = true;
                footEl.className = 'txt-duration-foot';
                footEl.textContent = '当前合并参数命中 0 条可执行用例';
                return;
            }

            const lowThreshold = (CONFIG.duration && typeof CONFIG.duration.lowCoverageThreshold === 'number')
                ? CONFIG.duration.lowCoverageThreshold
                : 0.5;
            const items = RF.estimateForTxtFiles(evalRes, this.durationModel, this.selectedFiles, {
                includeUpgrade: this.durationIncludeUpgrade,
                crossEnvFallback: this.durationCrossEnv,
                lowCoverageThreshold: lowThreshold
            });

            let anyCanBorrow = false;
            const ciOnlyMissingFiles = [];
            let maxMissingPureReg = 0;

            const buildJobLabelWrap = (jobName) => {
                const wrap = el('span', 'txt-duration-job-wrap');
                const jobSpan = el('span', 'txt-duration-job', jobName);
                wrap.appendChild(jobSpan);
                const jm = this.durationModel.jobsByName && this.durationModel.jobsByName.get(jobName);
                if (jm && jm.scope && jm.scope.shortBadge) {
                    const cls = `txt-job-scope-badge${jm.scope.kind === 'ci_only' ? ' is-ci-only' : ''}`;
                    const b = el('span', cls, jm.scope.shortBadge);
                    if (jm.scope.summary) b.title = `${jobName}：${jm.scope.summary}`;
                    wrap.appendChild(b);
                }
                return wrap;
            };

            const buildEstimateTip = (est, jobName) => {
                const jm = this.durationModel.jobsByName && this.durationModel.jobsByName.get(jobName);
                const profileLine = (jm && jm.scope && jm.scope.summary) ? `环境画像：${jm.scope.summary}` : '';
                if (!est || est.status === 'no_coverage') {
                    const tips = [`${jobName}：所选 ${evalRes.matchedCount} 条用例均无历史耗时记录`];
                    if (profileLine) tips.push(profileLine);
                    return tips.join('\n');
                }
                if (est.status === 'cross_env' && est.borrowedCaseCount > 0) {
                    const stillMissing = est.unmatchedAfterBorrowCount || 0;
                    const parts = [`${jobName}：本机仅计 ${est.matchedCaseCount} 条 + 借用 ${est.borrowedFromJob} 参考 ${est.borrowedCaseCount} 条`];
                    if (stillMissing > 0) parts[0] += `（仍有 ${stillMissing} 条无历史耗时）`;
                    if (!est.hasRootSetup) parts.push('不含 Root 初始化/升级耗时');
                    if (profileLine) parts.push(profileLine);
                    return parts.join('\n');
                }
                const isFull = est.status === 'complete' || est.matchedCaseCount === est.totalCases;
                const missing = Math.max(0, est.totalCases - est.matchedCaseCount);
                const tips = isFull
                    ? [`${jobName}：全部 ${est.totalCases} 条用例均有历史耗时`]
                    : [`${jobName}：仅计 ${est.matchedCaseCount} 条 · ${missing} 条无历史耗时（未计入，实际耗时可能更长）`];
                if (!est.hasRootSetup) tips.push('不含 Root 初始化/升级耗时');
                if (profileLine) tips.push(profileLine);
                return tips.join('\n');
            };

            const buildEstimateRight = (est, jobName) => {
                if (est && est.borrowCandidate && est.borrowCandidate.borrowableCount > 0) {
                    anyCanBorrow = true;
                }
                const tip = buildEstimateTip(est, jobName);
                if (!est || est.status === 'no_coverage') {
                    const right = el('span', 'txt-duration-right is-warn', '暂无基准');
                    right.title = tip;
                    return { right, tip };
                }
                const fmt = RF.formatDuration(est.totalMs);
                if (est.status === 'cross_env' && est.borrowedCaseCount > 0) {
                    const stillMissing = est.unmatchedAfterBorrowCount || 0;
                    const pfx = stillMissing > 0 ? '≥' : '≈';
                    const right = el('span', 'txt-duration-right', `${pfx} ${fmt}`);
                    right.title = tip;
                    return { right, tip };
                }
                const isFull = est.status === 'complete' || est.matchedCaseCount === est.totalCases;
                const isWarn = est.status === 'low_coverage';
                const label = isFull ? `约 ${fmt}` : `≥ ${fmt}`;
                const right = el('span', `txt-duration-right${isWarn ? ' is-warn' : ''}`, label);
                right.title = tip;
                return { right, tip };
            };

            items.forEach(item => {
                if (item.kind === 'test_suite') {
                    const alts = Array.isArray(item.alternatives) && item.alternatives.length > 0
                        ? item.alternatives
                        : [{ jobName: item.jobName, estimate: item.estimate }];

                    // Track if all jobs under this .txt are ci_only and missing pure regression
                    const allCiOnlyMissingReg = !this.durationCrossEnv && alts.every(a => {
                        const jm = this.durationModel.jobsByName && this.durationModel.jobsByName.get(a.jobName);
                        return jm && jm.scope && jm.scope.kind === 'ci_only' && a.estimate && a.estimate.missingPureRegCount > 0;
                    });
                    if (allCiOnlyMissingReg) {
                        ciOnlyMissingFiles.push(item.fileName);
                        alts.forEach(a => {
                            if (a.estimate && a.estimate.missingPureRegCount > maxMissingPureReg) {
                                maxMissingPureReg = a.estimate.missingPureRegCount;
                            }
                        });
                    }

                    if (alts.length > 1) {
                        const fileKey = String(item.fileName || '').toLowerCase();
                        const isCollapsed = this.collapsedDurationFiles.has(fileKey);
                        const group = el('div', 'txt-duration-group');

                        const head = el('button', 'txt-duration-group-head');
                        head.type = 'button';
                        head.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
                        head.title = isCollapsed ? '点击展开全部对应测试床' : '点击折叠测试床列表';

                        const hLeft = el('span', 'txt-duration-left');
                        hLeft.appendChild(el('span', 'rail-section-chevron', isCollapsed ? '▸' : '▾'));
                        hLeft.appendChild(el('span', 'txt-duration-file', item.fileName));
                        head.appendChild(hLeft);
                        head.appendChild(el('span', 'txt-duration-group-meta', `${alts.length} 个 Job`));

                        head.addEventListener('click', () => {
                            if (this.collapsedDurationFiles.has(fileKey)) {
                                this.collapsedDurationFiles.delete(fileKey);
                            } else {
                                this.collapsedDurationFiles.add(fileKey);
                            }
                            this._renderTxtDurationBox();
                        });
                        group.appendChild(head);

                        // Evaluate right labels even when collapsed so anyCanBorrow stays accurate
                        const builtSubs = alts.map(alt => {
                            const res = buildEstimateRight(alt.estimate, alt.jobName);
                            return {
                                jobWrap: buildJobLabelWrap(alt.jobName),
                                rightEl: res.right,
                                tip: res.tip
                            };
                        });

                        if (!isCollapsed) {
                            const subWrap = el('div', 'txt-duration-subrows');
                            builtSubs.forEach(bs => {
                                const sub = el('div', 'txt-duration-subrow');
                                sub.title = bs.tip;
                                sub.appendChild(bs.jobWrap);
                                sub.appendChild(bs.rightEl);
                                subWrap.appendChild(sub);
                            });
                            group.appendChild(subWrap);
                        }

                        listEl.appendChild(group);
                        return;
                    }

                    const res = buildEstimateRight(item.estimate, item.jobName);
                    const single = el('div', 'txt-duration-single');
                    single.title = res.tip;
                    const topRow = el('div', 'txt-duration-single-top');
                    topRow.appendChild(el('span', 'txt-duration-file', item.fileName));
                    topRow.appendChild(res.right);
                    single.appendChild(topRow);
                    const subRow = el('div', 'txt-duration-single-sub');
                    subRow.appendChild(buildJobLabelWrap(item.jobName));
                    single.appendChild(subRow);
                    listEl.appendChild(single);
                    return;
                }

                const row = el('div', 'txt-duration-row');
                const left = el('span', 'txt-duration-left');
                left.appendChild(el('span', 'txt-duration-file', item.fileName));
                row.appendChild(left);
                if (item.kind === 'non_test_suite') {
                    row.appendChild(el('span', 'txt-duration-right is-muted', `非 test_suite（${item.label}）`));
                } else {
                    row.appendChild(el('span', 'txt-duration-right is-muted', '未映射测试床'));
                }
                listEl.appendChild(row);
            });

            if (this.els.txtDurationCrossEnvWrap && this.els.txtDurationCrossEnv) {
                this.els.txtDurationCrossEnvWrap.hidden = !(anyCanBorrow || this.durationCrossEnv);
                this.els.txtDurationCrossEnv.checked = this.durationCrossEnv;
            }

            footEl.className = 'txt-duration-foot';
            footEl.textContent = '';
            if (ciOnlyMissingFiles.length > 0 && maxMissingPureReg > 0) {
                const reasonDiv = el(
                    'div',
                    'txt-duration-reason',
                    `${ciOnlyMissingFiles.join('、')} 仅含 ci_night 历史，缺少 ${maxMissingPureReg} 条纯 regression 基准${anyCanBorrow ? '（可勾选「缺项借参考」估算）' : ''}`
                );
                footEl.appendChild(reasonDiv);
            } else if (this.durationCrossEnv && anyCanBorrow) {
                const noteDiv = el('div', '', '已开启跨环境参考：缺失项按高覆盖测试床补齐估算');
                footEl.appendChild(noteDiv);
            }
            footEl.appendChild(el('div', '', `命中 ${evalRes.matchedCount.toLocaleString()} 用例 · 未叠加测试床 YAML 固有排除`));
        }

        /* ==================== Environment Files & Custom Filename (Section 9.7 & 19.6) ==================== */
        _getBuiltinEnvGroups() {
            const list = Array.isArray(CONFIG.defaultEnvGroups) ? CONFIG.defaultEnvGroups : [];
            return deepClone(list);
        }

        _getEffectiveEnvGroups() {
            if (this.envGroupsSec && Array.isArray(this.envGroupsSec.value) && this.envGroupsSec.value.length > 0) {
                return this.envGroupsSec.value;
            }
            return this._getBuiltinEnvGroups();
        }

        _renderEnvironmentGroups() {
            const container = this.els.environmentSelector;
            if (!container) return;

            const prevSelected = [...this.selectedFiles];
            const prevLowerSet = new Set(prevSelected.map(f => String(f || '').toLowerCase()));

            container.textContent = '';
            const groups = this._getEffectiveEnvGroups();
            const frag = document.createDocumentFragment();

            groups.forEach(grp => {
                if (!grp || !Array.isArray(grp.files)) return;
                const grpEl = el('div', 'env-group');
                grpEl.dataset.env = grp.id;

                const head = el('div', 'env-head');
                const toggleBtn = el('button', 'env-toggle');
                toggleBtn.type = 'button';
                toggleBtn.dataset.envToggle = grp.id;
                const isExpanded = Boolean(grp.expanded);
                toggleBtn.appendChild(el('span', 'env-caret', isExpanded ? '▾' : '▸'));
                toggleBtn.appendChild(el('span', '', grp.name));

                const batchLabel = grp.batch === 'default' ? 'Select Default' : 'Select All';
                const batchBtn = el('button', 'btn-ghost', batchLabel);
                batchBtn.type = 'button';
                batchBtn.dataset.envBatch = grp.id;

                head.appendChild(toggleBtn);
                head.appendChild(batchBtn);
                grpEl.appendChild(head);

                const body = el('div', 'env-body');
                body.hidden = !isExpanded;

                grp.files.forEach(fItem => {
                    if (!fItem || !fItem.name) return;
                    const chip = el('label', `file-chip${fItem.variant ? ' variant' : ''}`);
                    const cb = document.createElement('input');
                    cb.type = 'checkbox';
                    cb.dataset.file = fItem.name;
                    if (fItem.isDefault) {
                        cb.dataset.isDefault = '1';
                    }
                    if (prevLowerSet.has(String(fItem.name).toLowerCase())) {
                        cb.checked = true;
                    }
                    chip.appendChild(cb);
                    chip.appendChild(el('span', '', fItem.name));
                    body.appendChild(chip);
                });

                grpEl.appendChild(body);
                frag.appendChild(grpEl);
            });

            container.appendChild(frag);

            if (this.els.envUpdatedNote) {
                if (this.envGroupsSec && this.envGroupsSec.revision > 0) {
                    this.els.envUpdatedNote.hidden = false;
                    this.els.envUpdatedNote.textContent =
                        `更新于 ${UI.shortDate(this.envGroupsSec.updatedAt)} · ${this.envGroupsSec.updatedBy || '匿名'}`;
                    this.els.envUpdatedNote.title = this.envGroupsSec.reason || '';
                } else {
                    this.els.envUpdatedNote.hidden = true;
                    this.els.envUpdatedNote.textContent = '';
                    this.els.envUpdatedNote.title = '';
                }
            }

            if (this.els.btnEditEnvFiles) {
                const editable = this.settingsSource === 'server';
                this.els.btnEditEnvFiles.disabled = !editable;
                if (editable) {
                    this.els.btnEditEnvFiles.title = '编辑环境文件列表（全组共用）';
                } else {
                    this.els.btnEditEnvFiles.title = this.settingsErrorStatus === 404
                        ? '后端服务版本未更新（缺少 /loadSettings 接口），请更新并重启 server/api_server.py'
                        : '服务器不可用，无法编辑团队默认设置';
                }
            }

            this.selectedFiles = prevSelected;
            this._syncFileSelectionFromCheckboxes();
        }

        _openEditEnvFilesDialog() {
            if (this.settingsSource !== 'server') return;

            let baseRevision = (this.envGroupsSec && typeof this.envGroupsSec.revision === 'number')
                ? this.envGroupsSec.revision
                : 0;
            let groups = deepClone(this._getEffectiveEnvGroups());
            let conflictReloadMode = false;
            let confirmDeleteGroupIdx = -1;
            let idSeq = 0;
            let dlgRef = null;

            const makeGroupId = () => {
                const existing = new Set(groups.map(g => g.id));
                let candidate = `grp-${Date.now().toString(36)}`;
                while (existing.has(candidate)) {
                    idSeq += 1;
                    candidate = `grp-${Date.now().toString(36)}-${idSeq}`;
                }
                return candidate;
            };

            const intro = el('div', 'field-note', '环境文件列表为全组共用，保存后所有人刷新页面即可看到。');
            const groupsWrap = el('div', 'env-editor-groups');

            const toolbar = el('div', 'settings-editor-toolbar');
            const addGroupBtn = el('button', 'btn-secondary', '＋ 添加分组');
            addGroupBtn.type = 'button';
            toolbar.appendChild(addGroupBtn);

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
            rsnInput.placeholder = '说明新增、删改分组或文件的原因';
            rsnGroup.appendChild(rsnInput);

            auditGrid.appendChild(modGroup);
            auditGrid.appendChild(rsnGroup);

            const errorLine = el('div', 'settings-error-line');
            errorLine.hidden = true;

            const clearConfirmDelete = () => {
                if (confirmDeleteGroupIdx === -1) return;
                confirmDeleteGroupIdx = -1;
                groupsWrap.querySelectorAll('.btn-row-act.is-confirm-danger').forEach(btn => {
                    btn.classList.remove('is-confirm-danger');
                    btn.textContent = '×';
                    btn.title = '删除分组';
                });
            };

            modInput.addEventListener('input', () => clearConfirmDelete());
            rsnInput.addEventListener('input', () => clearConfirmDelete());

            const renderGroups = (focusTarget) => {
                groupsWrap.textContent = '';
                const totalFilesCount = groups.reduce((acc, g) => acc + ((g.files && g.files.length) || 0), 0);

                groups.forEach((grp, gIdx) => {
                    const card = el('div', 'env-editor-card');

                    const head = el('div', 'env-editor-card-head');
                    head.appendChild(el('span', '', `分组 ${gIdx + 1}`));

                    const gMove = el('span', 'row-move-btns');
                    const gUp = el('button', 'btn-row-act', '↑');
                    gUp.type = 'button';
                    gUp.title = '上移分组';
                    gUp.disabled = gIdx === 0;
                    gUp.addEventListener('click', () => {
                        if (gIdx <= 0) return;
                        confirmDeleteGroupIdx = -1;
                        const tmp = groups[gIdx - 1];
                        groups[gIdx - 1] = groups[gIdx];
                        groups[gIdx] = tmp;
                        renderGroups();
                    });

                    const gDown = el('button', 'btn-row-act', '↓');
                    gDown.type = 'button';
                    gDown.title = '下移分组';
                    gDown.disabled = gIdx === groups.length - 1;
                    gDown.addEventListener('click', () => {
                        if (gIdx >= groups.length - 1) return;
                        confirmDeleteGroupIdx = -1;
                        const tmp = groups[gIdx + 1];
                        groups[gIdx + 1] = groups[gIdx];
                        groups[gIdx] = tmp;
                        renderGroups();
                    });

                    const isConfirming = confirmDeleteGroupIdx === gIdx;
                    const gDel = el(
                        'button',
                        `btn-row-act${isConfirming ? ' is-confirm-danger' : ''}`,
                        isConfirming ? '确认删除？' : '×'
                    );
                    gDel.type = 'button';
                    gDel.disabled = groups.length <= 1;
                    gDel.title = groups.length <= 1 ? '至少保留 1 个分组' : (isConfirming ? '再次点击确认删除此分组' : '删除分组');
                    gDel.addEventListener('click', () => {
                        if (groups.length <= 1) return;
                        if (confirmDeleteGroupIdx === gIdx) {
                            confirmDeleteGroupIdx = -1;
                            groups.splice(gIdx, 1);
                            if (!conflictReloadMode) errorLine.hidden = true;
                            renderGroups();
                        } else {
                            confirmDeleteGroupIdx = gIdx;
                            renderGroups();
                        }
                    });

                    gMove.appendChild(gUp);
                    gMove.appendChild(gDown);
                    gMove.appendChild(gDel);
                    head.appendChild(gMove);
                    card.appendChild(head);

                    const metaRow = el('div', 'env-editor-meta-row');

                    const nameField = el('label', 'env-editor-inline-field');
                    nameField.appendChild(el('span', '', '名称'));
                    const gNameInput = el('input', 'field-input');
                    gNameInput.type = 'text';
                    gNameInput.style.width = '185px';
                    gNameInput.style.height = '28px';
                    gNameInput.maxLength = 40;
                    gNameInput.placeholder = '如 Lab Environment';
                    gNameInput.value = grp.name || '';
                    gNameInput.addEventListener('input', () => {
                        grp.name = gNameInput.value;
                        clearConfirmDelete();
                        if (!conflictReloadMode) errorLine.hidden = true;
                    });
                    nameField.appendChild(gNameInput);
                    metaRow.appendChild(nameField);

                    const batchField = el('label', 'env-editor-inline-field');
                    batchField.appendChild(el('span', '', '批量按钮'));
                    const batchSel = el('select', 'field-input');
                    batchSel.style.height = '28px';
                    batchSel.style.padding = '0 6px';
                    const optDef = el('option', '', 'Select Default');
                    optDef.value = 'default';
                    const optAll = el('option', '', 'Select All');
                    optAll.value = 'all';
                    batchSel.appendChild(optDef);
                    batchSel.appendChild(optAll);
                    batchSel.value = grp.batch === 'default' ? 'default' : 'all';
                    batchSel.addEventListener('change', () => {
                        grp.batch = batchSel.value;
                        confirmDeleteGroupIdx = -1;
                        if (grp.batch !== 'default' && Array.isArray(grp.files)) {
                            grp.files.forEach(f => { f.isDefault = false; });
                        }
                        if (!conflictReloadMode) errorLine.hidden = true;
                        renderGroups();
                    });
                    batchField.appendChild(batchSel);
                    metaRow.appendChild(batchField);

                    const expLbl = el('label', 'env-editor-chk');
                    const expCb = document.createElement('input');
                    expCb.type = 'checkbox';
                    expCb.checked = Boolean(grp.expanded);
                    expCb.addEventListener('change', () => {
                        grp.expanded = expCb.checked;
                        clearConfirmDelete();
                    });
                    expLbl.appendChild(expCb);
                    expLbl.appendChild(el('span', '', '默认展开'));
                    metaRow.appendChild(expLbl);

                    card.appendChild(metaRow);

                    const filesBox = el('div', 'env-editor-files');
                    const fList = Array.isArray(grp.files) ? grp.files : [];
                    fList.forEach((fObj, fIdx) => {
                        const fRow = el('div', 'env-editor-file-row');

                        const fInput = el('input', 'field-input mono');
                        fInput.type = 'text';
                        fInput.style.flex = '1';
                        fInput.style.minWidth = '180px';
                        fInput.style.height = '28px';
                        fInput.maxLength = 50;
                        fInput.autocomplete = 'off';
                        fInput.spellcheck = false;
                        fInput.placeholder = '文件名（如 2800.txt）';
                        fInput.value = fObj.name || '';
                        fInput.addEventListener('input', () => {
                            fObj.name = fInput.value;
                            clearConfirmDelete();
                            if (!conflictReloadMode) errorLine.hidden = true;
                        });
                        fInput.addEventListener('blur', () => {
                            const trimmed = fInput.value.trim();
                            if (trimmed && !trimmed.toLowerCase().endsWith('.txt')) {
                                const completed = `${trimmed}.txt`;
                                if (completed.length <= 50) {
                                    fInput.value = completed;
                                    fObj.name = completed;
                                }
                            } else if (trimmed !== fInput.value) {
                                fInput.value = trimmed;
                                fObj.name = trimmed;
                            }
                        });
                        fRow.appendChild(fInput);

                        const canDefault = grp.batch === 'default';
                        const defLbl = el('label', `env-editor-chk${canDefault ? '' : ' is-disabled'}`);
                        const defCb = document.createElement('input');
                        defCb.type = 'checkbox';
                        defCb.disabled = !canDefault;
                        defCb.checked = canDefault && Boolean(fObj.isDefault);
                        defCb.addEventListener('change', () => {
                            fObj.isDefault = defCb.checked;
                            clearConfirmDelete();
                            if (!conflictReloadMode) errorLine.hidden = true;
                        });
                        defLbl.appendChild(defCb);
                        defLbl.appendChild(el('span', '', '默认'));
                        fRow.appendChild(defLbl);

                        const varLbl = el('label', 'env-editor-chk');
                        const varCb = document.createElement('input');
                        varCb.type = 'checkbox';
                        varCb.checked = Boolean(fObj.variant);
                        varCb.addEventListener('change', () => {
                            fObj.variant = varCb.checked;
                            clearConfirmDelete();
                        });
                        varLbl.appendChild(varCb);
                        varLbl.appendChild(el('span', '', '变体'));
                        fRow.appendChild(varLbl);

                        const fMove = el('span', 'row-move-btns');
                        const fUp = el('button', 'btn-row-act', '↑');
                        fUp.type = 'button';
                        fUp.title = '上移文件';
                        fUp.disabled = fIdx === 0;
                        fUp.addEventListener('click', () => {
                            if (fIdx <= 0) return;
                            confirmDeleteGroupIdx = -1;
                            const tmp = fList[fIdx - 1];
                            fList[fIdx - 1] = fList[fIdx];
                            fList[fIdx] = tmp;
                            renderGroups({ type: 'file', gIdx, fIdx: fIdx - 1 });
                        });

                        const fDown = el('button', 'btn-row-act', '↓');
                        fDown.type = 'button';
                        fDown.title = '下移文件';
                        fDown.disabled = fIdx === fList.length - 1;
                        fDown.addEventListener('click', () => {
                            if (fIdx >= fList.length - 1) return;
                            confirmDeleteGroupIdx = -1;
                            const tmp = fList[fIdx + 1];
                            fList[fIdx + 1] = fList[fIdx];
                            fList[fIdx] = tmp;
                            renderGroups({ type: 'file', gIdx, fIdx: fIdx + 1 });
                        });

                        const fDel = el('button', 'btn-row-act', '×');
                        fDel.type = 'button';
                        fDel.title = '删除文件';
                        fDel.addEventListener('click', () => {
                            confirmDeleteGroupIdx = -1;
                            fList.splice(fIdx, 1);
                            if (!conflictReloadMode) errorLine.hidden = true;
                            renderGroups();
                        });

                        fMove.appendChild(fUp);
                        fMove.appendChild(fDown);
                        fMove.appendChild(fDel);
                        fRow.appendChild(fMove);

                        filesBox.appendChild(fRow);

                        if (focusTarget && focusTarget.type === 'file' && focusTarget.gIdx === gIdx && focusTarget.fIdx === fIdx) {
                            setTimeout(() => fInput.focus(), 0);
                        }
                    });

                    const addFileBtn = el('button', 'btn-secondary', '＋ 添加文件');
                    addFileBtn.type = 'button';
                    addFileBtn.style.alignSelf = 'flex-start';
                    addFileBtn.disabled = fList.length >= 40 || totalFilesCount >= 200;
                    addFileBtn.addEventListener('click', () => {
                        if (fList.length >= 40 || totalFilesCount >= 200) return;
                        confirmDeleteGroupIdx = -1;
                        fList.push({ name: '', isDefault: false, variant: false });
                        if (!conflictReloadMode) errorLine.hidden = true;
                        renderGroups({ type: 'file', gIdx, fIdx: fList.length - 1 });
                    });
                    filesBox.appendChild(addFileBtn);

                    card.appendChild(filesBox);
                    groupsWrap.appendChild(card);

                    if (focusTarget && focusTarget.type === 'group' && focusTarget.gIdx === gIdx) {
                        setTimeout(() => gNameInput.focus(), 0);
                    }
                });

                addGroupBtn.disabled = groups.length >= 10;
            };

            addGroupBtn.addEventListener('click', () => {
                if (groups.length >= 10) return;
                confirmDeleteGroupIdx = -1;
                groups.push({
                    id: makeGroupId(),
                    name: '',
                    batch: 'all',
                    expanded: false,
                    files: [{ name: '', isDefault: false, variant: false }]
                });
                if (!conflictReloadMode) errorLine.hidden = true;
                renderGroups({ type: 'group', gIdx: groups.length - 1 });
            });

            renderGroups();

            dlgRef = UI.dialog.open({
                title: '编辑环境文件列表',
                width: 720,
                body: [intro, groupsWrap, toolbar, auditGrid, errorLine],
                leftActions: [
                    {
                        label: '恢复内置默认',
                        keepOpen: true,
                        onClick: () => {
                            confirmDeleteGroupIdx = -1;
                            groups = this._getBuiltinEnvGroups();
                            if (!conflictReloadMode) errorLine.hidden = true;
                            renderGroups();
                            return false;
                        }
                    },
                    {
                        label: '修改记录',
                        keepOpen: true,
                        onClick: () => {
                            UI.settingsHistoryDialog({
                                title: '环境文件列表修改记录',
                                history: this.settingsHistory,
                                section: 'envGroups',
                                sectionLabel: '环境文件列表'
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
                                    this.envGroupsSec = fresh.sections.envGroups || null;
                                    this.settingsHistory = Array.isArray(fresh.history) ? fresh.history : [];
                                    this.settingsSource = 'server';
                                    this._renderEnvironmentGroups();

                                    baseRevision = this.envGroupsSec ? (this.envGroupsSec.revision || 0) : 0;
                                    groups = deepClone(this._getEffectiveEnvGroups());
                                    confirmDeleteGroupIdx = -1;
                                    conflictReloadMode = false;
                                    errorLine.hidden = true;
                                    if (dlgRef && dlgRef.primaryBtn) {
                                        dlgRef.primaryBtn.textContent = '保存';
                                        dlgRef.primaryBtn.title = '';
                                    }
                                    renderGroups();
                                    UI.toast('已重新载入最新环境文件列表', 'info');
                                } finally {
                                    if (dlgRef && dlgRef.primaryBtn) dlgRef.primaryBtn.disabled = false;
                                }
                                return false;
                            }

                            if (!groups.length || groups.length > 10) {
                                errorLine.textContent = '最多 10 个分组 / 每组最多 40 个文件 / 合计最多 200 个文件';
                                errorLine.hidden = false;
                                return false;
                            }

                            const seenGroupNames = new Set();
                            const seenFiles = new Set();
                            let totalFiles = 0;
                            const cleanedPayloadGroups = [];

                            for (let gIdx = 0; gIdx < groups.length; gIdx += 1) {
                                const gNum = gIdx + 1;
                                const grp = groups[gIdx];
                                const gname = String(grp.name || '').trim();
                                if (!gname) {
                                    errorLine.textContent = `分组 ${gNum} 名称为空`;
                                    errorLine.hidden = false;
                                    return false;
                                }
                                const gKey = gname.toLowerCase();
                                if (seenGroupNames.has(gKey)) {
                                    errorLine.textContent = `分组名称 ${gname} 重复`;
                                    errorLine.hidden = false;
                                    return false;
                                }
                                seenGroupNames.add(gKey);

                                const rawFiles = Array.isArray(grp.files) ? grp.files : [];
                                if (rawFiles.length === 0) {
                                    errorLine.textContent = `分组 ${gNum} 至少需要 1 个文件`;
                                    errorLine.hidden = false;
                                    return false;
                                }
                                if (rawFiles.length > 40) {
                                    errorLine.textContent = '最多 10 个分组 / 每组最多 40 个文件 / 合计最多 200 个文件';
                                    errorLine.hidden = false;
                                    return false;
                                }
                                totalFiles += rawFiles.length;
                                if (totalFiles > 200) {
                                    errorLine.textContent = '最多 10 个分组 / 每组最多 40 个文件 / 合计最多 200 个文件';
                                    errorLine.hidden = false;
                                    return false;
                                }

                                const cleanedFiles = [];
                                let defaultCnt = 0;
                                for (let fIdx = 0; fIdx < rawFiles.length; fIdx += 1) {
                                    const fNum = fIdx + 1;
                                    const fObj = rawFiles[fIdx];
                                    const fname = String((fObj && fObj.name) || '').trim();
                                    if (!fname || fname.length > 50 || fname.includes('..') || !/^[A-Za-z0-9][A-Za-z0-9._()\- ]*\.txt$/i.test(fname)) {
                                        errorLine.textContent = `分组 ${gNum} 第 ${fNum} 行文件名不合法（需以字母或数字开头、以 .txt 结尾、不含 ..、不超过 50 字符）`;
                                        errorLine.hidden = false;
                                        return false;
                                    }
                                    const fKey = fname.toLowerCase();
                                    if (seenFiles.has(fKey)) {
                                        errorLine.textContent = `文件 ${fname} 在多个分组中重复`;
                                        errorLine.hidden = false;
                                        return false;
                                    }
                                    seenFiles.add(fKey);

                                    const isDef = grp.batch === 'default' && Boolean(fObj.isDefault);
                                    if (isDef) defaultCnt += 1;
                                    cleanedFiles.push({
                                        name: fname,
                                        isDefault: isDef,
                                        variant: Boolean(fObj.variant)
                                    });
                                }

                                if (grp.batch === 'default' && defaultCnt < 1) {
                                    errorLine.textContent = `分组 ${gNum} 使用 Select Default，至少勾选 1 个默认文件`;
                                    errorLine.hidden = false;
                                    return false;
                                }

                                cleanedPayloadGroups.push({
                                    id: grp.id || makeGroupId(),
                                    name: gname,
                                    batch: grp.batch === 'default' ? 'default' : 'all',
                                    expanded: Boolean(grp.expanded),
                                    files: cleanedFiles
                                });
                            }

                            const modVal = modInput.value.trim();
                            const rsnVal = rsnInput.value.trim();
                            if (!modVal || !rsnVal) {
                                errorLine.textContent = '请填写修改人和原因';
                                errorLine.hidden = false;
                                return false;
                            }

                            const payload = {
                                section: 'envGroups',
                                value: cleanedPayloadGroups,
                                baseRevision,
                                modifier: modVal,
                                reason: rsnVal
                            };
                            if (baseRevision === 0) {
                                payload.previousValue = this._getBuiltinEnvGroups();
                            }

                            if (dlgRef && dlgRef.primaryBtn) dlgRef.primaryBtn.disabled = true;
                            try {
                                const res = await this.api.saveSettings(payload);
                                UI.storage.setString('lastModifierName', modVal);
                                this.envGroupsSec = {
                                    revision: res.revision,
                                    updatedAt: res.updatedAt,
                                    updatedBy: res.updatedBy,
                                    reason: res.reason,
                                    value: res.value
                                };
                                if (Array.isArray(res.history)) {
                                    this.settingsHistory = res.history;
                                }
                                this._renderEnvironmentGroups();
                                UI.toast('环境文件列表已更新', 'success');
                                UI.dialog.close();
                                return true;
                            } catch (err) {
                                if (err && err.status === 409) {
                                    const cur = err.current || {};
                                    const who = cur.updatedBy || '其他成员';
                                    const when = UI.shortDateTime(cur.updatedAt) || '刚刚';
                                    const why = cur.reason || '未填写';
                                    errorLine.textContent = `${who} 于 ${when} 已修改环境文件列表（原因：${why}），为避免覆盖，请重新载入后再编辑（点击下方按钮重新载入将放弃本次修改）`;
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

        _getPredefinedFiles() {
            return Array.from(this.els.environmentSelector.querySelectorAll('input[type="checkbox"][data-file]'))
                .map(cb => cb.dataset.file);
        }

        _syncFileSelectionFromCheckboxes() {
            const predefinedLower = new Set(this._getPredefinedFiles().map(f => f.toLowerCase()));
            const checked = Array.from(this.els.environmentSelector.querySelectorAll('input[type="checkbox"][data-file]:checked'))
                .map(cb => cb.dataset.file);
            const custom = this.selectedFiles.filter(f => !predefinedLower.has(String(f || '').toLowerCase()));
            this.selectedFiles = Array.from(new Set([...checked, ...custom]));
            this._updateFileSummary();
            this._validateCustomFileInput();
            this._updateStatsAndValidation();
        }

        _updateFileSummary() {
            const count = this.selectedFiles.length;
            this.els.selectedFilesCount.textContent = String(count);
            this.els.btnClearAllFiles.hidden = count === 0;

            const box = this.els.selectedFiles;
            box.textContent = '';
            if (count === 0) {
                box.appendChild(el('span', 'field-note', '还没有选择文件'));
                return;
            }

            this.selectedFiles.forEach(file => {
                const tok = el('span', 'rule-token');
                tok.appendChild(el('span', '', file));
                const rm = el('button', 'rule-rm', '×');
                rm.type = 'button';
                rm.title = '移除';
                rm.addEventListener('click', () => {
                    this.selectedFiles = this.selectedFiles.filter(f => f !== file);
                    this.els.environmentSelector.querySelectorAll('input[type="checkbox"][data-file]').forEach(cb => {
                        if (cb.dataset.file === file) cb.checked = false;
                    });
                    this._updateFileSummary();
                    this._validateCustomFileInput();
                    this._updateStatsAndValidation();
                });
                tok.appendChild(rm);
                box.appendChild(tok);
            });
        }

        _isValidCustomFileName(fileName) {
            if (!fileName || fileName.length > 50 || fileName.includes('..')) return false;
            if (!/^[A-Za-z0-9][A-Za-z0-9._()\- ]*\.txt$/i.test(fileName)) return false;
            const lower = fileName.toLowerCase();
            if (this._getPredefinedFiles().some(f => f.toLowerCase() === lower)) return false;
            if (this.selectedFiles.some(f => f.toLowerCase() === lower)) return false;
            return true;
        }

        _validateCustomFileInput() {
            let val = this.els.customFileName.value.trim();
            if (val && !val.toLowerCase().endsWith('.txt')) val += '.txt';
            this.els.btnAddCustomFile.disabled = !this._isValidCustomFileName(val);
        }

        _addCustomFile() {
            let val = this.els.customFileName.value.trim();
            if (val && !val.toLowerCase().endsWith('.txt')) val += '.txt';
            if (!this._isValidCustomFileName(val)) {
                UI.toast('文件名无效、超长或已存在', 'error');
                return;
            }
            this.selectedFiles.push(val);
            this.els.customFileName.value = '';
            this._updateFileSummary();
            this._validateCustomFileInput();
            this._updateStatsAndValidation();
            UI.toast(`已添加自定义文件：${val}`, 'success');
        }

        /* ==================== Generate / Download / Save to Server (Section 9.9) ==================== */
        _downloadLocal(content, fileName) {
            const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }

        async _generateFiles() {
            const content = this._generateYaml();
            if (!content || this.selectedFiles.length === 0) return;

            const locRadio = document.querySelector('input[name="saveLocation"]:checked');
            const saveLoc = locRadio ? locRadio.value : 'server';

            this.els.btnGenerate.disabled = true;
            this.els.btnGenerate.textContent = 'Generating...';

            const byteSize = new Blob([content]).size;
            const results = [];

            try {
                for (const fileName of this.selectedFiles) {
                    if (saveLoc === 'local') {
                        this._downloadLocal(content, fileName);
                        results.push({
                            fileName,
                            originalFileName: fileName,
                            success: true,
                            fileSize: byteSize,
                            message: '已下载'
                        });
                    } else {
                        try {
                            const res = await this.api.saveGeneratedFile(fileName, content);
                            results.push({
                                fileName: res.fileName || fileName,
                                originalFileName: fileName,
                                renamed: Boolean(res.renamed),
                                success: true,
                                fileSize: res.fileSize || byteSize,
                                message: res.warning ? res.warning : (res.message || '已保存')
                            });
                        } catch (err) {
                            results.push({
                                fileName,
                                originalFileName: fileName,
                                success: false,
                                message: err.message || '保存失败'
                            });
                        }
                    }
                }
                this._showBatchResultDialog(results, saveLoc);
            } finally {
                this.els.btnGenerate.textContent = 'Generate TXT Files';
                this._updateStatsAndValidation();
            }
        }

        _showBatchResultDialog(results, saveLoc) {
            const okCount = results.filter(r => r.success).length;
            const total = results.length;
            const verb = saveLoc === 'local' ? '下载' : '保存';

            const banner = el(
                'div',
                `result-banner ${okCount === total ? 'ok' : 'warn'}`,
                `成功${verb} ${okCount} / ${total} 个文件`
            );

            const list = el('div', '');
            list.style.display = 'flex';
            list.style.flexDirection = 'column';
            list.style.gap = '6px';

            results.forEach(r => {
                const row = el('div', 'manage-row');
                const title = r.renamed && r.originalFileName ? `${r.originalFileName} → ${r.fileName}` : r.fileName;
                row.appendChild(el('strong', 'mono', title));
                const detail = r.success ? `${r.message} (${formatFileSize(r.fileSize)})` : r.message;
                const metaSpan = el('span', 'ac-meta', detail);
                if (!r.success) metaSpan.style.color = 'var(--warn-fg)';
                row.appendChild(metaSpan);
                list.appendChild(row);
            });

            UI.dialog.open({
                title: okCount === total ? 'TXT 文件生成完成' : '生成完成，部分失败',
                body: [banner, list],
                actions: [{ label: '确定', kind: 'primary' }]
            });
        }

        /* ==================== Event Binding & Keyboard (Section 9.11 & 18.4.3) ==================== */
        _bindEvents() {
            this.els.btnToggleLeft.addEventListener('click', () => {
                this.els.app.classList.toggle('left-collapsed');
            });

            this.els.btnToggleRight.addEventListener('click', () => {
                this.els.app.classList.toggle('right-collapsed');
            });
            this.els.btnCloseRight.addEventListener('click', () => {
                this.els.app.classList.add('right-collapsed');
            });

            this.els.btnOpenPalette.addEventListener('click', () => this.palette.open());

            if (this.els.btnArgsAddHint) {
                this.els.btnArgsAddHint.addEventListener('click', () => {
                    this.composer.focus();
                    this.composer.flashAttention();
                });
            }

            if (this.els.btnSaveSnippet) {
                this.els.btnSaveSnippet.addEventListener('click', () => this._openSaveSnippetDialog());
            }

            if (this.els.btnEditEnvFiles) {
                this.els.btnEditEnvFiles.addEventListener('click', () => this._openEditEnvFilesDialog());
            }

            if (this.els.btnSnippetMore) {
                this.els.btnSnippetMore.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const rest = this.snippets.slice(5);
                    const options = rest.map(snp => ({
                        code: snp.name,
                        meta: `${(snp.args || []).length} 条`,
                        onSelect: () => this._applySnippet(snp)
                    }));
                    options.push({
                        code: '管理…',
                        meta: `${this.snippets.length} 组`,
                        onSelect: () => this._openManageSnippetsDialog()
                    });
                    UI.popover.open(this.els.btnSnippetMore, {
                        title: '常用参数组',
                        options
                    });
                });
            }

            this.els.btnRefreshConfigs.addEventListener('click', async () => {
                await Promise.all([
                    this.loadConfigs(),
                    this.loadSnippets(),
                    this.loadSettings()
                ]);
                this._updateApiStatus(this.configsOnline);
                this._renderEnvironmentGroups();
                this._renderConfigList();
                this._renderSnippetBar();
                this._renderArgsAndPreview();
                UI.toast('配置列表已刷新', 'info');
            });

            this.els.cfgSearch.addEventListener('input', () => {
                this.searchTerm = this.els.cfgSearch.value;
                this.els.btnClearCfgSearch.hidden = !this.searchTerm;
                this._renderConfigList();
            });
            this.els.btnClearCfgSearch.addEventListener('click', () => {
                this.els.cfgSearch.value = '';
                this.searchTerm = '';
                this.els.btnClearCfgSearch.hidden = true;
                this._renderConfigList();
            });

            this.els.cfgSort.addEventListener('change', () => {
                const [by, ord] = this.els.cfgSort.value.split(':');
                this.sortBy = by;
                this.sortOrder = ord;
                this._renderConfigList();
            });

            ['ftpPath', 'patchPath', 'ftpRing', 'fileType'].forEach(id => {
                this.els[id].addEventListener('input', () => this._renderArgsAndPreview());
                this.els[id].addEventListener('change', () => this._renderArgsAndPreview());
            });

            // Environment accordion & batch select
            this.els.environmentSelector.addEventListener('click', (e) => {
                const toggleBtn = e.target.closest('[data-env-toggle]');
                if (toggleBtn) {
                    const grp = toggleBtn.closest('.env-group');
                    const body = grp.querySelector('.env-body');
                    const caret = toggleBtn.querySelector('.env-caret');
                    const willOpen = body.hidden;
                    body.hidden = !willOpen;
                    caret.textContent = willOpen ? '▾' : '▸';
                    return;
                }

                const batchBtn = e.target.closest('[data-env-batch]');
                if (batchBtn) {
                    const env = batchBtn.dataset.envBatch;
                    const grp = batchBtn.closest('.env-group');
                    const body = grp.querySelector('.env-body');
                    const caret = grp.querySelector('.env-caret');
                    body.hidden = false;
                    caret.textContent = '▾';

                    const cbs = Array.from(grp.querySelectorAll('input[type="checkbox"][data-file]'));
                    const grpCfg = this._getEffectiveEnvGroups().find(g => g.id === env);
                    const batchMode = grpCfg ? grpCfg.batch : 'all';
                    if (batchMode === 'default') {
                        const defCbs = cbs.filter(cb => cb.dataset.isDefault === '1');
                        const allDefChecked = defCbs.length > 0 && defCbs.every(cb => cb.checked);
                        cbs.forEach(cb => { cb.checked = false; });
                        if (!allDefChecked) defCbs.forEach(cb => { cb.checked = true; });
                    } else {
                        const allChecked = cbs.length > 0 && cbs.every(cb => cb.checked);
                        cbs.forEach(cb => { cb.checked = !allChecked; });
                    }
                    this._syncFileSelectionFromCheckboxes();
                }
            });

            this.els.environmentSelector.addEventListener('change', (e) => {
                if (e.target.matches('input[type="checkbox"][data-file]')) {
                    this._syncFileSelectionFromCheckboxes();
                }
            });

            this.els.customFileName.addEventListener('input', () => this._validateCustomFileInput());
            this.els.customFileName.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    this._addCustomFile();
                }
            });
            this.els.btnAddCustomFile.addEventListener('click', () => this._addCustomFile());

            this.els.btnClearAllFiles.addEventListener('click', () => {
                this.selectedFiles = [];
                this.els.environmentSelector.querySelectorAll('input[type="checkbox"][data-file]').forEach(cb => {
                    cb.checked = false;
                });
                this._updateFileSummary();
                this._validateCustomFileInput();
                this._updateStatsAndValidation();
            });

            this.els.btnCopyYaml.addEventListener('click', () => {
                if (this.yamlContent) UI.copyText(this.yamlContent, 'YAML 预览已复制');
            });

            if (this.els.btnTxtDurationHelp && this.els.txtDurationHelpNote) {
                this.els.btnTxtDurationHelp.addEventListener('click', () => {
                    this.durationHelpOpen = !this.durationHelpOpen;
                    this.els.txtDurationHelpNote.hidden = !this.durationHelpOpen;
                    this.els.btnTxtDurationHelp.setAttribute('aria-expanded', this.durationHelpOpen ? 'true' : 'false');
                });
            }

            if (this.els.txtDurationIncludeUpgrade) {
                this.els.txtDurationIncludeUpgrade.addEventListener('change', () => {
                    this.durationIncludeUpgrade = Boolean(this.els.txtDurationIncludeUpgrade.checked);
                    UI.storage.setString(DURATION_UPGRADE_KEY, this.durationIncludeUpgrade ? 'true' : 'false');
                    this._renderTxtDurationBox();
                });
            }

            if (this.els.txtDurationCrossEnv) {
                this.els.txtDurationCrossEnv.addEventListener('change', () => {
                    this.durationCrossEnv = Boolean(this.els.txtDurationCrossEnv.checked);
                    this._renderTxtDurationBox();
                });
            }

            window.addEventListener('storage', (e) => {
                if (e.key === DURATION_UPGRADE_KEY) {
                    this.durationIncludeUpgrade = UI.storage.getString(DURATION_UPGRADE_KEY, 'true') !== 'false';
                    this._renderTxtDurationBox();
                } else if (e.key === RECENT_COLLAPSED_KEY) {
                    this.recentCollapsedPref = UI.storage.getString(RECENT_COLLAPSED_KEY, '');
                    this._renderConfigList();
                }
            });

            this.els.btnGenerate.addEventListener('click', () => this._generateFiles());

            document.addEventListener('keydown', (e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    if (this.yamlContent) UI.copyText(this.yamlContent, 'YAML 预览已复制');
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
                    this.els.app.classList.remove('left-collapsed');
                    this.els.cfgSearch.focus();
                    this.els.cfgSearch.select();
                }
            });
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        window.txtGeneratorApp = new TxtConfigGenerator();
    });
})();
