/**
 * BaseMediaController - ES6 abstract base class implementing the shared media workflow
 * using Template Method (shared CRUD/modal/poster lifecycle) and Factory Method (`createModel()`).
 */

import * as ApiService from '../model/ApiService.js';
import * as MovieListView from '../view/MovieListView.js';
import * as ModalView from '../view/ModalView.js';
import { showMessage, showDetailsModalMessage } from '../view/UIHelpers.js';
import * as ModalManager from './ModalManager.js';

export class BaseMediaController {
    /**
     * @param {import('../model/MediaModel.js').MediaModel|null} [model=null]
     * Optional model injection for unit tests; falls back to the `createModel()` Factory Method.
     */
    constructor(model = null) {
        this.model = model || this.createModel();
        this.mediaType = this.model.getMediaType();
        this.showPostersBtn = null;
        this.onRefreshFilters = null;
        this.onClearSearch = null;
        this.isActive = () => true;
    }

    /**
     * Factory Method - Subclasses must return their matching MediaModel instance.
     * @returns {import('../model/MediaModel.js').MediaModel}
     */
    createModel() {
        throw new Error(`${this.constructor.name} must implement createModel()`);
    }

    /**
     * Binds shared DOM element references and coordinator hooks.
     * @param {Object} elements
     * @param {Object} [hooks={}]
     */
    init(elements = {}, hooks = {}) {
        this.showPostersBtn = elements.showPostersBtn || null;
        this.onRefreshFilters = hooks.onRefreshFilters || null;
        this.onClearSearch = hooks.onClearSearch || null;
        this.isActive = hooks.isActive || (() => true);
    }

    // --- Overridable Subclass Hooks ---

    async searchItems(_query) {
        throw new Error(`${this.constructor.name} must implement searchItems(query)`);
    }

    normalizeSearchResult(_raw) {
        throw new Error(`${this.constructor.name} must implement normalizeSearchResult(raw)`);
    }

    async fetchItemDetails(_tmdbId) {
        throw new Error(`${this.constructor.name} must implement fetchItemDetails(tmdbId)`);
    }

    /**
     * Returns an existing entry if duplicates should open Edit mode from search results, or null.
     * @param {number} _tmdbId
     * @returns {Object|null}
     */
    findExistingEntryForSearch(_tmdbId) {
        return null;
    }

    /**
     * Validates form data before saving. Returns an error message string, or null if valid.
     * @param {Object} _formData
     * @returns {string|null}
     */
    validateFormData(_formData) {
        return null;
    }

    /**
     * Builds a clean, immutable record from base API/existing data and form inputs.
     * @param {Object} baseItem
     * @param {Object} _formData
     * @returns {Object}
     */
    buildItem(baseItem, _formData) {
        const { _availablePosters, ...cleanBase } = baseItem || {};
        return {
            ...cleanBase,
            media_type: this.mediaType
        };
    }

    getSearchPlaceholder() {
        return 'Search...';
    }

    getSortOptions() {
        return [];
    }

    getFilterConfig() {
        return {
            showDirector: false,
            showFormat: false,
            showStatusPills: false,
            yearLabel: 'Year:'
        };
    }

    getEmptyStateMessage() {
        return 'No items match the current filter/sort options.';
    }

    getDeleteConfirmCopy() {
        return 'This will permanently remove this item from your list.';
    }

    getItemLabel() {
        return 'Item';
    }

    // --- Shared Template Method Workflows ---

    /**
     * Refreshes the grid view for this media type (no-op if tab is inactive).
     * @param {Object} [options={}]
     */
    refreshView(options = {}) {
        if (!this.isActive()) return;
        const items = this.model.getFilteredAndSortedItems();
        MovieListView.renderMovies(items, {
            ...options,
            emptyMessage: this.getEmptyStateMessage()
        });
    }

    /**
     * Refreshes filter controls and grid view (no-op if tab is inactive).
     * @param {Object} [options={}]
     */
    refreshFiltersAndView(options = {}) {
        if (!this.isActive()) return;
        if (this.onRefreshFilters) {
            this.onRefreshFilters();
        }
        this.refreshView(options);
    }

    /**
     * Opens the Info modal for the clicked card.
     * @param {string} entryId
     */
    onCardClick(entryId) {
        const item = this.model.findByEntryId(entryId);
        if (item) {
            this.model.setCurrentEntryId(entryId);
            ModalManager.push('info', item);
        }
    }

    /**
     * Transitions from Info modal to Details modal in Edit mode.
     */
    onEditClick() {
        const currentEntryId = this.model.getCurrentEntryId();
        const item = this.model.findByEntryId(currentEntryId);
        if (item) {
            ModalManager.pop(); // Close info modal
            this.model.setItemToAdd(item);
            ModalManager.push('details', {
                movie: item,
                entryId: currentEntryId,
                watchedMovies: this.model.getItems()
            });
        }
    }

