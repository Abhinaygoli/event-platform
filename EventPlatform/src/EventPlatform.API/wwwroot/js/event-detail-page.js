/* Event detail page — URL-driven.
 *   /events/{id}
 *   /events/{id}?tab=past&page=2&size=10
 *
 * Uses from events.js:   getCurrentEventId(), loadEventDetails(id)
 * Uses from sessions.js: loadSessionsForEvent(eventId, page, status, pageSize)
 */
(function () {
    'use strict';

    const seg = location.pathname.split('/')[2];                 // raw (still encoded) {id} segment
    if (!seg || seg.indexOf('.') !== -1) { location.replace('/events'); return; }   // /events, /events/events.html ...
    const eventId = decodeURIComponent(seg);

    const SESSIONS_SCHEMA = {
        tab: { allowed: ['live', 'upcoming', 'past', 'cancelled'], default: 'live' },
        page: { type: 'int', min: 1, default: 1 },
        size: { type: 'int', min: 1, max: 50, default: 5 },
    };

    let headerLoaded = false;
    let lastListKey = null;

    const detail = Router.mount({
        base: '/events/' + seg,
        defaultSection: '',
        onError: function (err) {
            if (headerLoaded) return;                                // only the "event not found / failed to load" case
            document.getElementById('event-detail').innerHTML =
                '<div class="error-state">' + escapeHtml(err.message || 'Event not found') +
                '<div><a href="/events" class="btn btn-ghost btn-sm" style="margin-top:12px">← Back to events</a></div></div>';
        },
        sections: {
            '': {
                schema: SESSIONS_SCHEMA,
                render: async function (state) {
                    if (!headerLoaded) {
                        await loadEventDetails(eventId);                   // throws if the event does not exist -> onError
                        headerLoaded = true;
                    }

                    applyAdminActiveEventTab('session-tab', state.tab);

                    const key = state.tab + '|' + state.size;
                    if (key !== lastListKey) {
                        document.getElementById('sessions-pagination').innerHTML = '';
                        lastListKey = key;
                    }

                    await loadSessionsForEvent(eventId, state.page, state.tab, state.size);
                },
            },
        },
    });

    // called by sessions.js pagination / events.js after register-unregister
    window.goToEventSessionsPage = function (page) { return detail.update({ page: page }); };
    window.setEventSessionsPageSize = function (size) { return detail.update({ size: size, page: 1 }); };
    window.goToEventSessionTab = function (tab) { return detail.update({ tab: tab, page: 1 }); };
    window.refreshEventDetail = function () { headerLoaded = false; return detail.apply(); };

    // sessions.js calls this after every direct load (empty-page fallback, edit / delete / status change) so the URL always matches the list
    window.syncEventSessionsUrl = function (tab, page, size) {
        if (!tab) return;
        Router.go(detail.urlFor('', { tab: tab, page: page, size: size }), { replace: true });
    };
    // used by jumpToSession() (the "View it" toast)
    window.updateEventSessionsView = function (patch, opts) { return detail.update(patch, opts); };

    document.addEventListener('DOMContentLoaded', function () {
        initPageRole();
        Router.renderNavAuth();

        document.querySelectorAll('.session-tab').forEach(function (btn) {
            btn.addEventListener('click', function () { goToEventSessionTab(btn.dataset.tab); });
        });

        detail.apply();
    });
})();