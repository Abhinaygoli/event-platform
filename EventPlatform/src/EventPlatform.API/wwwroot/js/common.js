function convertLocalToUTC(dateTimeLocal) {
    if (!dateTimeLocal)
        return null;
    const localDate = new Date(dateTimeLocal);
    return localDate.toISOString();
}

function applyAdminActiveEventTab(page, activeTab) {
    if (page == 'admin-event-tab') {
        document.querySelectorAll('.admin-event-tab').forEach(tab => {
            tab.textContent.toLowerCase().trim() === activeTab ? tab.classList.add('active') : tab.classList.remove('active')
        });
    } else if (page == 'session-tab') {
        document.querySelectorAll('.session-tab').forEach(tab => {
            tab.textContent.toLowerCase().trim() === activeTab ? tab.classList.add('active') : tab.classList.remove('active')
        });
    }
}

function getActiveTabByDates(startTime, endTime) {
    const now = new Date();
    const start = new Date(startTime);
    const end = new Date(endTime);
    //Here write a code we need to get the status based on dates.
    if (now >= start & now <= end) {
        return "live"
    } else if (now <= start) {
        return "upcoming"
    } else if (now >= start & now >= end) {
        return "past"
    }
}

function getActiveTab(containerClass, tabClass) {
    const activeTab = document.querySelector(
        `.${containerClass} .${tabClass}.active`
    );
    return activeTab?.dataset.tab ?? null;
}

function truncate(str, len) {
    return str.length > len ? str.slice(0, len) + '…' : str;
}
function openModal(id) { document.getElementById(id)?.classList.add('open'); }
function closeModal(id) {
    if (id === 'edit-session-dates-modal') {
        const eventId = document.getElementById('dates-event-id').value;
        const sessionId = document.getElementById('dates-session-id').value;
        const optionreset = document.getElementById(`${eventId + sessionId}`);
        if (optionreset) {
            optionreset.value = '';
        }
    }
    document.getElementById(id)?.classList.remove('open');
}

function formatDate(dateStr) {
    return new Date(dateStr).toLocaleDateString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric'
    });
}

function formatDateTime(dateStr) {
    return new Date(dateStr).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

// ── Utilities ─────────────────────────────────────────────────
function toLocalDatetimeInput(isoString) {
    if (!isoString) return '';
    const d = new Date(isoString);
    return d.getFullYear() + '-' +
        String(d.getMonth() + 1).padStart(2, '0') + '-' +
        String(d.getDate()).padStart(2, '0') + 'T' +
        String(d.getHours()).padStart(2, '0') + ':' +
        String(d.getMinutes()).padStart(2, '0');
}

function formatTime(dateStr) {
    return new Date(dateStr).toLocaleTimeString('en-IN', {
        hour: '2-digit', minute: '2-digit'
    });
}

const dayKey = d => new Date(d).toLocaleDateString('en-CA'); // yyyy-mm-dd (local)
const dayToDate = key => new Date(key + 'T00:00:00');

function getSessionStatus(item, now = new Date()) {
    if (item.status === 'Cancelled') return { key: 'cancelled', label: 'Cancelled' };  // same override as the server
    const s = new Date(item.startTime), e = new Date(item.endTime);
    if (now < s) return { key: 'upcoming', label: 'Upcoming' };
    if (now <= e) return { key: 'live', label: 'Live now' };
    return { key: 'completed', label: 'Completed' };
}

// Today if it has sessions, otherwise the nearest day (ties prefer the future)
function pickDefaultDay(days) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    let best = days[0], bestScore = Infinity;
    days.forEach(d => {
        const diff = Math.round((dayToDate(d) - today) / 86400000);
        const score = Math.abs(diff) * 2 + (diff < 0 ? 1 : 0); // future wins ties
        if (score < bestScore) { best = d; bestScore = score; }
    });
    return best;
}

function dayBadge(key) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((dayToDate(key) - today) / 86400000);
    return diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : '';
}

