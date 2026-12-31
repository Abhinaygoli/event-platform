let currentSessions = [];
let currentSessionsPage = 1;
let currentSessionsStatus = '';
let currentSessionsEventId = '';
let currentSessionsPageSize = 5;

// ── Load sessions for an event ────────────────────────────────
// Fetch one session page, render it, and synchronize pagination with the URL.
async function loadSessionsForEvent(eventId, page = 1, status, pageSize = 5, opts = {}) {
    const container = document.getElementsByClassName('sessions-list')[0];
    const container1 = document.getElementById('sessions-list');
    if (!container) return;

    container.innerHTML = `<div class="loading-spinner"></div>`;

    try {
        if (eventId == "") {
            container.innerHTML = '';
            return;
        }

        const data = await apiFetch(`/api/sessions?eventId=${eventId}&page=${page}&pageSize=${pageSize}&status=${status}`);

        if (opts.onEmptyPageFallback && data.items.length === 0 && page > 1) {
            return loadSessionsForEvent(eventId, page - 1, status, pageSize, opts);
        }

        // Store current pagination state for use in delete/remove operations
        currentSessionsEventId = eventId;
        currentSessionsPage = page;
        currentSessionsStatus = status;
        currentSessionsPageSize = pageSize;
        if (typeof syncEventSessionsUrl === 'function') syncEventSessionsUrl(status, page, pageSize);

        renderSessions(data.items, data.totalCount, data.attendeeCount, container, data.isRegistered);
        const urlDriven = typeof goToEventSessionsPage === 'function';
        // Navigate through URL state when mounted, otherwise reload directly, then reveal the list.
        const navigateToPage = async (targetPage) => {
            if (urlDriven) {
                await goToEventSessionsPage(targetPage);
            } else {
                await loadSessionsForEvent(eventId, targetPage, status, pageSize);
            }
            document.getElementById('sessions-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        };
        renderPagination(data, 'sessions-pagination',
            navigateToPage, {
            showPageSizeSelector: true,
            showItemCount: true,
            pageSizes: [5, 10, 15, 20],
            onPageSizeChange: async (newSize) => {
                if (urlDriven) {
                    await setEventSessionsPageSize(newSize);
                } else {
                    await loadSessionsForEvent(eventId, 1, status, newSize);
                }
                document.getElementById('sessions-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    } catch (err) {
        container.innerHTML = `<div class="error-state">${err.message + eventId + page + status}</div>`;
    }
}

// Render session cards, summary counts, and role-specific actions.
function renderSessions(sessions, totalCount, attendeeCount, container, isRegistered = false) {
    if (!sessions.length) {
        // Update stat chips only if they exist (on event-detail page)
        const sessionCountChip = document.getElementById("session-count-chip");
        const attendeeCountChip = document.getElementById("attendee-count-chip");
        if (sessionCountChip) sessionCountChip.innerHTML = `📋 ${totalCount} ${totalCount === 1 ? 'Session' : 'Sessions'}`;
        if (attendeeCountChip) attendeeCountChip.innerHTML = `👥 ${attendeeCount} ${attendeeCount === 1 ? 'Attendee' : 'Attendees'}`;
        container.innerHTML = `<div class="empty-state">
      <div class="empty-icon">🎙</div>
      <h3>No sessions scheduled yet</h3>
    </div>`;
        return;
    }

    const role = Auth.getRole();
    const canSave = role === 'Attendee' && isRegistered;
    // Update stat chips only if they exist (on event-detail page)
    const sessionCountChip = document.getElementById("session-count-chip");
    const attendeeCountChip = document.getElementById("attendee-count-chip");
    if (sessionCountChip) sessionCountChip.innerHTML = totalCount == 1 ? `📋 ${totalCount} Session` : `📋 ${totalCount} Sessions`
    if (attendeeCountChip) attendeeCountChip.innerHTML = attendeeCount == 1 ? `👥 ${attendeeCount} Attendee` : `👥 ${attendeeCount} Attendees`

    container.innerHTML = sessions.map(s => `
    <div class="session-card card" id="session-${s.id}" data-session-id="${s.id}">
      <div class="session-header">
        <div class="session-time">
          <span>${formatDateTime(s.startTime)}</span>
          <span class="time-sep">→</span>
          <span>${formatDateTime(s.endTime)}</span>
        </div>
        <span class="session-status status-${s.status.toLowerCase()}">${s.status}</span>
      </div>
 
      <div class="session-body">
        <h3 class="session-title">${s.title}</h3>
        ${s.description ? `<p class="session-desc" >${truncate(s.description, 300)}</p>` : ''}
 
        <div class="session-meta-row">
          ${s.speakerName ? `<span class="session-speaker">🎤 ${s.speakerName}${s.speakerCompany ? ` · ${s.speakerCompany}` : ''}</span>` : ''}
          ${s.room ? `<span class="session-room">🏛 ${s.room}</span>` : ''}
        </div>
 
        ${s.tags ? `
          <div class="session-tags">
            ${s.tags.split(',').map(t => `<span class="tag-chip">${t.trim()}</span>`).join('')}
          </div>` : ''}
      </div>
 
      <div class="session-footer">
        <div class="session-counts">
          <span data-count="agenda">📋 ${s.agendaCount}</span>
          <span data-count="favorites">❤️ ${s.favoriteCount}</span>
          <span>👥 ${s.maxCapacity} cap</span>
        </div>
 
        <a href="/sessions/${encodeURIComponent(s.id)}" class="btn btn-ghost btn-sm">Details</a>

        ${role === 'Admin' ? `
          <div class="session-actions">
          ${s.status === 'Upcoming' || s.status === 'Live' || s.status === 'Completed'
        ? `<button class="btn btn-ghost btn-sm" onclick="openEditSession(${JSON.stringify(s).replace(/"/g, '&quot;')}, '${s.eventStartDate}', '${s.eventEndDate}')">Edit</button>`
                        : ''}
          ${s.status === 'Upcoming'
                        ? `<button class="btn btn-ghost btn-sm" onclick="deleteSession('${s.id}')">Delete</button>`
                        : ''}
          ${s.status === 'Live' ?
        `<select class="status-select" id='${s.eventId + s.id}' onchange="updateSessionStatus(${JSON.stringify(s).replace(/"/g, '&quot;')}, this.value, '${s.eventId}', '${s.eventStartDate}', '${s.eventEndDate}')">
                  <option value="">Change status</option>
                  <option value="Cancelled">Cancelled</option>
                </select>` :
                (s.status === 'Upcoming' ?
            `<select class="status-select" id='${s.eventId + s.id}' onchange="updateSessionStatus(${JSON.stringify(s).replace(/"/g, '&quot;')}, this.value, '${s.eventId}','${s.eventStartDate}', '${s.eventEndDate}')">
                  <option value="">Change status</option>
                  <option value="Live">Live</option>
                  <option value="Cancelled">Cancelled</option>
                </select>` : (s.status === 'Cancelled' ?
                `<select class="status-select" id='${s.eventId + s.id}' onchange="updateSessionStatus(${JSON.stringify(s).replace(/"/g, '&quot;')}, this.value, '${s.eventId}','${s.eventStartDate}', '${s.eventEndDate}')">
                  <option value="">Change status</option>
                  <option value="Upcoming">Upcoming</option>
                </select>` : ''))}
          </div>` : ''}

        ${canSave ? attendeeSessionActions(s) : ''}
      </div>
    </div>
  `).join('');
}

// Render attendee save controls for active sessions or read-only saved-state chips.
function attendeeSessionActions(s) {
    const open = s.status === 'Upcoming' || s.status === 'Live';

    if (open) {
        return `
          <div class="session-actions">
            <button id="agenda-btn-${s.id}" class="btn btn-sm ${s.isInAgenda ? 'btn-primary' : 'btn-ghost'}"
                    onclick="toggleAgenda('${s.id}', ${s.isInAgenda})">
              ${s.isInAgenda ? '✓ In Agenda' : '+ Agenda'}
            </button>
            <button id="fav-btn-${s.id}" class="btn btn-sm btn-ghost"
                    onclick="toggleFavorite('${s.id}', ${s.isFavorited})">
              ${s.isFavorited ? '❤️' : '🤍'}
            </button>
          </div>`;
    }

    // Completed / Cancelled: no add actions, show saved state read-only (removal lives on My Agenda / Favorites)
    const chips = [
        s.isInAgenda ? `<span class="saved-chip">✓ In your agenda</span>` : '',
        s.isFavorited ? `<span class="saved-chip">❤️ Favorited</span>` : ''
    ].join('');
    return chips ? `<div class="session-actions">${chips}</div>` : '';
}

// Set event date bounds on the create form and open the session modal.
function openCreateSession() {
    const eventStartDate = document.getElementById('create-session-event-startDate').value;
    const eventEndDate = document.getElementById('create-session-event-endDate').value;
    const startInput = document.getElementById('s-start');
    const endInput = document.getElementById('s-end');

    startInput.min = eventStartDate;
    startInput.max = eventEndDate;
    endInput.min = eventStartDate;
    endInput.max = eventEndDate;
    openModal('session-modal');
}

// ── Admin: open edit session modal (pre-filled) ───────────────
// Populate the edit form, preserve original values, and lock fields by session status.
function openEditSession(session, eventStartDate, eventEndDate) {
    let isPast = session.status === 'Completed' || session.status === 'Cancelled';
    let isLive = session.status === 'Live';
    const locked = isLive || isPast;

    let startInput = document.getElementById('edit-s-start');
    let endInput = document.getElementById('edit-s-end');

    // Fill in the edit form fields
    document.getElementById('edit-session-id').value = session.id;
    document.getElementById('edit-session-event-id').value = session.eventId;
    document.getElementById('edit-event-startDate').value = eventStartDate;
    document.getElementById('edit-event-endDate').value = eventEndDate;
    document.getElementById('edit-s-title').value = session.title || '';
    document.getElementById('edit-s-description').value = session.description || '';
    document.getElementById('edit-s-tags').value = session.tags || '';
    startInput.value = toLocalDatetimeInput(session.startTime);
    endInput.value = toLocalDatetimeInput(session.endTime);
    document.getElementById('edit-s-room').value = session.room || '';
    document.getElementById('edit-s-capacity').value = session.maxCapacity || 100;

    // Stash the original sort-relevant values so we can diff against them on save.
    const modal = document.getElementById('edit-session-modal');
    modal.dataset.originalStart = session.startTime;
    modal.dataset.originalEnd = session.endTime;
    modal.dataset.originalTitle = (session.title || '').trim();
    modal.dataset.originalDescription = (session.description || '').trim();
    modal.dataset.originalTags = (session.tags || '').trim();
    modal.dataset.originalRoom = (session.room || '').trim();
    modal.dataset.originalSpeakerId = session.speakerId || '';
    modal.dataset.originalCapacity = session.maxCapacity || 100;
    modal.dataset.status = session.status;
    modal.dataset.originalStartInput = startInput.value;
    modal.dataset.originalEndInput = endInput.value;

    const form = modal.querySelector('form');
    if (!form.dataset.changeTracking) {
        form.addEventListener('input', updateEditSessionSaveButton);
        form.addEventListener('change', updateEditSessionSaveButton);
        form.dataset.changeTracking = 'true';
    }

    startInput.min = toLocalDatetimeInput(eventStartDate);
    startInput.max = toLocalDatetimeInput(eventEndDate);
    endInput.min = toLocalDatetimeInput(eventStartDate);
    endInput.max = toLocalDatetimeInput(eventEndDate);

    window.editSessionDropdown && window.editSessionDropdown.select(session.speakerId || '', session.speakerName || 'Select a speaker...');

    // Disable fields if event is live or past
    document.getElementById('edit-s-title').disabled = isPast;
    document.getElementById('edit-s-start').disabled = locked;
    document.getElementById('edit-s-end').disabled = locked;
    document.getElementById('edit-s-room').disabled = locked;
    const capacityInput = document.getElementById('edit-s-capacity');
    capacityInput.disabled = isPast;
    capacityInput.min = isLive ? (session.maxCapacity ?? 0) : 0;

    // Set speaker dropdown if it has a value
    const speakerSelect = document.getElementById('edit-s-speaker');
    if (speakerSelect && session.speakerId) {
        speakerSelect.value = session.speakerId;
    }

    speakerSelect.disabled = locked;
    const dropdownTrigger = document.getElementsByClassName('dropdown-trigger')[1];

    if (dropdownTrigger) {
        dropdownTrigger.disabled = locked;
        if (locked) {
            let dropdownClear = document.getElementsByClassName('dropdown-clear')[0]
            dropdownClear.disabled = locked
            dropdownClear.classList.toggle('dropdown-disabled', locked);
        }
        dropdownTrigger.classList.toggle('dropdown-disabled', locked);
    }
    if (locked) {
        showToast(`This session is ${session.status}. Some fields are locked to protect session history.`);
    }
    openModal('edit-session-modal');
    updateEditSessionSaveButton();
}

// Compare editable session fields with the original values saved on the modal.
function hasEditSessionChanges() {
    const modal = document.getElementById('edit-session-modal');
    return document.getElementById('edit-s-title').value.trim() !== modal.dataset.originalTitle ||
        document.getElementById('edit-s-description').value.trim() !== modal.dataset.originalDescription ||
        document.getElementById('edit-s-tags').value.trim() !== modal.dataset.originalTags ||
        document.getElementById('edit-s-start').value !== modal.dataset.originalStartInput ||
        document.getElementById('edit-s-end').value !== modal.dataset.originalEndInput ||
        document.getElementById('edit-s-speaker').value !== modal.dataset.originalSpeakerId ||
        document.getElementById('edit-s-room').value.trim() !== modal.dataset.originalRoom ||
        parseInt(document.getElementById('edit-s-capacity').value) !== parseInt(modal.dataset.originalCapacity);
}

// Enable the session save button only when the form has changed.
function updateEditSessionSaveButton() {
    const button = document.getElementById('edit-session-btn');
    if (button) button.disabled = !hasEditSessionChanges();
}

// ── Admin: submit edit session form ──────────────────────────
// Validate and save session changes, then refresh or locate the updated session.
async function handleEditSession(e) {
    e.preventDefault();
    const btn = document.getElementById('edit-session-btn');
    if (!hasEditSessionChanges()) {
        showToast('No changes to save.', 'info');
        return;
    }
    btn.classList.add('btn-loading');
    btn.disabled = true;

    const id = document.getElementById('edit-session-id').value;
    let title = document.getElementById('edit-s-title').value.trim();
    let startTime = document.getElementById('edit-s-start').value;
    let endTime = document.getElementById('edit-s-end').value;
    let speakerId = document.getElementById('edit-s-speaker').value;
    let capacity = parseInt(document.getElementById('edit-s-capacity').value);
    let room = document.getElementById('edit-s-room').value.trim();
    let eventStartDate = document.getElementById('edit-event-startDate').value;
    let eventEndDate = document.getElementById('edit-event-endDate').value;

    const newStartUtc = convertLocalToUTC(startTime);
    const newEndUtc = convertLocalToUTC(endTime);

    let isFormValid = validateSessionForm(title, speakerId, capacity, startTime, endTime, room);
    if (!isFormValid) {
        btn.classList.remove('btn-loading');
        btn.disabled = false;
        return;
    }

    const modal = document.getElementById('edit-session-modal');
    const originalStartTime = modal.dataset.originalStart;
    const originalEndTime = modal.dataset.originalEnd;
    const originalTitle = modal.dataset.originalTitle;
    const originalRoom = modal.dataset.originalRoom;
    const originalSpeakerId = modal.dataset.originalSpeakerId;
    const originalCapacity = parseInt(modal.dataset.originalCapacity);
    const status = modal.dataset.status;

    const guardsPassed = await runSessionEditGuards({
        status, title, room, speakerId, capacity, newStartUtc, newEndUtc,
        originalTitle, originalRoom, originalSpeakerId, originalCapacity,
        originalStartTime, originalEndTime, eventStartDate, eventEndDate
    });

    if (!guardsPassed) {
        btn.classList.remove('btn-loading');
        btn.disabled = false;
        return;
    }

    if (new Date(newStartUtc) < new Date(eventStartDate) ||
        new Date(newEndUtc) > new Date(eventEndDate)) {
        showToast("Session must fall within the event's dates.", 'error');
        btn.classList.remove('btn-loading');
        btn.disabled = false;
        return;
    }

    try {

        const dto = {
            speakerId: speakerId || null,
            title: title,
            description: document.getElementById('edit-s-description').value.trim(),
            tags: document.getElementById('edit-s-tags').value.trim(),
            startTime: newStartUtc,
            endTime: newEndUtc,
            room: room,
            maxCapacity: capacity || 100,
            eventId: document.getElementById('edit-session-event-id').value
        };

        let updatedSession = await apiFetch(`/api/sessions/${id}`, {
            method: 'PUT',
            body: JSON.stringify(dto)
        });

        showToast('Session updated!');
        closeModal('edit-session-modal');

        // Reload sessions for the current event
        const eventId = getCurrentEventId();
        if (!eventId) return;

        // Did the sort/status-relevant fields actually change?
        // (Compare as ISO strings — Date equality via getTime() is safer against format drift.)
        const datesChanged =
            new Date(newStartUtc).getTime() !== new Date(originalStartTime).getTime() ||
            new Date(newEndUtc).getTime() !== new Date(originalEndTime).getTime();

        let activeTab = getActiveTabByDates(updatedSession.startTime, updatedSession.endTime)

        if (!datesChanged) {
            // Sort key untouched — session can't have moved tab or page.
            // Just refresh the current page (title/room/etc. may have changed in place).
            loadSessionsForEvent(eventId, currentSessionsPage, currentSessionsStatus, currentSessionsPageSize, {
                onEmptyPageFallback: true
            });
            return;
        }
        // Dates changed — it *might* have moved tab and/or page. Locate it.
        let targetPage = null;
        try {
            const loc = await apiFetch(
                `/api/sessions/locate?eventId=${eventId}&sessionId=${updatedSession.id}&status=${activeTab}&pageSize=${currentSessionsPageSize}`
            );
            targetPage = loc.page;
        } catch (_) {
            // non-fatal — toast will just be less specific
        }

        const sameTab = activeTab === currentSessionsStatus;
        const samePage = targetPage === currentSessionsPage;

        loadSessionsForEvent(eventId, currentSessionsPage, currentSessionsStatus, currentSessionsPageSize, {
            onEmptyPageFallback: true
        });

        if (sameTab && samePage) {
            // Dates changed but landed in the exact same spot — nothing to announce.
            return;
        }

        const label = sameTab
            ? (targetPage ? `Session moved to page ${targetPage} in "${activeTab}"` : `Session moved to a different page in "${activeTab}"`)
            : (targetPage ? `Session moved to "${activeTab}" (page ${targetPage})` : `Session moved to "${activeTab}"`);

        showToast(label, 'info', {
            actionLabel: 'View it',
            onAction: () => jumpToSession(eventId, activeTab, updatedSession.id, currentSessionsPageSize, targetPage)
        });

    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        btn.classList.remove('btn-loading');
        btn.disabled = false;
    }
}

// ── Admin: create session ─────────────────────────────────────
// Validate and create a session, then refresh the current list and offer navigation.
async function handleCreateSession(e) {
    e.preventDefault();
    const btn = document.getElementById('create-session-btn');
    btn.classList.add('btn-loading'); btn.disabled = true;

    //Before creating DTO take all input values and write validations for that
    let title = document.getElementById('s-title').value.trim();
    let startTime = document.getElementById('s-start').value;
    let endTime = document.getElementById('s-end').value;
    let speakerId = document.getElementById('s-speaker').value;
    let capacity = parseInt(document.getElementById('s-capacity').value);
    let room = document.getElementById('s-room').value.trim();

    let eventStartDate = document.getElementById('create-session-event-startDate').value;
    let eventEndDate = document.getElementById('create-session-event-endDate').value;
    const newStartUtc = convertLocalToUTC(startTime);
    const newEndUtc = convertLocalToUTC(endTime);

    // Validate required fields
    let isFormValid = validateSessionForm(title, speakerId, capacity, startTime, endTime, room);
    if (!isFormValid) {
        btn.classList.remove('btn-loading');
        btn.disabled = false;
        return;
    }
    if (new Date(startTime) < new Date(Date.now())) {
        showToast('Start time cannot be in the past.', 'error');
        btn.classList.remove('btn-loading');
        btn.disabled = false;
        return;
    }
    if (new Date(newStartUtc) < new Date(eventStartDate) ||
        new Date(newEndUtc) > new Date(eventEndDate)) {
        showToast("Session must fall within the event's dates.", 'error');
        btn.classList.remove('btn-loading');
        btn.disabled = false;
        return;
    }
    try {
        const eventId = getCurrentEventId();
        const dto = {
            eventId,
            speakerId: speakerId || null,
            title: title,
            description: document.getElementById('s-description').value.trim(),
            tags: document.getElementById('s-tags').value.trim(),
            startTime: newStartUtc,
            endTime: newEndUtc,
            room: room,
            maxCapacity: capacity || 100
        };

        let createdSession = await apiFetch('/api/sessions', { method: 'POST', body: JSON.stringify(dto) });
        showToast('Session created!');
        document.getElementById('create-session-form').reset();
        //reset the speaker dropdown to default
        if (window.createSessionDropdown) {
            window.createSessionDropdown.select('', 'Select a speaker...');
        }

        closeModal('session-modal');
        let activeTab = getActiveTabByDates(createdSession.startTime, createdSession.endTime)
        // Always locate — there's no "original state" to diff against for a brand-new session.
        let targetPage = null;
        try {
            const loc = await apiFetch(
                `/api/sessions/locate?eventId=${eventId}&sessionId=${createdSession.id}&status=${activeTab}&pageSize=${currentSessionsPageSize}`
            );
            targetPage = loc.page;
        } catch (_) {
            // non-fatal — toast will just be less specific
        }
        const sameTab = activeTab === currentSessionsStatus;
        const samePage = targetPage === currentSessionsPage;

        // Refresh whatever the admin is currently looking at (new session may now
        // appear on it, especially if sameTab && samePage).
        loadSessionsForEvent(eventId, currentSessionsPage, currentSessionsStatus, currentSessionsPageSize, {
            onEmptyPageFallback: true
        });

        if (sameTab && samePage) {
            // It landed right where the admin is already looking — refresh above covers it.
            return;
        }

        const label = sameTab
            ? (targetPage ? `New session added — see it on page ${targetPage}` : `New session added to "${activeTab}"`)
            : (targetPage ? `New session added to "${activeTab}" (page ${targetPage})` : `New session added to "${activeTab}"`);

        showToast(label, 'info', {
            actionLabel: 'View it',
            onAction: () => jumpToSession(eventId, activeTab, createdSession.id, currentSessionsPageSize, targetPage)
        });

    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        btn.classList.remove('btn-loading'); btn.disabled = false;
    }
}

// ── Admin: delete session ─────────────────────────────────────
// Confirm session deletion and reload the affected page with pagination fallback.
async function deleteSession(id) {
    // Show professional confirmation modal instead of native alert
    await showDeleteConfirm('Session', async () => {
        try {
            await apiFetch(`/api/sessions/${id}`, { method: 'DELETE' });
            showToast('Session deleted.');

            // Smart removal with pagination awareness
            const container = document.getElementsByClassName('sessions-list')[0];
            if (!container) return;

            // Remove the item from DOM
            document.getElementById(`session-${id}`)?.remove();
            if (container.children.length === 0 && currentSessionsPage > 1) {
                await loadSessionsForEvent(currentSessionsEventId, currentSessionsPage - 1, currentSessionsStatus, currentSessionsPageSize,
                    { onEmptyPageFallback: true }
                );
            } else {
                await loadSessionsForEvent(currentSessionsEventId, currentSessionsPage, currentSessionsStatus, currentSessionsPageSize,
                    { onEmptyPageFallback: true }
                );
            }
        } catch (err) { showToast(err.message, 'error'); }
    });
}

// ── Admin: update session status ──────────────────────────────
// Only shown for Upcoming sessions — options: Upcoming / Cancelled
// Open the dates editor for live/upcoming transitions or apply other status changes.
async function updateSessionStatus(session, status, eventId, eventStartDate, eventEndDate) {
    if (!status) return;
    // Prevent stale role from attempting admin actions
    // if (Auth.getRole() !== 'Admin') {
    //     showToast('You are no longer an Admin. Please log in again.', 'error');
    //     Auth.clearLocal();
    //     window.location.href = '/login.html';
    //     return;
    // }
    try {
        if (status === 'Upcoming' || status === 'Live') {
            // Prompt admin to update session dates before marking Upcoming
            //const session = await apiFetch(`/api/sessions/${id}`);
            // Open dedicated dates-only modal
            let popupDescription = document.getElementById('popup-desc');
            (status === 'Upcoming') ? popupDescription.textContent = 'Update session dates to mark it as Upcoming. Dates must be in the future.' :
                popupDescription.textContent = 'Update session dates to mark it as Live. Dates must be in the live.'
            document.getElementById('dates-session-id').value = session.id;
            document.getElementById('dates-event-id').value = eventId;
            document.getElementById('dates-target-status').value = status;
            document.getElementById('dates-session-start').value = toLocalDatetimeInput(session.startTime);
            document.getElementById('dates-session-end').value = toLocalDatetimeInput(session.endTime);
            document.getElementById('event-start-date').value = eventStartDate;
            document.getElementById('event-end-date').value = eventEndDate;
            openModal('edit-session-dates-modal');
            return;
        }

        // For Cancelled or other direct status changes, just update status
        var data = await apiFetch(`/api/sessions/${session.id}/status`, {
            method: 'PATCH',
            body: JSON.stringify({
                status: status,
                eventId: eventId
            })});
        showToast(`Session marked as ${status}`);
        const newTab = status.toLowerCase(); // e.g. 'cancelled' — direct statuses map 1:1
        await handleSessionLeftCurrentTab(session.id, newTab, status);
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// ── Admin: submit edit session dates & change status ──────────
// Called from the smaller dates-only modal for marking Upcoming
// Validate the revised schedule, update status, and refresh the affected session list.
async function handleEditSessionDates(e) {
    e.preventDefault();
    const btn = document.getElementById('dates-session-btn');
    btn.classList.add('btn-loading');
    btn.disabled = true;

    const sessionId = document.getElementById('dates-session-id').value;
    const eventId = document.getElementById('dates-event-id').value;
    const targetStatus = document.getElementById('dates-target-status').value;
    const startTime = convertLocalToUTC(document.getElementById('dates-session-start').value);
    const endTime = convertLocalToUTC(document.getElementById('dates-session-end').value);
    const eventStartDate = document.getElementById('event-start-date').value;
    const eventEndDate = document.getElementById('event-end-date').value;

    try {
        // Ensure still admin
        if (Auth.getRole() !== 'Admin') {
            showToast('You are no longer an Admin. Please log in again.', 'error');
            Auth.clearLocal();
            location.replace(Router.loginUrl());
            return;
        }

        // Validate dates are in future
        const now = new Date();
        const start = new Date(startTime);
        const end = new Date(endTime);
        if (start >= end) {
            showToast('Start date must be before end date', 'error');
            btn.classList.remove('btn-loading');
            btn.disabled = false;
            return;
        }else if (targetStatus === 'Upcoming' && !(start > now && end > now)) {
            showToast('Start and end times must be in the future', 'error');
            btn.classList.remove('btn-loading');
            btn.disabled = false;
            return;
        } else if (targetStatus === 'Live' && !(start <= now && end > now)) {
            showToast('Start and end times must be in the live', 'error');
            btn.classList.remove('btn-loading');
            btn.disabled = false;
            return;
        }
        else if (new Date(startTime) < new Date(eventStartDate) ||
            new Date(endTime) > new Date(eventEndDate)) {
            showToast("Session must fall within the event's dates.", 'error');
            btn.classList.remove('btn-loading');
            btn.disabled = false;
            return;
        }
        // Call backend with dates and status in a single call
        const data = await apiFetch(`/api/sessions/${sessionId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ 
                status: targetStatus,
                eventId: eventId,
                startTime: startTime,
                endTime: endTime
            })
        });

        showToast(`Session dates updated and marked as ${targetStatus}`);
        closeModal('edit-session-dates-modal');

        const newTab = targetStatus.toLowerCase(); // explicitly set by the admin here
        await handleSessionLeftCurrentTab(sessionId, newTab, targetStatus);
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        btn.classList.remove('btn-loading');
        btn.disabled = false;
    }
}


// Remove the session card, refresh the current page, and offer navigation if its tab changed.
async function handleSessionLeftCurrentTab(sessionId, newTab, newTabLabel, toastVerb = 'moved to') {
    document.getElementById(`session-${sessionId}`)?.remove();

    let targetPage = null;
    const sameTab = newTab === currentSessionsStatus;

    if (!sameTab) {
        try {
            const loc = await apiFetch(
                `/api/sessions/locate?eventId=${currentSessionsEventId}&sessionId=${sessionId}&status=${newTab}&pageSize=${currentSessionsPageSize}`
            );
            targetPage = loc.page;
        } catch (_) {
            // non-fatal — toast will just be less specific
        }
    }

    await loadSessionsForEvent(
        currentSessionsEventId,
        currentSessionsPage,
        currentSessionsStatus,
        currentSessionsPageSize,
        { onEmptyPageFallback: true }
    );

    if (sameTab) return;

    const label = targetPage
        ? `Session ${toastVerb} "${newTabLabel}" (page ${targetPage})`
        : `Session ${toastVerb} "${newTabLabel}"`;

    showToast(label, 'info', {
        actionLabel: 'View it',
        onAction: () => jumpToSession(currentSessionsEventId, newTab, sessionId, currentSessionsPageSize, targetPage)
    });
}

// ── Attendee: toggle agenda ───────────────────────────────────
// Add or remove a session from the attendee's agenda and update its controls.
async function toggleAgenda(sessionId, isInAgenda) {
    const btn = document.getElementById(`agenda-btn-${sessionId}`);
    if (btn) { btn.classList.add('btn-loading'); btn.disabled = true; }

    try {
        let res;
        if (isInAgenda) {
            res = await apiFetch(`/api/agenda/${sessionId}`, { method: 'DELETE' });
            showToast('Removed from agenda.');
        } else {
            res = await apiFetch(`/api/agenda/${sessionId}`, { method: 'POST' });
            showToast(res?.message || 'Added to agenda!');
        }

        const nowSaved = !isInAgenda;
        setAgendaButtonUi(sessionId, nowSaved);
        setSessionCount(sessionId, 'agenda', res?.count);
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        if (btn) { btn.classList.remove('btn-loading'); btn.disabled = false; }
    }
}

// ── Attendee: toggle favorite ─────────────────────────────────
// Add or remove a session favorite and update its controls.
async function toggleFavorite(sessionId, isFavorited) {
    const btn = document.getElementById(`fav-btn-${sessionId}`);
    if (btn) btn.disabled = true;

    try {
        let res;
        if (isFavorited) {
            res = await apiFetch(`/api/favorites/${sessionId}`, { method: 'DELETE' });
            showToast('Removed from favorites.');
        } else {
            res = await apiFetch(`/api/favorites/${sessionId}`, { method: 'POST' });
            showToast(res?.message || 'Added to favorites.');
        }

        const nowSaved = !isFavorited;
        setFavoriteButtonUi(sessionId, nowSaved);
        setSessionCount(sessionId, 'favorites', res?.count);
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        if (btn) btn.disabled = false;
    }
}

// ── Load all speakers for dropdowns ──────────────────────────
// Populate and initialize the speaker selectors used by session forms.
async function loadSpeakersDropdown() {
    const createSessionsSelect = document.getElementById('s-speaker');
    const editSessionSelect = document.getElementById('edit-s-speaker');
    if (!createSessionsSelect) return;
    if (!editSessionSelect) return;
    try {
        const speakers = await apiFetch('/api/speakers');
        createSessionsSelect.innerHTML = `<option value="">No speaker</option>` +
            speakers.map(sp => `<option value="${sp.id}">${sp.name}${sp.company ? ` (${sp.company})` : ''}</option>`).join('');

        editSessionSelect.innerHTML = `<option value="">No speaker</option>` +
            speakers.map(sp => `<option value="${sp.id}">${sp.name}${sp.company ? ` (${sp.company})` : ''}</option>`).join('');

        // Initialize custom dropdowns with search capability
        setTimeout(() => {
            if (window.initDropdown) {
                window.createSessionDropdown = initDropdown('s-speaker', {
                    placeholder: 'Select a speaker...',
                    searchable: true,
                    clearable: true
                });
                window.editSessionDropdown = initDropdown('edit-s-speaker', {
                    placeholder: 'Select a speaker...',
                    searchable: true,
                    clearable: true
                });
            }
        }, 100);
    } catch { /* non-critical */ }
}

// Locate a session after an update and navigate to its current tab and page.
async function jumpToSession(eventId, tab, sessionId, pageSize = currentSessionsPageSize || 5, knownPage = null) {
    try {
        let page = knownPage;

        if (page == null) {
            const loc = await apiFetch(
                `/api/sessions/locate?eventId=${eventId}&sessionId=${sessionId}&status=${tab}&pageSize=${pageSize}`
            );
            page = loc.page;
        }

        if (typeof updateEventSessionsView === 'function') {
            await updateEventSessionsView({ tab, page, size: pageSize });
        } else {
            await loadSessionsForEvent(eventId, page, tab, pageSize);
            applyAdminActiveEventTab('session-tab', tab);
        }
        highlightSessionRow(sessionId);
    } catch (err) {
        showToast('Could not locate the session', 'error');
    }
}

// Locate a notification's session and navigate directly to its current list position.
async function openSessionFromNotification(eventId, sessionId) {
    try {
        const size = currentSessionsPageSize || 5;
        const loc = await apiFetch(`/api/sessions/locate?eventId=${encodeURIComponent(eventId)}&sessionId=${encodeURIComponent(sessionId)}&pageSize=${size}`);
        // the page is already known, so jumpToSession skips its own locate call
        await jumpToSession(eventId, loc.tab, sessionId, size, loc.page);
    } catch (_) {
        showToast('That session is no longer available.', 'info');     // locate returns 404 for a deleted session
    }
}

// ── Highlight helper ──────────────────────────────────────────
// Scroll to a session card and briefly highlight it.
function highlightSessionRow(sessionId) {
    const row = document.querySelector(`[data-session-id="${sessionId}"]`);
    if (!row) return;

    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row.classList.add('session-row-highlight');
    setTimeout(() => row.classList.remove('session-row-highlight'), 4000);
}

// Update an agenda or favorite count on a session card when a valid count is supplied.
function setSessionCount(sessionId, kind, count) {
    const el = document.querySelector(`#session-${sessionId} [data-count="${kind}"]`);
    if (!el || typeof count !== 'number') return;     // ignore a missing count rather than showing garbage
    el.textContent = `${kind === 'agenda' ? '📋' : '❤️'} ${count}`;
}

// Update an agenda button's label, styling, and next toggle action.
function setAgendaButtonUi(sessionId, saved) {
    const btn = document.getElementById(`agenda-btn-${sessionId}`);
    if (!btn) return;
    btn.textContent = saved ? '✓ In Agenda' : '+ Agenda';
    btn.classList.toggle('btn-primary', saved);
    btn.classList.toggle('btn-ghost', !saved);
    btn.setAttribute('onclick', `toggleAgenda('${sessionId}', ${saved})`);
}

// Update a favorite button's icon and next toggle action.
function setFavoriteButtonUi(sessionId, saved) {
    const btn = document.getElementById(`fav-btn-${sessionId}`);
    if (!btn) return;
    btn.textContent = saved ? '❤️' : '🤍';
    btn.setAttribute('onclick', `toggleFavorite('${sessionId}', ${saved})`);
}

//Validate session form fields
// Validate required session fields and ensure the end time follows the start time.
function validateSessionForm(title, speakerId, capacity, startTime, endTime, room) {

    const missingFields = [];

    if (!title) {
        missingFields.push('title');
    }

    if (!speakerId) {
        missingFields.push('speakerId');
    }

    if (!capacity) {
        missingFields.push('capacity');
    }

    if (!startTime) {
        missingFields.push('startTime');
    }

    if (!endTime) {
        missingFields.push('endTime');
    }

    if (!room) {
        missingFields.push('room');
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

            case 'speakerId':
                showToast('Speaker is required', 'error');
                break;

            case 'capacity':
                showToast('Capacity is required', 'error');
                break;

            case 'startTime':
                showToast('Start time is required', 'error');
                break;

            case 'endTime':
                showToast('End time is required', 'error');
                break;

            case 'room':
                showToast('Room is required', 'error');
                break;
        }

        return false;
    }

    // All required fields are present
    if (startTime >= endTime) {
        showToast('Start time must be before end time', 'error');
        return false;
    }

    return true;
}

// Enforce status-dependent edit restrictions and validate editable session dates.
async function runSessionEditGuards({ status, title, room, speakerId, capacity, newStartUtc, newEndUtc, originalTitle, originalRoom, originalSpeakerId, originalCapacity, originalStartTime, originalEndTime, eventStartDate, eventEndDate }) {
    const isPast = status === 'Completed' || status === 'Cancelled';
    const isLive = status === 'Live';
    const isUpcoming = status === 'Upcoming';
    const locked = isLive || isPast;

    const datesChanged =
        new Date(newStartUtc).getTime() !== new Date(originalStartTime).getTime() ||
        new Date(newEndUtc).getTime() !== new Date(originalEndTime).getTime();

    if (locked && datesChanged) {
        showToast(`Cannot change session timing once it is ${status}.`, 'error');
        return false;
    }

    if (locked && room !== originalRoom) {
        showToast(`Cannot change the room once the session is ${status}.`, 'error');
        return false;
    }

    if (locked && (speakerId || '') !== (originalSpeakerId || '')) {
        showToast(`Cannot change the speaker once the session is ${status}.`, 'error');
        return false;
    }

    if (isPast && title.trim() !== originalTitle) {
        showToast('Cannot change the title after the session has ended.', 'error');
        return false;
    }

    if (isPast && capacity !== originalCapacity) {
        showToast('Cannot change capacity after the session has ended.', 'error');
        return false;
    }

    if (isLive && capacity < originalCapacity) {
        showToast(`Capacity can't be reduced below current (${originalCapacity}) capacity.`, 'error');
        return false;
    }

    // Timing checks only matter when timing is actually still editable
    if (!locked) {
        if (new Date(newStartUtc) < new Date(eventStartDate) || new Date(newEndUtc) > new Date(eventEndDate)) {
            showToast("Session must fall within the event's dates.", 'error');
            return false;
        }

        if (isUpcoming && new Date(newStartUtc) <= new Date()) {
            showToast('Start date cannot be in the past.', 'error');
            return false;
        }
    }

    return true;
}


// Clear the target status selection when the dates-only modal closes.
document.getElementById('edit-session-dates-modal')?.addEventListener('close', () => {
    // Clear the target status select value to prevent accidental reuse, take the eventId and sessionId from the hidden inputs
    const eventId = document.getElementById('dates-event-id').value;
    const sessionId = document.getElementById('dates-session-id').value;
    const optionreset = document.getElementById(`${eventId + sessionId}`);
    if (optionreset) {
        optionreset.value = '';
    }
});

// Load speaker choices on the event detail page when an admin opens it.
document.addEventListener('DOMContentLoaded', () => {
    const eventId = getCurrentEventId();
    if (eventId && document.getElementById('sessions-list')) {
        if (Auth.getRole().toLowerCase() === 'admin') {
            loadSpeakersDropdown();
        }
    }
});


