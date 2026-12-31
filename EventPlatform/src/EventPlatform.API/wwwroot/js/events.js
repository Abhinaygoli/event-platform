// Store pagination state for events
let currentEventsPage = 1;
let currentEventsStatus = '';
let currentEventsSearchKey = '';
let currentEventsPageSize = 12;

// Extract and decode the event ID from an event-detail URL.
function getCurrentEventId() {
    const m = location.pathname.match(/^\/events\/([^/]+)/i);
    return m ? decodeURIComponent(m[1]) : null;
}

// ── Load and render all events ────────────────────────────────
// Fetch one public event page, render its cards, and wire pagination.
async function loadEvents(page = 1, pageSize = 12, status, searchKey, opts = {}) {
    const grid = document.getElementById('events-grid');
    if (!grid) return;

    grid.innerHTML = `<div class="loading-spinner"></div>`;

    try {
        // Store current pagination state
        currentEventsPage = page;
        currentEventsStatus = status;
        currentEventsSearchKey = searchKey;
        currentEventsPageSize = pageSize;

        const query = new URLSearchParams({
            page: String(page),
            pageSize: String(pageSize),
            status: status || '',
            searchKey: searchKey || ''
        });
        const data = await apiFetch(`/api/events?${query.toString()}`);

        // Handle empty page fallback (for delete operations on last item of a page)
        if (opts.onEmptyPageFallback && data.items.length === 0 && page > 1) {
            return loadEvents(page - 1, pageSize, status, searchKey, opts);
        }

        renderEvents(data.items, grid);
        const urlDriven = typeof goToEventsPage === 'function';
        renderPagination(data, 'events-pagination', (p) => urlDriven ? goToEventsPage(p) : loadEvents(p, pageSize, status, searchKey, opts), {
            showPageSizeSelector: true,
            showItemCount: true,
            pageSizes: [6, 12, 24, 48],
            onPageSizeChange: (newSize) => urlDriven ? setEventsPageSize(newSize) : loadEvents(1, newSize, status, searchKey, opts)
        });
    } catch (err) {
        grid.innerHTML = `<div class="error-state">Failed to load events: ${err.message}</div>`;
    }
}

// Render event cards or the appropriate empty state into the supplied container.
function renderEvents(events, container) {
    if (!events.length) {
        if (container.id == "events-grid" && currentEventsSearchKey) {
            container.innerHTML = `<div class="empty-state" >
                    <div class="empty-icon">🔍</div>
                    <h3>No ${escapeHtml(currentEventsStatus)} events match “${escapeHtml(currentEventsSearchKey)}”</h3>
                    <button type="button" class="btn btn-ghost btn-sm" style="margin-top:16px"
                        onclick="clearEventSearch()">Clear search</button>
                </div >`;
            document.getElementById("events-pagination").innerHTML = '';
        }
        else if (container.id == "admin-events-grid" && currentEventsSearchKey) {
            container.innerHTML = `<div class="empty-state">
                <div class="empty-icon">🔍</div>
                <h3>No ${escapeHtml(currentEventsStatus)} events match “${escapeHtml(currentEventsSearchKey)}”</h3>
                <button type="button" class="btn btn-ghost btn-sm" style="margin-top:16px"
                    onclick="clearEventSearch()">Clear search</button>
            </div>`;
            document.getElementById("admin-events-pagination").innerHTML = '';
        } else if (container.id == "admin-events-grid") {
            container.innerHTML = `<div class="empty-state"><div class="empty-icon">📅</div><h3>No events yet</h3><p>Create your first event above.</p></div>`
            document.getElementById("admin-events-pagination").innerHTML = '';
        } else if (container.id == "events-grid") {
            container.innerHTML = `<div class="empty-state">
              <div class="empty-icon">📅</div>
              <h3>No events yet</h3>
              <p>Check back soon for upcoming conferences.</p>
            </div>`
            document.getElementById("events-pagination").innerHTML = '';
        }
        return;
    }
    const role = Auth.getRole();
    container.innerHTML = events.map(ev => `
    <div class="event-card card card-glow" data-event-id="${ev.id}">
      ${ev.bannerUrl
        ? `<img src="${ev.bannerUrl}" alt="${escapeHtml(ev.title)}" class="event-banner"
             onclick="window.location.href='/events/${ev.id}'" style="cursor:pointer"/>`
            : `<div class="event-banner-placeholder"
             onclick="window.location.href='/events/${ev.id}'"
             style="cursor:pointer"></div>`}
      <div class="event-card-body">
        <div class="event-meta">
          <span class="badge badge-accent">${formatDate(ev.startDate)}</span>
          ${ev.isRegistered ? `<span class="badge badge-success">Registered ✓</span>` : ''}
        </div>
        <h3 class="event-title" onclick="window.location.href='/events/${ev.id}'"
          style="cursor:pointer">${escapeHtml(ev.title)}</h3>
        <p class="event-desc" title="${escapeHtml(ev.description || '') }">
          ${ev.description ? truncate(escapeHtml(ev.description), 110) : 'No description available.'}
        </p>
        <div class="event-footer">
          <div class="event-stats">
            <span>${ev.sessionsCount == 1 ? `📋 ${ev.sessionCount} Session` : `📋 ${ev.sessionCount} Sessions`}</span>
            <span data-reg-count>👥 ${ev.registrationCount} registered</span>
          </div>
          ${ev.location ? `<span class="event-location">📍 ${ev.location}</span>` : ''}
        </div>
 
        ${role === 'Admin' ? `
          <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
            <a href="/events/${ev.id}" class="btn btn-ghost btn-sm">
              ${ev.status === 'Completed' ? 'View Sessions' : 'Manage Sessions'}
            </a>
            <button class="btn btn-ghost btn-sm"
              onclick="openEditEvent(${JSON.stringify(ev).replace(/"/g, '&quot;')})">
              Edit
            </button>
            ${ev.status !== 'Completed' ? `
            <button class="btn btn-ghost btn-sm"
              onclick="openAnnounceModal('${ev.id}', ${JSON.stringify(ev.title).replace(/"/g, '&quot;')})">
              📢 Announce
            </button>` : ''}
            ${ev.status !== 'Live' && ev.status !== 'Completed' ? `
            <button class="btn btn-ghost btn-sm" style="color:var(--error)"
              onclick="deleteEvent('${ev.id}', '${container.id}')">
              Delete
            </button>` : `
            <button class="btn btn-ghost btn-sm" disabled title="Cannot delete ${ev.status} events"
              style="color:var(--error);opacity:0.5;cursor:not-allowed">
              Delete
            </button>`}
          </div>` : ''}
 
        ${role === 'Attendee' ? `
          <div style="margin-top:12px">
            <button
              id="reg-btn-${ev.id}"
              class="btn btn-sm ${ev.isRegistered ? 'btn-ghost' : 'btn-primary'}"
              onclick="toggleEventRegistration('${ev.id}', ${ev.isRegistered})">
              ${ev.isRegistered ? 'Unregister' : 'Register'}
            </button>
          </div>` : ''}
      </div>
    </div>
     `).join('');
  }
