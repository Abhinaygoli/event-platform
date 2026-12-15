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
    };

    const eventsPage = Router.mount({
        base: '/events',
        defaultSection: '',
        sections: {
            '': {
                schema: SCHEMA,
                render: async function (state) {
                    await loadEvents(state.page, Number(state.size), 'upcoming', '', { onEmptyPageFallback: true });

                    // loadEvents fell back to an earlier page (e.g. ?page=99) -> make the URL match
                    if (currentEventsPage !== state.page) {
                        Router.go(eventsPage.urlFor('', Object.assign({}, state, { page: currentEventsPage })), { replace: true });
                    }
                },
            },
        },
    });

    window.goToEventsPage = function (page) { return eventsPage.update({ page: page }); };
    window.setEventsPageSize = function (size) { return eventsPage.update({ size: String(size), page: 1 }); };

    document.addEventListener('DOMContentLoaded', function () {
        Router.renderNavAuth();
        NotificationBell.init();
        eventsPage.apply();
    });
})();