function centerActiveTab(smooth) {
    const strip = document.querySelector('#agenda-list .agenda-tabs');
    const tab = strip?.querySelector('.agenda-tab.active');
    if (!strip || !tab) return;
    strip.scrollTo({
        left: tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2,
        behavior: smooth ? 'smooth' : 'auto'
    });
}

/* Mobile navigation menu (hamburger dropdown).
 *
 * For every <nav class="nav"> (landing, events, event detail ...) and <aside class="sidebar">
 * (admin / attendee / speaker dashboards) this script:
 *   1. moves the collapsible items (links, sign-in area, user block, logout) into one wrapper element
 *      (.nav-menu / .sidebar-menu), so CSS can show it as an overlay dropdown on phones
 *      (on wide screens the wrapper uses display: contents, so nothing changes), and
 *   2. adds the hamburger button and its open / close behavior.
 *
 * The notification bell stays where it is (outside the wrapper), so it is always visible in the header.
 *
 * Include once per page, after common.js:  <script src="/js/mobile-nav.js"></script>
 */
(function () {
    'use strict';

    const MOBILE = window.matchMedia('(max-width: 768px)');

    const ICONS =
        '<svg class="icon-menu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
        '<path d="M4 6h16M4 12h16M4 18h16" /></svg>' +
        '<svg class="icon-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
        '<path d="M6 6l12 12M18 6L6 18" /></svg>';

    // Moves every child of `host` that is not "kept" into a new wrapper element.
    function wrap(host, className, isKept) {
        let menu = host.querySelector(':scope > .' + className);
        if (menu) return menu;

        menu = document.createElement('div');
        menu.className = className;
        Array.from(host.children).forEach(function (child) {
            if (!isKept(child)) menu.appendChild(child);
        });
        host.appendChild(menu);
        return menu;
    }

    // root     = element that gets the .is-open class (nav or sidebar)
    // menuHost = element whose children are collapsed (.nav-links, or the sidebar itself)
    function setup(root, menuHost, className, isKept) {
        if (root.querySelector(':scope > .menu-toggle')) return;   // already wired

        const menu = wrap(menuHost, className, isKept);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'menu-toggle';
        btn.setAttribute('aria-label', 'Open menu');
        btn.setAttribute('aria-expanded', 'false');
        btn.innerHTML = ICONS;

        // sidebar: button right after the logo; nav: at the end of the bar (after the bell)
        if (root === menuHost) root.insertBefore(btn, menu);
        else root.appendChild(btn);

        const isOpen = function () { return root.classList.contains('is-open'); };

        const setOpen = function (open) {
            root.classList.toggle('is-open', open);
            btn.setAttribute('aria-expanded', String(open));
            btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        };

        btn.addEventListener('click', function (e) {
            e.stopPropagation();
            setOpen(!isOpen());
        });

        // choosing a link (or Logout) closes the menu
        root.addEventListener('click', function (e) {
            if (e.target.closest('.menu-toggle')) return;
            if (e.target.closest('a')) setOpen(false);
        });

        // tap outside / Escape / growing past the phone breakpoint
        document.addEventListener('click', function (e) {
            if (isOpen() && !root.contains(e.target)) setOpen(false);
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && isOpen()) { setOpen(false); btn.focus(); }
        });
        MOBILE.addEventListener('change', function () { setOpen(false); });
    }

    document.addEventListener('DOMContentLoaded', function () {
        document.querySelectorAll('nav.nav').forEach(function (nav) {
            const links = nav.querySelector(':scope > .nav-links');
            if (links) setup(nav, links, 'nav-menu', function (c) { return c.id === 'notif-bell'; });
        });

        document.querySelectorAll('aside.sidebar').forEach(function (sidebar) {
            setup(sidebar, sidebar, 'sidebar-menu', function (c) {
                return c.classList.contains('sidebar-logo') || c.classList.contains('menu-toggle');
            });
        });
    });
})();