// Return the active admin event tab, defaulting to the live-events tab.
function getActiveAdminEventTab() {
    const t = document.querySelector('.admin-event-tab.active');
    return t ? t.dataset.tab : 'live';
}

// Adapt the confirmation modal callbacks to a promise-based boolean result.
function confirmModalAsync(options) {
    return new Promise((resolve) => {
        showConfirmModal({
            ...options,
            onConfirm: () => resolve(true),
            onCancel: () => resolve(false) // only if showConfirmModal supports onCancel — see note below
        });
    });
}

  // ── Admin: open edit event modal (pre-filled) ─────────────────
// Populate the event editor, preserve original values, and apply status-based locks.
function openEditEvent(event) {
    const isLive = event.status.toLowerCase() === 'live';
    const isPast = event.status.toLowerCase() === 'completed';
    //const isUpcoming = event.status.toLowerCase() === 'upcoming';   
    const locked = isLive || isPast;
    // event is the full EventResponseDto object
    document.getElementById('edit-ev-id').value = event.id;
    document.getElementById('edit-ev-title').value = event.title || '';
    document.getElementById('edit-ev-description').value = event.description || '';
    document.getElementById('edit-ev-location').value = event.location || '';
    document.getElementById('edit-ev-banner').value = event.bannerUrl || '';
    document.getElementById('edit-ev-start').value = toLocalDatetimeInput(event.startDate);
    document.getElementById('edit-ev-end').value = toLocalDatetimeInput(event.endDate);

    // Stash the original date values so we can determine if event moved tabs
    const modal = document.getElementById('edit-event-modal');
    modal.dataset.originalStart = event.startDate;
    modal.dataset.originalEnd = event.endDate;
    modal.dataset.originalTitle = (event.title || '').trim();
    modal.dataset.originalDescription = (event.description || '').trim();
    modal.dataset.originalLocation = (event.location || '').trim();
    modal.dataset.originalBanner = (event.bannerUrl || '').trim();
    modal.dataset.originalStartInput = document.getElementById('edit-ev-start').value;
    modal.dataset.originalEndInput = document.getElementById('edit-ev-end').value;

    const form = modal.querySelector('form');
    if (!form.dataset.changeTracking) {
        form.addEventListener('input', updateEditEventSaveButton);
        form.addEventListener('change', updateEditEventSaveButton);
        form.dataset.changeTracking = 'true';
    }

    // Disable fields if event is live or past
    document.getElementById('edit-ev-title').disabled = isPast;
    document.getElementById('edit-ev-location').disabled = locked;
    document.getElementById('edit-ev-start').disabled = locked;
    document.getElementById('edit-ev-end').disabled = locked;

    if (locked) {
        showToast(`This event is ${event.status}. Some fields are locked to protect event history.`);
    }

    openModal('edit-event-modal');
    updateEditEventSaveButton();
}

// Compare the current event form values with the values loaded into the modal.
function hasEditEventChanges() {
    const modal = document.getElementById('edit-event-modal');
    return document.getElementById('edit-ev-title').value.trim() !== modal.dataset.originalTitle ||
        document.getElementById('edit-ev-description').value.trim() !== modal.dataset.originalDescription ||
        document.getElementById('edit-ev-location').value.trim() !== modal.dataset.originalLocation ||
        document.getElementById('edit-ev-banner').value.trim() !== modal.dataset.originalBanner ||
        document.getElementById('edit-ev-start').value !== modal.dataset.originalStartInput ||
        document.getElementById('edit-ev-end').value !== modal.dataset.originalEndInput;
}

// Enable the save button only when the event form contains changes.
function updateEditEventSaveButton() {
    const button = document.getElementById('edit-event-btn');
    if (button) button.disabled = !hasEditEventChanges();
}

// ── Admin: create event form ──────────────────────────────────

