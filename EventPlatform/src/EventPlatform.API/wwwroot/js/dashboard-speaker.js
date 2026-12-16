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

    function showSection(name) {
        ['profile', 'sessions'].forEach(function (s) {
            document.getElementById('section-' + s).classList.toggle('hidden', s !== name);
        });
    }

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
                render: async function () {
                    //if (profileLoaded) return;
                    await loadSpeakerProfile();
                    //profileLoaded = true;
                },
            },
            sessions: {
                schema: SESSIONS_SCHEMA,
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
    window.goToSessionsPage = function (page) { return speaker.update({ page: page }); };
    window.setSessionsPageSize = function (size) { return speaker.update({ size: String(size), page: 1 }); };

    // speaker.js reports what it really loaded (e.g. fell back to an earlier page) so the URL always matches
    window.syncSpeakerSessionsUrl = function (tab, page, size) {
        if (!tab || speaker.section() !== 'sessions') return;
        Router.go(speaker.urlFor('sessions', { tab: tab, page: page, size: String(size) }), { replace: true });
    };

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
        function refreshSpeakerSessions(affectedTabs) {
            var activeBtn = document.querySelector('.speaker-session-tab.active');
            var tab = activeBtn ? activeBtn.dataset.tab : null;
            if (affectedTabs && tab && affectedTabs.indexOf(tab) === -1) return;   // not the tab on screen

            clearTimeout(liveTimer);
            liveTimer = setTimeout(function () {
                if (speaker.section() === 'sessions') speaker.apply();
            }, 600);
        }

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