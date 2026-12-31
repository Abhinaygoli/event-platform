const agendaState = {
    events: [], eventId: '',
    days: [],            // [{ date, count, lastEndTime }]  (summary, all days)
    activeDay: null,
    sessions: [],        // sessions of the active day only
    loadingDay: false,
    autoPicked: true,    // true when the day was chosen automatically
    hideCompleted: (() => {
        try { return localStorage.getItem('agenda-hide-completed') === '1'; } catch { return false; }
    })(),
    cache: new Map(),    // "eventId|day" -> sessions
    reqId: 0, timer: null, centerOnRender: true,
    loaded: false
};

// Return the date keys for all agenda days.
const dayList = () => agendaState.days.map(d => d.date);

// Route day and event selections through the dashboard URL when available.
window.agendaUrl = {
    day: d => window.goToAgendaDay ? goToAgendaDay(d) : selectDay(d, { manual: true }),
    event: id => window.goToAgendaEvent ? goToAgendaEvent(id) : setAgendaEvent(id)
};
// Keep the agenda URL synchronized with the selected event and manually chosen day.
const syncAgendaViewUrl = () => window.syncAgendaUrl &&
    syncAgendaUrl(agendaState.eventId, agendaState.autoPicked ? '' : (agendaState.activeDay || ''));

// Mark the agenda as unloaded and display a readable load error.
function showAgendaError(err) {
    agendaState.loaded = false;
    const el = document.getElementById('agenda-results') || document.getElementById('agenda-list');
    if (el) el.innerHTML = `<div class="error-state">${escapeHtml(err.message)}</div>`;
}

// called by the dashboard when another section opens, so the next visit does a full load
// Stop hidden-section refreshes and force a full agenda reload on the next visit.
function resetAgendaView() {
    clearInterval(agendaState.timer);   // no need to keep re-rendering badges on a hidden section
    agendaState.loaded = false;
}

// ---------- API ----------
// Load events that contain sessions available in the attendee's agenda.
async function loadAgendaEventDetails() {
    agendaState.events = await apiFetch('/api/agenda/events');
}

// Fetch the day summaries, optionally filtered to one event.
const fetchDays = eventId => {
    const q = new URLSearchParams({ tzOffset: -new Date().getTimezoneOffset() });
    if (eventId) q.set('eventId', eventId);
    return apiFetch(`/api/agenda/days?${q}`);
};

// Fetch agenda sessions falling within one local calendar day.
const fetchDay = (day, eventId) => {
    const { from, to } = dayRange(day);
    const q = new URLSearchParams({ from, to });
    if (eventId) q.set('eventId', eventId);
    return apiFetch(`/api/agenda?${q}`);
};

// Update the overall agenda count when viewing all events.
function updateAgendaStat() {
    const st = agendaState;
    if (!st.eventId) {
        document.getElementById('stat-agenda').textContent = st.days.reduce((n, d) => n + d.count, 0);
    }
}

// Refresh the available agenda-day summaries and their stat card.
async function loadDays() {
    agendaState.days = await fetchDays(agendaState.eventId);
    updateAgendaStat();
}

// Compare API snapshots to avoid unnecessary rerendering.
const sameData = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Convert a local day key into an ISO range spanning that calendar day.
function dayRange(day) {
    const from = dayToDate(day);                      // local midnight
    const to = new Date(from); to.setDate(to.getDate() + 1);
    return { from: from.toISOString(), to: to.toISOString() };
}