// Build the event edit API payload from the current form fields.
function buildEventEditDto() {
    return {
        title: document.getElementById('edit-ev-title').value.trim(),
        description: document.getElementById('edit-ev-description').value.trim(),
        startDate: convertLocalToUTC(document.getElementById('edit-ev-start').value),
        endDate: convertLocalToUTC(document.getElementById('edit-ev-end').value),
        location: document.getElementById('edit-ev-location').value.trim(),
        bannerUrl: document.getElementById('edit-ev-banner').value.trim() || null,
        forceResolveSessionConflicts: false
    };
}

// Validate date changes against event status and confirm saves for events starting soon.
async function runEventEditGuards({ newStartUtc, newEndUtc, originalStartDate, originalEndDate, isPublicEventsPage, currentActiveTab }) {
    const originalStart = new Date(originalStartDate);
    const originalEnd = new Date(originalEndDate);
    const newStart = new Date(newStartUtc);
    const newEnd = new Date(newEndUtc);
    const now = new Date();
    const datesChanged = newStart.getTime() !== originalStart.getTime() || newEnd.getTime() !== originalEnd.getTime();

    const currentEventStatus = now < originalStart ? 'upcoming' : now <= originalEnd ? 'live' : 'past'

    const isAdminLockedTab = !isPublicEventsPage && (currentEventStatus === 'live' || currentEventStatus === 'past');
    const isAdminUpcomingTab = !isPublicEventsPage && currentEventStatus === 'upcoming';

    if (isAdminLockedTab && datesChanged) {
        showToast(`Cannot change event dates once the event is ${currentActiveTab}.`, 'error');
        return false;
    }

    if ((isAdminUpcomingTab || isPublicEventsPage) && newStart <= now) {
        showToast('Start date cannot be in the past.', 'error');
        return false;
    }

    if (isPublicEventsPage) {
        const bufferMs = 5 * 60 * 1000; // 5 min
        const closeToStarting = newStart.getTime() - Date.now() < bufferMs;

        if (closeToStarting) {
            const confirmed = await confirmModalAsync({
                title: 'Event starting soon',
                message: 'This event is close to starting. Saving now may mean it disappears from this Upcoming list before you return to it.',
                type: 'warning',
                confirmText: 'Save anyway',
                cancelText: 'Cancel'
            });
            if (!confirmed) return false;
        }
    }

    return true;
}

// Refresh after a successful save and offer navigation if the event moved elsewhere.
async function handleEventSaveSuccess(reloadSessions, updatedEvent, { newStartUtc, newEndUtc, originalStartDate, originalEndDate, isPublicEventsPage }) {
    showToast('Event updated!');
    closeModal('edit-event-modal');

    const eventId = getCurrentEventId();
    if (eventId) {
        renderEventDetail(updatedEvent);
        if (reloadSessions) {
            loadSessionsForEvent(eventId, page = 1, currentSessionsStatus, currentSessionsPageSize)
        }
        return;
    }

    const datesChanged =
        new Date(newStartUtc).getTime() !== new Date(originalStartDate).getTime() ||
        new Date(newEndUtc).getTime() !== new Date(originalEndDate).getTime();

    if (isPublicEventsPage) {
        const stillUpcoming = new Date(updatedEvent.startDate) > new Date();
        //let searchKey = document.getElementById('public-event-search-input')?.value || '';

        if (!datesChanged || stillUpcoming) {
            loadEvents(currentEventsPage, currentEventsPageSize, 'upcoming', '');
            return;
        }

        const eventCard = document.querySelector(`[data-event-id="${updatedEvent.id}"]`);
        if (eventCard) eventCard.remove();

        showToast('This event is now Live/has started and no longer appears here.', 'info', {
            actionLabel: 'View event',
            onAction: () => window.location.href = `/events/${updatedEvent.id}`
        });
        return;
    }

    // ---- Admin dashboard tab/page relocation ----
    let searchKey = currentEventsSearchKey || '';
    // No search text and the dates didn't change: the event stays in the same tab and position,
    // so a plain reload is enough.
    if (!datesChanged && !searchKey.trim()) {
        loadAdminDashboard(currentEventsPage, currentEventsPageSize, currentEventsStatus, searchKey, {
            onEmptyPageFallback: true
        });
        return;
    }
    // Otherwise (dates changed, or a search is active): find out where the event is now
    let activeTab = getActiveTabByDates(updatedEvent.startDate, updatedEvent.endDate);
    let targetPage = null;
    let hidden = false;
    try {
        const loc = await apiFetch(`/api/events/locate?eventId=${updatedEvent.id}&status=${activeTab}&pageSize=${currentEventsPageSize}&searchKey=${encodeURIComponent(searchKey)}`);
        targetPage = loc.page;
        hidden = loc.matchesSearch === false;   
    } catch (_) {
        // non-fatal — toast will just be less specific
    }

    const sameTab = activeTab === currentEventsStatus;
    const samePage = targetPage === currentEventsPage;

    loadEvents(currentEventsPage, currentEventsPageSize, currentEventsStatus, searchKey, {
        onEmptyPageFallback: true
    });

    if (hidden) {
        showHiddenBySearchToast(updatedEvent.id, 'updated', activeTab, targetPage);
        return;
    }

    if (sameTab && samePage) return;

    const label = sameTab
        ? (targetPage ? `Event moved to page ${targetPage} in "${activeTab}"` : `Event moved to a different page in "${activeTab}"`)
        : (targetPage ? `Event moved to "${activeTab}" (page ${targetPage})` : `Event moved to "${activeTab}"`);

    showToast(label, 'info', {
        actionLabel: 'View it',
        onAction: () => jumpToEvent(updatedEvent.id, activeTab, currentEventsPageSize, targetPage)
    });
}

