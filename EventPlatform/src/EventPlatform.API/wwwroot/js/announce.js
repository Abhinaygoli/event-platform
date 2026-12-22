// Encapsulate the event-announcement dialog and its submission flow.
const Announce = (() => {
    let eventId = null, text, len, sendBtn, label;

    // Create the announcement dialog once and cache its controls.
    function build() {
        if (document.getElementById('announce-modal')) return;
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.id = 'announce-modal';
        modal.innerHTML = `
          <div class="modal">
            <div class="modal-header">
              <div class="modal-title">Send announcement</div>
              <button class="modal-close" type="button" aria-label="Close" onclick="closeModal('announce-modal')">×</button>
            </div>
            <form class="modal-form" id="announce-form">
              <div class="announce-target">To everyone registered for <strong id="announce-event"></strong></div>
              <div class="form-group">
                <label class="form-label" for="announce-text">Message *</label>
                <textarea id="announce-text" class="form-input" rows="4" maxlength="300"
                          placeholder="e.g. Lunch has moved to Hall B."></textarea>
                <div class="announce-count"><span id="announce-len">0</span>/300</div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-ghost" onclick="closeModal('announce-modal')">Cancel</button>
                <button type="submit" class="btn btn-primary" id="announce-send">Send announcement</button>
              </div>
            </form>
          </div>`;
        document.body.appendChild(modal);

        text = modal.querySelector('#announce-text');
        len = modal.querySelector('#announce-len');
        label = modal.querySelector('#announce-event');
        sendBtn = modal.querySelector('#announce-send');

        text.addEventListener('input', () => { len.textContent = text.value.length; });
        modal.querySelector('#announce-form').addEventListener('submit', submit);
    }

    // Validate and submit the announcement for the selected event.
    async function submit(e) {
        e.preventDefault();
        const message = text.value.trim();
        if (!message) { showToast('Please enter a message.', 'error'); return; }

        sendBtn.disabled = true; sendBtn.textContent = 'Sending…';
        try {
            const res = await apiFetch(`/api/events/${eventId}/announcements`, {
                method: 'POST', body: JSON.stringify({ message })
            });
            closeModal('announce-modal');
            showToast(res.message || 'Announcement sent.');
        } catch (err) {
            showToast(err.message || 'Could not send the announcement.', 'error');
        } finally {
            sendBtn.disabled = false; sendBtn.textContent = 'Send announcement';
        }
    }

    // Prepare and display the announcement form for an event.
    function open(id, title) {
        build();
        eventId = id;
        label.textContent = title || 'this event';   // textContent, so the title can't inject HTML
        text.value = ''; len.textContent = '0';
        openModal('announce-modal');
        setTimeout(() => text.focus(), 50);
    }

    return { open };
})();

// Expose the announcement dialog opener to event-card actions.
window.openAnnounceModal = (id, title) => Announce.open(id, title);
