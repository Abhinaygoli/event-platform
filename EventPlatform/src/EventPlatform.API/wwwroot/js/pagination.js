class PaginationManager {
    // Initialize pagination state and UI options for the target container.
    constructor(containerId, options = {}) {
        this.container = document.getElementById(containerId);
        if (!this.container) return;

        this.options = {
            showPageSizeSelector: options.showPageSizeSelector !== false,
            pageSizes: options.pageSizes || [5, 10, 15, 20],
            showItemCount: options.showItemCount !== false,
            ...options
        };

        this.currentPage = 1;
        this.pageSize = options.pageSize || 20;
        this.totalCount = 0;
        this.totalPages = 1;
        this.onPageChange = null;
        this.onPageSizeChange = null;
    }

    /**
     * Render pagination with full UI
     * @param {Object} data - Pagination data from API {page, pageSize, totalCount, totalPages, hasPrev, hasNext}
     * @param {Function} loadFn - Callback function when page changes
     * @param {Function} sizeChangeFn - Optional callback when the page size changes
     */
    render(data, loadFn, sizeChangeFn) {
        this.currentPage = data.page;
        this.pageSize = data.pageSize;
        this.totalCount = data.currentCount;
        this.totalPages = data.totalPages;
        this.onPageChange = loadFn;
        this.onPageSizeChange = sizeChangeFn;

        // Clear container if only 1 page
        if (this.totalPages <= 1) {
            this.container.innerHTML = '';
            return;
        }

        // Calculate item range
        const startItem = (data.page - 1) * data.pageSize + 1;
        const endItem = Math.min(data.page * data.pageSize, data.currentCount);

        // Build pagination HTML
        let html = '<div class="pagination-wrapper">';

        // Previous button
        html += `
            <button class="pagination-btn pagination-prev ${!data.hasPrev ? 'disabled' : ''}"
                    ${!data.hasPrev ? 'disabled' : 'onclick="window.__paginationManager && window.__paginationManager.goToPage(' + (data.page - 1) + ')"'}
                    aria-label="Previous page">
                <span class="pagination-icon">‹</span>
                <span class="pagination-text">Prev</span>
            </button>
        `;

        // Page info and controls
        html += `<div class="pagination-info">`;

        // Item count display
        if (this.options.showItemCount) {
            html += `
                <span class="pagination-count">
                    ${startItem}–${endItem} of ${data.currentCount}
                </span>
            `;
        }

        // Page number display
        html += `
            <span class="pagination-pages">
                Page <span class="current-page">${data.page}</span> of <span class="total-pages">${data.totalPages}</span>
            </span>
        `;

        // Page size selector
        //get the container id for the select element
        let containerId = this.container.id;
        if (this.options.showPageSizeSelector) {
            html += `
                <div class="page-size-selector">
                    <label for="page-size-select-${containerId}" class="page-size-label">Items per page:</label>
                    <select id="page-size-select-${containerId}" class="page-size-select" onchange="window.__paginationManager && window.__paginationManager.changePageSize(this.value)">
                        ${this.options.pageSizes.map(size => 
                            `<option value="${size}" ${size === data.pageSize ? 'selected' : ''} style="color:#fff;">${size}</option>`
                        ).join('')}
                    </select>
                </div>
            `;
        }

        html += `</div>`;

        // Next button
        html += `
            <button class="pagination-btn pagination-next ${!data.hasNext ? 'disabled' : ''}"
                    ${!data.hasNext ? 'disabled' : 'onclick="window.__paginationManager && window.__paginationManager.goToPage(' + (data.page + 1) + ')"'}
                    aria-label="Next page">
                <span class="pagination-text">Next</span>
                <span class="pagination-icon">›</span>
            </button>
        `;

        // Page number buttons (mini pagination)
        if (this.totalPages > 1 && this.totalPages <= 10) {
            html += `<div class="pagination-numbers">`;
            for (let i = 1; i <= this.totalPages; i++) {
                html += `
                    <button class="pagination-number ${i === data.page ? 'active' : ''}"
                            onclick="window.__paginationManager && window.__paginationManager.goToPage(${i})"
                            aria-label="Go to page ${i}"
                            aria-current="${i === data.page ? 'page' : 'false'}">
                        ${i}
                    </button>
                `;
            }
            html += `</div>`;
        }

        html += '</div>';

        this.container.innerHTML = html;

        // Store reference globally for onclick handlers
        window.__paginationManager = this;
    }

    /**
     * Go to specific page
     */
    // Validate and dispatch a request to load the selected page.
    goToPage(page) {
        if (page < 1 || page > this.totalPages || page === this.currentPage) return;

        if (this.onPageChange) {
            this.container.innerHTML = '';
            this.onPageChange(page);
            // this.container.scrollIntoView({ behavior: 'smooth' });
        }
    }

    /**
     * Change page size
     */
    // Update the page size and notify the loader, returning to page one if needed.
    changePageSize(newSize) {
        const size = parseInt(newSize);
        if (size === this.pageSize) return;

        this.pageSize = size;
        if (this.onPageSizeChange) {
            this.container.innerHTML = '';
            this.onPageSizeChange(size);
            // this.container.scrollIntoView({ behavior: 'smooth' });
        } else if (this.onPageChange) {
            this.container.innerHTML = '';
            // Go back to page 1 with new size
            this.onPageChange(1);
            // this.container.scrollIntoView({ behavior: 'smooth' });
        }
    }
}

/**
 * Global pagination renderer - maintains backward compatibility
 * Now with proper pagination support for paginated lists
 */
function renderPagination(data, containerId, loadFn, options = {}) {
    if (!data || !data.totalPages) return;

    const manager = new PaginationManager(containerId, {
        showPageSizeSelector: options.showPageSizeSelector !== false,
        pageSizes: options.pageSizes || [5, 10, 15, 20],
        showItemCount: options.showItemCount !== false,
        ...options
    });

    // Pass both page change and page size change callbacks to the manager
    manager.render(data, loadFn, options.onPageSizeChange);
}
