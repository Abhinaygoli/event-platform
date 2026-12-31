(function () {
    'use strict';

    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
        });
    }

    function safeImageUrl(value) {
        if (!value) return '';
        try {
            var url = new URL(value, window.location.origin);
            return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
        } catch (_) {
            return '';
        }
    }

    document.addEventListener('DOMContentLoaded', async function () {
        Router.renderNavAuth();
        NotificationBell.init();

        var container = document.getElementById('session-details');
        var match = window.location.pathname.match(/^\/sessions\/([0-9a-f-]{36})\/?$/i);
        if (!match) {
            container.innerHTML = '<div class="error-state">Invalid session link.<div style="margin-top:16px"><a class="btn btn-ghost" href="/events">Browse events</a></div></div>';
            return;
        }

        try {
            var session = await apiFetch('/api/sessions/' + encodeURIComponent(match[1]));
            var tags = (session.tags || '').split(',').map(function (tag) { return tag.trim(); }).filter(Boolean);
            var speakerPhoto = safeImageUrl(session.speakerPhotoUrl);
            var speaker = session.speakerName
                ? '<a href="/speakers/' + encodeURIComponent(session.speakerId) + '">' + escapeHtml(session.speakerName) + '</a>'
                : 'Speaker to be announced';

            container.innerHTML = '<div class="page-header"><div><div class="page-title">' + escapeHtml(session.title) +
                '</div><div class="page-sub"><a href="/events/' + encodeURIComponent(session.eventId) + '">' +
                escapeHtml(session.eventTitle || 'View event') + '</a></div></div><span class="badge badge-accent">' +
                escapeHtml(session.status || 'Scheduled') + '</span></div>' +
                '<article class="card card-glow session-detail-card">' +
                (session.description ? '<p style="font-size:15px;line-height:1.75;color:var(--text-secondary);white-space:pre-wrap">' + escapeHtml(session.description) + '</p>' :
                    '<p style="color:var(--text-muted)">No session description is available.</p>') +
                '<div class="session-detail-meta">' +
                '<div><div class="text-muted">Date and time</div><div>' + escapeHtml(formatDateTime(session.startTime)) + ' – ' + escapeHtml(formatDateTime(session.endTime)) + '</div></div>' +
                '<div><div class="text-muted">Room</div><div>' + escapeHtml(session.room || 'To be announced') + '</div></div>' +
                '<div><div class="text-muted">Speaker</div><div style="display:flex;align-items:center;gap:10px;margin-top:4px">' +
                (speakerPhoto ? '<img src="' + escapeHtml(speakerPhoto) + '" alt="" style="width:36px;height:36px;border-radius:50%;object-fit:cover" />' : '') + speaker + '</div></div>' +
                '</div>' +
                (tags.length ? '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:24px">' + tags.map(function (tag) {
                    return '<span class="tag-chip">' + escapeHtml(tag) + '</span>';
                }).join('') + '</div>' : '') +
                '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:28px"><a class="btn btn-primary" href="/events/' +
                encodeURIComponent(session.eventId) + '">View event schedule</a><a class="btn btn-ghost" href="/events">Browse events</a></div>' +
                '</article>';
            document.title = session.title + ' — EventPlatform';
        } catch (error) {
            container.innerHTML = '<div class="error-state">' + escapeHtml(error.message || 'Unable to load this session.') +
                '<div style="margin-top:16px"><a class="btn btn-ghost" href="/events">Browse events</a></div></div>';
        }
    });
})();
