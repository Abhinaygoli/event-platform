/* Admin dashboard — URL-driven.
 *   /admin/events?tab=past&page=2&size=24&q=azure
 *   /admin/speakers
 *   /admin/analytics?event=<eventId>&range=30
 * Uses from events.js: loadAdminDashboard(page, pageSize, status, searchKey), loadEvents (overridden below)
 * events.js calls back into: goToAdminEventsPage, setAdminEventsPageSize, updateAdminEventsView, syncAdminEventsUrl
 */
(function () {
    'use strict';

    const SECTION_IDS = { events: 'section-events', speakers: 'section-speakers', analytics: 'section-analytics' };
    const EVENTS_SCHEMA = {
        tab: { allowed: ['live', 'upcoming', 'past'], default: 'live' },
        page: { type: 'int', min: 1, default: 1 },
        size: { allowed: ['6', '12', '24', '48'], default: '12' },
        q: { type: 'string', max: 100, default: '' },
    };
    const ANALYTICS_SCHEMA = {
        event: { type: 'string', max: 36, default: '' },
        range: { allowed: ['7', '30', '90'], default: '30' },
    };
    const ADMIN_STAT_IDS = {
        eventsCount: 'stat-events',
        sessionsCount: 'stat-sessions',
        speakersCount: 'stat-speakers'
    };

    let lastListKey = null;
    let statsRequested = false;

    // Load the admin activity summary once and update any matching stat cards.
    async function loadAdminStats() {
        if (statsRequested) return;
        statsRequested = true;
        try {
            const s = await apiFetch('/api/events/activity-counts');
            Object.keys(ADMIN_STAT_IDS).forEach(function (key) {
                const el = document.getElementById(ADMIN_STAT_IDS[key]);
                if (el && typeof s[key] === 'number') el.textContent = s[key];
            });
        } catch { /* the cards keep their last value */ }
    }

    // Show the selected admin section and refresh shared dashboard stats.
    function showSection(name) {
        Object.keys(SECTION_IDS).forEach(function (key) {
            document.getElementById(SECTION_IDS[key]).classList.toggle('hidden', key !== name);
        });
        const stats = document.getElementById('admin-stats');
        if (stats) stats.classList.toggle('hidden', name === 'analytics');
        loadAdminStats();
    }

    // Mark the selected event-status tab as active.
    function setActiveTab(tab) {
        document.querySelectorAll('.admin-event-tab').forEach(function (t) {
            t.classList.toggle('active', t.dataset.tab === tab);
        });
    }

    // Keep the search input and its clear control synchronized with URL state.
    function syncSearchBox(q) {
        const input = document.getElementById('admin-event-search-input');
        const clearBtn = document.getElementById('admin-event-clear-btn');
        if (input && input.value !== q) input.value = q;
        if (clearBtn) clearBtn.classList.toggle('hidden', !q);
    }

    // Speakers: same code as the old inline script (data is loaded once, it is not URL state)
    // Load speaker cards and populate the session-edit speaker selector.
    async function loadAdminSpeakers() {
        const speakers = await apiFetch('/api/speakers').catch(function () { return []; });
        document.getElementById('stat-speakers').textContent = speakers.length;
        const grid = document.getElementById('admin-speakers-grid');
        const select = document.getElementById('edit-s-speaker');
        if (!speakers.length) {
            grid.innerHTML = '<div class="empty-state"><div class="empty-icon">🎤</div><h3>No speakers yet</h3></div>';
            return;
        }
        grid.innerHTML = speakers.map(function (sp) {
            return '<div class="card" style="padding:20px;display:flex;gap:14px;align-items:flex-start">' +
                (sp.photoUrl
                    ? '<img src="' + escapeHtml(sp.photoUrl) + '" style="width:48px;height:48px;border-radius:50%;object-fit:cover;flex-shrink:0"/>'
                    : '<div class="avatar" style="width:48px;height:48px;font-size:18px">' + escapeHtml(sp.name.charAt(0)) + '</div>') +
                '<div>' +
                '<div style="font-weight:600;font-size:15px">' + escapeHtml(sp.name) + '</div>' +
                (sp.designation ? '<div style="font-size:12px;color:var(--text-muted)">' + escapeHtml(sp.designation) + '</div>' : '') +
                (sp.company ? '<div style="font-size:12px;color:var(--text-secondary)">' + escapeHtml(sp.company) + '</div>' : '') +
                '<div style="font-size:11px;color:var(--text-muted);margin-top:4px">🎙 ' + sp.sessionCount + ' sessions</div>' +
                '<a href="/speakers/' + encodeURIComponent(sp.id) + '" class="btn btn-ghost btn-sm" style="margin-top:10px">View profile</a>' +
                '</div></div>';
        }).join('');
        if (select) {
            select.innerHTML = '<option value="">No speaker</option>' +
                speakers.map(function (sp) {
                    return '<option value="' + sp.id + '">' + escapeHtml(sp.name) + (sp.company ? ' (' + escapeHtml(sp.company) + ')' : '') + '</option>';
                }).join('');
        }
    }

    const admin = Router.mount({
        base: '/admin',
        defaultSection: 'events',
        onSection: showSection,
        sections: {
            // Load the speaker directory once the speakers section is rendered.
            speakers: { schema: {}, render: async function () { loadAdminSpeakers()/* loaded once on page load */ } },
            analytics: {
                schema: ANALYTICS_SCHEMA,
                // Render analytics for the URL-selected event and date range.
                render: async function (state) { await AdminAnalytics.render(state); },
            },
            events: {
                schema: EVENTS_SCHEMA,
                // Synchronize event-list controls with URL state and load the selected page.
                render: async function (state) {
                    const size = Number(state.size);

                    setActiveTab(state.tab);
                    syncSearchBox(state.q);

                    // new tab / search / page size => old pagination is meaningless
                    const key = state.tab + '|' + state.q + '|' + size;
                    if (key !== lastListKey) {
                        document.getElementById('admin-events-pagination').innerHTML = '';
                        lastListKey = key;
                    }

                    // loadAdminDashboard falls back to an earlier page when the requested one is empty
                    // and reports the final page through syncAdminEventsUrl, so the URL is corrected there
                    await loadAdminDashboard(state.page, size, state.tab, state.q);
                },
            },
        },
    });

    // ── hooks used by events.js ─────────────────────────────────────────────────
    // Route event pagination changes through the admin URL state.
    window.goToAdminEventsPage = function (page) { return admin.update({ page: page }); };
    // Change event page size and reset the list to its first page.
    window.setAdminEventsPageSize = function (size) { return admin.update({ size: String(size), page: 1 }); };
    // Apply admin event-list changes requested by shared event actions.
    window.updateAdminEventsView = function (patch, opts) { return admin.update(patch, opts); };   // jumpToEvent ("View it" toast)

    // events.js reports what loadAdminDashboard really loaded (create / edit / delete / page fallback ...)
    // Replace the URL with the admin event-list state that was actually loaded.
    window.syncAdminEventsUrl = function (tab, page, size, q) {
        if (!tab || admin.section() !== 'events') return;
        Router.go(admin.urlFor('events', { tab: tab, page: page, size: String(size), q: q || '' }), { replace: true });
    };

    // events.js flows (create / edit / delete / register) call loadEvents(); on this page that must reload the admin grid
    // Redirect shared event reload calls to the admin dashboard loader.
    window.loadEvents = function (page, pageSize, status, searchKey) {
        return loadAdminDashboard(page, pageSize, status, searchKey);
    };

    // Guard the admin dashboard, wire filters, and restore its URL state.
    document.addEventListener('DOMContentLoaded', async function () {
        if (!(await Router.guard({ roles: ['Admin'] }))) return;

        initPageRole();   // stores 'Admin' in _pageRole
        const name = Auth.getName();
        document.getElementById('admin-name').textContent = name;
        document.getElementById('admin-avatar').textContent = (name && name.charAt(0).toUpperCase()) || 'A';

        //loadAdminSpeakers();

        const input = document.getElementById('admin-event-search-input');
        const searchBtn = document.getElementById('admin-event-search-btn');
        const clearBtn = document.getElementById('admin-event-clear-btn');

        // Apply the current search text and reset pagination.
        const runSearch = function () { return admin.update({ q: (input ? input.value : '').trim(), page: 1 }); };

        if (searchBtn) searchBtn.addEventListener('click', function (e) { e.preventDefault(); if (input.value.trim() !== '') runSearch(); });
        if (input) {
            // Submit the current search when Enter is pressed.
            input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (input.value.trim() !== '') runSearch();} });
            // Show or hide the clear affordance as the user edits the search field.
            input.addEventListener('input', function () {
                if (clearBtn) clearBtn.classList.toggle('hidden', input.value.trim().length === 0);
            });
        }

        document.querySelectorAll('.admin-event-tab').forEach(function (tab) {
            tab.addEventListener('click', function () { admin.update({ tab: tab.dataset.tab, page: 1 }); });
        });
        const analyticsEvent = document.getElementById('analytics-event');
        const analyticsRange = document.getElementById('analytics-range');
        if (analyticsEvent) analyticsEvent.addEventListener('change', function () { admin.update({ event: analyticsEvent.value }); });
        if (analyticsRange) analyticsRange.addEventListener('change', function () { admin.update({ range: analyticsRange.value }); });
        // used by the clear icon and by the "Clear search" button in the empty state
        // Clear the search controls and reload only if a search was applied.
        window.clearEventSearch = function () {
            if (input) { input.value = ''; input.focus(); }
            if (clearBtn) clearBtn.classList.add('hidden');
            if (!Router.read(EVENTS_SCHEMA).q) return;          // nothing was applied -> nothing to reload
            return admin.update({ q: '', page: 1 });
        };

        await admin.apply();   // restores section, tab, page, page size and search from the URL
    });
})();