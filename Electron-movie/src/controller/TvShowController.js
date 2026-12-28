/**
 * TvShowController - TV show-specific subclass of BaseMediaController.
 * Integrates Composite progress/rating rendering on cards and SeasonController on Show open.
 */

import { BaseMediaController } from './BaseMediaController.js';
import { tvShowModel, VALID_TV_STATUSES } from '../model/TvShowModel.js';
import * as ApiService from '../model/ApiService.js';
import { adaptTvSearchResult, isSeasonUnreleased } from '../model/TmdbAdapter.js';
import * as MovieListView from '../view/MovieListView.js';
import * as ModalView from '../view/ModalView.js';
import * as ModalManager from './ModalManager.js';
import * as SeasonController from './SeasonController.js';
import { showMessage } from '../view/UIHelpers.js';

const ADD_TV_STATUSES = new Set(['watching', 'watched', 'want_to_watch']);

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
     * Enforces 1 entry per TMDB series ID in the controller layer for v1/v2:
     * existing shows appear as "Edit" in search results instead of adding duplicates.
     */
    findExistingEntryForSearch(tmdbId) {
        return this.model.findByTmdbId(tmdbId) || null;
    }

    validateFormData(formData) {
        if (!formData.watchStatus || !ADD_TV_STATUSES.has(formData.watchStatus)) {
            return 'Please select a watch status.';
        }
        return null;
    }

    buildItem(baseItem, formData) {
        const { _availablePosters, seasons, ...cleanBase } = baseItem || {};
        const parsedRating = Number(formData.userRating);
        return {
            ...cleanBase,
            media_type: 'tv',
            watchStatus: formData.watchStatus,
            userRating: Number.isFinite(parsedRating) && parsedRating >= 0 ? parsedRating : 0,
            customPoster: formData.customPoster || '',
            tmdbStatus: cleanBase.tmdbStatus || '',
            lastSyncedAt: cleanBase.lastSyncedAt || new Date().toISOString()
        };
    }

    /**
     * Persists TMDB regular seasons into tv_seasons right after adding a new TV show
     * and keeps the in-memory season/episode counts aligned with released seasons.
     */
    async afterSave(savedItem, baseItem, isEditing) {
        if (!isEditing && baseItem && Array.isArray(baseItem.seasons) && baseItem.seasons.length > 0) {
            const synced = await this.model.persistSyncSeasons(savedItem.entryId, baseItem.seasons, showMessage);
            if (Array.isArray(synced) && synced.length > 0) {
                const released = synced.filter(s => !isSeasonUnreleased(s));
                if (released.length > 0) {
                    const totalEpisodes = released.reduce((sum, s) => sum + (Number(s.episode_count) || 0), 0);
                    const latest = this.model.findByEntryId(savedItem.entryId) || savedItem;
                    this.model.updateItem(savedItem.entryId, {
                        ...latest,
                        number_of_seasons: released.length,
                        number_of_episodes: totalEpisodes > 0 ? totalEpisodes : latest.number_of_episodes
                    });
                }
            }
        }
    }

    /**
     * Opens TV Show Info modal and loads/backfills its seasons via SeasonController.
     */
    onCardClick(entryId) {
        super.onCardClick(entryId);
        const show = this.model.findByEntryId(entryId);
        if (show) {
            SeasonController.openForShow(show);
        }
    }

    /**
     * Existing TV shows selected from Search open the Show Info modal directly
     * (all show updates happen inline inside Info modal — no separate Edit modal).
     */
    openEditByEntryId(entryId) {
        this.onCardClick(entryId);
    }

    /**
     * Inline update of the currently open TV show's watchStatus from the Info modal status menu.
     * @param {'watching'|'watched'|'want_to_watch'} newStatus
     */
    async updateCurrentShowStatus(newStatus) {
        if (!VALID_TV_STATUSES.has(newStatus)) return;
        const entryId = this.model.getCurrentEntryId();
        const show = this.model.findByEntryId(entryId);
        if (!show) return;

        const updatedShow = { ...show, watchStatus: newStatus };
        this.model.updateItem(entryId, updatedShow);
        await this.model.persistUpdate(entryId, updatedShow, showMessage);

        ModalView.closeInfoPopovers();
        ModalView.openInfoModal(updatedShow, this.model.getComposite(updatedShow));
        this.refreshFiltersAndView({ preserveScroll: true });
    }

    /**
     * Inline update of the currently open TV show's manual userRating (0 reverts to season average).
     * @param {number} newRating
     */
    async updateCurrentShowRating(newRating) {
        const entryId = this.model.getCurrentEntryId();
        const show = this.model.findByEntryId(entryId);
        if (!show) return;

        const parsed = Number(newRating);
        const safeRating = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
        const updatedShow = { ...show, userRating: safeRating };
        this.model.updateItem(entryId, updatedShow);
        await this.model.persistUpdate(entryId, updatedShow, showMessage);

        ModalView.closeInfoPopovers();
        ModalView.openInfoModal(updatedShow, this.model.getComposite(updatedShow));
        this.refreshFiltersAndView({ preserveScroll: true });
    }

    /**
     * Opens PosterGridView from the Show Info modal to change the TV show's poster directly (no URL input).
     * @param {HTMLButtonElement|null} [triggerBtn=null]
     */
    async fetchCurrentShowPoster(triggerBtn = null) {
        const entryId = this.model.getCurrentEntryId();
        const show = this.model.findByEntryId(entryId);
        if (!show || !show.id) {
            showMessage('No TV show selected or TMDB ID missing.', 'error');
            return;
        }

        const applySelectedPoster = async (selectedPath) => {
            const latest = this.model.findByEntryId(entryId) || show;
            const { _availablePosters, ...cleanShow } = latest;
            const updatedShow = { ...cleanShow, customPoster: selectedPath };
            this.model.updateItem(entryId, updatedShow);
            await this.model.persistUpdate(entryId, updatedShow, showMessage);
            ModalView.openInfoModal(updatedShow, this.model.getComposite(updatedShow));
            this.refreshView({ preserveScroll: true });
            showMessage(`${updatedShow.title} poster updated!`, 'success');
        };

        if (show._availablePosters && show._availablePosters.length > 0) {
            ModalManager.push('poster', {
                posters: show._availablePosters,
                callback: applySelectedPoster
            });
            return;
        }

        if (triggerBtn) {
            triggerBtn.disabled = true;
            triggerBtn.textContent = 'Fetching...';
        }

        try {
            const posters = await ApiService.getAllPosters(show.id, showMessage, 'tv');
            if (posters && posters.length > 0) {
                show._availablePosters = posters;
                ModalManager.push('poster', {
                    posters,
                    callback: applySelectedPoster
                });
            }
        } finally {
            if (triggerBtn) {
                triggerBtn.disabled = false;
                triggerBtn.textContent = 'Fetch Poster';
            }
        }
    }

    /**
     * Resets the TV show's custom poster back to the default TMDB show poster.
     */
    async resetCurrentShowPoster() {
        const entryId = this.model.getCurrentEntryId();
        const show = this.model.findByEntryId(entryId);
        if (!show) return;

        const { _availablePosters, ...cleanShow } = show;
        const updatedShow = { ...cleanShow, customPoster: '' };
        this.model.updateItem(entryId, updatedShow);
        await this.model.persistUpdate(entryId, updatedShow, showMessage);
        ModalView.openInfoModal(updatedShow, this.model.getComposite(updatedShow));
        this.refreshView({ preserveScroll: true });
        showMessage(`${updatedShow.title} poster reset to default.`, 'info');
    }

    /**
     * Renders TV cards enriched with Composite season progress & effective ratings.
     */
    refreshView(options = {}) {
        if (!this.isActive()) return;
        const items = this.model.getFilteredAndSortedItems();
        MovieListView.renderMovies(items, {
            ...options,
            emptyMessage: this.getEmptyStateMessage(),
            getComposite: (item) => this.model.getComposite(item)
        });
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
        const filters = this.model.getFilters();
        const counts = this.model.getStatusCounts();
        if (filters.status === 'watching' && counts.watching === 0) {
            return 'It is quite empty in here';
        }
        return 'No TV shows match the current filter/sort options.';
    }

    getDeleteConfirmCopy() {
        return 'This will permanently remove the TV show and its tracked seasons from your list.';
    }

    getItemLabel() {
        return 'TV show';
    }
}

export const tvShowController = new TvShowController();
