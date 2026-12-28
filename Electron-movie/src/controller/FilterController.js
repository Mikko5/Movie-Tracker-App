/**
 * FilterController - Media-agnostic sorting, collapsible filter panel, and TV status pills.
 */

import * as MovieListView from '../view/MovieListView.js';

// DOM element references
let filterToggleBtn = null;
let filterPanel = null;
let sortSelect = null;
let filterGenreSelect = null;
let filterDirectorSelect = null;
let filterDirectorGroup = null;
let filterYearSelect = null;
let filterYearLabel = null;
let filterFormatSelect = null;
let filterFormatGroup = null;
let resetFiltersBtn = null;
let tvStatusPills = null;
let activeControllerProvider = null;

/**
 * Initialize FilterController with DOM elements.
 * @param {Object} elements - Object containing DOM element references
 */
export const initFilterController = (elements) => {
    filterToggleBtn = elements.filterToggleBtn;
    filterPanel = elements.filterPanel;
    sortSelect = elements.sortSelect;
    filterGenreSelect = elements.filterGenreSelect;
    filterDirectorSelect = elements.filterDirectorSelect;
    filterDirectorGroup = elements.filterDirectorGroup || (filterDirectorSelect ? filterDirectorSelect.closest('.filter-group') : null);
    filterYearSelect = elements.filterYearSelect;
    filterYearLabel = elements.filterYearLabel || null;
    filterFormatSelect = elements.filterFormatSelect;
    filterFormatGroup = elements.filterFormatGroup || (filterFormatSelect ? filterFormatSelect.closest('.filter-group') : null);
    resetFiltersBtn = elements.resetFiltersBtn;
    tvStatusPills = elements.tvStatusPills || null;
};

/**
 * Syncs sort dropdown options and visible filter controls to match the active media tab.
 */
export const syncControlsForActiveTab = () => {
    if (!activeControllerProvider) return;
    const controller = activeControllerProvider();
    if (!controller) return;

    const sortOptions = controller.getSortOptions();
    if (sortSelect && Array.isArray(sortOptions) && sortOptions.length > 0) {
        sortSelect.innerHTML = '';
        sortOptions.forEach(opt => {
            const optionEl = document.createElement('option');
            optionEl.value = opt.value;
            optionEl.textContent = opt.label;
            sortSelect.appendChild(optionEl);
        });
        sortSelect.value = controller.model.getCurrentSort();
    }

    const filterConfig = controller.getFilterConfig();
    if (filterDirectorGroup) {
        filterDirectorGroup.style.display = filterConfig.showDirector ? '' : 'none';
    }
    if (filterFormatGroup) {
        filterFormatGroup.style.display = filterConfig.showFormat ? '' : 'none';
    }
    if (filterYearLabel && filterConfig.yearLabel) {
        filterYearLabel.textContent = filterConfig.yearLabel;
    }
    if (tvStatusPills) {
        tvStatusPills.style.display = filterConfig.showStatusPills ? 'flex' : 'none';
    }
};

/**
 * Sets up all sort, filter dropdown, status pill, and reset listeners.
 * @param {Function} getActiveController - Provider returning the currently active BaseMediaController
 * @param {Function} refreshView - Callback to refresh the active view
 */
export const setupFilterListeners = (getActiveController, refreshView) => {
    activeControllerProvider = getActiveController;
    syncControlsForActiveTab();

    // Filter panel toggle
    if (filterPanel) {
        filterPanel.style.display = 'none';
    }
    if (filterToggleBtn) {
        filterToggleBtn.textContent = 'Filter';
        filterToggleBtn.addEventListener('click', () => {
            if (filterPanel.style.display === 'none') {
                filterPanel.style.display = 'block';
                filterToggleBtn.textContent = 'Hide Filters';
            } else {
                filterPanel.style.display = 'none';
                filterToggleBtn.textContent = 'Filter';
            }
        });
    }

    // Sort change
    if (sortSelect) {
        sortSelect.addEventListener('change', (event) => {
            const controller = activeControllerProvider ? activeControllerProvider() : null;
            if (!controller) return;
            controller.model.setCurrentSort(event.target.value);
            refreshView();
        });
    }

    // Dropdown filter changes
    if (filterGenreSelect) {
        filterGenreSelect.addEventListener('change', (event) => {
            const controller = activeControllerProvider ? activeControllerProvider() : null;
            if (!controller) return;
            controller.model.setFilter('genre', event.target.value);
            refreshView();
        });
    }

    if (filterDirectorSelect) {
        filterDirectorSelect.addEventListener('change', (event) => {
            const controller = activeControllerProvider ? activeControllerProvider() : null;
            if (!controller) return;
            controller.model.setFilter('director', event.target.value);
            refreshView();
        });
    }

    if (filterYearSelect) {
        filterYearSelect.addEventListener('change', (event) => {
            const controller = activeControllerProvider ? activeControllerProvider() : null;
            if (!controller) return;
            controller.model.setFilter('year', event.target.value);
            refreshView();
        });
    }

    if (filterFormatSelect) {
        filterFormatSelect.addEventListener('change', (event) => {
            const controller = activeControllerProvider ? activeControllerProvider() : null;
            if (!controller) return;
            controller.model.setFilter('format', event.target.value);
            refreshView();
        });
    }

    // 1-click TV status pills
    if (tvStatusPills) {
        tvStatusPills.addEventListener('click', (event) => {
            const pill = event.target.closest('.status-pill');
            if (!pill) return;
            const status = pill.dataset.status || 'all';
            const controller = activeControllerProvider ? activeControllerProvider() : null;
            if (!controller) return;

            controller.model.setFilter('status', status);
            refreshFilters();
            refreshView();
        });
    }

    // Reset filters
    if (resetFiltersBtn) {
        resetFiltersBtn.addEventListener('click', () => {
            const controller = activeControllerProvider ? activeControllerProvider() : null;
            if (!controller) return;

            controller.model.resetFilters();
            if (filterGenreSelect) filterGenreSelect.value = 'all';
            if (filterDirectorSelect) filterDirectorSelect.value = 'all';
            if (filterYearSelect) filterYearSelect.value = 'all';
            if (filterFormatSelect) filterFormatSelect.value = 'all';
            refreshFilters();
            refreshView();
        });
    }
};

/**
 * Refreshes the filter dropdowns (and TV status pills when active) for the current tab.
 */
export const refreshFilters = () => {
    if (!activeControllerProvider) return;
    const controller = activeControllerProvider();
    if (!controller) return;

    const items = controller.model.getItems();
    const currentFilters = controller.model.getFilters();
    const statusCounts = typeof controller.model.getStatusCounts === 'function'
        ? controller.model.getStatusCounts()
        : null;

    // If an active hidden-when-empty TV status filter now has 0 shows, fall back to 'all'
    // ('watching' is always kept visible with an empty-state message)
    if (
        statusCounts &&
        currentFilters.status &&
        currentFilters.status !== 'all' &&
        currentFilters.status !== 'watching' &&
        statusCounts[currentFilters.status] === 0
    ) {
        controller.model.setFilter('status', 'all');
        currentFilters.status = 'all';
    }

    MovieListView.renderFilters(items, currentFilters, {
        mediaType: controller.mediaType,
        statusCounts
    });
};
