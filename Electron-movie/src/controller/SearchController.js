/**
 * SearchController - Media-agnostic search overlay controller delegating
 * search, normalization, duplicate detection, and detail fetching to the active controller.
 */

import * as MovieListView from '../view/MovieListView.js';
import * as ModalManager from './ModalManager.js';
import { debounce } from '../view/UIHelpers.js';

// DOM element references
let searchInput = null;
let searchBtn = null;
let searchResultsContainer = null;
let searchOverlay = null;
let openSearchBtn = null;
let closeSearchBtn = null;
let activeControllerProvider = null;

/**
 * Initialize SearchController with DOM elements.
 * @param {Object} elements - Object containing DOM element references
 */
export const initSearchController = (elements) => {
    searchInput = elements.searchInput;
    searchBtn = elements.searchBtn;
    searchResultsContainer = elements.searchResultsContainer;
    searchOverlay = elements.searchOverlay;
    openSearchBtn = elements.openSearchBtn;
    closeSearchBtn = elements.closeSearchBtn;
};

/**
 * Updates the search input placeholder to match the active media tab.
 */
export const syncPlaceholder = () => {
    if (!searchInput || !activeControllerProvider) return;
    const controller = activeControllerProvider();
    if (controller && typeof controller.getSearchPlaceholder === 'function') {
        searchInput.placeholder = controller.getSearchPlaceholder();
    }
};

/**
 * Sets up all search event listeners.
 * @param {Function} getActiveController - Provider returning the currently active BaseMediaController
 */
export const setupSearchListeners = (getActiveController) => {
    activeControllerProvider = getActiveController;
    syncPlaceholder();

    // Debounced search handler
    const debouncedSearch = debounce(async (query) => {
        const controller = activeControllerProvider ? activeControllerProvider() : null;
        if (!controller) return;

        if (query.length > 2) {
            const rawResults = await controller.searchItems(query);
            if (rawResults) {
                const adaptedResults = rawResults
                    .map(raw => controller.normalizeSearchResult(raw))
                    .filter(Boolean)
                    .map(item => {
                        const existing = controller.findExistingEntryForSearch(item.id);
                        return {
                            ...item,
                            existingEntryId: existing ? existing.entryId : null
                        };
                    });
                MovieListView.renderSearchResults(adaptedResults, query);
            }
        } else {
            MovieListView.renderSearchResults([], '');
        }
    }, 500);

    // Search input
    if (searchInput) {
        searchInput.addEventListener('input', (event) => {
            debouncedSearch(event.target.value.trim());
        });
    }

    // Clear button
    if (searchBtn) {
        searchBtn.addEventListener('click', () => {
            searchInput.value = '';
            MovieListView.renderSearchResults([], '');
            searchInput.focus();
        });
    }

    // Open search overlay
    if (openSearchBtn) {
        openSearchBtn.addEventListener('click', () => {
            syncPlaceholder();
            ModalManager.push('search');
            if (searchInput) searchInput.focus();
        });
    }

    // Close search overlay
    if (closeSearchBtn) {
        closeSearchBtn.addEventListener('click', () => {
            ModalManager.pop();
            clearSearch();
        });
    }

    // Search results click (event delegation)
    if (searchResultsContainer) {
        searchResultsContainer.addEventListener('click', async (event) => {
            const clickedButton = event.target.closest('.add-btn, .edit-existing-btn');
            if (!clickedButton) return;

            const controller = activeControllerProvider ? activeControllerProvider() : null;
            if (!controller) return;

            // Existing TV show -> open existing entry in Edit mode instead of duplicating
            const existingEntryId = clickedButton.dataset.existingEntryId;
            if (existingEntryId) {
                ModalManager.pop();
                clearSearch();
                controller.openEditByEntryId(existingEntryId);
                return;
            }

            clickedButton.disabled = true;
            clickedButton.textContent = 'Adding...';

            const tmdbId = parseInt(clickedButton.dataset.tmdbId, 10);
            const itemData = await controller.fetchItemDetails(tmdbId);

            if (itemData) {
                ModalManager.pop();
                clearSearch();
                controller.onItemSelected(itemData);
            } else {
                clickedButton.disabled = false;
                clickedButton.textContent = 'Add';
            }
        });
    }
};

/**
 * Clears the search input and results list.
 */
export const clearSearch = () => {
    if (searchInput) {
        searchInput.value = '';
    }
    MovieListView.renderSearchResults([], '');
};