// ---- Main handler ----
// Validate, save, and reconcile event edits, including session-conflict resolution.
async function handleEditEvent(e) {
    e.preventDefault();
    const btn = document.getElementById('edit-event-btn');
    if (!hasEditEventChanges()) {
        showToast('No changes to save.', 'info');
        return;
    }
    btn.classList.add('btn-loading');
    btn.disabled = true;

    const id = document.getElementById('edit-ev-id').value;
    const title = document.getElementById('edit-ev-title').value.trim();
    const startDate = document.getElementById('edit-ev-start').value;
    const endDate = document.getElementById('edit-ev-end').value;
    const location = document.getElementById('edit-ev-location').value.trim();
    let description = document.getElementById('edit-ev-description').value.trim();

    if (!validateEventForm(title, startDate, endDate, location, description)) {
        btn.classList.remove('btn-loading');
        btn.disabled = false;
        return;
    }

    const modal = document.getElementById('edit-event-modal');
    const originalStartDate = modal.dataset.originalStart;
    const originalEndDate = modal.dataset.originalEnd;
    const isPublicEventsPage = document.body.dataset.page === 'public-events';
    const currentActiveTab = getActiveAdminEventTab();

    const dto = buildEventEditDto();

    const guardsPassed = await runEventEditGuards({
        newStartUtc: dto.startDate,
        newEndUtc: dto.endDate,
        originalStartDate,
        originalEndDate,
        isPublicEventsPage,
        currentActiveTab
    });

    if (!guardsPassed) {
        btn.classList.remove('btn-loading');
        btn.disabled = false;
        return;
    }

    const saveContext = {
        newStartUtc: dto.startDate,
        newEndUtc: dto.endDate,
        originalStartDate,
        originalEndDate,
        isPublicEventsPage
    };

    try {
        const updatedEvent = await apiFetch(`/api/events/${id}`, {
            method: 'PUT',
            body: JSON.stringify(dto)
        });
        let adminEventspaginationContainer = document.getElementById('admin-events-pagination');
        let eventsPaginationContainer = document.getElementById('events-pagination');
        if (adminEventspaginationContainer) {
            adminEventspaginationContainer.innerHTML = ''
        } else if (eventsPaginationContainer) {
            eventsPaginationContainer.innerHTML = ''
        }
        await handleEventSaveSuccess(reloadSessions = false, updatedEvent, saveContext);
    } catch (err) {
        if (err.status === 409 && err.body?.conflictingSessions?.length) {
            const sessionList = err.body.conflictingSessions
                .map(s => `• ${s.Title} (${formatDateTime(s.StartTime)} – ${formatDateTime(s.EndTime)})`)
                .join('\n');

            const proceed = await confirmModalAsync({
                title: 'Sessions fall outside the new event dates',
                message: `These sessions no longer fit within the new dates and will be cancelled if you continue:\n\n${sessionList}`,
                type: 'danger',
                confirmText: 'Cancel those sessions and save',
                cancelText: 'Go back and adjust dates'
            });

            if (proceed) {
                try {
                    const retryDto = { ...dto, forceResolveSessionConflicts: true };
                    const updatedEvent = await apiFetch(`/api/events/${id}`, {
                        method: 'PUT',
                        body: JSON.stringify(retryDto)
                    });
                    let adminEventspaginationContainer = document.getElementById('admin-events-pagination');
                    let eventsPaginationContainer = document.getElementById('events-pagination');
                    if (adminEventspaginationContainer) {
                        adminEventspaginationContainer.innerHTML = ''
                    } else if (eventsPaginationContainer) {
                        eventsPaginationContainer.innerHTML = ''
                    }
                    await handleEventSaveSuccess(reloadSessions = true, updatedEvent, saveContext);
                } catch (retryErr) {
                    showToast(retryErr.message, 'error');
                }
            }
        } else {
            showToast(err.message, 'error');
        }
    } finally {
        btn.classList.remove('btn-loading');
        btn.disabled = false;
    }
}

// Validate and create an event, then refresh the relevant admin event list.
async function handleCreateEvent(e) {
    e.preventDefault();
    const btn = document.getElementById('create-event-btn');
    btn.classList.add('btn-loading');
    btn.disabled = true;

    let title = document.getElementById('ev-title').value.trim();
    let startDate = document.getElementById('ev-start').value;
    let endDate = document.getElementById('ev-end').value;
    let location = document.getElementById('ev-location').value.trim();
    let description = document.getElementById('ev-description').value.trim();
    let isValid = validateEventForm(title, startDate, endDate, location, description);
    if (!isValid) {
        btn.classList.remove('btn-loading');
        btn.disabled = false;
        return;
    }

    if (new Date(startDate) < new Date(Date.now())) {
        showToast('Start date cannot be in the past.', 'error');
        btn.classList.remove('btn-loading');
        btn.disabled = false;
        return;
    }
    try {
        const dto = {
            title: title,
            description: description,
            startDate: convertLocalToUTC(startDate),
            endDate: convertLocalToUTC(endDate),
            location: location,
            bannerUrl: document.getElementById('ev-banner').value.trim() || null
        };

        const result = await apiFetch('/api/events', {
            method: 'POST', body: JSON.stringify(dto)
        });
        showToast('Event created successfully!');
        document.getElementById('create-event-form').reset();
        let adminEventspaginationContainer = document.getElementById('admin-events-pagination');
        if (adminEventspaginationContainer) {
            adminEventspaginationContainer.innerHTML = ''
        }
        closeModal('event-modal');
        // Determine which tab the new event belongs to
        let activeTab = getActiveTabByDates(result.startDate, result.endDate);
        let targetPage = null;
        let hidden = false; 
        try {
            const loc = await apiFetch(`/api/events/locate?eventId=${result.id}&status=${activeTab}&pageSize=${currentEventsPageSize}&searchKey=${encodeURIComponent(currentEventsSearchKey || '')}`);
            targetPage = loc.page;
            hidden = loc.matchesSearch === false;
        } catch (_) {
            // non-fatal — toast will just be less specific
        }

        const sameTab = activeTab === currentEventsStatus;
        const samePage = targetPage === currentEventsPage;

        loadEvents(currentEventsPage, currentEventsPageSize, currentEventsStatus, currentEventsSearchKey, {
            onEmptyPageFallback: true
        });
        if (hidden) {
            showHiddenBySearchToast(result.id, 'created', activeTab, targetPage);
            return;
        }
        if (sameTab && samePage) {
            // It landed right where the admin is already looking — refresh above covers it.
            return;
        }

        const label = sameTab
            ? (targetPage ? `New event created - see it on page ${targetPage}` : `New event created to "${activeTab}"`)
            : (targetPage ? `New event created to "${activeTab}" (page ${targetPage})` : `New event created to "${activeTab}"`);

        showToast(label, 'info', {
            actionLabel: 'View it',
            onAction: () => jumpToEvent(result.id, activeTab, currentEventsPageSize, targetPage)
        });
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        btn.classList.remove('btn-loading');
        btn.disabled = false;
    }
}