// ---------- Flow ----------
// Load agenda events and days, select the requested or nearest available day, and start refreshes.
async function loadMyAgenda({ eventId = '', day = '' } = {}) {
    const container = document.getElementById('agenda-list');
    if (!container) return;
    const st = agendaState;

    container.innerHTML = `
    <div id="agenda-controls" class="agenda-controls"></div>
    <div id="agenda-results"><div class="loading-spinner"></div></div>`;

    try {
        st.loaded = false;
        st.cache.clear(); st.activeDay = null; st.sessions = [];
        //await Promise.all([loadAgendaEventDetails(), loadDays()]);
        await loadAgendaEventDetails();
        st.eventId = st.events.some(e => String(e.id) === eventId) ? eventId : '';   // unknown id in URL -> all events
        await loadDays();

        if (st.days.length) {
            if (dayList().includes(day)) await selectDay(day, { manual: true, refreshDays: false });
            else await selectDay(pickDefaultDay(dayList()));
        } else { renderControls(); renderResults(); syncAgendaViewUrl(); }
        st.loaded = true;

        // refresh Live / Completed badges without refetching
        clearInterval(st.timer);
        st.timer = setInterval(() => {
            if (!st.loadingDay) { renderControls(); renderResults(); }
        }, 60_000);
    } catch (err) {
        container.innerHTML = `<div class="error-state">${escapeHtml(err.message)}</div>`;
    }
}

// URL -> view. Called on first load, refresh and Back/Forward.
// Apply URL-selected agenda state, loading the full view only when needed.
async function applyAgendaRoute({ eventId = '', day = '' } = {}) {
    const st = agendaState;
    // Opening the agenda (first visit, refresh, or coming back from another section):
    if (!st.loaded) return loadMyAgenda({ eventId, day });

    // Already inside the agenda: only day / event changes (tab, select, Back/Forward)
    if (eventId && !st.events.some(e => String(e.id) === eventId)) {   // unknown event id in the URL
        eventId = ''; day = '';
        syncAgendaViewUrl();
    }
    if (eventId !== st.eventId) return setAgendaEvent(eventId, { day });
    if (day && !dayList().includes(day)) { syncAgendaViewUrl(); return; }
    if (day && day !== st.activeDay) return selectDay(day, { manual: true });
    if (!day && !st.autoPicked && st.days.length) return selectDay(pickDefaultDay(dayList()));   // Back to a URL without a day
}

// Select a day, show cached sessions immediately, then refresh its data from the API.
async function selectDay(day, { manual = false, refreshDays = manual } = {}) {
    const st = agendaState;
    const eventId = st.eventId;
    const key = `${eventId}|${day}`;
    const myReq = ++st.reqId;

    const cached = st.cache.get(key);
    st.activeDay = day;
    st.autoPicked = !manual;
    st.centerOnRender = true;
    syncAgendaViewUrl();
    st.sessions = cached || [];
    st.loadingDay = !cached;           // spinner only when there is nothing to show
    renderControls();
    renderResults();

    try {
        const daysFetched = refreshDays ? fetchDays(eventId).catch(() => null) : Promise.resolve(null);
        const [data, days] = await Promise.all([fetchDay(day, eventId), daysFetched]);
        st.cache.set(key, data);
        if (myReq !== st.reqId) return;       // user clicked something else meanwhile

        const changed = !sameData(data, st.sessions) || (days && !sameData(days, st.days));
        st.sessions = data;
        st.loadingDay = false;
        if (days) { st.days = days; updateAgendaStat(); }
        if (changed || cached === undefined) { renderControls(); renderResults(); }
    } catch (err) {
        if (myReq !== st.reqId) return;
        st.loadingDay = false;
        if (!cached) showAgendaError(err);   // if we already show cached data, fail silently
        else renderResults();
    }
}

// Change the selected event and choose the requested or nearest day with sessions.
async function setAgendaEvent(id, { day = '' } = {}) {
    const st = agendaState;
    st.eventId = id || '';
    st.activeDay = null; st.sessions = []; st.loadingDay = true;
    const myReq = ++st.reqId;
    renderControls(); renderResults();
    try {
        await loadDays();
        if (myReq !== st.reqId) return;
        if (!st.days.length) { st.loadingDay = false; renderControls(); renderResults(); syncAgendaViewUrl(); return; }
        if (dayList().includes(day)) await selectDay(day, { manual: true });
        else await selectDay(pickDefaultDay(dayList()));
    } catch (err) { st.loadingDay = false; showAgendaError(err); }
}

