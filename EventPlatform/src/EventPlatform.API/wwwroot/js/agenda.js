// async function loadMyAgenda() {
//     const container = document.getElementById('agenda-list');
//     if (!container) return;

//     container.innerHTML = `<div class="loading-spinner"></div>`;

//     try {
//         const items = await apiFetch('/api/agenda');
//         if (!items.length) {
//             container.innerHTML = `<div class="empty-state">
//         <div class="empty-icon">📋</div>
//         <h3>Your agenda is empty</h3>
//         <p>Browse sessions and add them to your agenda.</p>
//         <a href="events.html" class="btn btn-primary" style="margin-top:16px">Browse Events</a>
//       </div>`;
//             document.getElementById('stat-agenda').textContent = items.length;
//             return;
//         }
//         document.getElementById('stat-agenda').textContent = items.length;
//         // Group by date
//         const grouped = items.reduce((acc, item) => {
//             const date = new Date(item.startTime).toDateString();
//             if (!acc[date]) acc[date] = [];
//             acc[date].push(item);
//             return acc;
//         }, {});

//         container.innerHTML = Object.entries(grouped).map(([date, sessions]) => `
//       <div class="agenda-day">
//         <div class="agenda-date-header">${date}</div>
//         <div class="agenda-sessions">
//           ${sessions.map(s => `
//             <div class="agenda-item card" id="agenda-${s.id}">
//               <div class="agenda-time">
//                 ${formatDateTime(s.startTime)} – ${formatDateTime(s.endTime)}
//               </div>
//               <div class="agenda-body">
//                 <div class="agenda-title">${s.sessionTitle}</div>
//                 <div class="agenda-meta">
//                   ${s.eventTitle}
//                   ${s.room ? ` · ${s.room}` : ''}
//                   ${s.speakerName ? ` · 🎤 ${s.speakerName}` : ''}
//                 </div>
//                 <span class="session-status status-${s.status.toLowerCase()}">${s.status}</span>
//               </div>
//               <button
//                 class="btn btn-ghost btn-sm"
//                 onclick="removeFromAgenda('${s.sessionId}', '${s.id}')">
//                 Remove
//               </button>
//             </div>
//           `).join('')}
//         </div>
//       </div>
//     `).join('');
//     } catch (err) {
//         container.innerHTML = `<div class="error-state">${err.message}</div>`;
//     }
// }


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

const dayList = () => agendaState.days.map(d => d.date);

window.agendaUrl = {
    day: d => window.goToAgendaDay ? goToAgendaDay(d) : selectDay(d, { manual: true }),
    event: id => window.goToAgendaEvent ? goToAgendaEvent(id) : setAgendaEvent(id)
};
const syncAgendaViewUrl = () => window.syncAgendaUrl &&
    syncAgendaUrl(agendaState.eventId, agendaState.autoPicked ? '' : (agendaState.activeDay || ''));

function showAgendaError(err) {
    agendaState.loaded = false;
    const el = document.getElementById('agenda-results') || document.getElementById('agenda-list');
    if (el) el.innerHTML = `<div class="error-state">${escapeHtml(err.message)}</div>`;
}

// called by the dashboard when another section opens, so the next visit does a full load
function resetAgendaView() {
    clearInterval(agendaState.timer);   // no need to keep re-rendering badges on a hidden section
    agendaState.loaded = false;
}

// ---------- API ----------
async function loadAgendaEventDetails() {
    agendaState.events = await apiFetch('/api/agenda/events');
}

const fetchDays = eventId => {
    const q = new URLSearchParams({ tzOffset: -new Date().getTimezoneOffset() });
    if (eventId) q.set('eventId', eventId);
    return apiFetch(`/api/agenda/days?${q}`);
};

const fetchDay = (day, eventId) => {
    const { from, to } = dayRange(day);
    const q = new URLSearchParams({ from, to });
    if (eventId) q.set('eventId', eventId);
    return apiFetch(`/api/agenda?${q}`);
};

function updateAgendaStat() {
    const st = agendaState;
    if (!st.eventId) {
        document.getElementById('stat-agenda').textContent = st.days.reduce((n, d) => n + d.count, 0);
    }
}

async function loadDays() {
    agendaState.days = await fetchDays(agendaState.eventId);
    updateAgendaStat();
}

const sameData = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function dayRange(day) {
    const from = dayToDate(day);                      // local midnight
    const to = new Date(from); to.setDate(to.getDate() + 1);
    return { from: from.toISOString(), to: to.toISOString() };
}

// ---------- Flow ----------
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
        // on a user click, also refresh the day summary so tab counts stay correct
        // const [data, days] = await Promise.all([
        //     fetchDay(day, eventId),
        //     refreshDays ? fetchDays(eventId) : Promise.resolve(null)
        // ]);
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

async function goToDefaultDay() {           // "Today" button, now server-driven
    const st = agendaState;
    st.cache.clear();
    try { await loadDays(); } catch (err) { return showAgendaError(err); }
    if (!st.days.length) { st.activeDay = null; st.sessions = []; renderControls(); renderResults(); return; }
    await selectDay(pickDefaultDay(dayList()));
}

// call this after the DELETE succeeds (replaces the old local-filter code)
async function refreshAgenda() {
    const st = agendaState;
    st.cache.clear();
    try {
        await Promise.all([loadDays(), loadAgendaEventDetails()]);
        if (!st.days.length) { st.activeDay = null; st.sessions = []; renderControls(); renderResults(); return; }
        await selectDay(dayList().includes(st.activeDay) ? st.activeDay : pickDefaultDay(dayList()));
    } catch (err) { showAgendaError(err); }
}