// ── Admin: delete event ───────────────────────────────────────
// Confirm event deletion, remove its card, and reload the affected page.
async function deleteEvent(id, containerId) {
    // Show professional confirmation modal using the same pattern as sessions
    await showDeleteConfirm('Event', async () => {
        try {
            await apiFetch(`/api/events/${id}`, { method: 'DELETE' });
            showToast('Event deleted.');

            // Smart removal with pagination awareness
            const grid = document.getElementById(containerId);
            if (!grid) return;

            // Remove the event card from DOM
            const eventCard = document.querySelector(`[data-event-id="${id}"]`);
            if (eventCard) {
                eventCard.remove();
            }

            // Check if any events remain in the grid
            // if (grid.children.length === 0) {
                let adminEventspaginationContainer = document.getElementById('admin-events-pagination');
                let eventsPaginationContainer = document.getElementById('events-pagination');
                if (adminEventspaginationContainer) {
                    adminEventspaginationContainer.innerHTML = ''
                } else if (eventsPaginationContainer) {
                    eventsPaginationContainer.innerHTML = ''
                }
                // Determine which loader to use based on containerId
                if (containerId === 'admin-events-grid') {
                    // Admin dashboard loader
                    if (currentEventsPage > 1 && grid.children.length === 0) {
                        await loadAdminDashboard(currentEventsPage - 1, currentEventsPageSize, currentEventsStatus, currentEventsSearchKey);
                    } else {
                        await loadAdminDashboard(currentEventsPage, currentEventsPageSize, currentEventsStatus, currentEventsSearchKey);
                    }
                } else {
                    // Public events page loader
                    if (currentEventsPage > 1 && grid.children.length === 0) {
                        await loadEvents(currentEventsPage - 1, currentEventsPageSize, currentEventsStatus, currentEventsSearchKey, {
                            onEmptyPageFallback: true
                        });
                    } else {
                        await loadEvents(currentEventsPage, currentEventsPageSize, currentEventsStatus, currentEventsSearchKey, {
                            onEmptyPageFallback: true
                        });
                    }
                }
            //}
        } catch (err) { showToast(err.message, 'error'); }
    });
}

// ── Attendee: register/unregister for event ───────────────────
// Register or unregister the attendee and update the visible event details.
async function toggleEventRegistration(eventId, isRegistered) {
    const btn = document.getElementById(`reg-btn-${eventId}`);
    if (btn) { btn.classList.add('btn-loading'); btn.disabled = true; }
    const upcomingEventsPage = document.getElementById('events-grid');
    const eventDetailPage = document.getElementById('event-detail');

    try {
        let res;
        if (isRegistered) {
            res = await apiFetch(`/api/events/${eventId}/register`, { method: 'DELETE' });
            showToast('Unregistered from event.');
        } else {
            res = await apiFetch(`/api/events/${eventId}/register`, { method: 'POST' });
            showToast(res?.message || 'Successfully registered!');
        }

        if (upcomingEventsPage) {
            setRegistrationUi(eventId, !isRegistered, res?.registrationCount);   // in place: no reload
        } else if (eventDetailPage) {
            await refreshEventDetail();
        }
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        if (btn) { btn.classList.remove('btn-loading'); btn.disabled = false; }
    }
}

// Update a public event card's registration button, badge, and attendee count.
function setRegistrationUi(eventId, registered, count) {
    const card = document.querySelector(`.event-card[data-event-id="${eventId}"]`);
    if (!card) return;

    // Register / Unregister button
    const btn = card.querySelector(`#reg-btn-${eventId}`);
    if (btn) {
        btn.textContent = registered ? 'Unregister' : 'Register';
        btn.classList.toggle('btn-ghost', registered);
        btn.classList.toggle('btn-primary', !registered);
        btn.setAttribute('onclick', `toggleEventRegistration('${eventId}', ${registered})`);
    }

    // "Registered ✓" badge
    const meta = card.querySelector('.event-meta');
    const badge = meta?.querySelector('.badge-success');
    if (meta && registered && !badge) {
        meta.insertAdjacentHTML('beforeend', `<span class="badge badge-success">Registered ✓</span>`);
    } else if (!registered && badge) {
        badge.remove();
    }

    // registered count (the server's number, so it includes other users)
    const countEl = card.querySelector('[data-reg-count]');
    if (countEl && typeof count === 'number') countEl.textContent = `👥 ${count} registered`;
}

