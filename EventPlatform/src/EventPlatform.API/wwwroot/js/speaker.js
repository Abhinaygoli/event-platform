let speakerProfile = null;
let currentMySessionsPage = 1;
let currentMySessionsStatus = '';
let currentMySessionsPageSize = 10;
const display = document.getElementById('profile-display');
// Fetch the current speaker profile and show the profile-creation prompt if none exists.
async function loadSpeakerProfile() {
    try {
        speakerProfile = await apiFetch('/api/speakers/me');
        document.getElementById('profile-action-btn').textContent = 'Edit Profile';

        loadSpeakerData(display, speakerProfile)

    } catch {
        // No profile yet
        speakerProfile = null;
        updateSpeakerProfileSaveButton();
        display.innerHTML = `
            <div class="empty-state">
              <div class="empty-icon">👤</div>
              <h3>No profile yet</h3>
              <p>Create your speaker profile so attendees can discover you.</p>
              <button class="btn btn-primary" style="margin-top:16px" onclick="openModal('profile-modal')">Create Profile</button>
            </div>`;
    }
}


// Validate and save the profile form, then refresh the displayed speaker details.
async function handleSaveProfile(e) {
    e.preventDefault();
    const btn = document.getElementById('save-profile-btn');
    if (speakerProfile && !hasSpeakerProfileChanges()) {
        showToast('No changes to save.', 'info');
        return;
    }
    btn.classList.add('btn-loading'); btn.disabled = true;

    let bio = document.getElementById('sp-bio').value.trim();
    let company = document.getElementById('sp-company').value.trim();
    let designation = document.getElementById('sp-designation').value.trim();

    if (!bio) {
        showToast('Bio is required', 'error');
        btn.classList.remove('btn-loading'); btn.disabled = false;
        return;
    }
    else if (!company) {
        showToast('Company is required', 'error');
        btn.classList.remove('btn-loading'); btn.disabled = false;
        return;
    }
    else if (!designation) {
        showToast('Designation is required', 'error');
        btn.classList.remove('btn-loading'); btn.disabled = false;
        return;
    }
    else if (!bio || !company || !designation) {
        showToast('Please fill in all required fields', 'error');
        btn.classList.remove('btn-loading'); btn.disabled = false;
        return;
    }

    const dto = {
        bio: document.getElementById('sp-bio').value.trim(),
        company: document.getElementById('sp-company').value.trim(),
        designation: document.getElementById('sp-designation').value.trim(),
        photoUrl: document.getElementById('sp-photo').value.trim() || null,
        linkedInUrl: document.getElementById('sp-linkedin').value.trim() || null
    };

    try {
        if (speakerProfile) {
            speakerProfile = await apiFetch('/api/speakers/me', { method: 'PUT', body: JSON.stringify(dto) });
            showToast('Profile updated!');
        } else {
            speakerProfile = await apiFetch('/api/speakers', { method: 'POST', body: JSON.stringify(dto) });
            showToast('Profile created!');
        }
        closeModal('profile-modal');
        // await loadSpeakerProfile();
        loadSpeakerData(display, speakerProfile)
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        btn.classList.remove('btn-loading');
        updateSpeakerProfileSaveButton();
    }
}

function hasSpeakerProfileChanges() {
    if (!speakerProfile) return true;
    return document.getElementById('sp-bio').value.trim() !== (speakerProfile.bio || '').trim() ||
        document.getElementById('sp-company').value.trim() !== (speakerProfile.company || '').trim() ||
        document.getElementById('sp-designation').value.trim() !== (speakerProfile.designation || '').trim() ||
        document.getElementById('sp-photo').value.trim() !== (speakerProfile.photoUrl || '').trim() ||
        document.getElementById('sp-linkedin').value.trim() !== (speakerProfile.linkedInUrl || '').trim();
}

function updateSpeakerProfileSaveButton() {
    const button = document.getElementById('save-profile-btn');
    if (button) {
        button.disabled = button.classList.contains('btn-loading') ||
            (speakerProfile !== null && !hasSpeakerProfileChanges());
    }
}


