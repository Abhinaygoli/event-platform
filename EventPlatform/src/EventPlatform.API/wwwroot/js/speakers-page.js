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

    document.addEventListener('DOMContentLoaded', async function () {
        Router.renderNavAuth();
        NotificationBell.init();
        var grid = document.getElementById('speakers-grid');

        try {
            var speakers = await apiFetch('/api/speakers');
            if (!speakers.length) {
                grid.innerHTML = '<div class="empty-state"><div class="empty-icon">🎤</div><h3>No speakers yet</h3></div>';
                return;
            }

            grid.innerHTML = speakers.map(function (speaker) {
                var name = speaker.name || 'Speaker';
                var photoUrl = safeHttpUrl(speaker.photoUrl);
                var linkedInUrl = safeHttpUrl(speaker.linkedInUrl);
                return '<article class="card card-glow" style="padding:24px;display:flex;flex-direction:column;gap:16px">' +
                    '<div style="display:flex;gap:16px;align-items:center">' +
                    (photoUrl ? '<img src="' + escapeHtml(photoUrl) + '" alt="" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:2px solid var(--border)" />' :
                        '<div class="avatar" style="width:64px;height:64px;font-size:22px;flex-shrink:0">' + escapeHtml(name.charAt(0)) + '</div>') +
                    '<div><div style="font-family:var(--font-display);font-size:17px;font-weight:700">' + escapeHtml(name) + '</div>' +
                    (speaker.designation ? '<div style="font-size:13px;color:var(--accent)">' + escapeHtml(speaker.designation) + '</div>' : '') +
                    (speaker.company ? '<div style="font-size:12px;color:var(--text-secondary)">' + escapeHtml(speaker.company) + '</div>' : '') +
                    '</div></div>' +
                    (speaker.bio ? '<p style="font-size:13px;color:var(--text-secondary);line-height:1.6">' + escapeHtml(speaker.bio.length > 120 ? speaker.bio.slice(0, 120) + '…' : speaker.bio) + '</p>' : '') +
                    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:auto">' +
                    '<span class="badge badge-accent">🎙 ' + escapeHtml(speaker.sessionCount) + ' sessions</span>' +
                    '<div style="display:flex;gap:8px">' + (linkedInUrl ? '<a href="' + escapeHtml(linkedInUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">LinkedIn →</a>' : '') +
                    '<a href="/speakers/' + encodeURIComponent(speaker.id) + '" class="btn btn-primary btn-sm">View profile</a></div></div></article>';
            }).join('');
        } catch (error) {
            grid.innerHTML = '<div class="error-state">Unable to load speakers: ' + escapeHtml(error.message || 'Request failed') + '</div>';
        }
    });
})();
