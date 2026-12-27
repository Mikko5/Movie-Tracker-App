/**
 * SeasonController - Manages TV show season tracking inside the TV Info modal:
 *   - Lazy TMDB backfill for pre-v2 shows & safe "Refresh Seasons" merge (never overwrites user data/posters)
 *   - 1-click 3-state season status pills (Not Watched / Watching / Watched) with smart Today auto-fill
 *   - Instant auto-save for rating, start/finish dates, and custom season posters
 *   - Composite status & rating rollup to the parent TV show
 */

import * as ApiService from '../model/ApiService.js';
import { tvShowModel, VALID_SEASON_STATUSES } from '../model/TvShowModel.js';
import * as SeasonListView from '../view/SeasonListView.js';
import * as ModalManager from './ModalManager.js';
import { showMessage } from '../view/UIHelpers.js';

let tvSeasonsList = null;
let refreshSeasonsBtn = null;
let getModel = () => tvShowModel;
let onShowUpdatedCallback = null;

let activeShowEntryId = null;
let isSyncing = false;
const seasonPosterCache = new Map();

/**
 * Initializes SeasonController with DOM references and coordinator hooks.
 * @param {Object} elements
 * @param {Object} [hooks={}]
 */
export const initSeasonController = (elements = {}, hooks = {}) => {
    tvSeasonsList = elements.tvSeasonsList || null;
    refreshSeasonsBtn = elements.refreshSeasonsBtn || null;
    getModel = hooks.getModel || (() => tvShowModel);
    onShowUpdatedCallback = hooks.onShowUpdated || null;
    activeShowEntryId = null;
    isSyncing = false;
};

/**
 * Clears cached poster results (useful for tests).
 */
export const clearPosterCache = () => {
    seasonPosterCache.clear();
};

const getActiveShow = () => {
    if (!activeShowEntryId) return null;
    return getModel().findByEntryId(activeShowEntryId) || null;
};

const renderActiveSeasons = (loading = false) => {
    const show = getActiveShow();
    if (!show) return;
    const model = getModel();
    const seasons = model.getSeasonsForShow(show.entryId);
    const composite = model.getComposite(show);
    SeasonListView.renderSeasons(show, seasons, composite, { loading });
};

/**
 * Loads seasons when a TV show Info modal opens, lazily backfilling from TMDB if none exist yet.
 * @param {Object} show
 */
export const openForShow = async (show) => {
    if (!show || show.media_type !== 'tv') return;
    activeShowEntryId = show.entryId;
    SeasonListView.resetExpandedSeason();

    const model = getModel();
    let seasons = model.getSeasonsForShow(show.entryId);
    if (seasons.length === 0) {
        seasons = await model.loadSeasonsFromDb(show.entryId);
    }

    if (seasons.length > 0) {
        renderActiveSeasons(false);
        return;
    }

    // Lazy backfill for pre-v2 shows that have no rows in tv_seasons yet
    if (show.id) {
        renderActiveSeasons(true);
        await syncSeasonsFromTmdb(show, { notify: false });
    } else {
        renderActiveSeasons(false);
    }
};

/**
 * Fetches latest seasons from TMDB and safely merges them into SQLite without overwriting
 * user watchStatus, ratings, dates, or custom posters. Reusable hook for future auto-sync.
 * @param {Object} show
 * @param {Object} [options={}]
 */
