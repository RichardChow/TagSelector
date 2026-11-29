/**
 * TagSelector Shared UI Primitives & Components (Composer Workbench).
 * Exposes window.UI for tag-selector.html and txt-generator.html.
 * Pure vanilla JS, zero external dependencies, strict textContent rendering.
 */
(function (global) {
    'use strict';

    const SVG_NS = 'http://www.w3.org/2000/svg';
    const THEME_KEY = 'ts.theme';
    const HIDE_HINT_KEY = 'ts.hideShortcutHint';

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    function chevronSvg(expanded) {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 16 16');
        svg.setAttribute('width', '12');
        svg.setAttribute('height', '12');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.8');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        const p = document.createElementNS(SVG_NS, 'path');
        p.setAttribute('d', expanded ? 'M4 6l4 4 4-4' : 'M6 4l4 4-4 4');
        svg.appendChild(p);
        return svg;
    }

    function formatTimeAgo(isoString) {
        if (!isoString) return '';
        const date = new Date(isoString);
        const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
        if (Number.isNaN(diffSec) || diffSec < 0) return date.toLocaleString();
        if (diffSec < 60) return '刚刚';
        const m = Math.floor(diffSec / 60);
        if (m < 60) return `${m} 分钟前`;
        const h = Math.floor(m / 60);
        if (h < 24) return `${h} 小时前`;
        const d = Math.floor(h / 24);
        if (d < 30) return `${d} 天前`;
        return date.toLocaleDateString();
    }

    function shortDate(isoString) {
        if (!isoString) return '';
        const d = new Date(isoString);
        if (Number.isNaN(d.getTime())) return String(isoString).slice(0, 10);
        return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function shortDateTime(isoString) {
        if (!isoString) return '';
        const d = new Date(isoString);
        if (Number.isNaN(d.getTime())) return String(isoString).slice(0, 16).replace('T', ' ');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        const hh = String(d.getHours()).padStart(2, '0');
        const mi = String(d.getMinutes()).padStart(2, '0');
        return `${mm}-${dd} ${hh}:${mi}`;
    }

    /* ==================== Safe Storage Wrapper ==================== */
    function getArea(area) {
        try {
            return area === 'session' ? global.sessionStorage : global.localStorage;
        } catch (_) {
            return null;
        }
    }

    const storage = {
        getJSON(key, fallback, area) {
            try {
                const store = getArea(area);
                if (!store) return fallback;
                const raw = store.getItem(key);
                return raw ? JSON.parse(raw) : fallback;
            } catch (_) {
                return fallback;
            }
        },
        setJSON(key, value, area) {
            try {
                const store = getArea(area);
                if (store) store.setItem(key, JSON.stringify(value));
            } catch (_) {}
        },
        getString(key, fallback, area) {
            try {
                const store = getArea(area);
                if (!store) return fallback;
                const val = store.getItem(key);
                return val !== null ? val : fallback;
            } catch (_) {
                return fallback;
            }
        },
        setString(key, value, area) {
            try {
                const store = getArea(area);
                if (store) store.setItem(key, String(value));
            } catch (_) {}
        },
        remove(key, area) {
            try {
                const store = getArea(area);
                if (store) store.removeItem(key);
            } catch (_) {}
        }
    };

    /* ==================== Theme Controller ==================== */
    const theme = {
        current() {
            const explicit = document.documentElement.getAttribute('data-theme');
            if (explicit === 'light' || explicit === 'dark') return explicit;
            return (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches)
                ? 'dark'
                : 'light';
        },
        init(toggleButtonEl) {
            const saved = storage.getString(THEME_KEY, '');
            if (saved === 'light' || saved === 'dark') {
                document.documentElement.setAttribute('data-theme', saved);
            }
            if (toggleButtonEl) {
                toggleButtonEl.addEventListener('click', () => {
                    const next = theme.current() === 'dark' ? 'light' : 'dark';
                    document.documentElement.setAttribute('data-theme', next);
                    storage.setString(THEME_KEY, next);
                });
            }
        }
    };

    /* ==================== Shortcut Hint Strip ==================== */
    const shortcutStrip = {
        init(stripEl, dismissBtnEl) {
            if (!stripEl) return;
            if (storage.getString(HIDE_HINT_KEY, '') === '1') {
                stripEl.hidden = true;
            }
            if (dismissBtnEl) {
                dismissBtnEl.addEventListener('click', () => {
                    stripEl.hidden = true;
                    storage.setString(HIDE_HINT_KEY, '1');
                });
            }
        }
    };

    /* ==================== Toast Feedback ==================== */
    function toast(message, _type) {
        let wrap = document.getElementById('toastWrap');
        if (!wrap) {
            wrap = el('div', 'toast-wrap');
            wrap.id = 'toastWrap';
            document.body.appendChild(wrap);
        }
        const item = el('div', 'toast-msg', message);
        wrap.appendChild(item);
        setTimeout(() => {
            if (item.parentNode) item.remove();
        }, 2400);
    }

    /* ==================== Dialog Controller ==================== */
    let dialogBound = false;

    function ensureDialogElements() {
        let backdrop = document.getElementById('dialogBackdrop');
        if (!backdrop) {
            backdrop = el('div', 'modal-backdrop');
            backdrop.id = 'dialogBackdrop';
            backdrop.hidden = true;
            document.body.appendChild(backdrop);
        }
        let card = backdrop.querySelector('.modal-card');
        if (!card) {
            backdrop.textContent = '';
            card = el('div', 'modal-card');
            card.setAttribute('role', 'dialog');
            card.setAttribute('aria-modal', 'true');

            const head = el('div', 'dialog-head');
            const titleEl = el('span', 'dialog-title');
            const closeBtn = el('button', 'btn-icon dialog-close-btn', '×');
            closeBtn.type = 'button';
            closeBtn.setAttribute('aria-label', '关闭');
            closeBtn.addEventListener('click', () => dialog.close());
            head.appendChild(titleEl);
            head.appendChild(closeBtn);

            const bodyEl = el('div', 'dialog-body');
            const footEl = el('div', 'dialog-foot');

            card.appendChild(head);
            card.appendChild(bodyEl);
            card.appendChild(footEl);
            backdrop.appendChild(card);
        }

        if (!dialogBound) {
            dialogBound = true;
            backdrop.addEventListener('click', (e) => {
                if (e.target === backdrop) dialog.close();
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && dialog.isOpen()) {
                    dialog.close();
                }
            });
        }

        return {
            backdrop,
            card,
            titleEl: card.querySelector('.dialog-title'),
            bodyEl: card.querySelector('.dialog-body'),
            footEl: card.querySelector('.dialog-foot')
        };
    }

    const dialog = {
        open(opts) {
            const o = opts || {};
            const dom = ensureDialogElements();
            dom.card.style.width = o.width ? (typeof o.width === 'number' ? `${o.width}px` : o.width) : '';
            dom.titleEl.textContent = o.title || '';
            dom.bodyEl.textContent = '';
            dom.footEl.textContent = '';

            if (Array.isArray(o.body)) {
                o.body.forEach(n => { if (n) dom.bodyEl.appendChild(n); });
            } else if (o.body) {
                dom.bodyEl.appendChild(o.body);
            }

            if (Array.isArray(o.leftActions) && o.leftActions.length) {
                const leftWrap = el('div', 'dialog-foot-left');
                o.leftActions.forEach(act => {
                    const btn = el('button', 'btn-secondary', act.label || '');
                    btn.type = 'button';
                    btn.addEventListener('click', async () => {
                        let res = true;
                        if (typeof act.onClick === 'function') {
                            res = await act.onClick();
                        }
                        if (res !== false && !act.keepOpen) {
                            dialog.close();
                        }
                    });
                    leftWrap.appendChild(btn);
                });
                dom.footEl.appendChild(leftWrap);
            }

            const actions = Array.isArray(o.actions) && o.actions.length
                ? o.actions
                : [{ label: '确定', kind: 'primary' }];

            let primaryBtn = null;
            actions.forEach(act => {
                const isPrimary = act.kind === 'primary';
                const btn = el('button', isPrimary ? 'btn-primary' : 'btn-secondary', act.label || '确定');
                btn.type = 'button';
                if (isPrimary) primaryBtn = btn;
                btn.addEventListener('click', async () => {
                    let res = true;
                    if (typeof act.onClick === 'function') {
                        res = await act.onClick();
                    }
                    if (res !== false && !act.keepOpen) {
                        dialog.close();
                    }
                });
                dom.footEl.appendChild(btn);
            });

            dom.backdrop.hidden = false;

            const firstInput = dom.bodyEl.querySelector('input:not([type="hidden"]), textarea, select');
            if (firstInput) {
                firstInput.focus();
            } else if (primaryBtn) {
                primaryBtn.focus();
            }
            return { primaryBtn, footEl: dom.footEl, bodyEl: dom.bodyEl };
        },
        close() {
            const backdrop = document.getElementById('dialogBackdrop');
            if (backdrop) backdrop.hidden = true;
        },
        isOpen() {
            const backdrop = document.getElementById('dialogBackdrop');
            return Boolean(backdrop && !backdrop.hidden);
        }
    };

    /* ==================== 3-Tier Clipboard Copy ==================== */
    async function copyText(text, successMessage) {
        if (!text) return false;
        const okMsg = successMessage || '已复制到剪贴板';

        if (global.navigator && global.navigator.clipboard && global.isSecureContext) {
            try {
                await global.navigator.clipboard.writeText(text);
                toast(okMsg, 'success');
                return true;
            } catch (_) {
                // fall through
            }
        }

        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        let copied = false;
        try {
            copied = document.execCommand('copy');
        } catch (_) {
            copied = false;
        }
        document.body.removeChild(ta);

        if (copied) {
            toast(okMsg, 'success');
            return true;
        }

        const hint = el('p', 'field-note', '当前环境剪贴板受限，请按 Ctrl+C / Cmd+C 复制以下内容：');
        const manualTa = el('textarea', 'field-textarea mono');
        manualTa.rows = 7;
        manualTa.readOnly = true;
        manualTa.value = text;
        dialog.open({
            title: '手动复制内容',
            body: [hint, manualTa],
            actions: [{ label: '完成', kind: 'primary' }]
        });
        manualTa.focus();
        manualTa.select();
        return false;
    }

    /* ==================== Anchored Context Popover ==================== */
    let popoverBound = false;

    function ensurePopoverEl() {
        let pop = document.getElementById('popover');
        if (!pop) {
            pop = el('div', 'context-popover');
            pop.id = 'popover';
            pop.hidden = true;
            document.body.appendChild(pop);
        }
        if (!popoverBound) {
            popoverBound = true;
            document.addEventListener('click', (e) => {
                if (!pop.hidden && !pop.contains(e.target)) {
                    popover.close();
                }
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && !pop.hidden) {
                    popover.close();
                }
            });
        }
        return pop;
    }

    const popover = {
        open(anchorEl, spec) {
            if (!anchorEl || !spec) return;
            const pop = ensurePopoverEl();
            pop.textContent = '';

            if (spec.title) pop.appendChild(el('div', 'pop-title', spec.title));
            if (spec.subtitle) pop.appendChild(el('div', 'pop-sub', spec.subtitle));

            (spec.options || []).forEach(opt => {
                const btn = el('button', 'pop-opt');
                btn.type = 'button';
                btn.appendChild(el('code', '', opt.code || ''));
                if (opt.meta) btn.appendChild(el('span', 'pop-meta', opt.meta));
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    popover.close();
                    if (typeof opt.onSelect === 'function') opt.onSelect();
                });
                pop.appendChild(btn);
            });

            pop.hidden = false;
            const r = anchorEl.getBoundingClientRect();
            const pr = pop.getBoundingClientRect();
            let left = r.left;
            if (left + pr.width > global.innerWidth - 12) {
                left = Math.max(12, global.innerWidth - pr.width - 12);
            }
            let top = r.bottom + 6;
            if (top + pr.height > global.innerHeight - 12) {
                top = Math.max(12, r.top - pr.height - 6);
            }
            pop.style.left = `${left}px`;
            pop.style.top = `${top}px`;
        },
        close() {
            const pop = document.getElementById('popover');
            if (pop) pop.hidden = true;
        }
    };

    /* ==================== Navigation (Preserves ?api= Query) ==================== */
    const nav = {
        href(pageFile) {
            const search = (global.location && global.location.search) ? global.location.search : '';
            return `${pageFile}${search}`;
        },
        go(pageFile) {
            global.location.href = nav.href(pageFile);
        },
        bindShellLinks(rootEl) {
            const scope = rootEl || document;
            scope.querySelectorAll('a[data-page]').forEach(a => {
                const target = a.getAttribute('data-page');
                if (target) a.setAttribute('href', nav.href(target));
            });
        }
    };

    /* ==================== Shared Rule Composer ==================== */
    class Composer {
        constructor(opts) {
            this.inputEl = opts.inputEl;
            this.tokensEl = opts.tokensEl;
            this.menuEl = opts.menuEl;
            this.submitBtn = opts.submitBtn;
            this.clearBtn = opts.clearBtn;
            this.modeSwitchEl = opts.modeSwitchEl || null;
            this.modePrefixEl = opts.modePrefixEl || null;
            this.placeholders = opts.placeholders || null;
            this.getModel = opts.getModel || (() => null);
            this.showMuted = opts.showMuted || (() => false);
            this.mode = opts.mode || 'selector';
            this.onCommit = opts.onCommit || (() => {});
            this.onCommitBatch = opts.onCommitBatch || null;
            this.onRuleModeChange = opts.onRuleModeChange || null;
            this.onBackspaceEmpty = opts.onBackspaceEmpty || (() => {});
            this.onClear = opts.onClear || (() => {});

            this.ruleMode = 'include';
            this.flashTimer = null;
            this.acItems = [];
            this.acIndex = 0;

            this._bind();
            this._applyRuleModeUI();
        }

        _getBoxEl() {
            return this.tokensEl ? this.tokensEl.closest('.composer-box') : null;
        }

        _bind() {
            const box = this._getBoxEl();
            if (box) {
                box.addEventListener('click', (e) => {
                    if (e.target === box || e.target === this.tokensEl || e.target === this.modePrefixEl) {
                        this.focus();
                    }
                });
            }

            if (this.modeSwitchEl) {
                this.modeSwitchEl.addEventListener('click', (e) => {
                    const btn = e.target.closest('[data-rule-mode]');
                    if (!btn) return;
                    this.setRuleMode(btn.dataset.ruleMode);
                    this.focus();
                });
            }

            if (this.inputEl) {
                this.inputEl.addEventListener('input', () => this._updateAutocomplete());
                this.inputEl.addEventListener('keydown', (e) => this._onKeyDown(e));
                this.inputEl.addEventListener('paste', (e) => this._onPaste(e));
            }

            if (this.submitBtn) {
                this.submitBtn.addEventListener('click', () => {
                    const raw = this.inputEl ? this.inputEl.value.trim() : '';
                    if (raw) this._commit(raw, { verbatim: true });
                });
            }

            if (this.clearBtn) {
                this.clearBtn.addEventListener('click', () => this.onClear());
            }

            document.addEventListener('click', (e) => {
                if (this.menuEl && !this.menuEl.hidden) {
                    const container = this._getBoxEl();
                    if (!container || !container.contains(e.target)) {
                        this.closeMenu();
                    }
                }
            });
        }

        getRuleMode() {
            return this.ruleMode;
        }

        setRuleMode(mode) {
            const next = mode === 'exclude' ? 'exclude' : 'include';
            if (this.ruleMode === next) {
                this._applyRuleModeUI();
                return;
            }
            this.ruleMode = next;
            this._applyRuleModeUI();
            if (typeof this.onRuleModeChange === 'function') {
                this.onRuleModeChange(next);
            }
        }

        toggleRuleMode() {
            this.setRuleMode(this.ruleMode === 'include' ? 'exclude' : 'include');
        }

        _applyRuleModeUI() {
            const isExc = this.ruleMode === 'exclude';
            const box = this._getBoxEl();
            if (box) box.classList.toggle('is-exclude-mode', isExc);
            if (this.modePrefixEl) this.modePrefixEl.hidden = !isExc;
            if (this.modeSwitchEl) {
                this.modeSwitchEl.querySelectorAll('[data-rule-mode]').forEach(btn => {
                    const active = btn.dataset.ruleMode === this.ruleMode;
                    btn.classList.toggle('active', active);
                    btn.setAttribute('aria-checked', active ? 'true' : 'false');
                });
            }
            if (this.placeholders && this.inputEl) {
                const ph = isExc ? this.placeholders.exclude : this.placeholders.include;
                if (ph != null) this.inputEl.placeholder = ph;
            }
        }

        flashAttention() {
            const box = this._getBoxEl();
            if (!box) return;
            if (this.flashTimer) clearTimeout(this.flashTimer);
            box.classList.add('is-attention');
            this.flashTimer = setTimeout(() => {
                box.classList.remove('is-attention');
                this.flashTimer = null;
            }, 900);
        }

        _onPaste(e) {
            const clip = e.clipboardData || global.clipboardData;
            if (!clip || !global.RFEngine || typeof global.RFEngine.parseArgList !== 'function') return;
            const rawText = clip.getData('text/plain') || clip.getData('text') || '';
            if (!rawText) return;

            const hasNewline = /[\r\n]/.test(rawText);
            const items = global.RFEngine.parseArgList(rawText);
            const shouldBatch = items.length >= 2 || (hasNewline && items.length >= 1);
            if (!shouldBatch) return;

            e.preventDefault();
            const prefix = this.ruleMode === 'exclude' ? '--exclude ' : '--include ';
            const lines = items.map(item => item.startsWith('-') ? item : `${prefix}${item}`);

            if (typeof this.onCommitBatch === 'function') {
                const stats = this.onCommitBatch(lines) || { added: 0, skipped: 0 };
                const added = typeof stats.added === 'number' ? stats.added : 0;
                const skipped = typeof stats.skipped === 'number' ? stats.skipped : 0;
                toast(skipped > 0 ? `已加入 ${added} 条，跳过 ${skipped} 条重复` : `已加入 ${added} 条`, 'info');
            } else {
                lines.forEach(line => this.onCommit(line, { verbatim: true }));
            }
        }

        _updateAutocomplete() {
            const val = this.inputEl ? this.inputEl.value : '';
            const trimmed = val.trim();
            if (this.submitBtn) this.submitBtn.disabled = !trimmed;

            if (!this.menuEl) return;
            const model = this.getModel();
            if (!trimmed || !model || !global.RFEngine || typeof global.RFEngine.searchTags !== 'function') {
                this.closeMenu();
                return;
            }

            const flagMatch = trimmed.match(/^(--include|-i|--exclude|-e)\s+(.*)$/i);
            if (trimmed.startsWith('-') && !flagMatch) {
                this.closeMenu();
                return;
            }

            const bodyStr = flagMatch ? flagMatch[2] : trimmed;
            const flagHead = flagMatch ? `${flagMatch[1]} ` : '';

            let prefixPart = flagHead;
            let queryPart = bodyStr;
            const opMatch = bodyStr.match(/^(.*?(?:AND|OR|NOT|&))([A-Za-z0-9_:\-]*)$/);
            if (opMatch) {
                prefixPart = flagHead + opMatch[1];
                queryPart = opMatch[2];
            }

            const entries = global.RFEngine.searchTags(model, queryPart, {
                includeMuted: Boolean(this.showMuted()),
                limit: 8
            });

            this.acItems = entries.map(m => ({
                fullValue: prefixPart + m.display,
                display: m.display,
                category: m.category,
                cases: m.runnableCases
            }));
            this.acIndex = 0;

            if (!this.acItems.length) {
                this.closeMenu();
                return;
            }

            this.menuEl.textContent = '';
            this.acItems.forEach((item, idx) => {
                const row = el('button', `ac-row${idx === 0 ? ' active' : ''}`);
                row.type = 'button';
                row.setAttribute('role', 'option');
                row.appendChild(el('span', 'ac-tag', item.fullValue));
                row.appendChild(el('span', 'ac-meta', `${item.category} · ${item.cases} 用例`));
                row.addEventListener('mousedown', (e) => {
                    e.preventDefault();
                    this._commit(item.fullValue, { verbatim: false });
                });
                this.menuEl.appendChild(row);
            });
            this.menuEl.hidden = false;
        }

        _onKeyDown(e) {
            const menuOpen = Boolean(this.menuEl && !this.menuEl.hidden && this.acItems.length > 0);
            if (e.key === 'ArrowDown' && menuOpen) {
                e.preventDefault();
                this.acIndex = (this.acIndex + 1) % this.acItems.length;
                this._syncMenuHighlight();
            } else if (e.key === 'ArrowUp' && menuOpen) {
                e.preventDefault();
                this.acIndex = (this.acIndex - 1 + this.acItems.length) % this.acItems.length;
                this._syncMenuHighlight();
            } else if (e.key === 'Tab' && menuOpen) {
                e.preventDefault();
                this.inputEl.value = this.acItems[this.acIndex].fullValue;
                this._updateAutocomplete();
            } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                const raw = this.inputEl.value.trim();
                if (!raw) return;
                if (e.shiftKey) {
                    this._commit(raw, { verbatim: true });
                    return;
                }
                if (menuOpen && this.acItems[this.acIndex]) {
                    const chosen = this.acItems[this.acIndex].fullValue;
                    const normFn = global.RFEngine && global.RFEngine.normalizeRF;
                    const same = normFn ? normFn(raw) === normFn(chosen) : raw.toLowerCase() === chosen.toLowerCase();
                    this._commit(same ? raw : chosen, { verbatim: same });
                } else {
                    this._commit(raw, { verbatim: true });
                }
            } else if (e.key === 'Backspace' && !this.inputEl.value) {
                this.onBackspaceEmpty();
            } else if (e.key === 'Escape' && menuOpen) {
                e.stopPropagation();
                this.closeMenu();
            }
        }

        _syncMenuHighlight() {
            if (!this.menuEl) return;
            Array.from(this.menuEl.children).forEach((child, idx) => {
                child.classList.toggle('active', idx === this.acIndex);
                if (idx === this.acIndex) child.scrollIntoView({ block: 'nearest' });
            });
        }

        _commit(value, meta) {
            const trimmed = String(value || '').trim();
            if (!trimmed) return;
            let finalValue = trimmed;
            if (!trimmed.startsWith('-')) {
                finalValue = this.ruleMode === 'exclude'
                    ? `--exclude ${trimmed}`
                    : `--include ${trimmed}`;
            }
            this.onCommit(finalValue, meta || { verbatim: false });
            if (this.inputEl) this.inputEl.value = '';
            if (this.submitBtn) this.submitBtn.disabled = true;
            this.closeMenu();
        }

        closeMenu() {
            if (this.menuEl) this.menuEl.hidden = true;
            this.acItems = [];
        }

        renderTokens(tokens) {
            if (!this.tokensEl) return;
            Array.from(this.tokensEl.querySelectorAll('.rule-token')).forEach(n => n.remove());

            const anchor = (this.modePrefixEl && this.modePrefixEl.parentNode === this.tokensEl)
                ? this.modePrefixEl
                : this.inputEl;

            const list = tokens || [];
            list.forEach(item => {
                let cls = 'rule-token';
                if (item.variant === 'zero') cls += ' is-zero';
                else if (item.variant === 'exc') cls += ' is-exc';

                const tok = el('span', cls);
                if (item.prefix) tok.appendChild(el('span', 'rule-prefix', item.prefix));
                tok.appendChild(el('span', '', item.text));
                if (item.hit != null) tok.appendChild(el('span', 'rule-hit-num', String(item.hit)));

                const rm = el('button', 'rule-rm', '×');
                rm.type = 'button';
                rm.title = '移除';
                rm.addEventListener('click', () => {
                    if (typeof item.onRemove === 'function') item.onRemove();
                });
                tok.appendChild(rm);
                this.tokensEl.insertBefore(tok, anchor);
            });

            if (this.clearBtn) {
                this.clearBtn.hidden = list.length === 0;
            }
        }

        setPlaceholder(text) {
            if (this.inputEl) this.inputEl.placeholder = text || '';
        }

        focus() {
            if (this.inputEl) this.inputEl.focus();
        }
    }

    /* ==================== Tag Command Palette (Ctrl+K) ==================== */
    class CommandPalette {
        constructor(opts) {
            this.getModel = opts.getModel || (() => null);
            this.showMuted = opts.showMuted || (() => false);
            this.getRuleMode = opts.getRuleMode || (() => 'include');
            this.onPick = opts.onPick || (() => {});

            this.backdropEl = document.getElementById('paletteBackdrop');
            this.inputEl = document.getElementById('paletteInput');
            this.listEl = document.getElementById('paletteList');
            this.footEl = this.backdropEl ? this.backdropEl.querySelector('.palette-foot') : null;

            this.items = [];
            this.index = 0;

            this._bind();
        }

        _resolvePickMode(shiftKey) {
            const base = this.getRuleMode() === 'exclude' ? 'exclude' : 'include';
            if (!shiftKey) return base;
            return base === 'exclude' ? 'include' : 'exclude';
        }

        _renderFooterHint() {
            if (!this.footEl) return;
            const isExc = this.getRuleMode() === 'exclude';
            const enterFlag = isExc ? '--exclude' : '--include';
            const shiftFlag = isExc ? '--include' : '--exclude';

            this.footEl.textContent = '';
            const left = el('span', '');
            left.appendChild(el('kbd', 'mono', 'Enter'));
            left.appendChild(document.createTextNode(` 加入 ${enterFlag} · `));
            left.appendChild(el('kbd', 'mono', 'Shift+Enter'));
            left.appendChild(document.createTextNode(` 加入 ${shiftFlag}`));

            const right = el('span', '');
            right.appendChild(el('kbd', 'mono', 'Alt+C'));
            right.appendChild(document.createTextNode(' 组合 ci_nightAND · '));
            right.appendChild(el('kbd', 'mono', 'Alt+R'));
            right.appendChild(document.createTextNode(' 组合 regressionAND'));

            this.footEl.appendChild(left);
            this.footEl.appendChild(right);
        }

        _bind() {
            if (!this.backdropEl) return;
            const closeBtn = this.backdropEl.querySelector('[data-close-palette]');
            if (closeBtn) closeBtn.addEventListener('click', () => this.close());

            this.backdropEl.addEventListener('click', (e) => {
                if (e.target === this.backdropEl) this.close();
            });

            if (this.inputEl) {
                this.inputEl.addEventListener('input', () => this._renderList());
                this.inputEl.addEventListener('keydown', (e) => this._onKeyDown(e));
            }

            document.addEventListener('keydown', (e) => {
                if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
                    e.preventDefault();
                    this.open();
                } else if (e.key === 'Escape' && this.isOpen()) {
                    this.close();
                }
            });
        }

        open() {
            if (!this.backdropEl) return;
            this._renderFooterHint();
            this.backdropEl.hidden = false;
            if (this.inputEl) {
                this.inputEl.value = '';
                this._renderList();
                this.inputEl.focus();
            }
        }

        close() {
            if (this.backdropEl) this.backdropEl.hidden = true;
        }

        isOpen() {
            return Boolean(this.backdropEl && !this.backdropEl.hidden);
        }

        _renderList() {
            if (!this.listEl) return;
            this.listEl.textContent = '';

            const model = this.getModel();
            if (!model || !global.RFEngine || typeof global.RFEngine.searchTags !== 'function') {
                this.items = [];
                this.listEl.appendChild(el('div', 'empty-state', '快照未加载，无法检索 Tag'));
                return;
            }

            const q = this.inputEl ? this.inputEl.value.trim() : '';
            this.items = global.RFEngine.searchTags(model, q, {
                includeMuted: Boolean(this.showMuted()),
                limit: 40
            });
            this.index = 0;

            if (!this.items.length) {
                this.listEl.appendChild(el('div', 'empty-state', '没有匹配的 Tag'));
                return;
            }

            this.items.forEach((item, idx) => {
                const row = el('button', `palette-item${idx === 0 ? ' active' : ''}`);
                row.type = 'button';
                row.appendChild(el('span', 'mono', item.display));
                row.appendChild(el('span', 'ac-meta', `${item.category} · ${item.runnableCases} 用例 · ${item.topSuites.size} Suite`));
                row.addEventListener('click', (e) => {
                    this.onPick(item.display, this._resolvePickMode(e.shiftKey));
                    this.close();
                });
                this.listEl.appendChild(row);
            });
        }

        _onKeyDown(e) {
            const n = this.items.length;
            if (!n) return;
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                this.index = (this.index + 1) % n;
                this._syncHighlight();
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                this.index = (this.index - 1 + n) % n;
                this._syncHighlight();
            } else if (e.key === 'Enter') {
                e.preventDefault();
                const picked = this.items[this.index];
                if (picked) {
                    this.onPick(picked.display, this._resolvePickMode(e.shiftKey));
                    this.close();
                }
            } else if (e.altKey && (e.key === 'c' || e.key === 'C')) {
                e.preventDefault();
                const picked = this.items[this.index];
                if (picked) {
                    this.onPick(picked.display, 'ci');
                    this.close();
                }
            } else if (e.altKey && (e.key === 'r' || e.key === 'R')) {
                e.preventDefault();
                const picked = this.items[this.index];
                if (picked) {
                    this.onPick(picked.display, 'reg');
                    this.close();
                }
            }
        }

        _syncHighlight() {
            if (!this.listEl) return;
            Array.from(this.listEl.children).forEach((child, idx) => {
                child.classList.toggle('active', idx === this.index);
                if (idx === this.index) child.scrollIntoView({ block: 'nearest' });
            });
        }
    }

    /* ==================== Team Settings History Dialog (Section 19.5) ==================== */
    function settingsHistoryDialog(opts) {
        const o = opts || {};
        const section = o.section || '';
        const allHistory = Array.isArray(o.history) ? o.history : [];
        const entries = section
            ? allHistory.filter(item => item && item.section === section)
            : allHistory;

        const bodyNodes = [];
        if (!entries.length) {
            bodyNodes.push(el('div', 'empty-state', '还没有修改记录（当前为内置默认或尚未保存过）'));
        } else {
            const listWrap = el('div', 'settings-history-list');
            entries.forEach(entry => {
                const item = el('div', 'timeline-item');

                const head = el('div', 'timeline-head');
                const metaSpan = el('span', '', `${shortDateTime(entry.timestamp)} · ${entry.modifier || '匿名'}`);
                if (entry.timestamp) metaSpan.title = String(entry.timestamp);
                head.appendChild(metaSpan);
                item.appendChild(head);

                if (entry.reason) {
                    item.appendChild(el('div', 'timeline-reason', String(entry.reason)));
                }

                const added = Array.isArray(entry.added) ? entry.added : [];
                const removed = Array.isArray(entry.removed) ? entry.removed : [];
                if (added.length > 0 || removed.length > 0) {
                    const diffBox = el('div', 'diff-box');
                    added.forEach(line => diffBox.appendChild(el('div', 'diff-add', `+ ${line}`)));
                    removed.forEach(line => diffBox.appendChild(el('div', 'diff-rem', `- ${line}`)));
                    item.appendChild(diffBox);
                } else if (entry.reordered) {
                    item.appendChild(el('div', 'field-note', '仅调整顺序或展开设置'));
                } else {
                    item.appendChild(el('div', 'field-note', '内容未发生变化'));
                }

                listWrap.appendChild(item);
            });
            bodyNodes.push(listWrap);
        }

        const dialogTitle = o.title || (o.sectionLabel ? `${o.sectionLabel}修改记录` : '修改记录');
        return dialog.open({
            title: dialogTitle,
            width: 560,
            body: bodyNodes,
            actions: [{ label: '关闭', kind: 'primary' }]
        });
    }

    global.UI = {
        el,
        chevronSvg,
        formatTimeAgo,
        shortDate,
        shortDateTime,
        storage,
        theme,
        shortcutStrip,
        toast,
        copyText,
        dialog,
        settingsHistoryDialog,
        popover,
        nav,
        Composer,
        CommandPalette
    };
})(window);
