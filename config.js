/**
 * Shared runtime configuration for Tag Selector & TXT Generator.
 * Override API base URL via ?api=http://host:5000/jenkins/109/api
 * or localStorage.setItem('tagSelectorApiBaseUrl', '...').
 */
(function (global) {
    'use strict';

    function resolveApiBaseUrl() {
        try {
            const params = new URLSearchParams(global.location.search);
            const fromQuery = params.get('api');
            if (fromQuery) {
                return fromQuery.replace(/\/+$/, '');
            }
            const fromStorage = global.localStorage && global.localStorage.getItem('tagSelectorApiBaseUrl');
            if (fromStorage) {
                return fromStorage.replace(/\/+$/, '');
            }
        } catch (_) {
            // ignore storage/location errors
        }

        // Default production API endpoint
        const host = global.location && global.location.hostname;
        const port = global.location && global.location.port;
        if ((host === 'localhost' || host === '127.0.0.1') && port === '5000') {
            return '/jenkins/109/api';
        }
        return 'http://10.91.90.109:5000/jenkins/109/api';
    }

    global.APP_CONFIG = {
        apiBaseUrl: resolveApiBaseUrl(),
        suiteDataUrl: 'data/suite-tags.json',
        durationDataUrl: 'data/duration-baseline.json',
        duration: {
            defaultJob: 'at_1100N_236',
            lowCoverageThreshold: 0.5
        },

        // Robot Framework Tag Taxonomy (normalized matching: lowercase, ignore spaces & underscores)
        tagTaxonomy: {
            // Only these two count as standard test_level tags
            testLevels: [
                { key: 'ci_night', label: 'CI Night', shortLabel: 'CI' },
                { key: 'regression', label: 'Regression', shortLabel: 'Reg' }
            ],
            // Team ownership tags
            teamTags: ['data1', 'data2'],
            // Debug tags indicate cases that should NOT run by default
            debugTags: ['debug'],
            // Active VDP CI tag (kept visible & accessible, not muted)
            vdpSpecialTags: ['VDP_CI'],
            // Environment / testbed constraint tags (often used as --exclude or scoped filters)
            envConstraintTags: [
                'VDP_NA',
                'VDP_TBD',
                'not_trex',
                'not_ixia',
                'not_spt',
                'not2714',
                '1022m-notrun',
                'not_fix',
                '2NE',
                '4NE',
                '3NE'
            ],
            // Muted / non-standard / personal temporary tags (collapsed by default)
            mutedTags: [
                'sanity',
                'sanity1',
                'ci_night2',
                'my_test',
                'fufu',
                'pass',
                'fail',
                'ai_suite'
            ],
            // Owner metadata prefix
            ownerPrefix: 'owner:',
            // Top-level / large suite aggregate suffix
            suiteAllSuffix: '_all',
            // Pipeline automatically excludes debug at runtime, so no default --exclude arg is emitted
            defaultExcludes: []
        },

        // 团队默认设置的内置值：后端未保存过 / 不可用且无缓存时使用（v1.2，DESIGN_SYSTEM 19.2.1）
        defaultQuickPresets: [
            { expr: 'VDP_CI' },
            { expr: 'ci_nightANDdata1' },
            { expr: 'ci_nightANDdata2' },
            { expr: 'regressionANDdata1' }
        ],
        defaultEnvGroups: [
            {
                id: 'at', name: 'AT Environment', batch: 'default', expanded: true,
                files: [
                    { name: '104.txt', isDefault: true, variant: false },
                    { name: '105.txt', isDefault: true, variant: false },
                    { name: '106.txt', isDefault: true, variant: false },
                    { name: '104_25_4bmr.txt', isDefault: false, variant: true },
                    { name: '1022l_105.txt', isDefault: false, variant: true },
                    { name: '106_sec.txt', isDefault: false, variant: true },
                    { name: '1022m_106.txt', isDefault: false, variant: true }
                ]
            },
            {
                id: 'data', name: 'Data Environment', batch: 'all', expanded: false,
                files: [
                    { name: '2100.txt', isDefault: false, variant: false },
                    { name: '2300.txt', isDefault: false, variant: false },
                    { name: '2400.txt', isDefault: false, variant: false },
                    { name: '2507.txt', isDefault: false, variant: false },
                    { name: '2714.txt', isDefault: false, variant: false },
                    { name: '2120.txt', isDefault: false, variant: false },
                    { name: 'vdp88.txt', isDefault: false, variant: false }
                ]
            },
            {
                id: 'ces-ptp', name: 'CES | PTP Environment', batch: 'all', expanded: false,
                files: [
                    { name: 'CES.txt', isDefault: false, variant: false },
                    { name: 'PTP1588.txt', isDefault: false, variant: false },
                    { name: 'CES(10).txt', isDefault: false, variant: false },
                    { name: 'PTP1588(10).txt', isDefault: false, variant: false },
                    { name: 'PTP1588_2104.txt', isDefault: false, variant: false }
                ]
            }
        ]
    };
})(window);
