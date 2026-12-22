// Convert a local datetime-input value to an ISO UTC timestamp.
function convertLocalToUTC(dateTimeLocal) {
    if (!dateTimeLocal)
        return null;
    const localDate = new Date(dateTimeLocal);
    return localDate.toISOString();
}

// Activate the requested event or session tab on the matching page.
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

// Derive the upcoming, live, or past category from an event's dates.
function getActiveTabByDates(startTime, endTime) {
    const now = new Date();
    const start = new Date(startTime);
    const end = new Date(endTime);
    if (now >= start & now <= end) {
        return "live"
    } else if (now <= start) {
        return "upcoming"
    } else if (now >= start & now >= end) {
        return "past"
    }
}

// Return the active tab's data value, or null when no tab is selected.
function getActiveTab(containerClass, tabClass) {
    const activeTab = document.querySelector(
        `.${containerClass} .${tabClass}.active`
    );
    return activeTab?.dataset.tab ?? null;
}

// Truncate a string to the specified length and append an ellipsis if needed.
function truncate(str, len) {
    return str.length > len ? str.slice(0, len) + '…' : str;
}
// Show a modal by adding its open-state class.
function openModal(id) { document.getElementById(id)?.classList.add('open'); }
// Hide a modal and reset the associated session-status selector when applicable.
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

// Format a date using the application's Indian locale.
function formatDate(dateStr) {
    return new Date(dateStr).toLocaleDateString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric'
    });
}

// Format a timestamp as a localized date and time.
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
// Convert an ISO timestamp into the local datetime-input format.
function toLocalDatetimeInput(isoString) {
    if (!isoString) return '';
    const d = new Date(isoString);
    return d.getFullYear() + '-' +
        String(d.getMonth() + 1).padStart(2, '0') + '-' +
        String(d.getDate()).padStart(2, '0') + 'T' +
        String(d.getHours()).padStart(2, '0') + ':' +
        String(d.getMinutes()).padStart(2, '0');
}

// Format a timestamp as a localized time.
function formatTime(dateStr) {
    return new Date(dateStr).toLocaleTimeString('en-IN', {
        hour: '2-digit', minute: '2-digit'
    });
}

// Return a date's local calendar day as yyyy-mm-dd.
const dayKey = d => new Date(d).toLocaleDateString('en-CA');
// Parse a yyyy-mm-dd day key as local midnight.
const dayToDate = key => new Date(key + 'T00:00:00');

// Derive the attendee-facing session status, with cancellation taking precedence.
function getSessionStatus(item, now = new Date()) {
    if (item.status === 'Cancelled') return { key: 'cancelled', label: 'Cancelled' };  // same override as the server
    const s = new Date(item.startTime), e = new Date(item.endTime);
    if (now < s) return { key: 'upcoming', label: 'Upcoming' };
    if (now <= e) return { key: 'live', label: 'Live now' };
    return { key: 'completed', label: 'Completed' };
}

// Choose today when available, otherwise the nearest day (preferring future days on ties).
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

// Return a relative label for today, tomorrow, or yesterday when applicable.
function dayBadge(key) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((dayToDate(key) - today) / 86400000);
    return diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : '';
}

// Scroll the active agenda tab into the center of its horizontal strip.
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
 * Runs on pages containing the navigation or sidebar markup.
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
    // Build the mobile menu wrapper, toggle button, and dismissal handlers.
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

        // Check whether the root currently has the open-state class.
        const isOpen = function () { return root.classList.contains('is-open'); };

        // Set the menu's visual state and matching accessibility attributes.
        const setOpen = function (open) {
            root.classList.toggle('is-open', open);
            btn.setAttribute('aria-expanded', String(open));
            btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        };

        // Toggle the menu without letting the click count as an outside click.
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
        // Close the menu and restore focus when Escape is pressed.
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && isOpen()) { setOpen(false); btn.focus(); }
        });
        MOBILE.addEventListener('change', function () { setOpen(false); });
    }

    // Initialize mobile menus for navigation bars and dashboard sidebars.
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