// Fetch an event's details and render them on the event-detail page.
async function loadEventDetails(id) {
    const ev = await apiFetch(`/api/events/${id}`);
    renderEventDetail(ev);
}

// Render event details and role-specific actions into the detail page.
function renderEventDetail(ev) {
    const el = document.getElementById('event-detail');
    if (!el) return;
    const role = Auth.getRole();
    if (role === 'Admin' && canRegisterForEvent(ev)) {
        document.getElementById('admin-session-btn').classList.remove('hidden');
    }
    el.innerHTML = `
    <div class="event-detail-header">
      ${ev.bannerUrl
            ? `<img src="${ev.bannerUrl}" class="detail-banner"
             style="width:100%;max-height:300px;object-fit:cover;border-radius:16px;margin-bottom:24px"/>`
            : ''}
       <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <span class="badge badge-accent">${formatDate(ev.startDate)} → ${formatDate(ev.endDate)}</span>
        ${ev.location ? `<span class="badge badge-purple">📍 ${ev.location}</span>` : ''}
      </div>
      <h1 style="font-family:var(--font-display);font-size:32px;font-weight:800;
                 letter-spacing:-1px;margin-bottom:12px">${ev.title}</h1>
      <p style="font-size:16px;color:var(--text-secondary);line-height:1.7;
                margin-bottom:20px">${ev.description || ''}</p>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:24px">
        <div class="stat-chip" id="session-count-chip"
          style="background:var(--bg-card);border:1px solid var(--border);
                 border-radius:8px;padding:8px 16px;font-size:13px">
          ${ev.sessionCount == 1 ? `📋 ${ev.sessionCount} Session` : `📋 ${ev.sessionCount} Sessions`}
        </div>
        <div class="stat-chip" id="attendee-count-chip"
          style="background:var(--bg-card);border:1px solid var(--border);
                 border-radius:8px;padding:8px 16px;font-size:13px">
           ${ev.registrationCount == 1 ? `👥 ${ev.registrationCount} Attendee` : `👥 ${ev.registrationCount} Attendees`}
        </div>
      </div>
       <div style="display:flex;gap:10px;flex-wrap:wrap">
        ${role === 'Attendee' ? renderAttendeeEventAction(ev) : ''}
        ${(role === 'Admin') ? renderAdminEventActions(ev) : ''}
      </div>
              ${role === 'Attendee' && !ev.isRegistered && canRegisterForEvent(ev)
            ? `<span class="register-hint">Register to add sessions to your agenda and favorites.</span>` : ''}
    </div>`;

    document.getElementById("create-session-event-startDate").value = toLocalDatetimeInput(ev.startDate);
    document.getElementById("create-session-event-endDate").value = toLocalDatetimeInput(ev.endDate);

}

// Classify an event by comparing its start and end dates with the current time.
function getEventCategory(event) {
    const today = new Date();
    const start = new Date(event.startDate);
    const end = new Date(event.endDate);
    if (today >= start && today <= end) {
        return "live";
    }
    if (today < start) {
        return "upcoming";
    }
    return "past";
}

// Determine whether event registration remains open based on its end date.
function canRegisterForEvent(ev) {
    const now = new Date();
    const start = new Date(ev.startDate);
    const end = new Date(ev.endDate);
    // already completed
    if (now > end)
        return false;
    return true;
}
// Render the attendee registration state appropriate to the event's status.
function renderAttendeeEventAction(ev) {
    const status = getActiveTabByDates(ev.startDate, ev.endDate);

    if (status === 'upcoming') {
        return `
        <button
          id="reg-btn-${ev.id}"
          class="btn ${ev.isRegistered ? 'btn-ghost' : 'btn-primary'} register-button"
          onclick="toggleEventRegistration('${ev.id}', ${ev.isRegistered})">
          ${ev.isRegistered ? 'Unregister' : 'Register'}
        </button>`;
    }

    if (status === 'live') {
        return ev.isRegistered
            ? `<span class="event-live-badge registered">● Live now — you're registered</span>`
            : `<span class="event-live-badge closed">● Event is live — registration closed</span>`;
    }

    return `<span class="event-completed-badge">✓ Event Completed</span>`;
}

// Render the admin status badge, edit action, and announcement control.
function renderAdminEventActions(ev) {
    const status = getActiveTabByDates(ev.startDate, ev.endDate);

    const editBtn = `
        <button class="btn btn-ghost"
          onclick="openEditEvent(${JSON.stringify(ev).replace(/"/g, '&quot;')})">
          Edit Event
        </button>`;

    const statusBadge =
        status === 'live' ? `<span class="event-live-badge registered">● Live</span>` :
            status === 'past' ? `<span class="event-completed-badge">✓ Completed</span>` :
                `<span class="event-upcoming-badge">Upcoming</span>`;

    const announceBtn = status === 'past' ? '' : `
        <button class="btn btn-ghost"
          onclick="openAnnounceModal('${ev.id}', ${JSON.stringify(ev.title).replace(/"/g, '&quot;')})">
          📢 Announce
        </button>`;

    return `
      <div class="event-detail-actions" style="display:flex;gap:10px;flex-wrap:wrap">
        ${statusBadge}
        ${editBtn}
        ${announceBtn}
      </div>`;
}

