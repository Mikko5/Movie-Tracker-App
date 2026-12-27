/**
 * TvShowController - TV show-specific subclass of BaseMediaController.
 */

import { BaseMediaController } from './BaseMediaController.js';
import { tvShowModel, VALID_TV_STATUSES } from '../model/TvShowModel.js';
import * as ApiService from '../model/ApiService.js';
import { adaptTvSearchResult } from '../model/TmdbAdapter.js';
import { showMessage } from '../view/UIHelpers.js';

export class TvShowController extends BaseMediaController {
    createModel() {
        return tvShowModel;
    }

    async searchItems(query) {
        return ApiService.searchTvShowsByTitle(query, showMessage);
    }

    normalizeSearchResult(raw) {
        return adaptTvSearchResult(raw);
    }

    async fetchItemDetails(tmdbId) {
        return ApiService.getTvShowDetails(tmdbId, showMessage);
    }

    /**
     * Enforces 1 entry per TMDB series ID in the controller layer for v1:
     * existing shows appear as "Edit" in search results instead of adding duplicates.
     * Kept out of SQLite constraints so multiple TV entries can be enabled cleanly later.
     */
    findExistingEntryForSearch(tmdbId) {
        return this.model.findByTmdbId(tmdbId) || null;
    }

    validateFormData(formData) {
        if (!formData.watchStatus || !VALID_TV_STATUSES.has(formData.watchStatus)) {
            return 'Please select a watch status.';
        }
        return null;
    }

    buildItem(baseItem, formData) {
        const { _availablePosters, ...cleanBase } = baseItem || {};
        const parsedRating = Number(formData.userRating);
        return {
            ...cleanBase,
            media_type: 'tv',
            watchStatus: formData.watchStatus,
            userRating: Number.isFinite(parsedRating) && parsedRating >= 0 ? parsedRating : 0,
            customPoster: formData.customPoster || ''
        };
    }

    getSearchPlaceholder() {
        return 'Search for a TV show title...';
    }

    getSortOptions() {
        return [
            { value: 'added-desc', label: 'Date Added (Newest First)' },
            { value: 'added-asc', label: 'Date Added (Oldest First)' },
            { value: 'rating-desc', label: 'Rating (Highest First)' },
            { value: 'rating-asc', label: 'Rating (Lowest First)' },
            { value: 'title-asc', label: 'Title (A-Z)' },
            { value: 'title-desc', label: 'Title (Z-A)' }
        ];
    }

    getFilterConfig() {
        return {
            showDirector: false,
            showFormat: false,
            showStatusPills: true,
            yearLabel: 'First Air Year:'
        };
    }

    getEmptyStateMessage() {
        return 'No TV shows match the current filter/sort options.';
    }

    getDeleteConfirmCopy() {
        return 'This will permanently remove the TV show from your list.';
    }

    getItemLabel() {
        return 'TV show';
    }
}

export const tvShowController = new TvShowController();
