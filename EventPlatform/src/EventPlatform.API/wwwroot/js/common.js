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