// Reload day summaries and select today's day or the nearest available alternative.
async function goToDefaultDay() {           // "Today" button, now server-driven
    const st = agendaState;
    st.cache.clear();
    try { await loadDays(); } catch (err) { return showAgendaError(err); }
    if (!st.days.length) { st.activeDay = null; st.sessions = []; renderControls(); renderResults(); return; }
    await selectDay(pickDefaultDay(dayList()));
}

// call this after the DELETE succeeds (replaces the old local-filter code)
// Refresh agenda summaries and the active day's sessions after a removal or update.
async function refreshAgenda() {
    const st = agendaState;
    st.cache.clear();
    try {
        await Promise.all([loadDays(), loadAgendaEventDetails()]);
        if (!st.days.length) { st.activeDay = null; st.sessions = []; renderControls(); renderResults(); return; }
        await selectDay(dayList().includes(st.activeDay) ? st.activeDay : pickDefaultDay(dayList()));
    } catch (err) { showAgendaError(err); }
}

// Persist the completed-session visibility preference and rerender the agenda.
function toggleHideCompleted(checked) {
    agendaState.hideCompleted = checked;
    try { localStorage.setItem('agenda-hide-completed', checked ? '1' : '0'); } catch { }
    renderControls(); renderResults();
}

// ---------- Rendering ----------
// Render event/day filters, day tabs, and the active-day summary controls.
function renderControls() {
    const el = document.getElementById('agenda-controls');
    if (!el) return;
    const st = agendaState;
    const now = new Date();

    const prevScroll = el.querySelector('.agenda-tabs')?.scrollLeft || 0;

    const eventSelect = st.events.length ? `
    <div class="agenda-filter">
      <label for="agenda-event-select">Event</label>
      <select id="agenda-event-select" class="agenda-event-select" onchange="agendaUrl.event(this.value)">
        <option value="">All events</option>
        ${st.events.map(e => `
          <option value="${escapeHtml(e.id)}" ${String(e.id) === st.eventId ? 'selected' : ''}>
            ${escapeHtml(e.title)} (${e.sessionCount})
          </option>`).join('')}
      </select>
    </div>` : '';

    if (!st.days.length) { el.innerHTML = eventSelect; return; }

    const tabs = st.days.map(d => {
        const dt = dayToDate(d.date);
        const active = d.date === st.activeDay;
        const isPast = new Date(d.lastEndTime) < now;
        const hasLive = active && !st.loadingDay &&
            st.sessions.some(s => getSessionStatus(s, now).key === 'live');
        return `
      <button type="button" role="tab" aria-selected="${active}"
              class="agenda-tab ${active ? 'active' : ''} ${isPast ? 'is-past' : ''}"
              onclick="agendaUrl.day('${d.date}')">
        <span class="tab-dow">${dayBadge(d.date) || dt.toLocaleDateString([], { weekday: 'short' })}</span>
        <span class="tab-day">${dt.getDate()}</span>
        <span class="tab-month">${dt.toLocaleDateString([], { month: 'short' })}</span>
        <span class="tab-count">${hasLive ? '<i class="live-dot"></i>' : ''}${d.count}</span>
      </button>`;
    }).join('');

    const info = st.days.find(d => d.date === st.activeDay);
    const total = info ? info.count : 0;
    const cancelled = info ? info.cancelledCount : 0;
    const active = total - cancelled;
    const completed = st.loadingDay ? 0 :
        st.sessions.filter(s => getSessionStatus(s, now).key === 'completed').length;
    const shown = st.hideCompleted ? active - completed : active;
    const fullDate = dayToDate(st.activeDay).toLocaleDateString([], {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });
    const hint = st.autoPicked && st.activeDay !== dayKey(now)
        ? ` · <span class="agenda-hint">No sessions today, showing the nearest day</span>` : '';

    el.innerHTML = `
    ${eventSelect}
    <div class="agenda-tabs" role="tablist">${tabs}</div>
    <div class="agenda-toolbar">
      <div class="agenda-toolbar-left">
        <span class="agenda-current-day">${fullDate}</span>
        <span class="agenda-summary">
          ${st.hideCompleted ? `${shown} of ${active}` : active} session${active === 1 ? '' : 's'}${cancelled ? ` · ${cancelled} cancelled` : ''}${hint}
        </span>
      </div>
      <div class="agenda-toolbar-right">
        <button type="button" class="btn btn-ghost btn-sm" onclick="goToDefaultDay()">Today</button>
        <label class="agenda-toggle">
          <input type="checkbox" ${st.hideCompleted ? 'checked' : ''}
                 onchange="toggleHideCompleted(this.checked)">
          <span>Hide completed${completed ? ` (${completed})` : ''}</span>
        </label>
      </div>
    </div>`;

    const strip = el.querySelector('.agenda-tabs');
    strip.scrollLeft = prevScroll;                 // restore first, so smooth-centering starts from here
    if (st.centerOnRender) {
        centerActiveTab(prevScroll !== 0);
        st.centerOnRender = false;
    }
}

