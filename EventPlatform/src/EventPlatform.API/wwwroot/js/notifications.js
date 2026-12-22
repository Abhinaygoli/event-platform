// Encapsulate notification loading, rendering, and bell interactions.
const NotificationBell = (() => {
    const PAGE = 20;
    // Where a Welcome notification takes you. Change this to your attendee landing page.
    const DASHBOARD_URL = '/attendee/agenda';

    let items = [], unread = 0, hasMore = false, loadingMore = false;
    let root, bellBtn, badge, list, readAllBtn, unreadAllBtn, deleteAllBtn, confirmTimer = null;

    // Wrap an SVG path fragment in the shared notification icon markup.
    const svg = p => `<svg viewBox="0 0 24 24" fill="yellow" stroke="yellow" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
    const ICON_BELL = svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>');
    const ICON_CHECK = svg('<path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor"/>');                                      // mark as read
    const ICON_DOT = svg('<circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>'); // mark as unread
    const ICON_TRASH = svg(                                                                                                        // delete
        '<path d="M3 6h18" fill="none" stroke="currentColor"/>' +
        '<path d="M8 6V4h8v2" fill="none" stroke="currentColor"/>' +
        '<path d="M19 6l-1 14H6L5 6" fill="none" stroke="currentColor"/>' +
        '<path d="M10 11v6M14 11v6" fill="none" stroke="currentColor"/>');

    // Escape notification text before inserting it into HTML.
    const esc = s => String(s ?? '').replace(/[&<>"']/g,
        c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // Format an ISO timestamp as a compact relative age.
    function timeAgo(iso) {
        const m = Math.floor((Date.now() - new Date(iso)) / 60000);
        if (m < 1) return 'just now';
        if (m < 60) return `${m}m ago`;
        const h = Math.floor(m / 60);
        return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
    }

    // Render notification rows, unread controls, and the current scroll position.
    function render() {
        const top = list.scrollTop;                          // keep scroll position across re-renders
        badge.textContent = unread > 99 ? '99+' : unread;
        badge.hidden = unread === 0;
        bellBtn.classList.toggle('has-unread', unread > 0);
        bellBtn.setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');
        readAllBtn.hidden = unread === 0;
        unreadAllBtn.hidden = items.length === 0 || (!hasMore && items.every(n => !n.isRead));
        deleteAllBtn.hidden = items.length === 0;

        if (!items.length) {
            list.innerHTML = '<div class="notif-empty">You\'re all caught up</div>';
            return;
        }

        const rows = items.map(n => `
          <div class="notif-row ${n.isRead ? '' : 'unread'}">
            <button class="notif-item" data-id="${n.id}"
                data-event="${n.eventId || ''}" data-session="${n.sessionId || ''}" data-type="${esc(n.type)}">
              <span class="notif-dot"></span>
              <span class="notif-body">
                <span class="notif-msg">${esc(n.message)}</span>
                <span class="notif-time">${timeAgo(n.createdAt)}</span>
              </span>
            </button>
            <button class="notif-toggle" data-id="${n.id}"
                    title="${n.isRead ? 'Mark as unread' : 'Mark as read'}"
                    aria-label="${n.isRead ? 'Mark as unread' : 'Mark as read'}">
              ${n.isRead ? ICON_DOT : ICON_CHECK}
            </button>
            <button class="notif-delete" data-id="${n.id}" title="Delete" aria-label="Delete notification">
              ${ICON_TRASH}
            </button>
          </div>`).join('');

        const footer = loadingMore
            ? '<div class="notif-loading"><span class="notif-spinner"></span>Loading…</div>'
            : (!hasMore && items.length > PAGE ? '<div class="notif-end">You\'ve reached the end</div>' : '');

        list.innerHTML = rows + footer;
        list.scrollTop = top;
    }

    // First page (also used to re-sync after a reconnect)
    // Fetch the initial notification page and unread total from the API.
    async function load() {
        const data = await apiFetch(`/api/notifications?skip=0&take=${PAGE}`);
        items = data.items; unread = data.unreadCount; hasMore = data.hasMore;
        render();
    }

    // Next page, triggered by scrolling near the bottom of the list
    // Append the next server page while avoiding duplicates from realtime pushes.
    async function loadMore() {
        if (loadingMore || !hasMore) return;
        loadingMore = true; render();
        try {
            // skip = items.length works because realtime items are prepended locally too and deleted
            // items are removed locally and excluded by the server;
            // dedupe by id covers a race with an in-flight push
            const data = await apiFetch(`/api/notifications?skip=${items.length}&take=${PAGE}`);
            const seen = new Set(items.map(n => n.id));
            items = items.concat(data.items.filter(n => !seen.has(n.id)));
            hasMore = data.hasMore;
            unread = data.unreadCount;
        } catch { /* leave hasMore as is: scrolling again retries */ }
        finally { loadingMore = false; render(); }
    }

    // One item: optimistic update, rolled back if the request fails
    // Optimistically change one notification's read state and restore on failure.
    async function setRead(id, read) {
        const n = items.find(x => x.id === id);
        if (!n || n.isRead === read) return;
        n.isRead = read;
        unread = Math.max(0, unread + (read ? -1 : 1));
        render();
        try {
            await apiFetch(`/api/notifications/${id}/${read ? 'read' : 'unread'}`, { method: 'PATCH' });
        } catch {
            n.isRead = !read;
            unread = Math.max(0, unread + (read ? 1 : -1));
            render();
        }
    }

    // Every notification, including ones not loaded yet
    // Update read state for all notifications, restoring visible state if the API call fails.
    async function setAll(read) {
        if (!items.length) return;
        disarmDeleteAll();
        const prev = items.map(n => n.isRead), prevUnread = unread;
        items.forEach(n => n.isRead = read);
        unread = read ? 0 : Math.max(unread, items.length);
        render();
        try {
            await apiFetch(`/api/notifications/${read ? 'read-all' : 'unread-all'}`, { method: 'PATCH' });
        } catch {
            items.forEach((n, i) => n.isRead = prev[i]);
            unread = prevUnread;
            render();
            return;
        }
        if (!read) {   // the server knows the true total (older, unloaded rows are unread now too)
            apiFetch('/api/notifications/unread-count')
                .then(d => { unread = d.unreadCount; render(); })
                .catch(() => { });
        }
    }

    // One item: removed straight away, put back in the same place if the request fails
    // Optimistically delete one notification, restoring it if deletion fails.
    async function deleteOne(id) {
        const index = items.findIndex(x => x.id === id);
        if (index < 0) return;
        const [removed] = items.splice(index, 1);
        if (!removed.isRead) unread = Math.max(0, unread - 1);
        render();
        try {
            await apiFetch(`/api/notifications/${id}`, { method: 'DELETE' });
        } catch {
            items.splice(index, 0, removed);
            if (!removed.isRead) unread++;
            render();
            showToast('Could not delete the notification. Please try again.', 'error');
            return;
        }
        // The list may now be too short to scroll, so top it up from the server
        if (hasMore && items.length < PAGE) loadMore();
    }

    // Every notification, including ones not loaded yet
    // Delete all notifications and restore the prior list if the request fails.
    async function deleteAll() {
        if (!items.length) return;
        const prev = items, prevUnread = unread, prevMore = hasMore;
        items = []; unread = 0; hasMore = false;
        render();
        try {
            await apiFetch('/api/notifications', { method: 'DELETE' });
        } catch {
            items = prev; unread = prevUnread; hasMore = prevMore;
            render();
            showToast('Could not delete the notifications. Please try again.', 'error');
        }
    }

    // "Delete all" needs a second click to confirm; it resets itself after a few seconds
    // Reset the delete-all confirmation state and its timeout.
    function disarmDeleteAll() {
        clearTimeout(confirmTimer);
        confirmTimer = null;
        if (!deleteAllBtn) return;
        deleteAllBtn.classList.remove('armed');
        deleteAllBtn.textContent = 'Delete all';
    }

    // Build the notification bell, connect user interactions, and load current notifications.
    function init(containerId = 'notif-bell') {
        if (!['Attendee', 'Speaker'].includes(Auth.getRole())) { return; }
        root = document.getElementById(containerId);
        if (!root) return;

        root.innerHTML = `
          <button class="notif-btn" aria-label="Notifications" aria-expanded="false">${ICON_BELL}<span class="notif-badge" hidden>0</span></button>
          <div class="notif-panel" hidden>
            <div class="notif-head">
              <strong>Notifications</strong>
              <span class="notif-actions">
                <button class="notif-readall">Mark all read</button>
                <button class="notif-unreadall">Mark all unread</button>
                <button class="notif-deleteall">Delete all</button>
              </span>
            </div>
            <div class="notif-list"></div>
          </div>`;

        bellBtn = root.querySelector('.notif-btn');
        badge = root.querySelector('.notif-badge');
        list = root.querySelector('.notif-list');
        readAllBtn = root.querySelector('.notif-readall');
        unreadAllBtn = root.querySelector('.notif-unreadall');
        deleteAllBtn = root.querySelector('.notif-deleteall');
        const panel = root.querySelector('.notif-panel');

        // Open or close the panel and reset transient confirmation state when closing.
        const setOpen = open => {
            panel.hidden = !open;
            bellBtn.setAttribute('aria-expanded', String(open));
            if (open) render();                       // refresh the "5m ago" labels
            else disarmDeleteAll();
        };
        bellBtn.onclick = e => { e.stopPropagation(); setOpen(panel.hidden); };

        // composedPath() is captured when the click happens, so a click on a button that the list
        // re-render has since removed (mark read, delete) still counts as inside the bell
        document.addEventListener('click', e => { if (!e.composedPath().includes(root)) setOpen(false); });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });

        readAllBtn.onclick = () => setAll(true);
        unreadAllBtn.onclick = () => setAll(false);
        deleteAllBtn.onclick = () => {
            if (!deleteAllBtn.classList.contains('armed')) {
                deleteAllBtn.classList.add('armed');
                deleteAllBtn.textContent = 'Click again to confirm';
                confirmTimer = setTimeout(disarmDeleteAll, 4000);
                return;
            }
            disarmDeleteAll();
            deleteAll();
        };

        list.addEventListener('scroll', () => {
            if (list.scrollTop + list.clientHeight >= list.scrollHeight - 80) loadMore();
        });

        list.addEventListener('click', e => {
            const del = e.target.closest('.notif-delete');
            if (del) { deleteOne(del.dataset.id); return; }

            const toggle = e.target.closest('.notif-toggle');
            if (toggle) {
                const n = items.find(x => x.id === toggle.dataset.id);
                if (n) setRead(n.id, !n.isRead);
                return;
            }
            const el = e.target.closest('.notif-item');
            if (!el) return;
            setRead(el.dataset.id, true);

            // Welcome has no event or session: it opens the dashboard instead
            if (el.dataset.type === 'Welcome') {
                setOpen(false);
                if (location.pathname.replace(/\/+$/, '') !== DASHBOARD_URL) window.location.href = DASHBOARD_URL;
                return;
            }

            const eventId = el.dataset.event, sessionId = el.dataset.session;
            if (!eventId || el.dataset.type === 'EventCancelled') return;

            // Already on this event's page: no reload, jump straight to the session
            const here = typeof getCurrentEventId === 'function' ? getCurrentEventId() : null;
            if (here && here.toLowerCase() === eventId.toLowerCase()) {
                setOpen(false);
                if (sessionId && typeof openSessionFromNotification === 'function')
                    openSessionFromNotification(eventId, sessionId);
                return;
            }

            // Another page: hand the session over through sessionStorage, keep the URL as /events/{id}
            if (sessionId) {
                try {
                    sessionStorage.setItem('ep_open_session',
                        JSON.stringify({ eventId, sessionId, at: Date.now() }));
                } catch { }
            }
            window.location.href = '/events/' + eventId;
        });

        Realtime.on('notification', n => {
            if (!items.some(x => x.id === n.id)) { items = [n, ...items]; unread++; }
            render();
            showToast(esc(n.message), 'info');
            window.dispatchEvent(new CustomEvent('ep:notification', { detail: n }));
        });
        // read/unread done in another tab or device: apply it locally, no API call
        Realtime.on('notificationsChanged', d => {
            if (d.id) { const n = items.find(x => x.id === d.id); if (n) n.isRead = d.isRead; }
            else items.forEach(n => n.isRead = d.isRead);
            unread = d.unreadCount;
            render();
        });
        // deleted in another tab or device: remove it locally, no API call
        Realtime.on('notificationsDeleted', d => {
            if (d.id) items = items.filter(n => n.id !== d.id);
            else { items = []; hasMore = false; }
            unread = d.unreadCount;
            render();
            if (d.id && hasMore && items.length < PAGE) loadMore();
        });
        Realtime.on('resync', () => load().catch(() => { }));   // catch up after being offline

        load().catch(() => { }).finally(() => Realtime.start());
    }

    return { init };
})();