    /**
     * Opens Details modal directly in Edit mode for an existing entry (e.g., from TV search results).
     * @param {string} entryId
     */
    openEditByEntryId(entryId) {
        const item = this.model.findByEntryId(entryId);
        if (item) {
            this.model.setCurrentEntryId(entryId);
            this.model.setItemToAdd(item);
            ModalManager.push('details', {
                movie: item,
                entryId,
                watchedMovies: this.model.getItems()
            });
        }
    }

    /**
     * Opens Delete confirmation modal with media-specific message.
     */
    onDeleteClick() {
        ModalManager.pop(); // Close info modal
        ModalManager.push('deleteConfirm', { message: this.getDeleteConfirmCopy() });
    }

    /**
     * Deletes the currently selected entry from model and SQLite via granular IPC.
     */
    async onDeleteConfirm() {
        const currentEntryId = this.model.getCurrentEntryId();
        if (this.model.deleteItem(currentEntryId)) {
            await this.model.persistDelete(currentEntryId, showMessage);
            this.refreshFiltersAndView({ preserveScroll: true });
            showMessage(`${this.getItemLabel()} removed successfully!`, 'success');
        }
    }

    /**
     * Opens Details modal in Add mode after selecting an item from search.
     * @param {Object} itemData
     */
    onItemSelected(itemData) {
        this.model.setItemToAdd(itemData);
        this.model.setCurrentEntryId(null);
        ModalManager.push('details', {
            movie: itemData,
            entryId: null,
            watchedMovies: this.model.getItems()
        });
    }

    /**
     * Optional post-save hook overridden by subclasses (e.g. persisting TMDB seasons on new TV show add).
     * @param {Object} _savedItem
     * @param {Object} _baseItem
     * @param {boolean} _isEditing
     */
    async afterSave(_savedItem, _baseItem, _isEditing) {}

    /**
     * Template Method: Validates, builds an immutable item, persists granularly, and updates UI.
     * @param {Event} event
     */
    async onFormSubmit(event) {
        event.preventDefault();

        const formData = ModalView.getDetailsFormData();
        const validationError = this.validateFormData(formData);
        if (validationError) {
            showDetailsModalMessage(validationError);
            return;
        }

        const baseItem = this.model.getItemToAdd();
        const currentEntryId = this.model.getCurrentEntryId();
        const itemToSave = this.buildItem(baseItem, formData);

        const isEditing = currentEntryId !== null;
        if (isEditing) {
            if (this.model.updateItem(currentEntryId, itemToSave)) {
                await this.model.persistUpdate(currentEntryId, itemToSave, showMessage);
                showMessage(`${itemToSave.title} updated successfully!`, 'success');
            }
        } else {
            this.model.addItem(itemToSave);
            await this.model.persistAdd(itemToSave, showMessage);
            showMessage(`${itemToSave.title} added successfully!`, 'success');
        }

        await this.afterSave(itemToSave, baseItem, isEditing);

        this.refreshFiltersAndView({ preserveScroll: isEditing });
        ModalManager.pop();

        if (this.onClearSearch) {
            this.onClearSearch();
        }
    }

    /**
     * Opens the poster picker modal for the item currently in the Add/Edit modal.
     */
    async onShowPosters() {
        const item = this.model.getItemToAdd();
        if (!item || !item.id) {
            showMessage(`No ${this.getItemLabel().toLowerCase()} selected or TMDB ID missing.`, 'error');
            return;
        }

        if (item._availablePosters && item._availablePosters.length > 0) {
            ModalManager.push('poster', {
                posters: item._availablePosters,
                callback: (selectedPath) => {
                    item.customPoster = selectedPath;
                    ModalView.setCustomPosterInput(selectedPath);
                }
            });
            return;
        }

        if (this.showPostersBtn) {
            this.showPostersBtn.disabled = true;
            this.showPostersBtn.textContent = 'Fetching...';
        }

        try {
            const posters = await ApiService.getAllPosters(item.id, showMessage, this.mediaType);
            if (posters && posters.length > 0) {
                item._availablePosters = posters;
                ModalManager.push('poster', {
                    posters,
                    callback: (selectedPath) => {
                        item.customPoster = selectedPath;
                        ModalView.setCustomPosterInput(selectedPath);
                    }
                });
            }
        } finally {
            if (this.showPostersBtn) {
                this.showPostersBtn.disabled = false;
                this.showPostersBtn.textContent = 'Fetch Poster';
            }
        }
    }
}
