/* Speaker dashboard — URL-driven.
 *   /speaker/profile
 *   /speaker/sessions?tab=past&page=2&size=10
 *
 * Uses from speaker.js:
 *   loadSpeakerProfile()
 *   loadMySessions(status, page, pageSize)
 * speaker.js calls back into: goToSessionsPage, setSessionsPageSize, syncSpeakerSessionsUrl
 */
(function () {
    'use strict';

    const SESSIONS_SCHEMA = {
        tab: { allowed: ['live', 'upcoming', 'past', 'cancelled'], default: 'live' },
        page: { type: 'int', min: 1, default: 1 },
        size: { allowed: ['5', '10', '15', '20'], default: '5' },
    };

    //let profileLoaded = false;
    let lastListKey = null;

    // Show the requested dashboard section and hide the others.
    function showSection(name) {
        ['profile', 'sessions'].forEach(function (s) {
            document.getElementById('section-' + s).classList.toggle('hidden', s !== name);
        });
    }

    // Mark the selected session-status tab as active.
    function setActiveTab(tab) {
        document.querySelectorAll('.speaker-session-tab').forEach(function (t) {
            t.classList.toggle('active', t.dataset.tab === tab);
        });
    }

    const speaker = Router.mount({
        base: '/speaker',
        defaultSection: 'profile',
        onSection: showSection,
        sections: {
            profile: {
                schema: {},
                // Load the speaker profile when its section is rendered.
                render: async function () {
                    //if (profileLoaded) return;
                    await loadSpeakerProfile();
                    //profileLoaded = true;
                },
            },
            sessions: {
                schema: SESSIONS_SCHEMA,
                // Apply the selected tab and pagination state before loading sessions.
                render: async function (state) {
                    const size = Number(state.size);
                    setActiveTab(state.tab);

                    const key = state.tab + '|' + size;               // old pagination belongs to the previous tab / page size
                    if (key !== lastListKey) {
                        document.getElementById('speaker-sessions-pagination').innerHTML = '';
                        lastListKey = key;
                    }

                    await loadMySessions(state.tab, state.page, size);
                },
            },
        },
    });

    // called by the pagination component in speaker.js
    // Route pagination changes through the speaker dashboard URL.
    window.goToSessionsPage = function (page) { return speaker.update({ page: page }); };
    // Change the page size and reset the speaker session list to page one.
    window.setSessionsPageSize = function (size) { return speaker.update({ size: String(size), page: 1 }); };

    // speaker.js reports what it really loaded (e.g. fell back to an earlier page) so the URL always matches
    // Replace the URL with the session list state that was actually loaded.
    window.syncSpeakerSessionsUrl = function (tab, page, size) {
        if (!tab || speaker.section() !== 'sessions') return;
        Router.go(speaker.urlFor('sessions', { tab: tab, page: page, size: String(size) }), { replace: true });
    };

    // Guard the dashboard, initialize its controls, and restore the URL state.
    document.addEventListener('DOMContentLoaded', async function () {
        if (!(await Router.guard({ roles: ['Speaker'] }))) return;

        initPageRole();
        NotificationBell.init();

        // Which "My Sessions" tabs each notification can change
        var SPEAKER_TABS_AFFECTED = {
            SessionLive: ['upcoming', 'live'],
            SessionCancelled: ['upcoming', 'live', 'cancelled'],
            SessionUpdated: ['upcoming', 'cancelled'],
            SpeakerAssigned: ['upcoming']
        };

        var liveTimer;
        // Debounce session reloads and ignore notifications for other visible tabs.
        function refreshSpeakerSessions(affectedTabs) {
            var activeBtn = document.querySelector('.speaker-session-tab.active');
            var tab = activeBtn ? activeBtn.dataset.tab : null;
            if (affectedTabs && tab && affectedTabs.indexOf(tab) === -1) return;   // not the tab on screen

            clearTimeout(liveTimer);
            // Refresh the current session list after a burst of live changes settles.
            liveTimer = setTimeout(function () {
                if (speaker.section() === 'sessions') speaker.apply();
            }, 600);
        }

        // Refresh only when the incoming notification can affect the visible tab.
        window.addEventListener('ep:notification', function (e) {
            var affected = SPEAKER_TABS_AFFECTED[e.detail && e.detail.type];
            if (affected) refreshSpeakerSessions(affected);
        });
        Realtime.on('speakerSessionsChanged', function (d) { refreshSpeakerSessions([d.fromTab, d.toTab]); });
        Realtime.on('resync', function () { refreshSpeakerSessions(null); });      // catch up after a dropped connection

        const name = Auth.getName();
        document.getElementById('spk-name').textContent = name;
        document.getElementById('spk-avatar').textContent = (name && name.charAt(0).toUpperCase()) || 'S';

        document.querySelectorAll('.speaker-session-tab').forEach(function (btn) {
            btn.addEventListener('click', function () { speaker.update({ tab: btn.dataset.tab, page: 1 }); });
        });

        await speaker.apply();   // restores section, tab, page and page size from the URL
    });
})();