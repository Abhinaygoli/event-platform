(function () {
    'use strict';

    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
        });
    }

    function safeHttpUrl(value) {
        if (!value) return '';
        try {
            var url = new URL(value, window.location.origin);
            return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
        } catch (_) {
            return '';
        }
    }

    var speakerId = window.location.pathname.split('/')[2] || '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(speakerId)) {
        window.location.replace('/speakers');
        return;
    }

    var route = Router.mount({
        base: '/speakers/' + speakerId,
        defaultSection: '',
        onError: function (error) {
            document.getElementById('speaker-profile').innerHTML = '<div class="error-state">' +
                escapeHtml(error.message || 'Unable to load this speaker profile.') +
                '<div style="margin-top:16px"><a class="btn btn-ghost" href="/speakers">Back to speakers</a></div></div>';
        },
        sections: {
            '': {
                schema: {
                    page: { type: 'int', min: 1, default: 1 },
                    size: { allowed: ['5', '10', '20', '50'], default: '10' }
                },
                render: async function (state) {
                    var profileContainer = document.getElementById('speaker-profile');
                    var sessionsContainer = document.getElementById('speaker-profile-sessions');
                    var query = new URLSearchParams({ page: String(state.page), pageSize: String(state.size) });
                    var sessionsRequest = apiFetch('/api/sessions/by-speaker/' + encodeURIComponent(speakerId) + '?' + query.toString())
                        .then(function (data) { return { data: data }; })
                        .catch(function (error) { return { error: error }; });
                    var profile = await apiFetch('/api/speakers/' + encodeURIComponent(speakerId));
                    var photoUrl = safeHttpUrl(profile.photoUrl);
                    var linkedInUrl = safeHttpUrl(profile.linkedInUrl);
                    profileContainer.innerHTML = '<div class="page-header"><div class="speaker-profile-hero">' +
                        (photoUrl ? '<img src="' + escapeHtml(photoUrl) + '" alt="" style="width:96px;height:96px;border-radius:50%;object-fit:cover;border:2px solid var(--border)" />' :
                            '<div class="avatar" style="width:96px;height:96px;font-size:30px">' + escapeHtml((profile.name || 'S').charAt(0)) + '</div>') +
                        '<div><div class="page-title">' + escapeHtml(profile.name || 'Speaker') + '</div>' +
                        (profile.designation ? '<div style="color:var(--accent);margin-top:4px">' + escapeHtml(profile.designation) + '</div>' : '') +
                        (profile.company ? '<div class="page-sub">' + escapeHtml(profile.company) + '</div>' : '') +
                        (profile.bio ? '<p style="max-width:760px;margin-top:16px;line-height:1.7;color:var(--text-secondary);white-space:pre-wrap">' + escapeHtml(profile.bio) + '</p>' : '') +
                        '<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:16px"><span class="badge badge-accent">🎙 ' +
                        escapeHtml(profile.sessionCount) + ' sessions</span>' + (linkedInUrl ? '<a href="' + escapeHtml(linkedInUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">LinkedIn →</a>' : '') +
                        '</div></div></div></div>';
                    document.title = (profile.name || 'Speaker') + ' — EventPlatform';

                    sessionsContainer.innerHTML = '<div class="loading-spinner"></div>';
                    try {
                        var sessionResult = await sessionsRequest;
                        if (sessionResult.error) throw sessionResult.error;
                        var data = sessionResult.data;
                        if (!data.items.length && state.page > 1) {
                            return route.update({ page: Math.max(1, data.totalPages || 1), size: state.size }, { replace: true });
                        }
                        if (data.page !== state.page) {
                            return route.update({ page: data.page || 1, size: state.size }, { replace: true });
                        }
                        if (!data.items.length) {
                            sessionsContainer.innerHTML = '<div class="empty-state"><div class="empty-icon">🎙</div><h3>No sessions listed yet</h3></div>';
                            document.getElementById('speaker-profile-sessions-pagination').innerHTML = '';
                            return;
                        }

                        sessionsContainer.innerHTML = data.items.map(function (session) {
                            var status = escapeHtml(session.status || 'Scheduled');
                            return '<article class="session-card card"><div class="session-header"><div class="session-time">' +
                                escapeHtml(formatDateTime(session.startTime)) + ' <span class="time-sep">→</span> ' + escapeHtml(formatDateTime(session.endTime)) +
                                '</div><span class="session-status status-' + status.toLowerCase().replace(/[^a-z-]/g, '') + '">' + status + '</span></div>' +
                                '<div class="session-body"><h3 class="session-title">' + escapeHtml(session.title) + '</h3>' +
                                (session.description ? '<p class="session-desc">' + escapeHtml(session.description.length > 240 ? session.description.slice(0, 240) + '…' : session.description) + '</p>' : '') +
                                '<div class="session-meta-row"><a href="/events/' + encodeURIComponent(session.eventId) + '">' + escapeHtml(session.eventTitle || 'View event') + '</a>' +
                                (session.room ? '<span class="session-room">🏛 ' + escapeHtml(session.room) + '</span>' : '') + '</div></div>' +
                                '<div class="session-footer"><a class="btn btn-ghost btn-sm" href="/sessions/' + encodeURIComponent(session.id) + '">Session details</a></div></article>';
                        }).join('');

                        renderPagination(data, 'speaker-profile-sessions-pagination', function (page) {
                            return route.update({ page: page });
                        }, {
                            showPageSizeSelector: true,
                            showItemCount: true,
                            pageSizes: [5, 10, 20, 50],
                            onPageSizeChange: function (size) { return route.update({ size: String(size), page: 1 }); }
                        });
                    } catch (error) {
                        sessionsContainer.innerHTML = '<div class="error-state">Unable to load sessions: ' + escapeHtml(error.message || 'Request failed') + '</div>';
                        document.getElementById('speaker-profile-sessions-pagination').innerHTML = '';
                    }
                }
            }
        }
    });

    document.addEventListener('DOMContentLoaded', function () {
        Router.renderNavAuth();
        NotificationBell.init();
        route.apply();
    });
})();
