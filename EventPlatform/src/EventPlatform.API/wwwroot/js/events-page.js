/* Public events page — URL-driven:  /events?page=2&size=24
 *
 * Uses events.js:  loadEvents(page, pageSize, status, searchKey, opts)  and  currentEventsPage
 * events.js must call goToEventsPage(p) / setEventsPageSize(n) from its pagination (see the changes list),
 * and its own auto-load at the bottom of the file must be removed (this file loads the grid now).
 */
(function () {
    'use strict';

    const SCHEMA = {
        page: { type: 'int', min: 1, default: 1 },
        size: { allowed: ['6', '12', '24', '48'], default: '12' },
        q: { type: 'string', max: 100, default: '' },
    };

    const eventsPage = Router.mount({
        base: '/events',
        defaultSection: '',
        sections: {
            '': {
                schema: SCHEMA,
                // Load the public upcoming-event list and keep the URL aligned with any page fallback.
                render: async function (state) {
                    const input = document.getElementById('events-search-input');
                    const clear = document.getElementById('events-search-clear');
                    if (input && input.value !== state.q) input.value = state.q;
                    if (clear) clear.classList.toggle('hidden', !state.q);

                    await loadEvents(state.page, Number(state.size), 'upcoming', state.q, { onEmptyPageFallback: true });

                    // loadEvents fell back to an earlier page (e.g. ?page=99) -> make the URL match
                    if (currentEventsPage !== state.page) {
                        Router.go(eventsPage.urlFor('', Object.assign({}, state, { page: currentEventsPage })), { replace: true });
                    }
                },
            },
        },
    });

    // Route pagination changes through the public-events URL state.
    window.goToEventsPage = function (page) { return eventsPage.update({ page: page }); };
    // Change the public-events page size and reset to the first page.
    window.setEventsPageSize = function (size) { return eventsPage.update({ size: String(size), page: 1 }); };
    // Clear the public event search and return to the first result page.
    window.clearEventSearch = function () {
        const input = document.getElementById('events-search-input');
        if (input) input.value = '';
        if (!Router.read(SCHEMA).q) return;
        return eventsPage.update({ q: '', page: 1 });
    };

    // Initialize public-page navigation, notifications, and URL-driven event loading.
    document.addEventListener('DOMContentLoaded', function () {
        Router.renderNavAuth();
        NotificationBell.init();
        const form = document.getElementById('events-search-form');
        const input = document.getElementById('events-search-input');
        const clear = document.getElementById('events-search-clear');
        if (form) form.addEventListener('submit', function (event) {
            event.preventDefault();
            const q = input ? input.value.trim() : '';
            const current = Router.read(SCHEMA);
            if (!q && !current.q) return;
            eventsPage.update({ q: q, page: 1 });
        });
        if (clear) clear.addEventListener('click', window.clearEventSearch);
        const handleSearchInput = function () {
            if (clear) clear.classList.toggle('hidden', !input.value.trim());
            if (!input.value.trim()) window.clearEventSearch();
        };
        if (input) {
            input.addEventListener('input', handleSearchInput);
            input.addEventListener('search', handleSearchInput);
        }
        eventsPage.apply();
    });
})();