export const syncSeasonsFromTmdb = async (show, options = {}) => {
    const { notify = false } = options;
    if (!show || !show.id || isSyncing) return null;

    isSyncing = true;
    if (refreshSeasonsBtn) {
        refreshSeasonsBtn.disabled = true;
        refreshSeasonsBtn.textContent = 'Refreshing...';
    }

    try {
        const details = await ApiService.getTvShowDetails(show.id, showMessage);
        if (!details || !Array.isArray(details.seasons)) {
            renderActiveSeasons(false);
            return null;
        }

        const model = getModel();
        const synced = await model.persistSyncSeasons(show.entryId, details.seasons, showMessage);
        if (!synced) {
            renderActiveSeasons(false);
            return null;
        }

        // Keep parent show's in-memory counts in sync without altering user-owned fields
        const totalEpisodes = synced.reduce((sum, s) => sum + (Number(s.episode_count) || 0), 0);
        const currentShow = model.findByEntryId(show.entryId) || show;
        const updatedShow = {
            ...currentShow,
            number_of_seasons: synced.length > 0 ? synced.length : currentShow.number_of_seasons,
            number_of_episodes: synced.length > 0 ? totalEpisodes : currentShow.number_of_episodes
        };
        model.updateItem(show.entryId, updatedShow);

        if (activeShowEntryId === show.entryId) {
            renderActiveSeasons(false);
        }
        if (onShowUpdatedCallback) {
            onShowUpdatedCallback(updatedShow);
        }
        if (notify) {
            showMessage(`Refreshed seasons for ${updatedShow.title}.`, 'success');
        }
        return synced;
    } finally {
        isSyncing = false;
        if (refreshSeasonsBtn) {
            refreshSeasonsBtn.disabled = false;
            refreshSeasonsBtn.textContent = 'Refresh Seasons';
        }
    }
};

/**
 * Updates a season's watch status with smart Today auto-fill, persists immediately,
 * and rolls up Composite status/progress to the parent TV show.
 * @param {string} seasonEntryId
 * @param {'not_watched'|'watching'|'watched'} newStatus
 */
export const handleStatusChange = async (seasonEntryId, newStatus) => {
    if (!VALID_SEASON_STATUSES.has(newStatus)) return null;
    const show = getActiveShow();
    if (!show) return null;

    const model = getModel();
    const seasons = model.getSeasonsForShow(show.entryId);
    const season = seasons.find(s => s.seasonEntryId === seasonEntryId);
    if (!season) return null;

    const today = new Date().toISOString().split('T')[0];
    const patch = { watchStatus: newStatus };

    // Smart auto-fill only when date is currently blank
    if (newStatus === 'watching' && !season.startDate) {
        patch.startDate = today;
    }
    if (newStatus === 'watched' && !season.finishDate) {
        patch.finishDate = today;
    }

    const updatedSeason = await model.persistUpdateSeason(show.entryId, seasonEntryId, patch, showMessage);
    if (!updatedSeason) return null;

    // Composite status rollup to parent TV show (preserves manual overrides when 0 seasons started)
    let latestShow = model.findByEntryId(show.entryId) || show;
    const composite = model.getComposite(latestShow);
    const derivedStatus = composite.deriveShowStatus(latestShow.watchStatus);

    if (derivedStatus !== latestShow.watchStatus) {
        latestShow = { ...latestShow, watchStatus: derivedStatus };
        model.updateItem(latestShow.entryId, latestShow);
        await model.persistUpdate(latestShow.entryId, latestShow, showMessage);
    }

    renderActiveSeasons(false);
    if (onShowUpdatedCallback) {
        onShowUpdatedCallback(latestShow);
    }
    return updatedSeason;
};

/**
 * Auto-saves any inline season field edit (userRating, startDate, finishDate, customPoster).
 * @param {string} seasonEntryId
 * @param {Object} patch
 */
export const handleFieldChange = async (seasonEntryId, patch) => {
    const show = getActiveShow();
    if (!show) return null;

    const model = getModel();
    const updatedSeason = await model.persistUpdateSeason(show.entryId, seasonEntryId, patch, showMessage);
    if (!updatedSeason) return null;

    renderActiveSeasons(false);
    if (onShowUpdatedCallback) {
        onShowUpdatedCallback(model.findByEntryId(show.entryId) || show);
    }
    return updatedSeason;
};

/**
 * Opens PosterGridView with TMDB season posters (auto-falling back to show posters if unavailable).
 * @param {string} seasonEntryId
 * @param {HTMLButtonElement|null} [triggerBtn=null]
 */
