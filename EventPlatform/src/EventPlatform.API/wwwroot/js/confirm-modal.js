// =============================================================
// Professional confirmation dialog modal
// Replaces native JavaScript confirm() with styled modal
// =============================================================

// Display a configurable confirmation dialog and resolve to the user's choice.
function showConfirmModal(options = {}) {
    return new Promise((resolve) => {
        const {
            title = 'Confirm Action',
            message = 'Are you sure?',
            type = 'warning',
            confirmText = 'Confirm',
            cancelText = 'Cancel',
            onConfirm = null,
            onCancel = null
        } = options;

        // Create modal structure
        const modalOverlay = document.createElement('div');
        modalOverlay.className = 'modal-overlay open';
        modalOverlay.id = 'confirm-modal-overlay-temp';

        const iconMap = {
            warning: '⚠️',
            danger: '🗑️',
            info: 'ℹ️'
        };

        const modalHTML = `
            <div class="confirm-modal">
                <div class="confirm-modal-header ${type}">
                    <div class="confirm-modal-icon">${iconMap[type] || iconMap.warning}</div>
                    <div class="confirm-modal-title-section">
                        <h3 class="confirm-modal-title">${escapeHtml(title)}</h3>
                        <p class="confirm-modal-message">${escapeHtml(message)}</p>
                    </div>
                </div>
                <div class="confirm-modal-footer">
                    <button class="confirm-modal-btn confirm-modal-btn-cancel" id="confirm-cancel-btn">
                        ${escapeHtml(cancelText)}
                    </button>
                    <button class="confirm-modal-btn confirm-modal-btn-confirm ${type === 'danger' ? 'danger' : ''}" id="confirm-confirm-btn">
                        ${escapeHtml(confirmText)}
                    </button>
                </div>
            </div>
        `;

        modalOverlay.innerHTML = modalHTML;
        document.body.appendChild(modalOverlay);

        const confirmBtn = modalOverlay.querySelector('#confirm-confirm-btn');
        const cancelBtn = modalOverlay.querySelector('#confirm-cancel-btn');

        // Remove the dialog after either choice is handled.
        const cleanup = () => {
            modalOverlay.remove();
        };

        // Resolve the dialog as confirmed and invoke its optional callback.
        const handleConfirm = () => {
            cleanup();
            if (onConfirm) onConfirm();
            resolve(true);
        };

        // Resolve the dialog as cancelled and invoke its optional callback.
        const handleCancel = () => {
            cleanup();
            if (onCancel) onCancel();
            resolve(false);
        };

        // Keyboard support: Enter = confirm, Escape = cancel
        // Map Enter and Escape to the corresponding dialog actions.
        const handleKeydown = (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                handleConfirm();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                handleCancel();
            }
        };

        // Click outside modal to cancel
        // modalOverlay.addEventListener('click', (e) => {
        //     if (e.target === modalOverlay) {
        //         handleCancel();
        //     }
        // });

        confirmBtn.addEventListener('click', handleConfirm);
        cancelBtn.addEventListener('click', handleCancel);
        document.addEventListener('keydown', handleKeydown);

        // Focus on confirm button for accessibility
        setTimeout(() => confirmBtn.focus(), 100);
    });
}

/**
 * Simple wrapper for delete confirmation (common use case)
 */
async function showDeleteConfirm(itemName, onConfirm) {
    return showConfirmModal({
        title: 'Delete ' + itemName + '?',
        message: 'This action cannot be undone. All associated data will be permanently removed.',
        type: 'danger',
        confirmText: 'Delete',
        cancelText: 'Cancel',
        onConfirm: onConfirm
    });
}

/**
 * Utility to escape HTML in strings to prevent XSS
 */
function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, m => map[m]);
}
