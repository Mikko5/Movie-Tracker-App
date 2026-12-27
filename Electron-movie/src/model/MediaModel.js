/**
 * MediaModel - Base ES6 class for per-media-type state, CRUD, granular DB persistence,
 * and Template Method filter/sort pipelines.
 */

// Shared API & Image Constants
export const API_BASE_URL = 'https://tmdb-proxy.movie-feed.workers.dev/3';
export const APP_CLIENT_KEY = 'MovieTracker-Client-Secure-2026';
export const SEARCH_IMAGE_BASE_URL = 'https://image.tmdb.org/t/p/w92';
export const MOVIE_LIST_IMAGE_BASE_URL = 'https://image.tmdb.org/t/p/w342';
export const PLACEHOLDER_BASE_URL = 'https://placehold.co';

export class MediaModel {
    /**
     * @param {'movie'|'tv'} mediaType
     * @param {string} [defaultSort='added-desc']
     * @param {Object} [defaultFilters={}]
     */
    constructor(mediaType, defaultSort = 'added-desc', defaultFilters = {}) {
        this.mediaType = mediaType;
        this.defaultSort = defaultSort;
        this.defaultFilters = { ...defaultFilters };
        this.items = [];
        this.itemToAdd = {};
        this.currentEntryId = null;
        this.currentSort = defaultSort;
        this.filters = { ...defaultFilters };
    }

    // --- Accessors ---

    getMediaType() {
        return this.mediaType;
    }

    getItems() {
        return this.items;
    }

    setItems(items) {
        this.items = Array.isArray(items) ? items : [];
    }

    getItemToAdd() {
        return this.itemToAdd;
    }

    setItemToAdd(item) {
        this.itemToAdd = item;
    }

    getCurrentEntryId() {
        return this.currentEntryId;
    }

    setCurrentEntryId(id) {
        this.currentEntryId = id;
    }

    getCurrentSort() {
        return this.currentSort;
    }

    setCurrentSort(sort) {
        this.currentSort = sort;
    }

    getFilter(key) {
        return this.filters[key];
    }

    setFilter(key, value) {
        this.filters[key] = value;
    }

    getFilters() {
        return { ...this.filters };
    }

    resetFilters() {
        this.filters = { ...this.defaultFilters };
    }

    resetSortAndFilters() {
        this.currentSort = this.defaultSort;
        this.resetFilters();
    }

    // --- In-Memory CRUD ---

    addItem(item) {
        if (!item.media_type) {
            item.media_type = this.mediaType;
        }
        if (!item.createdAt) {
            item.createdAt = new Date().toISOString();
        }
        this.items.unshift(item);
    }

    updateItem(entryId, updatedItem) {
        const index = this.items.findIndex(item => item.entryId === entryId);
        if (index > -1) {
            this.items[index] = updatedItem;
            return true;
        }
        return false;
    }

    deleteItem(entryId) {
        const index = this.items.findIndex(item => item.entryId === entryId);
        if (index > -1) {
            this.items.splice(index, 1);
            return true;
        }
        return false;
    }

    findByEntryId(entryId) {
        return this.items.find(item => item.entryId === entryId);
    }

    findByTmdbId(tmdbId) {
        if (tmdbId === undefined || tmdbId === null) return undefined;
        const target = Number(tmdbId);
        return this.items.find(item => item.id !== undefined && item.id !== null && Number(item.id) === target);
    }

    // --- Granular SQLite IPC Persistence (Tab-Isolated) ---

    async persistAdd(item, showMessage) {
        try {
            const result = await window.electronAPI.invoke('db:add-media', item);
            if (result && result.error) {
                if (showMessage) showMessage(`Failed to save ${this.mediaType === 'tv' ? 'TV show' : 'movie'}.`, 'error');
                console.error('Error adding media:', result.error);
                return false;
            }
            return true;
        } catch (err) {
            if (showMessage) showMessage(`Failed to save ${this.mediaType === 'tv' ? 'TV show' : 'movie'}.`, 'error');
            console.error('Error adding media:', err);
            return false;
        }
    }

    async persistUpdate(entryId, item, showMessage) {
        try {
            const result = await window.electronAPI.invoke('db:update-media', entryId, item);
            if (result && result.error) {
                if (showMessage) showMessage(`Failed to update ${this.mediaType === 'tv' ? 'TV show' : 'movie'}.`, 'error');
                console.error('Error updating media:', result.error);
                return false;
            }
            return true;
        } catch (err) {
            if (showMessage) showMessage(`Failed to update ${this.mediaType === 'tv' ? 'TV show' : 'movie'}.`, 'error');
            console.error('Error updating media:', err);
            return false;
        }
    }

    async persistDelete(entryId, showMessage) {
        try {
            const result = await window.electronAPI.invoke('db:delete-media', entryId);
            if (result && result.error) {
                if (showMessage) showMessage(`Failed to delete ${this.mediaType === 'tv' ? 'TV show' : 'movie'}.`, 'error');
                console.error('Error deleting media:', result.error);
                return false;
            }
            return true;
        } catch (err) {
            if (showMessage) showMessage(`Failed to delete ${this.mediaType === 'tv' ? 'TV show' : 'movie'}.`, 'error');
            console.error('Error deleting media:', err);
            return false;
        }
    }

    // --- Template Method: Filter + Sort Pipeline ---

    /**
     * Filters and sorts items using subclass hooks `matchesFilters` and `compareItems`.
     * @returns {Array}
     */
    getFilteredAndSortedItems() {
        const filtered = this.items.filter(item => this.matchesFilters(item));
        filtered.sort((a, b) => this.compareItems(a, b, this.currentSort));
        return filtered;
    }

    /**
     * Hook overridden by subclasses to apply media-specific filters.
     * @param {Object} _item
     * @returns {boolean}
     */
    matchesFilters(_item) {
        return true;
    }

    /**
     * Shared comparator supporting added date, rating, and title sorts.
     * Subclasses override for media-specific sort keys (e.g. watchDate) and call `super.compareItems`.
     * @param {Object} a
     * @param {Object} b
     * @param {string} sortKey
     * @returns {number}
     */
    compareItems(a, b, sortKey) {
        switch (sortKey) {
            case 'added-desc': {
                const ca = a.createdAt || '';
                const cb = b.createdAt || '';
                return cb > ca ? 1 : cb < ca ? -1 : 0;
            }
            case 'added-asc': {
                const ca = a.createdAt || '';
                const cb = b.createdAt || '';
                return ca > cb ? 1 : ca < cb ? -1 : 0;
            }
            case 'rating-desc':
                return (b.userRating || 0) - (a.userRating || 0);
            case 'rating-asc':
                return (a.userRating || 0) - (b.userRating || 0);
            case 'title-asc':
                return (a.title || '').localeCompare(b.title || '');
            case 'title-desc':
                return (b.title || '').localeCompare(a.title || '');
            default:
                return 0;
        }
    }
}
