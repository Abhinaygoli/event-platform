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
    const primed = {};

    // Keeps the three stat cards filled whichever section the user lands on
    // (the old code loaded agenda, favorites and my-events on page load).
    function prime(current) {
        if (current !== 'agenda' && !primed.agenda) { primed.agenda = true; loadMyAgenda(); }
        if (current !== 'favorites' && !primed.favorites) { primed.favorites = true; loadMyFavorites(); }
        if (current !== 'events' && !primed.events) { primed.events = true; loadMyEvents({ page: 1, pageSize: 12, status: 'live', searchKey: '' }); }
    }

    function showSection(name) {
        Object.keys(SECTION_IDS).forEach(function (key) {
            document.getElementById(SECTION_IDS[key]).classList.toggle('hidden', key !== name);
        });
        prime(name);
    }

    function setActiveTab(tab) {
        document.querySelectorAll('.event-tab').forEach(function (t) {
            t.classList.toggle('active', t.dataset.tab === tab);
        });
    }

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
                render: async function (state) { await applyAgendaRoute({ eventId: state.event, day: state.day }); },
            },
            favorites: {
                schema: FAVORITES_SCHEMA,
                render: async function (state) { await applyFavoritesRoute({ eventId: state.event }); },
            },
            events: {
                schema: EVENTS_SCHEMA,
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
    window.goToMyEventsPage = function (page) { return attendee.update({ page: page }); };
    window.setMyEventsPageSize = function (size) { return attendee.update({ size: String(size), page: 1 }); };

    // ── hooks used by agenda.js ─────────────────────────────────────────────────
    window.goToAgendaDay = function (day) { return attendee.update({ day: day }); };
    window.goToAgendaEvent = function (id) { return attendee.update({ event: id, day: '' }); };
    window.goToFavoriteEvent = function (id) { return attendee.update({ event: id }); };

    // agenda.js reports what it is really showing (auto-picked day, removed last session of a day, bad id in the URL ...)
    window.syncAgendaUrl = function (eventId, day) {
        if (attendee.section() !== 'agenda') return;
        Router.go(attendee.urlFor('agenda', { event: eventId, day: day }), { replace: true });
    };
    window.syncFavoritesUrl = function (eventId) {
        if (attendee.section() !== 'favorites') return;
        Router.go(attendee.urlFor('favorites', { event: eventId }), { replace: true });
    };

    document.addEventListener('DOMContentLoaded', async function () {
        if (!(await Router.guard({ roles: ['Attendee'] }))) return;

        initPageRole();
        const name = Auth.getName();
        document.getElementById('att-name').textContent = name;
        document.getElementById('att-avatar').textContent = (name && name.charAt(0).toUpperCase()) || 'A';

        const input = document.getElementById('admin-event-search-input');
        const searchBtn = document.getElementById('admin-event-search-btn');
        const clearBtn = document.getElementById('admin-event-clear-btn');

        const runSearch = function () { return attendee.update({ q: (input ? input.value : '').trim(), page: 1 }); };

        if (searchBtn) searchBtn.addEventListener('click', runSearch);
        if (input) {
            input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); runSearch(); } });
            input.addEventListener('input', function () {
                if (clearBtn) clearBtn.classList.toggle('hidden', input.value.trim().length === 0);
            });
        }

        document.querySelectorAll('.event-tab').forEach(function (tab) {
            tab.addEventListener('click', function () { attendee.update({ tab: tab.dataset.tab, page: 1 }); });
        });

        // used by the "Clear search" buttons (clear icon + empty-state button)
        window.clearEventSearch = function () {
            if (input) { input.value = ''; input.focus(); }
            return attendee.update({ q: '', page: 1 });
        };

        await attendee.apply();   // restores section, filters, tab, page, page size and search from the URL
    });
})();