export const handleFetchSeasonPoster = async (seasonEntryId, triggerBtn = null) => {
    const show = getActiveShow();
    if (!show || !show.id) return;

    const model = getModel();
    const season = model.getSeasonsForShow(show.entryId).find(s => s.seasonEntryId === seasonEntryId);
    if (!season) return;

    const cacheKey = `${show.id}:s${season.season_number}`;
    const cached = seasonPosterCache.get(cacheKey);
    if (cached && cached.length > 0) {
        ModalManager.push('poster', {
            posters: cached,
            callback: async (selectedPath) => {
                await handleFieldChange(seasonEntryId, { customPoster: selectedPath });
                showMessage(`${season.name} poster updated!`, 'success');
            }
        });
        return;
    }

    if (triggerBtn) {
        triggerBtn.disabled = true;
        triggerBtn.textContent = 'Fetching...';
    }

    try {
        const posters = await ApiService.getSeasonPosters(show.id, season.season_number, showMessage);
        if (posters && posters.length > 0) {
            seasonPosterCache.set(cacheKey, posters);
            ModalManager.push('poster', {
                posters,
                callback: async (selectedPath) => {
                    await handleFieldChange(seasonEntryId, { customPoster: selectedPath });
                    showMessage(`${season.name} poster updated!`, 'success');
                }
            });
        }
    } finally {
        if (triggerBtn) {
            triggerBtn.disabled = false;
            triggerBtn.textContent = 'Fetch Poster';
        }
    }
};

/**
 * Resets a season's custom poster back to the default TMDB season poster.
 * @param {string} seasonEntryId
 */
export const handleResetSeasonPoster = async (seasonEntryId) => {
    const show = getActiveShow();
    if (!show) return;
    const season = getModel().getSeasonsForShow(show.entryId).find(s => s.seasonEntryId === seasonEntryId);
    await handleFieldChange(seasonEntryId, { customPoster: null });
    if (season) {
        showMessage(`${season.name} poster reset to default.`, 'info');
    }
};

/**
 * Wires delegated event listeners for Refresh Seasons and inline Season rows.
 */
export const setupEventListeners = () => {
    if (refreshSeasonsBtn) {
        refreshSeasonsBtn.addEventListener('click', () => {
            const show = getActiveShow();
            if (show) {
                syncSeasonsFromTmdb(show, { notify: true });
            }
        });
    }

    if (!tvSeasonsList) return;

    tvSeasonsList.addEventListener('click', async (event) => {
        // 1-click 3-state status pill
        const statusBtn = event.target.closest('.season-status-btn');
        if (statusBtn) {
            event.stopPropagation();
            const seasonEntryId = statusBtn.dataset.seasonEntryId;
            const newStatus = statusBtn.dataset.status;
            await handleStatusChange(seasonEntryId, newStatus);
            return;
        }

        // Quick Today button for Start Date / Finish Date
        const todayBtn = event.target.closest('.season-today-btn');
        if (todayBtn) {
            event.stopPropagation();
            const seasonEntryId = todayBtn.dataset.seasonEntryId;
            const field = todayBtn.dataset.field;
            if (field === 'startDate' || field === 'finishDate') {
                const today = new Date().toISOString().split('T')[0];
                await handleFieldChange(seasonEntryId, { [field]: today });
            }
            return;
        }

        // Fetch Poster button
        const fetchPosterBtn = event.target.closest('.season-fetch-poster-btn');
        if (fetchPosterBtn) {
            event.stopPropagation();
            await handleFetchSeasonPoster(fetchPosterBtn.dataset.seasonEntryId, fetchPosterBtn);
            return;
        }

        // Reset Poster button
        const resetPosterBtn = event.target.closest('.season-reset-poster-btn');
        if (resetPosterBtn) {
            event.stopPropagation();
            await handleResetSeasonPoster(resetPosterBtn.dataset.seasonEntryId);
            return;
        }

        // Toggle inline expandable editor when clicking row header
        const rowHeader = event.target.closest('.season-row-header');
        if (rowHeader) {
            SeasonListView.toggleExpandedSeason(rowHeader.dataset.seasonEntryId);
            renderActiveSeasons(false);
        }
    });

    // Instant auto-save on rating & date input changes
    tvSeasonsList.addEventListener('change', async (event) => {
        const target = event.target;
        const seasonEntryId = target.dataset && target.dataset.seasonEntryId;
        if (!seasonEntryId) return;

        if (target.classList.contains('season-rating-select')) {
            const rating = parseFloat(target.value) || 0;
            await handleFieldChange(seasonEntryId, { userRating: rating });
        } else if (target.classList.contains('season-start-date')) {
            await handleFieldChange(seasonEntryId, { startDate: target.value });
        } else if (target.classList.contains('season-finish-date')) {
            await handleFieldChange(seasonEntryId, { finishDate: target.value });
        }
    });
};