// Load the speaker's sessions for the requested status and page, including pagination.
async function loadMySessions(status, page, pageSize) {
    // if (!speakerProfile) { await loadSpeakerProfile(); }
    const container = document.getElementById('speaker-sessions-list');
    container.innerHTML = `<div class="loading-spinner"></div>`;
    try {
        currentMySessionsPage = page;
        currentMySessionsStatus = status;
        currentMySessionsPageSize = pageSize;
        if (typeof syncSpeakerSessionsUrl === 'function') syncSpeakerSessionsUrl(status, page, pageSize);
        const data = await apiFetch(`/api/sessions/my-sessions?page=${currentMySessionsPage}&pageSize=${currentMySessionsPageSize}&status=${currentMySessionsStatus}`);
        if (!data.items.length && page > 1) {          // e.g. ?page=99 in the URL
            return loadMySessions(status, page - 1, pageSize);
        }
        if (!data.items.length) {
            container.innerHTML = `<div class="empty-state"><div class="empty-icon">🎙</div><h3>No sessions assigned yet</h3></div>`;
            return;
        }
        renderSessions(data.items, data.totalCount, data.attendeeCount, container, data.isRegistered);
        const urlDriven = typeof goToSessionsPage === 'function';
        renderPagination(data, 'speaker-sessions-pagination',
            // Use dashboard URL state when available; otherwise load this list directly.
            (p) => urlDriven ? goToSessionsPage(p) : loadMySessions(status, p, pageSize), {
            showPageSizeSelector: true,
            showItemCount: true,
            pageSizes: [5, 10, 15, 20],
            // Apply the new page size through URL state or the direct loader.
            onPageSizeChange: (newSize) => urlDriven ? setSessionsPageSize(newSize) : loadMySessions(status, 1, newSize)
        });
    } catch (err) {
        container.innerHTML = `<div class="error-state">${err.message}</div>`;
    }
}

// Render profile details and populate the edit form with the saved values.
function loadSpeakerData(display, speakerProfile) {
    display.innerHTML = `
            <div style="display:flex;gap:24px;align-items:flex-start;flex-wrap:wrap">
              ${speakerProfile.photoUrl
            ? `<img src="${speakerProfile.photoUrl}" style="width:80px;height:80px;border-radius:50%;object-fit:cover;border:2px solid var(--border)"/>`
            : `<div class="avatar" style="width:80px;height:80px;font-size:28px">${speakerProfile.name.charAt(0)}</div>`}
              <div style="flex:1">
                <div style="font-family:var(--font-display);font-size:22px;font-weight:700">${speakerProfile.name}</div>
                ${speakerProfile.designation ? `<div style="color:var(--accent);font-size:14px">${speakerProfile.designation}</div>` : ''}
                ${speakerProfile.company ? `<div style="color:var(--text-secondary);font-size:13px">${speakerProfile.company}</div>` : ''}
                ${speakerProfile.bio ? `<p style="margin-top:12px;font-size:14px;color:var(--text-secondary);line-height:1.6">${speakerProfile.bio}</p>` : ''}
                ${speakerProfile.linkedInUrl ? `<a href="${speakerProfile.linkedInUrl}" target="_blank" class="btn btn-ghost btn-sm" style="margin-top:12px">LinkedIn →</a>` : ''}
                <div style="margin-top:16px">
                  <span class="badge badge-accent">🎙 ${speakerProfile.sessionCount} sessions</span>
                </div>
              </div>
            </div>`;

    // Pre-fill modal for editing
    document.getElementById('sp-bio').value = speakerProfile.bio || '';
    document.getElementById('sp-company').value = speakerProfile.company || '';
    document.getElementById('sp-designation').value = speakerProfile.designation || '';
    document.getElementById('sp-photo').value = speakerProfile.photoUrl || '';
    document.getElementById('sp-linkedin').value = speakerProfile.linkedInUrl || '';
    document.getElementById('profile-modal-title').textContent = 'Edit Profile';

    const form = document.getElementById('save-profile-btn').form;
    if (!form.dataset.changeTracking) {
        form.addEventListener('input', updateSpeakerProfileSaveButton);
        form.addEventListener('change', updateSpeakerProfileSaveButton);
        form.dataset.changeTracking = 'true';
    }
    updateSpeakerProfileSaveButton();
}