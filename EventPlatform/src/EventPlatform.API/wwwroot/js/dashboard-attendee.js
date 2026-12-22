/* Attendee dashboard — URL-driven.
 *   /attendee/agenda?event={id}&day=2026-10-27
 *   /attendee/favorites?event={id}
 *   /attendee/events?tab=past&page=2&size=24&q=azure      (the "My Events" section)
 *
 * Uses:
 *   agenda.js  : applyAgendaRoute(), applyFavoritesRoute(), loadMyAgenda(), loadMyFavorites()
 *   events.js  : loadMyEvents(opts), myEventsState
 * agenda.js calls back into: goToAgendaDay, goToAgendaEvent, goToFavoriteEvent, syncAgendaUrl, syncFavoritesUrl
 */
(function () {
    'use strict';

    // URL section -> <section> element id
    const SECTION_IDS = {
        agenda: 'section-agenda',
        favorites: 'section-favorites',
        events: 'section-registrations',
    };

    const AGENDA_SCHEMA = {
        event: { type: 'string', max: 64, default: '' },
        day: { type: 'string', max: 10, default: '' },     // yyyy-mm-dd, validated against the real days in agenda.js
    };
    const FAVORITES_SCHEMA = {
        event: { type: 'string', max: 64, default: '' },
    };
    const EVENTS_SCHEMA = {
        tab: { allowed: ['live', 'upcoming', 'past'], default: 'live' },
        page: { type: 'int', min: 1, default: 1 },
        size: { allowed: ['6', '12', '24', '48'], default: '12' },
        q: { type: 'string', max: 100, default: '' },
    };

    let lastListKey = null;
    // The three stat cards are visible on every section: one small call on page load fills all of them.
    // Each section still updates its own card when its loader runs (agenda days, favorites, my registrations),
    // and agenda / favorites load lazily when their section is opened.
    let statsRequested = false;

    // Populate a stat card only while its section-specific value is still unavailable.
    function fillCard(id, value) {
        const el = document.getElementById(id);
        if (el && el.textContent.trim() === '—') el.textContent = value;
        // if (el) el.textContent = value;
    }

    // Load the dashboard-wide activity counts once for the summary cards.
    function loadStatCards() {
        if (statsRequested) return;
        statsRequested = true;
        return apiFetch('/api/agenda/my-activity-counts')
            .then(function (s) {
                fillCard('stat-agenda', s.agendaCount);
                fillCard('stat-favorites', s.favoritesCount);
                fillCard('stat-registrations', s.registrationsCount);
            })
            .catch(function () { /* cards stay as the placeholder until their section loads */ });
    }

    // Show one dashboard section, load summary stats, and reset agenda rendering when leaving it.
    function showSection(name) {
        Object.keys(SECTION_IDS).forEach(function (key) {
            document.getElementById(SECTION_IDS[key]).classList.toggle('hidden', key !== name);
        });
        loadStatCards();
        if (name !== 'agenda') resetAgendaView();// leaving the agenda: next visit reloads with a spinner
    }

    // Mark the selected event-status tab as active.
    function setActiveTab(tab) {
        document.querySelectorAll('.event-tab').forEach(function (t) {
            t.classList.toggle('active', t.dataset.tab === tab);
        });
    }

    // Keep the search input and clear button synchronized with URL state.
    function syncSearchBox(q) {
        const input = document.getElementById('admin-event-search-input');
        const clearBtn = document.getElementById('admin-event-clear-btn');
        if (input && input.value !== q) input.value = q;
        if (clearBtn) clearBtn.classList.toggle('hidden', !q);
    }

    const attendee = Router.mount({
        base: '/attendee',
        defaultSection: 'agenda',
        onSection: showSection,
        sections: {
            agenda: {
                schema: AGENDA_SCHEMA,
                // Render the agenda for the event and day encoded in the URL.
                render: async function (state) { await applyAgendaRoute({ eventId: state.event, day: state.day }); },
            },
            favorites: {
                schema: FAVORITES_SCHEMA,
                // Render favorites filtered to the URL-selected event.
                render: async function (state) { await applyFavoritesRoute({ eventId: state.event }); },
            },
            events: {
                schema: EVENTS_SCHEMA,
                // Synchronize list controls and load the requested registration page.
                render: async function (state) {
                    const size = Number(state.size);

                    setActiveTab(state.tab);
                    syncSearchBox(state.q);

                    // new tab / search / page size => old pagination is meaningless
                    const key = state.tab + '|' + state.q + '|' + size;
                    if (key !== lastListKey) {
                        document.getElementById('my-events-pagination').innerHTML = '';
                        lastListKey = key;
                    }

                    await loadMyEvents({ page: state.page, pageSize: size, status: state.tab, searchKey: state.q });

                    // loadMyEvents jumps to the last valid page when the requested one is empty -> fix the URL to match
                    if (myEventsState.page !== state.page) {
                        Router.go(attendee.urlFor('events', Object.assign({}, state, { page: myEventsState.page })), { replace: true });
                    }
                },
            },
        },
    });

    // ── hooks used by events.js (My Events pagination) ──────────────────────────
    // Route My Events pagination through attendee URL state.
    window.goToMyEventsPage = function (page) { return attendee.update({ page: page }); };
    // Change My Events page size and return to page one.
    window.setMyEventsPageSize = function (size) { return attendee.update({ size: String(size), page: 1 }); };

    // ── hooks used by agenda.js ─────────────────────────────────────────────────
    // Route agenda day and event selections through URL state.
    window.goToAgendaDay = function (day) { return attendee.update({ day: day }); };
    window.goToAgendaEvent = function (id) { return attendee.update({ event: id, day: '' }); };
    // Route favorite event selection through URL state.
    window.goToFavoriteEvent = function (id) { return attendee.update({ event: id }); };

    // agenda.js reports what it is really showing (auto-picked day, removed last session of a day, bad id in the URL ...)
    // Replace the agenda URL with the event and day actually being displayed.
    window.syncAgendaUrl = function (eventId, day) {
        if (attendee.section() !== 'agenda') return;
        Router.go(attendee.urlFor('agenda', { event: eventId, day: day }), { replace: true });
    };
    // Replace the favorites URL with the event filter actually being displayed.
    window.syncFavoritesUrl = function (eventId) {
        if (attendee.section() !== 'favorites') return;
        Router.go(attendee.urlFor('favorites', { event: eventId }), { replace: true });
    };

    // Guard the attendee dashboard, wire live updates and filters, then restore URL state.
    document.addEventListener('DOMContentLoaded', async function () {
        if (!(await Router.guard({ roles: ['Attendee'] }))) return;
        initPageRole();
        NotificationBell.init();
        // A session/event the attendee follows was changed by an admin: refresh the visible section
        var liveTimer;
        // Debounce relevant notifications and refresh the currently visible agenda or favorites.
        window.addEventListener('ep:notification', function (e) {
            var type = e.detail && e.detail.type;
            var relevant = ['SessionLive', 'SessionUpdated', 'SessionCancelled', 'EventUpdated', 'EventCancelled'];
            if (relevant.indexOf(type) === -1) return;

            clearTimeout(liveTimer);                       // several notifications at once -> one refresh
            // Refresh the relevant section after a short burst of notifications settles.
            liveTimer = setTimeout(function () {
                var section = attendee.section();
                if (section === 'agenda' && agendaState.loaded) refreshAgenda();
                else if (section === 'favorites') fetchFavorites();
            }, 600);
        });
        // agenda/favorites changed in another tab or device: refresh the section that's on screen
        var listsTimer;
        // Debounce cross-device list changes before refreshing the visible section.
        Realtime.on('myListChanged', function (d) {
            clearTimeout(listsTimer);
            // Refresh only the visible section after repeated cross-device changes settle.
            listsTimer = setTimeout(function () {
                var section = attendee.section();
                if (section === 'agenda' && d.kind === 'agenda' && agendaState.loaded) refreshAgenda();
                else if (section === 'favorites' && d.kind === 'favorite') fetchFavorites();
            }, 600);
        });
        const name = Auth.getName();
        document.getElementById('att-name').textContent = name;
        document.getElementById('att-avatar').textContent = (name && name.charAt(0).toUpperCase()) || 'A';

        const input = document.getElementById('admin-event-search-input');
        const searchBtn = document.getElementById('admin-event-search-btn');
        const clearBtn = document.getElementById('admin-event-clear-btn');

        // Apply the current search text and reset pagination.
        const runSearch = function () { return attendee.update({ q: (input ? input.value : '').trim(), page: 1 }); };

        //If we enter anything clear button appers, if we didn't hit search before and hit on clear again API is happening to be called with empty string, so we need to check for that and not call API in that case.
        if (searchBtn) searchBtn.addEventListener('click', function (e) { e.preventDefault(); if(input.value.trim() !== '') runSearch(); });
        if (input) {
            // Submit the current search when Enter is pressed.
            input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if(input.value.trim() !== '') runSearch(); } });
            // Show or hide the clear affordance as the user edits the search field.
            input.addEventListener('input', function () {
                if (clearBtn) clearBtn.classList.toggle('hidden', input.value.trim().length === 0);
            });
        }

        document.querySelectorAll('.event-tab').forEach(function (tab) {
            tab.addEventListener('click', function () { attendee.update({ tab: tab.dataset.tab, page: 1 }); });
        });

        // used by the "Clear search" buttons (clear icon + empty-state button)
        // Clear search controls and reload only if a search was already applied.
        window.clearEventSearch = function () {
            if (input) { input.value = ''; input.focus(); }
            if (clearBtn) clearBtn.classList.add('hidden');
            if (!Router.read(EVENTS_SCHEMA).q) return;
            return attendee.update({ q: '', page: 1 });
        };

        await attendee.apply();   // restores section, filters, tab, page, page size and search from the URL
    });
})();