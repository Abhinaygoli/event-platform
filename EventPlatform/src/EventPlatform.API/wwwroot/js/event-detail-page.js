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
        // Show a load error only until the event header has loaded successfully.
        onError: function (err) {
            if (headerLoaded) return;                                // only the "event not found / failed to load" case
            document.getElementById('event-detail').innerHTML =
                '<div class="error-state">' + escapeHtml(err.message || 'Event not found') +
                '<div><a href="/events" class="btn btn-ghost btn-sm" style="margin-top:12px">← Back to events</a></div></div>';
        },
        sections: {
            '': {
                schema: SESSIONS_SCHEMA,
                // Load event details once, then render the URL-selected session list.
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
    // Route session pagination changes through this event's URL state.
    window.goToEventSessionsPage = function (page) { return detail.update({ page: page }); };
    // Change session page size and reset to page one.
    window.setEventSessionsPageSize = function (size) { return detail.update({ size: size, page: 1 }); };
    // Change the visible session-status tab and reset pagination.
    window.goToEventSessionTab = function (tab) { return detail.update({ tab: tab, page: 1 }); };
    // Force event details to reload and reapply the current URL state.
    window.refreshEventDetail = function () { headerLoaded = false; return detail.apply(); };

    // sessions.js calls this after every direct load (empty-page fallback, edit / delete / status change) so the URL always matches the list
    // Replace the URL with the session-list state that was actually loaded.
    window.syncEventSessionsUrl = function (tab, page, size) {
        if (!tab) return;
        Router.go(detail.urlFor('', { tab: tab, page: page, size: size }), { replace: true });
    };
    // used by jumpToSession() (the "View it" toast)
    // Apply session-list changes requested by notifications and event actions.
    window.updateEventSessionsView = function (patch, opts) { return detail.update(patch, opts); };

    // Initialize event-detail controls, restore pending notification targets, and subscribe to updates.
    document.addEventListener('DOMContentLoaded', function () {
        initPageRole();
        Router.renderNavAuth();
        NotificationBell.init();
        document.querySelectorAll('.session-tab').forEach(function (btn) {
            btn.addEventListener('click', function () { goToEventSessionTab(btn.dataset.tab); });
        });

        // Notification clicked on another page: find the session's tab and page BEFORE the first render,
        // write them into the URL, so the list is loaded once, already in the right place
        // Resolve a pending notification to its session page before the first list render.
        async function applyPendingSessionToUrl() {
            var pending = null;
            try {
                pending = JSON.parse(sessionStorage.getItem('ep_open_session') || 'null');
                sessionStorage.removeItem('ep_open_session');                 // one-shot
            } catch (e) { }
            if (!pending || String(pending.eventId || '').toLowerCase() !== eventId.toLowerCase()) return null;
            if (Date.now() - pending.at > 60000) return null;                // stale, ignore

            try {
                var size = Router.read(SESSIONS_SCHEMA).size;
                var loc = await apiFetch('/api/sessions/locate?eventId=' + encodeURIComponent(eventId) +
                    '&sessionId=' + encodeURIComponent(pending.sessionId) + '&pageSize=' + size);
                Router.go(detail.urlFor('', { tab: loc.tab, page: loc.page, size: size }), { replace: true });
                return pending.sessionId;
            } catch (e) {
                showToast('That session is no longer available.', 'info');
                return null;
            }
        }

        //detail.apply();
        // Render after the pending notification target is applied, then highlight that session.
        applyPendingSessionToUrl().then(function (sessionId) {
            return detail.apply().then(function () {
                if (sessionId) highlightSessionRow(sessionId);
            });
        });
        // live session counts
        // Update the visible session's agenda and favorite counts from realtime data.
        Realtime.on('counts', c => {
            const card = document.getElementById(`session-${c.sessionId}`);
            if (!card) return;
            if (c.agendaCount != null) card.querySelector('[data-count="agenda"]')?.replaceChildren(`📋 ${c.agendaCount}`);
            if (c.favoriteCount != null) card.querySelector('[data-count="favorites"]')?.replaceChildren(`❤️ ${c.favoriteCount}`);
        });
        // session status / edits pushed by the server: reload the current session list (debounced)
        var sessionsRefreshTimer;
        // Update the event-wide session badge without fetching the event again.
        function setSessionChip(n) {
            var chip = document.getElementById('session-count-chip');
            if (chip) chip.innerHTML = n === 1 ? '📋 1 Session' : '📋 ' + n + ' Sessions';
        }

        // Update the session count and refresh only when the changed tab is visible.
        Realtime.on('sessionsChanged', function (d) {
            // the chip is event-wide: update it for everyone straight from the payload (no API call)
            if (d && d.sessionCount != null) setSessionChip(d.sessionCount);

            // reload the list only if the change touches the tab on screen
            var tab = Router.read(SESSIONS_SCHEMA).tab;
            if (d && (d.fromTab || d.toTab) && d.fromTab !== tab && d.toTab !== tab) return;

            clearTimeout(sessionsRefreshTimer);
            sessionsRefreshTimer = setTimeout(function () { detail.apply(); }, 600);
        });
        // the same user changed agenda/favorites in another tab or device
        // Reflect agenda or favorite changes pushed from another client.
        Realtime.on('myListChanged', function (d) {
            if (d.kind === 'agenda') setAgendaButtonUi(d.sessionId, d.added);
            else setFavoriteButtonUi(d.sessionId, d.added);
        });
        Realtime.on('resync', function () { detail.apply(); });   // catch up after a dropped connection
        Realtime.joinEvent(eventId);
        Realtime.start();
    });
})();