function toggleHideCompleted(checked) {
    agendaState.hideCompleted = checked;
    try { localStorage.setItem('agenda-hide-completed', checked ? '1' : '0'); } catch { }
    renderControls(); renderResults();
}

// ---------- Rendering ----------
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
          <button type="button" class="btn btn-ghost btn-sm"
                  onclick="removeFromAgenda('${s.sessionId}', '${s.id}')">Remove</button>
        </div>`).join('')}
    </div>`;
}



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
            //// Check if the entire agenda is now empty
            // const agendaList = document.getElementById('agenda-list');
            // if (agendaList && agendaList.querySelectorAll('.agenda-item').length === 0) {
            //     agendaList.innerHTML = `<div class="empty-state">
            //         <div class="empty-icon">📋</div>
            //         <h3>Your agenda is empty</h3>
            //         <p>Browse sessions and add them to your agenda.</p>
            //         <a href="events.html" class="btn btn-primary" style="margin-top:16px">Browse Events</a>
            //     </div>`;
            // }
        }
        showToast('Removed from agenda.');
    } catch (err) { showToast(err.message, 'error'); }
}


const favState = { events: [], eventId: '', total: 0, reqId: 0, filterKey: '' };
window.favUrl = { event: id => window.goToFavoriteEvent ? goToFavoriteEvent(id) : setFavoriteEvent(id) };

async function applyFavoritesRoute({ eventId = '' } = {}) {
    return loadMyFavorites({ eventId });
    // if (eventId !== favState.eventId) return setFavoriteEvent(eventId);
}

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

function setFavoriteEvent(id) {
    favState.eventId = id || '';
    const results = document.getElementById('fav-results');
    if (results) results.innerHTML = `<div class="loading-spinner"></div>`;
    return fetchFavorites();
}

function renderFavFilter(shown) {
    const el = document.getElementById('fav-filter');
    if (!el) return;
    const st = favState;

    // Only worth showing when favorites span 2+ events
    // if (st.events.length < 2) { el.innerHTML = ''; st.filterKey = ''; return; }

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
      <button class="btn btn-ghost btn-sm"
              onclick="removeFavorite('${f.sessionId}', '${f.id}')">
        ❤️ Remove
      </button>
    </div>`).join('');
}

async function removeFavorite(sessionId, itemId) {
    try {
        await apiFetch(`/api/favorites/${sessionId}`, { method: 'DELETE' });
        showToast('Removed from favorites.');
        await fetchFavorites();   // keeps the current filter; refreshes counts and the stat card
    } catch (err) { showToast(err.message, 'error'); }
}


// window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); })

// async function loadMyFavorites() {
//     const container = document.getElementById('favorites-list');
//     if (!container) return;

//     container.innerHTML = `<div class="loading-spinner"></div>`;

//     try {
//         const items = await apiFetch('/api/favorites');
//         if (!items.length) {
//             container.innerHTML = `<div class="empty-state">
//         <div class="empty-icon">❤️</div>
//         <h3>No favorites yet</h3>
//         <p>Tap the heart on any session to save it here.</p>
//       </div>`;
//             document.getElementById('stat-favorites').textContent = items.length;
//             return;
//         }
//         document.getElementById('stat-favorites').textContent = items.length;
//         container.innerHTML = items.map(f => `
//       <div class="favorite-card card" id="fav-${f.id}">
//         <div class="fav-body">
//           <div class="fav-title">${f.sessionTitle}</div>
//           <div class="fav-meta">
//             ${f.eventTitle}
//             ${f.speakerName ? ` · 🎤 ${f.speakerName}` : ''}
//             · ${formatDate(f.startTime)}
//           </div>
//           ${f.tags ? `<div class="session-tags">${f.tags.split(',').map(t => `<span class="tag-chip">${t.trim()}</span>`).join('')}</div>` : ''}
//         </div>
//         <button
//           class="btn btn-ghost btn-sm"
//           onclick="removeFavorite('${f.sessionId}', '${f.id}')">
//           ❤️ Remove
//         </button>
//       </div>
//     `).join('');
//     } catch (err) {
//         container.innerHTML = `<div class="error-state">${err.message}</div>`;
//     }
// }

// async function removeFavorite(sessionId, itemId) {
//     try {
//         await apiFetch(`/api/favorites/${sessionId}`, { method: 'DELETE' });
//         const itemElement = document.getElementById(`fav-${itemId}`);
//         if (itemElement) {
//             itemElement.remove();

//             // Check if the entire favorites list is now empty
//             const favoritesList = document.getElementById('favorites-list');
//             if (favoritesList && favoritesList.querySelectorAll('.favorite-card').length === 0) {
//                 favoritesList.innerHTML = `<div class="empty-state">
//                     <div class="empty-icon">❤️</div>
//                     <h3>No favorites yet</h3>
//                     <p>Tap the heart on any session to save it here.</p>
//                 </div>`;
//             }
//         }
//         showToast('Removed from favorites.');
//     } catch (err) { showToast(err.message, 'error'); }
// }

// Trigger loading of agenda and favorites when the DOM is ready for dashboard-attendee page.
//document.addEventListener('DOMContentLoaded', () => {
//    if (document.getElementById('agenda-list')) loadMyAgenda();
//    if (document.getElementById('favorites-list')) loadMyFavorites();
//});