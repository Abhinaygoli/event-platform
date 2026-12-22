/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SMART REMOVAL UTILITY - Handles item removal with pagination awareness
 * ═══════════════════════════════════════════════════════════════════════════
 */

class SmartRemovalManager {
    /**
     * Initialize smart removal manager
     * @param {Object} config Configuration object
     * @param {string} config.containerId - ID of the container holding items
     * @param {string} config.itemSelector - CSS selector for individual items
     * @param {Function} config.loadFunction - Function to reload data (page) => { ... }
     * @param {Object} config.paginationState - Current pagination state
     */
    constructor(config) {
        this.containerId = config.containerId;
        this.itemSelector = config.itemSelector;
        this.loadFunction = config.loadFunction;
        this.paginationState = config.paginationState || {};
        this.container = document.getElementById(this.containerId);
    }

    /**
     * Remove an item from the DOM with smart pagination handling
     * @param {string} itemId - The ID of the item to remove
     * @param {Function} onRemove - Optional callback before checking if page is empty
     */
    async removeItem(itemId, onRemove = null) {
        const itemElement = document.getElementById(itemId);

        if (!itemElement) return;

        // Call optional callback (e.g., to perform API deletion)
        if (onRemove) {
            await onRemove();
        }

        // Remove from DOM
        itemElement.remove();

        // Check if we need to reload the page
        await this.checkAndReloadIfNeeded();
    }

    /**
     * Check if current page is empty and reload with pagination awareness
     */
    async checkAndReloadIfNeeded() {
        if (!this.container) return;

        // Get remaining items count
        const remainingItems = this.container.querySelectorAll(this.itemSelector).length;

        // If page is empty, reload with smart pagination logic
        if (remainingItems === 0) {
            const currentPage = this.paginationState.page || 1;
            const pageSize = this.paginationState.pageSize || 20;
            const totalCount = this.paginationState.totalCount || 0;

            // Calculate next page to show
            let nextPage = currentPage;

            if (currentPage > 1) {
                // If we're on page > 1, go to previous page
                nextPage = currentPage - 1;
            } else if (currentPage === 1 && totalCount <= pageSize) {
                // If on page 1 and total items <= page size, show empty state
                // The load function will handle this
                nextPage = 1;
            }

            // Reload with calculated page
            if (this.loadFunction) {
                await this.loadFunction(nextPage);
            }
        }
    }

    /**
     * Update pagination state
     */
    updatePaginationState(newState) {
        this.paginationState = { ...this.paginationState, ...newState };
    }
}

/**
 * Global helper for quick item removal with pagination
 * Usage: await smartRemoveItem('item-123', async () => { 
 *   await deleteAPI(); 
 * }, {
 *   containerId: 'events-grid',
 *   itemSelector: '.event-card',
 *   loadFunction: (page) => loadEvents(page, status, search),
 *   paginationState: { page: 1, pageSize: 9, totalCount: 45 }
 * });
 */
async function smartRemoveItem(itemId, onRemove, config) {
    const manager = new SmartRemovalManager(config);
    await manager.removeItem(itemId, onRemove);
}

/**
 * Remove parent container when empty
 * Useful for removing day containers in agenda when no items left
 */
function removeEmptyParentContainer(itemElement, parentSelector) {
    if (!itemElement) return;

    const parent = itemElement.closest(parentSelector);
    if (parent && !parent.querySelector('[data-item]')) {
        parent.remove();
    }
}

/**
 * Check if container is empty and show empty state
 */
function showEmptyStateIfNeeded(containerId, emptyStateHTML) {
    const container = document.getElementById(containerId);
    if (!container) return false;

    const hasItems = container.querySelector('[data-item]') || 
                     container.querySelector('.card') ||
                     container.querySelector('[class*="item"]');

    if (!hasItems) {
        container.innerHTML = emptyStateHTML;
        return true;
    }
    return false;
}