// Validate required event fields and ensure the end date follows the start date.
function validateEventForm(title, startDate, endDate, location, description) {

    const missingFields = [];

    if (!title) {
        missingFields.push('title');
    }

    if (!description) {
        missingFields.push('description');
    }

    if (!startDate) {
        missingFields.push('startDate');
    }

    if (!endDate) {
        missingFields.push('endDate');
    }

    if (!location) {
        missingFields.push('location');
    }

    // 2 or more fields are missing
    if (missingFields.length >= 2) {
        showToast('Please fill in all required fields', 'error');
        return false;
    }

    // Only 1 field is missing
    if (missingFields.length === 1) {
        switch (missingFields[0]) {
            case 'title':
                showToast('Title is required', 'error');
                break;

            case 'description': 
                showToast('Description is required', 'error');
                break;
            case 'startDate':
                showToast('Start date is required', 'error');
                break;

            case 'endDate':
                showToast('End date is required', 'error');
                break;

            case 'location':
                showToast('Location is required', 'error');
                break;
        }

        return false;
    }

    // All required fields are present
    if (startDate >= endDate) {
        showToast('Start date must be before end date', 'error');
        return false;
    }

    return true;
}

// the event exists, but the search text hides it: say so, and offer to clear the search and open it
// Explain that an event is hidden by the current search and offer to view it.
function showHiddenBySearchToast(eventId, verb, tab, page) {
    showToast(`Event ${verb}, but it doesn't match your search "${currentEventsSearchKey}".`, 'info', {
        actionLabel: 'Clear search & view',
        onAction: () => jumpToEvent(eventId, tab, currentEventsPageSize, page, true)
    });
}

// ── Navigate to event with smart location tracking ───────────
// Locate an event in its status/search results, navigate to it, and highlight its card.
async function jumpToEvent(eventId, tab, pageSize = currentEventsPageSize || 12, knownPage = null, clearSearch = false) {
    try {
        let page = knownPage;
        let searchKey = clearSearch ? '' : (currentEventsSearchKey || '');

        if (page == null) {
            const loc = await apiFetch(`/api/events/locate?eventId=${eventId}&status=${tab}&pageSize=${pageSize}&searchKey=${encodeURIComponent(searchKey)}`);
            page = loc.page;
            if (loc.matchesSearch === false) searchKey = '';   // hidden by the search: show it without the search
        }


        if (typeof updateAdminEventsView === 'function') {
            await updateAdminEventsView({ tab, page, size: String(pageSize), q: searchKey });
        } else {
            if (searchKey === '') {
                const input = document.getElementById('admin-event-search-input');
                if (input) input.value = '';
                document.getElementById('admin-event-clear-btn')?.classList.add('hidden');
            }
            await loadAdminDashboard(page, pageSize, tab, searchKey);
            applyAdminActiveEventTab('admin-event-tab', tab);
        }
        highlightEventRow(eventId);
    } catch (err) {
        showToast('Could not locate the event', 'error');
    }
}

// Removes an event card, refreshes the current page (with empty-page fallback),
// and — if the event moved to a different tab — offers a "View it" toast.
// Reconcile the current event list after an event moves to another status tab.
async function handleEventLeftCurrentTab(eventId, newTab, newTabLabel, toastVerb = 'moved to') {
    document.querySelector(`[data-event-id="${eventId}"]`)?.remove();

    let targetPage = null;
    let hidden = false; 
    const sameTab = newTab === currentEventsStatus;

    if (!sameTab) {
        try {
            const loc = await apiFetch(
                `/api/events/locate?eventId=${eventId}&status=${newTab}&pageSize=${currentEventsPageSize}&searchKey=${currentEventsSearchKey}`
            );
            targetPage = loc.page;
            hidden = loc.matchesSearch === false;  
        } catch (_) {
            // non-fatal — toast will just be less specific
        }
    }

    await loadAdminDashboard(currentEventsPage,currentEventsPageSize,currentEventsStatus,currentEventsSearchKey,{ onEmptyPageFallback: true });

    if (sameTab) return;
    if (hidden) {
        showHiddenBySearchToast(eventId, 'moved', newTab, targetPage);
        return;
    }
    const label = targetPage
        ? `Event ${toastVerb} "${newTabLabel}" (page ${targetPage})`
        : `Event ${toastVerb} "${newTabLabel}"`;

    showToast(label, 'info', {
        actionLabel: 'View it',
        onAction: () => jumpToEvent(eventId, newTab, currentEventsPageSize, targetPage)
    });
}

// ── Highlight helper ──────────────────────────────────────────
// Scroll to an event card and briefly highlight it.
function highlightEventRow(eventId) {
    const row = document.querySelector(`[data-event-id="${eventId}"]`);
    if (!row) return;

    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row.classList.add('event-row-highlight');
    setTimeout(() => row.classList.remove('event-row-highlight'), 4000);
}

