/**
 * MovieController - Movie-specific subclass of BaseMediaController.
 */

import { BaseMediaController } from './BaseMediaController.js';
import { movieModel } from '../model/MovieModel.js';
import * as ApiService from '../model/ApiService.js';
import { adaptMovieSearchResult } from '../model/TmdbAdapter.js';
import { showMessage } from '../view/UIHelpers.js';

export class MovieController extends BaseMediaController {
    createModel() {
        return movieModel;
    }

    async searchItems(query) {
        return ApiService.searchMoviesByTitle(query, showMessage);
    }

    normalizeSearchResult(raw) {
        return adaptMovieSearchResult(raw);
    }

    async fetchItemDetails(tmdbId) {
        return ApiService.getMovieDetails(tmdbId, showMessage);
    }

    findExistingEntryForSearch(_tmdbId) {
        // Movies support multiple diary entries / rewatches
        return null;
    }

    validateFormData(formData) {
        if (!formData.userRating || formData.userRating === 0) {
            return 'Please provide a rating.';
        }
        if (!formData.watchDate) {
            return 'Please provide a date watched.';
        }
        return null;
    }

    buildItem(baseItem, formData) {
        const { _availablePosters, ...cleanBase } = baseItem || {};
        return {
            ...cleanBase,
            media_type: 'movie',
            userRating: formData.userRating,
            watchDate: formData.watchDate,
            isRewatch: Boolean(formData.isRewatch),
            comment: formData.comment || '',
            format: formData.format || '',
            customPoster: formData.customPoster || ''
        };
    }

    getSearchPlaceholder() {
        return 'Search for a movie title...';
    }

    getSortOptions() {
        return [
            { value: 'date-desc', label: 'Watch Date (Newest First)' },
            { value: 'date-asc', label: 'Watch Date (Oldest First)' },
            { value: 'rating-desc', label: 'Rating (Highest First)' },
            { value: 'rating-asc', label: 'Rating (Lowest First)' },
            { value: 'title-asc', label: 'Title (A-Z)' },
            { value: 'title-desc', label: 'Title (Z-A)' }
        ];
    }

    getFilterConfig() {
        return {
            showDirector: true,
            showFormat: true,
            showStatusPills: false,
            yearLabel: 'Release Year:'
        };
    }

    getEmptyStateMessage() {
        return 'No movies match the current filter/sort options.';
    }

    getDeleteConfirmCopy() {
        return 'This will permanently remove the movie from your list.';
    }

    getItemLabel() {
        return 'Movie';
    }
}

export const movieController = new MovieController();

// Backward-compatible export used by LetterboxdController
export const refreshView = (options = {}) => movieController.refreshView(options);
export const refreshFiltersAndView = (options = {}) => movieController.refreshFiltersAndView(options);
