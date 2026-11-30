/**
 * Shared API & Storage Client for Tag Selector and TXT Generator.
 * Server-first with graceful localStorage fallback so pages stay usable offline.
 */
(function (global) {
    'use strict';

    class TagSelectorAPI {
        constructor(config) {
            const cfg = config || global.APP_CONFIG || {};
            this.baseUrl = (cfg.apiBaseUrl || 'http://10.91.90.109:5000/jenkins/109/api').replace(/\/+$/, '');
            this.suiteDataUrl = cfg.suiteDataUrl || 'data/suite-tags.json';
            this.durationDataUrl = cfg.durationDataUrl || 'data/duration-baseline.json';
            this.online = null;
        }

        async _fetchJson(url, options) {
            const response = await fetch(url, options);
            if (!response.ok) {
                const err = new Error(`HTTP ${response.status}`);
                err.status = response.status;
                try {
                    const body = await response.json();
                    if (body && body.error) err.message = body.error;
                } catch (_) {
                    // ignore non-json error body
                }
                throw err;
            }
            return response.json();
        }

        async checkStatus() {
            try {
                const data = await this._fetchJson(`${this.baseUrl}/status`);
                this.online = data && data.status === 'healthy';
                return { online: this.online, data };
            } catch (_) {
                this.online = false;
                return { online: false, data: null };
            }
        }

        /**
         * Load compressed suite-tag snapshot:
         * 1) Static JSON (when served via http/https)
         * 2) Inline JS bundle window.SUITE_TAG_DATA (works offline & file://)
         * 3) Backend API /suiteTags
         */
        async loadSuiteTags() {
            const isHttp = global.location && /^https?:$/i.test(global.location.protocol);

            if (isHttp && this.suiteDataUrl) {
                try {
                    const data = await this._fetchJson(`${this.suiteDataUrl}?t=${Date.now()}`);
                    if (data && data.t) {
                        return { data, source: 'static-json' };
                    }
                } catch (_) {
                    // fall through to API or inline JS
                }
            }

            if (isHttp) {
                try {
                    const res = await this._fetchJson(`${this.baseUrl}/suiteTags`);
                    if (res && res.data && res.data.t) {
                        return { data: res.data, source: 'api' };
                    }
                } catch (_) {
                    // fall through to inline JS
                }
            }

            if (global.SUITE_TAG_DATA && global.SUITE_TAG_DATA.t) {
                return { data: global.SUITE_TAG_DATA, source: 'inline-bundle' };
            }

            throw new Error('Unable to load suite-tags snapshot (data/suite-tags.json or data/suite-tags.js)');
        }

        /**
         * Load compressed duration-baseline snapshot (Section 20.2.6):
         * 1) Static JSON (when served via http/https)
         * 2) Backend API /durationBaseline (can override empty static placeholder)
         * 3) Inline JS bundle window.DURATION_BASELINE_DATA (works offline & file://)
         * 4) Graceful { data: null, source: 'none' } fallback (never throws)
         */
        async loadDurationBaseline() {
            const isHttp = global.location && /^https?:$/i.test(global.location.protocol);
            let staticPlaceholder = null;

            if (isHttp && this.durationDataUrl) {
                try {
                    const data = await this._fetchJson(`${this.durationDataUrl}?t=${Date.now()}`);
                    if (data && data.schemaVersion === 1) {
                        if (!data.empty && data.jobs && Object.keys(data.jobs).length > 0) {
                            return { data, source: 'static-json' };
                        }
                        staticPlaceholder = data;
                    }
                } catch (_) {
                    // fall through to API or inline JS
                }
            }

            if (isHttp) {
                try {
                    const res = await this._fetchJson(`${this.baseUrl}/durationBaseline`);
                    if (res && res.data && res.data.schemaVersion === 1) {
                        if (!res.data.empty && res.data.jobs && Object.keys(res.data.jobs).length > 0) {
                            return { data: res.data, source: 'api' };
                        }
                        if (!staticPlaceholder) {
                            return { data: res.data, source: 'api' };
                        }
                    }
                } catch (_) {
                    // fall through to static placeholder or inline JS
                }
            }

            if (staticPlaceholder) {
                return { data: staticPlaceholder, source: 'static-json' };
            }

            if (global.DURATION_BASELINE_DATA && global.DURATION_BASELINE_DATA.schemaVersion === 1) {
                return { data: global.DURATION_BASELINE_DATA, source: 'inline-bundle' };
            }

            return { data: null, source: 'none' };
        }

        async loadConfigs() {
            try {
                const res = await this._fetchJson(`${this.baseUrl}/loadConfigs`);
                this.online = true;
                const configs = Array.isArray(res.configs) ? res.configs : [];
                this._saveLocal('testConfigs', configs);
                return { configs, source: 'server' };
            } catch (error) {
                this.online = false;
                const local = this._loadLocal('testConfigs', []);
                return { configs: Array.isArray(local) ? local : [], source: 'local', error };
            }
        }

        async saveConfigs(configs) {
            this._saveLocal('testConfigs', configs);
            try {
                await this._fetchJson(`${this.baseUrl}/saveConfigs`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ configs })
                });
                this.online = true;
                return { success: true, source: 'server' };
            } catch (error) {
                this.online = false;
                return { success: true, source: 'local', error };
            }
        }

        async loadPinnedConfigs() {
            try {
                const res = await this._fetchJson(`${this.baseUrl}/loadPinnedConfigs`);
                const pinnedConfigs = Array.isArray(res.pinnedConfigs) ? res.pinnedConfigs : [];
                this._saveLocal('pinnedConfigs', pinnedConfigs);
                return { pinnedConfigs, source: 'server' };
            } catch (error) {
                const local = this._loadLocal('pinnedConfigs', []);
                return { pinnedConfigs: Array.isArray(local) ? local : [], source: 'local', error };
            }
        }

        async savePinnedConfigs(pinnedConfigs) {
            this._saveLocal('pinnedConfigs', pinnedConfigs);
            try {
                await this._fetchJson(`${this.baseUrl}/savePinnedConfigs`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ pinnedConfigs })
                });
                return { success: true, source: 'server' };
            } catch (error) {
                return { success: true, source: 'local', error };
            }
        }

        async saveGeneratedFile(fileName, content) {
            const res = await this._fetchJson(`${this.baseUrl}/saveFile`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fileName, content })
            });
            if (!res || !res.success) {
                throw new Error((res && res.error) || 'Server returned an unknown error');
            }
            return res;
        }

        async _requestJson(url, options) {
            const response = await fetch(url, options);
            let body = null;
            try {
                body = await response.json();
            } catch (_) {
                body = null;
            }
            if (!response.ok) {
                const err = new Error((body && body.error) ? body.error : `HTTP ${response.status}`);
                err.status = response.status;
                err.body = body;
                if (response.status === 409 && body && body.conflict) {
                    err.conflict = body.conflict;
                }
                if (response.status === 409 && body && body.current) {
                    err.current = body.current;
                }
                throw err;
            }
            return body;
        }

        async loadSnippets() {
            try {
                const res = await this._requestJson(`${this.baseUrl}/loadSnippets`);
                const snippets = Array.isArray(res && res.snippets) ? res.snippets : [];
                this._saveLocal('ts.snippets.cache', {
                    version: 1,
                    savedAt: (res && res.savedAt) || new Date().toISOString(),
                    snippets
                });
                return { snippets, source: 'server' };
            } catch (error) {
                const cached = this._loadLocal('ts.snippets.cache', null);
                const snippets = (cached && cached.version === 1 && Array.isArray(cached.snippets))
                    ? cached.snippets
                    : [];
                return { snippets, source: 'cache', error };
            }
        }

        async saveSnippet(payload) {
            const p = payload || {};
            const res = await this._requestJson(`${this.baseUrl}/saveSnippet`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: p.name,
                    args: p.args,
                    modifier: p.modifier,
                    overwrite: Boolean(p.overwrite)
                })
            });
            if (res && Array.isArray(res.snippets)) {
                this._saveLocal('ts.snippets.cache', {
                    version: 1,
                    savedAt: new Date().toISOString(),
                    snippets: res.snippets
                });
            }
            return res;
        }

        async deleteSnippet(id) {
            const res = await this._requestJson(`${this.baseUrl}/deleteSnippet`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id })
            });
            if (res && Array.isArray(res.snippets)) {
                this._saveLocal('ts.snippets.cache', {
                    version: 1,
                    savedAt: new Date().toISOString(),
                    snippets: res.snippets
                });
            }
            return res;
        }

        async loadSettings() {
            try {
                const res = await this._requestJson(`${this.baseUrl}/loadSettings`);
                const rawSec = (res && res.sections) || {};
                const sections = {
                    quickPresets: rawSec.quickPresets || null,
                    envGroups: rawSec.envGroups || null
                };
                const history = Array.isArray(res && res.history) ? res.history : [];
                this._saveLocal('ts.settings.cache', {
                    version: 1,
                    savedAt: new Date().toISOString(),
                    sections,
                    history
                });
                return { sections, history, source: 'server' };
            } catch (error) {
                const cached = this._loadLocal('ts.settings.cache', null);
                const valid = cached && cached.version === 1 && cached.sections && typeof cached.sections === 'object';
                const sections = valid
                    ? {
                        quickPresets: cached.sections.quickPresets || null,
                        envGroups: cached.sections.envGroups || null
                    }
                    : { quickPresets: null, envGroups: null };
                const history = (valid && Array.isArray(cached.history)) ? cached.history : [];
                return { sections, history, source: 'cache', error };
            }
        }

        async saveSettings(payload) {
            const p = payload || {};
            const reqBody = {
                section: p.section,
                value: p.value,
                baseRevision: p.baseRevision,
                modifier: p.modifier,
                reason: p.reason
            };
            if (p.previousValue !== undefined) {
                reqBody.previousValue = p.previousValue;
            }
            const res = await this._requestJson(`${this.baseUrl}/saveSettings`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(reqBody)
            });
            if (res && res.success) {
                const cached = this._loadLocal('ts.settings.cache', null);
                const prevSections = (cached && cached.version === 1 && cached.sections && typeof cached.sections === 'object')
                    ? cached.sections
                    : { quickPresets: null, envGroups: null };
                const nextSections = {
                    quickPresets: prevSections.quickPresets || null,
                    envGroups: prevSections.envGroups || null
                };
                if (res.section === 'quickPresets' || res.section === 'envGroups') {
                    nextSections[res.section] = {
                        revision: res.revision,
                        updatedAt: res.updatedAt,
                        updatedBy: res.updatedBy,
                        reason: res.reason,
                        value: res.value
                    };
                }
                const history = Array.isArray(res.history)
                    ? res.history
                    : ((cached && Array.isArray(cached.history)) ? cached.history : []);
                this._saveLocal('ts.settings.cache', {
                    version: 1,
                    savedAt: new Date().toISOString(),
                    sections: nextSections,
                    history
                });
            }
            return res;
        }

        _loadLocal(key, fallback) {
            try {
                const raw = global.localStorage && global.localStorage.getItem(key);
                return raw ? JSON.parse(raw) : fallback;
            } catch (_) {
                return fallback;
            }
        }

        _saveLocal(key, value) {
            try {
                if (global.localStorage) {
                    global.localStorage.setItem(key, JSON.stringify(value));
                }
            } catch (_) {
                // ignore quota errors
            }
        }
    }

    global.TagSelectorAPI = TagSelectorAPI;
})(window);