// ── Admin Dashboard: Load events with full pagination ────────
// Fetch and render the admin event page, statistics, and pagination controls.
async function loadAdminDashboard(page = 1, pageSize = 12, status, searchKey) {
    const grid = document.getElementById('admin-events-grid');
    if (!grid) return;

    grid.innerHTML = `<div class="loading-spinner"></div>`;

    try {
        // Store current pagination state
        currentEventsPage = page;
        currentEventsStatus = status;
        currentEventsSearchKey = searchKey;
        currentEventsPageSize = pageSize;
        if (typeof syncAdminEventsUrl === 'function') syncAdminEventsUrl(status, page, pageSize, searchKey);

        const data = await apiFetch(`/api/events?page=${page}&pageSize=${pageSize}&status=${status}&searchKey=${searchKey}`);

        // Handle empty page fallback
        if (data.items.length === 0 && page > 1) {
            return loadAdminDashboard(page - 1, pageSize, status, searchKey);
        }

        // Update stats
        document.getElementById('stat-events').textContent = data.totalCount || 0;
        document.getElementById('stat-sessions').textContent = data.sessionsCount || 0;

        // Render events
        renderEvents(data.items, grid);

        // Render pagination
        const urlDriven = typeof goToAdminEventsPage === 'function';
        renderPagination(data, 'admin-events-pagination',
            (p) => urlDriven ? goToAdminEventsPage(p) : loadAdminDashboard(p, pageSize, status, searchKey), {
            showPageSizeSelector: true,
            showItemCount: true,
            pageSizes: [6, 12, 24, 48],
            onPageSizeChange: (newSize) => urlDriven ? setAdminEventsPageSize(newSize) : loadAdminDashboard(1, newSize, status, searchKey)
        });
    } catch (err) {
        grid.innerHTML = `<div class="error-state">Failed to load events: ${err.message}</div>`;
    }
}

// ── Attendee Dashboard: My registered events ─────────────────
const myEventsState = { page: 1, pageSize: 12, status: 'live', searchKey: '', reqId: 0 };

// Load the attendee's registrations, ignoring stale requests and correcting invalid pages.
async function loadMyEvents(opts = {}) {
    const grid = document.getElementById('my-events-grid');
    if (!grid) return;

    const st = myEventsState;
    Object.assign(st, opts);            // loadMyEvents({ page: 2 }) keeps the other filters
    const myReq = ++st.reqId;           // lets us ignore out-of-order responses

    grid.innerHTML = `<div class="loading-spinner"></div>`;

    try {
        const q = new URLSearchParams({
            page: st.page, pageSize: st.pageSize, status: st.status, searchKey: st.searchKey
        });
        const data = await apiFetch(`/api/events/my-registrations?${q}`);
        if (myReq !== st.reqId) return;  // a newer request owns the grid now

        const items = data.items || [];
        const total = data.totalCount || 0;

        // Page no longer exists (page size changed, or items were removed): jump to the last valid page
        if (!items.length && st.page > 1) {
            const last = Math.max(1, Math.ceil(total / st.pageSize));
            st.page = last < st.page ? last : 1;
            return loadMyEvents();
        }

        // Overall registrations, independent of tab and search (see the backend note below)
        if (total != null) {
            document.getElementById('stat-registrations').textContent = total;
        }

        grid.innerHTML = items.length ? items.map(myEventCard).join('') : myEventsEmptyState();

        if (document.getElementById('my-events-pagination')) {
            renderPagination(data, 'my-events-pagination', p => goToMyEventsPage(p), {
                showPageSizeSelector: true,
                showItemCount: true,
                pageSizes: [6, 12, 24, 48],
                onPageSizeChange: size => setMyEventsPageSize(size)
            });
        }
    } catch (err) {
        if (myReq !== st.reqId) return;
        grid.innerHTML = `
            <div class="error-state">
                Failed to load events: ${escapeHtml(err.message)}
                <div><button type="button" class="btn btn-ghost btn-sm" style="margin-top:12px"
                             onclick="loadMyEvents()">Retry</button></div>
            </div>`;
    }
}

// Build a card for one event registered by the current attendee.
function myEventCard(ev) {
    const href = `/events/${encodeURIComponent(ev.id)}`;
    const past = myEventsState.status === 'past';
    return `
        <div class="event-card card card-glow" data-event-id="${escapeHtml(ev.id)}"
             onclick="window.location.href='${href}'" style="cursor:pointer">
            ${ev.bannerUrl
            ? `<img src="${escapeHtml(ev.bannerUrl)}" class="event-banner" alt="${escapeHtml(ev.title)}" loading="lazy"/>`
            : `<div class="event-banner-placeholder"></div>`}
            <div class="event-card-body">
                <div class="event-meta">
                    <span class="badge badge-accent">${formatDate(ev.startDate)}</span>
                    ${past ? `<span class="badge badge-secondary">Completed</span>`
            : `<span class="badge badge-success">Registered ✓</span>`}
                </div>
                <h3 class="event-title">${escapeHtml(ev.title)}</h3>
                <p class="event-desc" title="${escapeHtml(ev.description || '')}">
                    ${ev.description ? escapeHtml(truncate(ev.description, 110)) : 'No description available.'}
                </p>
                <div class="event-stats"><span>📋 ${ev.sessionCount} sessions</span></div>
            </div>
        </div>`;
}

// Build the empty message for the current My Events filters.
function myEventsEmptyState() {
    const { status, searchKey } = myEventsState;
    document.getElementById("my-events-pagination").innerHTML = '';
    if (searchKey) {
        return `
            <div class="empty-state">
                <div class="empty-icon">🔍</div>
                <h3>No ${escapeHtml(status)} events match “${escapeHtml(searchKey)}”</h3>
                <button type="button" class="btn btn-ghost btn-sm" style="margin-top:16px"
                        onclick="clearEventSearch()">Clear search</button>
            </div>`;

    }
    return `
        <div class="empty-state">
            <div class="empty-icon">🎟️</div>
            <h3>No ${escapeHtml(status)} events</h3>
            ${status !== 'past' ? `<a href="/events" class="btn btn-primary" style="margin-top:16px">Browse Events</a>` : ''}
        </div>`;
}