class CustomDropdown {
    // Bind this dropdown to a native select and apply its display options.
    constructor(selectElementId, options = {}) {
        this.selectElement = document.getElementById(selectElementId);
        if (!this.selectElement) return;

        this.options = {
            searchable: options.searchable !== false,
            placeholder: options.placeholder || 'Select an option...',
            clearable: options.clearable !== false,
            maxHeight: options.maxHeight || 300,
            ...options
        };

        this.isOpen = false;
        this.filteredOptions = [];
        this.init();
    }

    // Build the custom control and connect it to the native select element.
    init() {
        // Hide original select
        this.selectElement.style.display = 'none';

        // Create wrapper
        this.wrapper = document.createElement('div');
        this.wrapper.className = 'dropdown-wrapper';
        this.selectElement.parentNode.insertBefore(this.wrapper, this.selectElement);

        // Create custom dropdown container
        this.container = document.createElement('div');
        this.container.className = 'dropdown-container';
        this.wrapper.appendChild(this.container);

        // Create trigger button
        this.trigger = document.createElement('button');
        this.trigger.className = 'dropdown-trigger';
        this.trigger.type = 'button';
        this.trigger.setAttribute('aria-haspopup', 'listbox');
        this.trigger.setAttribute('aria-expanded', 'false');
        this.container.appendChild(this.trigger);

        // Create dropdown menu
        this.menu = document.createElement('div');
        this.menu.className = 'dropdown-menu';
        this.menu.setAttribute('role', 'listbox');
        this.menu.style.maxHeight = `${this.options.maxHeight}px`;
        this.container.appendChild(this.menu);

        // Add search if enabled
        if (this.options.searchable) {
            this.searchInput = document.createElement('input');
            this.searchInput.className = 'dropdown-search';
            this.searchInput.type = 'text';
            this.searchInput.placeholder = 'Search...';
            this.menu.appendChild(this.searchInput);
        }

        // Create options container
        this.optionsContainer = document.createElement('div');
        this.optionsContainer.className = 'dropdown-options';
        this.menu.appendChild(this.optionsContainer);

        // Event listeners
        this.trigger.addEventListener('click', () => this.toggle());
        document.addEventListener('click', (e) => {
            if (!this.container.contains(e.target) && this.isOpen) {
                this.close();
            }
        });

        if (this.searchInput) {
            this.searchInput.addEventListener('input', (e) => this.filter(e.target.value));
            this.searchInput.addEventListener('click', (e) => e.stopPropagation());
        }

        // Initial render
        this.render();
    }

    // Read the native options and refresh the custom dropdown display.
    render() {
        // Extract options from original select
        const options = Array.from(this.selectElement.options).map(opt => ({
            value: opt.value,
            label: opt.text,
            disabled: opt.disabled
        }));

        this.filteredOptions = options;
        this.updateTrigger();
        this.renderOptions(options);
    }

    // Render the visible option list and attach selection handlers.
    renderOptions(optionsToRender) {
        this.optionsContainer.innerHTML = optionsToRender.length
            ? optionsToRender.map(opt => `
                <div class="dropdown-option ${opt.disabled ? 'disabled' : ''} ${this.selectElement.value === opt.value ? 'selected' : ''}"
                     data-value="${opt.value}"
                     role="option"
                     aria-selected="${this.selectElement.value === opt.value}">
                    ${opt.value === '' ? '<span class="text-muted">— ' + opt.label + ' —</span>' : opt.label}
                </div>
            `).join('')
            : '<div class="dropdown-option disabled">No options available</div>';

        // Add click handlers
        this.optionsContainer.querySelectorAll('.dropdown-option:not(.disabled)').forEach(opt => {
            opt.addEventListener('click', () => this.select(opt.dataset.value, opt.textContent.trim()));
        });
    }

    // Filter native options by label and redraw the option list.
    filter(query) {
        const filtered = Array.from(this.selectElement.options)
            .map(opt => ({ value: opt.value, label: opt.text, disabled: opt.disabled }))
            .filter(opt => opt.label.toLowerCase().includes(query.toLowerCase()));

        this.filteredOptions = filtered;
        this.renderOptions(filtered);
    }

    // Apply a selected value to the native select and dispatch its change event.
    select(value, label) {
        this.selectElement.value = value;
        this.updateTrigger();
        this.close();

        // Trigger change event
        this.selectElement.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // Synchronize the trigger label and optional clear button with the selection.
    updateTrigger() {
        const selected = this.selectElement.selectedOptions[0];
        if (!selected || selected.value === '') {
            this.trigger.innerHTML = `<span class="dropdown-placeholder">${this.options.placeholder}</span>`;
        } else {
            this.trigger.innerHTML = `<span class="dropdown-value">${selected.text}</span>`;
        }

        if (this.options.clearable && this.selectElement.value) {
            this.trigger.innerHTML += `<button type="button" class="dropdown-clear" onclick="event.stopPropagation()" 
                aria-label="Clear selection">✕</button>`;
            this.trigger.querySelector('.dropdown-clear').addEventListener('click', () => {
                this.select('', this.options.placeholder);
            });
        }
    }

    // Toggle the dropdown menu between its open and closed states.
    toggle() {
        this.isOpen ? this.close() : this.open();
    }

    // Open the menu and focus/reset the optional search field.
    open() {
        this.isOpen = true;
        this.menu.classList.add('open');
        this.trigger.setAttribute('aria-expanded', 'true');
        if (this.searchInput) {
            this.searchInput.focus();
            this.searchInput.value = '';
            this.filter('');
        }
    }

    // Close the menu and update the trigger's accessibility state.
    close() {
        this.isOpen = false;
        this.menu.classList.remove('open');
        this.trigger.setAttribute('aria-expanded', 'false');
    }

    // Allow external callers to set a value that exists in the native select.
    setValue(value) {
        const option = this.selectElement.querySelector(`option[value="${value}"]`);
        if (option) {
            this.selectElement.value = value;
            this.updateTrigger();
            this.selectElement.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }
}

// Construct and initialize a custom dropdown for the given select element.
function initDropdown(selectId, options = {}) {
    return new CustomDropdown(selectId, options);
}