// Render agenda session cards, handling empty days and the completed-session filter.
function renderResults() {
    const el = document.getElementById('agenda-results');
    if (!el) return;
    const st = agendaState;

    if (st.loadingDay) { el.innerHTML = `<div class="loading-spinner"></div>`; return; }

    if (!st.days.length) {
        const ev = st.events.find(e => String(e.id) === st.eventId);
        if (ev) {
            const fmt = d => new Date(d).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
            el.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🗓️</div>
          <h3>No sessions added for ${escapeHtml(ev.title)}</h3>
          <p>This event runs ${fmt(ev.startDate) } – ${fmt(ev.endDate)}. Add sessions to build your schedule.</p>
          <a href="/events/${ev.id}" class="btn btn-primary" style="margin-top:16px">Browse sessions</a>
          <button type="button" class="btn btn-ghost btn-lg" onclick="agendaUrl.event('')">View all agenda</button>
        </div>`;
        } else {
            el.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">📋</div>
          <h3>Your agenda is empty</h3>
          <p>Browse sessions and add them to your agenda.</p>
          <a href="/events" class="btn btn-primary" style="margin-top:16px">Browse Events</a>
        </div>`;
        }
        return;
    }

    const now = new Date();
    const all = st.sessions.map(s => ({ ...s, _st: getSessionStatus(s, now) }));   // the server already orders them
    const visible = st.hideCompleted ? all.filter(s => s._st.key !== 'completed') : all;

    if (!visible.length) {
        el.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">✅</div>
        <h3>All sessions completed</h3>
        <p>Nothing left on this day.</p>
        <button type="button" class="btn btn-ghost btn-sm" style="margin-top:16px"
                onclick="toggleHideCompleted(false)">Show completed</button>
      </div>`;
        return;
    }

    el.innerHTML = `
    <div class="agenda-sessions">
      ${visible.map(s => `
        <div class="agenda-item card is-${s._st.key}" id="agenda-${escapeHtml(s.id)}">
          <div class="agenda-time">
            <strong>${formatTime(s.startTime)}</strong>
            <span>${formatTime(s.endTime)}</span>
          </div>
          <div class="agenda-body">
            <div class="agenda-title">${escapeHtml(s.sessionTitle)}</div>
            <div class="agenda-meta">
              ${escapeHtml(s.eventTitle)}
              ${s.room ? ` · ${escapeHtml(s.room)}` : ''}
              ${s.speakerName ? ` · 🎤 ${escapeHtml(s.speakerName)}` : ''}
            </div>
          </div>
          <span class="session-status status-${s._st.key}">${s._st.label}</span>
          <div class="agenda-item-actions">
            <a href="/sessions/${encodeURIComponent(s.sessionId)}" class="btn btn-ghost btn-sm">Details</a>
            <button type="button" class="btn btn-ghost remove-btn btn-sm"
                    onclick="removeFromAgenda('${s.sessionId}', '${s.id}')">Remove</button>
          </div>
        </div>`).join('')}
    </div>`;
}

function escapeIcsText(value) {
    return String(value == null ? '' : value)
        .replace(/\\/g, '\\\\')
        .replace(/\r\n|\r|\n/g, '\\n')
        .replace(/,/g, '\\,')
        .replace(/;/g, '\\;');
}

function foldIcsLine(line) {
    const encoder = new TextEncoder();
    let result = '';
    let segment = '';
    let byteLength = 0;

    for (const character of line) {
        const characterLength = encoder.encode(character).length;
        if (byteLength + characterLength > 75) {
            result += segment + '\r\n';
            segment = ' ';
            byteLength = 1;
        }
        segment += character;
        byteLength += characterLength;
    }

    return result + segment;
}

function toIcsUtc(dateValue) {
    return new Date(dateValue).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

let agendaExportSessions = null;

function renderAgendaPreview(sessions) {
    const container = document.getElementById('agenda-preview-content');
    const downloadButton = document.getElementById('agenda-ics-download-btn');
    if (!sessions.length) {
        container.innerHTML = '<div class="empty-state"><div class="empty-icon">📋</div><h3>No agenda sessions found</h3></div>';
        downloadButton.disabled = true;
        return;
    }

    container.innerHTML = '<p style="color:var(--text-secondary);margin:0 0 16px">' + sessions.length +
        ' session' + (sessions.length === 1 ? '' : 's') + ' · times shown in your local time zone</p>' +
        '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;text-align:left"><thead><tr>' +
        ['Date & time', 'Session', 'Event', 'Speaker', 'Room'].map(function (heading) {
            return '<th scope="col" style="padding:12px;border-bottom:1px solid var(--border);color:var(--text-muted);font-size:12px">' + heading + '</th>';
        }).join('') + '</tr></thead><tbody>' + sessions.map(function (session) {
            return '<tr><td style="padding:12px;border-bottom:1px solid var(--border);white-space:nowrap">' + escapeHtml(formatDateTime(session.startTime)) +
                '<br><span style="color:var(--text-muted)">to ' + escapeHtml(formatDateTime(session.endTime)) + '</span></td>' +
                '<td style="padding:12px;border-bottom:1px solid var(--border);font-weight:600">' + escapeHtml(session.sessionTitle) +
                (session.status === 'Cancelled' ? '<br><span class="session-status status-cancelled">Cancelled</span>' : '') + '</td>' +
                '<td style="padding:12px;border-bottom:1px solid var(--border)">' + escapeHtml(session.eventTitle) + '</td>' +
                '<td style="padding:12px;border-bottom:1px solid var(--border)">' + escapeHtml(session.speakerName || '—') + '</td>' +
                '<td style="padding:12px;border-bottom:1px solid var(--border)">' + escapeHtml(session.room || '—') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    downloadButton.disabled = false;
}

async function previewMyAgenda() {
    const state = agendaState;
    const button = document.getElementById('agenda-export-btn');
    if (!state.days.length) {
        agendaExportSessions = [];
        renderAgendaPreview(agendaExportSessions);
        openModal('agenda-preview-modal');
        return;
    }

    if (button) button.disabled = true;
    try {
        const firstDay = dayToDate(state.days[0].date);
        const dayAfterLast = dayToDate(state.days[state.days.length - 1].date);
        dayAfterLast.setDate(dayAfterLast.getDate() + 1);
        const query = new URLSearchParams({ from: firstDay.toISOString(), to: dayAfterLast.toISOString() });
        if (state.eventId) query.set('eventId', state.eventId);
        agendaExportSessions = await apiFetch('/api/agenda?' + query.toString());
        renderAgendaPreview(agendaExportSessions);
        openModal('agenda-preview-modal');
    } catch (error) {
        showToast(error.message || 'Unable to load your agenda preview.', 'error');
    } finally {
        if (button) button.disabled = false;
    }
}

function downloadAgendaFile(content, filename) {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
}

function downloadMyAgendaCalendar() {
    const sessions = agendaExportSessions || [];
    if (!sessions.length) {
        showToast('There are no agenda sessions to download.', 'info');
        return;
    }

    try {
        const stamp = toIcsUtc(new Date());
        const lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//EventPlatform//Personal Agenda//EN',
            'CALSCALE:GREGORIAN',
            'METHOD:PUBLISH'
        ];

        sessions.forEach(function (session) {
            const description = ['Event: ' + (session.eventTitle || '')];
            if (session.speakerName) description.push('Speaker: ' + session.speakerName);

            lines.push(
                'BEGIN:VEVENT',
                'UID:' + session.sessionId + '@eventplatform',
                'DTSTAMP:' + stamp,
                'DTSTART:' + toIcsUtc(session.startTime),
                'DTEND:' + toIcsUtc(session.endTime),
                'SUMMARY:' + escapeIcsText(session.sessionTitle),
                'DESCRIPTION:' + escapeIcsText(description.join('\n'))
            );
            if (session.room) lines.push('LOCATION:' + escapeIcsText(session.room));
            if (session.status === 'Cancelled') lines.push('STATUS:CANCELLED');
            lines.push('URL:' + window.location.origin + '/sessions/' + encodeURIComponent(session.sessionId));
            lines.push('END:VEVENT');
        });

        lines.push('END:VCALENDAR');
        downloadAgendaFile(lines.map(foldIcsLine).join('\r\n') + '\r\n', 'my-eventplatform-agenda.ics');
        showToast('Calendar file downloaded. Import it into your calendar app.');
    } catch (error) {
        showToast(error.message || 'Unable to download your calendar.', 'error');
    }
}



// Remove a session from the attendee's agenda and refresh the current view.
async function removeFromAgenda(sessionId, itemId) {
    try {
        await apiFetch(`/api/agenda/${sessionId}`, { method: 'DELETE' });
        const itemElement = document.getElementById(`agenda-${itemId}`);
        if (itemElement) {

            // Check if the day container is now empty and remove it
            const dayContainer = itemElement.closest('.agenda-day');
            itemElement.remove();
            if (dayContainer && dayContainer.querySelector('.agenda-item') === null) {
                dayContainer.remove();
            }
            await refreshAgenda();
        }
        showToast('Removed from agenda.');
    } catch (err) { showToast(err.message, 'error'); }
}


const favState = { events: [], eventId: '', total: 0, reqId: 0, filterKey: '' };
// Route the favorite event filter through attendee URL state when available.
window.favUrl = { event: id => window.goToFavoriteEvent ? goToFavoriteEvent(id) : setFavoriteEvent(id) };

// Apply the URL's favorites event filter by loading the corresponding list.
async function applyFavoritesRoute({ eventId = '' } = {}) {
    return loadMyFavorites({ eventId });
}

// Initialize the favorites filter and result containers before fetching data.
async function loadMyFavorites({ eventId = '' } = {}) {
    const container = document.getElementById('favorites-list');
    if (!container) return;
    favState.eventId = eventId;
    favState.filterKey = '';
    container.innerHTML = `
    <div id="fav-filter"></div>
    <div id="fav-results"><div class="loading-spinner"></div></div>`;
    await fetchFavorites();
}

// Fetch favorite sessions, handle a stale event filter, and render the results.
async function fetchFavorites() {
    const st = favState;
    const myReq = ++st.reqId;                 // ignore stale responses on fast clicks
    const results = document.getElementById('fav-results');
    if (!results) return;

    try {
        const q = st.eventId ? `?eventId=${encodeURIComponent(st.eventId)}` : '';
        const data = await apiFetch(`/api/favorites${q}`);
        if (myReq !== st.reqId) return;

        // Selected event has no favorites anymore (last one removed, or removed in another tab): fall back to all
        if (st.eventId && !data.events.some(e => String(e.id) === st.eventId)) {
            st.eventId = '';
            showToast('Selected event has no favorites anymore, showing all events.');
            return fetchFavorites();
        }

        st.events = data.events;
        st.total = data.totalCount;
        //st.loaded = true;
        document.getElementById('stat-favorites').textContent = data.totalCount;  // always the overall total
        renderFavFilter(data.items.length);
        renderFavorites(data.items);
        if (window.syncFavoritesUrl) syncFavoritesUrl(st.eventId);
    } catch (err) {
        if (myReq === st.reqId) results.innerHTML = `<div class="error-state">${escapeHtml(err.message)}</div>`;
    }
}

// Change the selected favorite event and refresh the result list.
function setFavoriteEvent(id) {
    favState.eventId = id || '';
    const results = document.getElementById('fav-results');
    if (results) results.innerHTML = `<div class="loading-spinner"></div>`;
    return fetchFavorites();
}

// Render the event selector and filtered-result count for favorites.
function renderFavFilter(shown) {
    const el = document.getElementById('fav-filter');
    if (!el) return;
    const st = favState;

    const key = JSON.stringify([st.events, st.eventId, shown]);
    if (key === st.filterKey) return;         // nothing changed, keep the select as is
    st.filterKey = key;

    el.innerHTML = `
    <div class="agenda-filter">
      <label for="fav-event-select">Event</label>
      <select id="fav-event-select" class="agenda-event-select" onchange="favUrl.event(this.value)">
        <option value="">All events</option>
        ${st.events.map(e => `
          <option value="${escapeHtml(e.id)}" ${String(e.id) === st.eventId ? 'selected' : ''}>
            ${escapeHtml(e.title)} (${e.count})
          </option>`).join('')}
      </select>
      ${st.eventId ? `<span class="fav-summary">${shown} of ${st.total}</span>` : ''}
    </div>`;
}

// Render favorite session cards or the empty-state prompt.
function renderFavorites(items) {
    const el = document.getElementById('fav-results');
    if (!el) return;

    if (!items.length) {
        el.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">❤️</div>
        <h3>No favorites yet</h3>
        <p>Tap the heart on any session to save it here.</p>
      </div>`;
        return;
    }

    el.innerHTML = items.map(f => `
    <div class="favorite-card card ${f.isCancelled ? 'is-cancelled' : ''}" id="fav-${escapeHtml(f.id)}">
      <div class="fav-body">
        <div class="fav-title">${escapeHtml(f.sessionTitle)}
        ${f.isCancelled ? `<span class="session-status status-cancelled">Cancelled</span>` : ''}</div>
        <div class="fav-meta">
          ${escapeHtml(f.eventTitle)}
          ${f.speakerName ? ` · 🎤 ${escapeHtml(f.speakerName)}` : ''}
          · ${formatDate(f.startTime)}
        </div>
        ${f.tags ? `<div class="session-tags">${f.tags.split(',').map(t => `<span class="tag-chip">${escapeHtml(t.trim())}</span>`).join('')}</div>` : ''}
      </div>
      <div class="fav-actions">
        <a href="/sessions/${encodeURIComponent(f.sessionId)}" class="btn btn-ghost btn-sm">Details</a>
        <button class="btn btn-ghost btn-sm"
                onclick="removeFavorite('${f.sessionId}', '${f.id}')">
          ❤️ Remove
        </button>
      </div>
    </div>`).join('');
}

// Remove one favorite and refresh the current filter and count.
async function removeFavorite(sessionId, itemId) {
    try {
        await apiFetch(`/api/favorites/${sessionId}`, { method: 'DELETE' });
        showToast('Removed from favorites.');
        await fetchFavorites();   // keeps the current filter; refreshes counts and the stat card
    } catch (err) { showToast(err.message, 'error'); }
}