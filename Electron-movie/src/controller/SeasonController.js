/**
 * SeasonController - Manages TV show season tracking inside the TV Info modal:
 *   - Lazy TMDB backfill for pre-v2 shows & safe "Refresh Seasons" merge (never overwrites user data/posters)
 *   - 1-click 3-state season status pills (Not Watched / Watching / Watched) with smart Today auto-fill
 *   - Instant auto-save for rating, start/finish dates, and custom season posters
 *   - Composite status & rating rollup to the parent TV show
 */

import * as ApiService from '../model/ApiService.js';
import { isShowUnreleased, isSeasonUnreleased } from '../model/TmdbAdapter.js';
import { tvShowModel, VALID_SEASON_STATUSES } from '../model/TvShowModel.js';
import * as SeasonListView from '../view/SeasonListView.js';
import * as ModalManager from './ModalManager.js';
import { showMessage } from '../view/UIHelpers.js';

let tvSeasonsList = null;
let tvEpisodeGroupSelect = null;
let refreshSeasonsBtn = null;
let seasonDetailsForm = null;
let seasonDetailsCloseBtn = null;
let seasonDetailsCancelBtn = null;
let seasonFormatInput = null;
let seasonFormatChips = null;
let getModel = () => tvShowModel;
let onShowUpdatedCallback = null;

let activeShowEntryId = null;
let editingDetailsSeasonEntryId = null;
let isSyncing = false;
const seasonPosterCache = new Map();
const episodeGroupsCache = new Map();

/**
 * Initializes SeasonController with DOM references and coordinator hooks.
 * @param {Object} elements
 * @param {Object} [hooks={}]
 */
export const initSeasonController = (elements = {}, hooks = {}) => {
    tvSeasonsList = elements.tvSeasonsList || null;
    tvEpisodeGroupSelect = elements.tvEpisodeGroupSelect || null;
    refreshSeasonsBtn = elements.refreshSeasonsBtn || null;
    seasonDetailsForm = elements.seasonDetailsForm || null;
    seasonDetailsCloseBtn = elements.seasonDetailsCloseBtn || null;
    seasonDetailsCancelBtn = elements.seasonDetailsCancelBtn || null;
    seasonFormatInput = elements.seasonFormatInput || null;
    seasonFormatChips = elements.seasonFormatChips || null;
    getModel = hooks.getModel || (() => tvShowModel);
    onShowUpdatedCallback = hooks.onShowUpdated || null;
    activeShowEntryId = null;
    editingDetailsSeasonEntryId = null;
    isSyncing = false;
};

/**
 * Clears cached poster and episode group results (useful for tests).
 */
export const clearPosterCache = () => {
    seasonPosterCache.clear();
    episodeGroupsCache.clear();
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
 * Lazily fetches available TMDB Episode Groups for the active show, enriches each option
 * with exact filtered season/episode counts (excluding order-0 Specials & 0-episode TBAs),
 * and caches the adapted seasons so switching groupings is instant.
 * @param {Object} show
 */
const loadEpisodeGroupsForShow = async (show) => {
    if (!show || !show.id) {
        SeasonListView.renderEpisodeGroupSelector([], show ? show.episodeGroupId : null, show ? show.episodeGroupName : null);
        return;
    }

    if (episodeGroupsCache.has(show.id)) {
        const cached = episodeGroupsCache.get(show.id);
        SeasonListView.renderEpisodeGroupSelector(cached, show.episodeGroupId || null, show.episodeGroupName || null);
        return;
    }

    // Immediately show active grouping (or hide if none) while fetching available options
    SeasonListView.renderEpisodeGroupSelector([], show.episodeGroupId || null, show.episodeGroupName || null);

    if (typeof ApiService.getTvEpisodeGroups !== 'function') return;

    const rawGroups = await ApiService.getTvEpisodeGroups(show.id);
    if (!Array.isArray(rawGroups)) return;

    // Enrich up to 5 groups with exact filtered season & episode counts (max 2 concurrent
    // so tmdb-proxy sockets stay free for interactive actions like Fetch Poster)
    let enrichedGroups = rawGroups;
    if (rawGroups.length > 0 && typeof ApiService.getTvEpisodeGroupDetails === 'function') {
        const toInspect = rawGroups.slice(0, 5);
        const inspected = new Array(toInspect.length);
        let idx = 0;
        const worker = async () => {
            while (idx < toInspect.length) {
                const i = idx++;
                const group = toInspect[i];
                try {
                    const details = await ApiService.getTvEpisodeGroupDetails(group.id);
                    if (details && Array.isArray(details.seasons)) {
                        const filteredCount = details.seasons.length;
                        const filteredEpisodes = details.seasons.reduce((sum, s) => sum + (Number(s.episode_count) || 0), 0);
                        inspected[i] = {
                            ...group,
                            group_count: filteredCount,
                            episode_count: filteredEpisodes,
                            _seasons: details.seasons
                        };
                        continue;
                    }
                } catch (_) {
                    // Fall back to raw group metadata if detail fetch fails
                }
                inspected[i] = group;
            }
        };
        await Promise.all(Array.from({ length: Math.min(2, toInspect.length) }, worker));
        enrichedGroups = [...inspected, ...rawGroups.slice(5)].filter(g => Number(g.group_count) > 0);
    }

    episodeGroupsCache.set(show.id, enrichedGroups);

    if (activeShowEntryId === show.entryId) {
        const latestShow = getModel().findByEntryId(show.entryId) || show;
        SeasonListView.renderEpisodeGroupSelector(enrichedGroups, latestShow.episodeGroupId || null, latestShow.episodeGroupName || null);
    }
};

/**
 * Loads seasons when a TV show Info modal opens, lazily backfilling from TMDB if none exist yet.
 * @param {Object} show
 */
export const openForShow = async (show) => {
    if (!show || show.media_type !== 'tv') return;
    activeShowEntryId = show.entryId;
    SeasonListView.resetExpandedSeason();

    // Load available TMDB episode groups in the background (non-blocking)
    loadEpisodeGroupsForShow(show);

    const model = getModel();
    let seasons = model.getSeasonsForShow(show.entryId);
    if (seasons.length === 0) {
        seasons = await model.loadSeasonsFromDb(show.entryId);
    }

    if (seasons.length > 0) {
        renderActiveSeasons(false);
        return;
    }

    // Lazy backfill for released pre-v2 shows that have no rows in tv_seasons yet
    // (unreleased shows render their premiere message immediately without unnecessary TMDB calls)
    if (show.id && !isShowUnreleased(show)) {
        renderActiveSeasons(true);
        await syncSeasonsFromTmdb(show, { notify: false });
    } else {
        renderActiveSeasons(false);
    }
};

/**
 * Fetches latest seasons from TMDB (respecting any active episodeGroupId) and safely merges
 * them into SQLite without overwriting user watchStatus, ratings, dates, or custom posters.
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
    SeasonListView.setEpisodeGroupSelectDisabled(true);

    try {
        let fetchedSeasons = null;
        let fetchedFirstAirDate = null;
        let fetchedTmdbStatus = null;
        if (show.episodeGroupId && typeof ApiService.getTvEpisodeGroupDetails === 'function') {
            const groupDetails = await ApiService.getTvEpisodeGroupDetails(show.episodeGroupId, showMessage);
            fetchedSeasons = groupDetails && Array.isArray(groupDetails.seasons) ? groupDetails.seasons : null;
        } else {
            const details = await ApiService.getTvShowDetails(show.id, showMessage);
            fetchedSeasons = details && Array.isArray(details.seasons) ? details.seasons : null;
            fetchedFirstAirDate = details && details.first_air_date ? details.first_air_date : null;
            fetchedTmdbStatus = details && details.tmdbStatus ? details.tmdbStatus : null;
        }

        if (!Array.isArray(fetchedSeasons)) {
            renderActiveSeasons(false);
            return null;
        }

        const model = getModel();
        const synced = await model.persistSyncSeasons(show.entryId, fetchedSeasons, showMessage);
        if (!synced) {
            renderActiveSeasons(false);
            return null;
        }

        // Keep parent show's in-memory counts (released seasons only), tmdbStatus, and premiere date in sync
        // without altering the user's current watchStatus on refresh
        const releasedSynced = synced.filter(s => !isSeasonUnreleased(s));
        const totalEpisodes = releasedSynced.reduce((sum, s) => sum + (Number(s.episode_count) || 0), 0);
        const currentShow = model.findByEntryId(show.entryId) || show;
        const nextFirstAirDate = fetchedFirstAirDate || currentShow.first_air_date;
        const nextTmdbStatus = fetchedTmdbStatus || currentShow.tmdbStatus || '';
        const metaChanged = nextFirstAirDate !== currentShow.first_air_date ||
            nextTmdbStatus !== (currentShow.tmdbStatus || '') ||
            !currentShow.lastSyncedAt;
        const updatedShow = {
            ...currentShow,
            first_air_date: nextFirstAirDate,
            tmdbStatus: nextTmdbStatus,
            lastSyncedAt: new Date().toISOString(),
            number_of_seasons: releasedSynced.length > 0 ? releasedSynced.length : currentShow.number_of_seasons,
            number_of_episodes: releasedSynced.length > 0 ? totalEpisodes : currentShow.number_of_episodes
        };
        model.updateItem(show.entryId, updatedShow);

        if (metaChanged) {
            await model.persistUpdate(show.entryId, updatedShow, showMessage);
        }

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
        SeasonListView.setEpisodeGroupSelectDisabled(false);
    }
};

/**
 * Switches the active TV show between Default TMDB seasons and a TMDB Episode Group.
 * Preserves overlapping season tracking data and confirms before pruning tracked extra seasons.
 * @param {string} newGroupId - TMDB episode group ID, or empty string for Default TMDB seasons
 */
export const handleEpisodeGroupChange = async (newGroupId) => {
    const show = getActiveShow();
    if (!show || !show.id || isSyncing) return null;

    const targetGroupId = newGroupId ? String(newGroupId) : null;
    const prevGroupId = show.episodeGroupId || null;
    if (targetGroupId === prevGroupId) return null;

    const revertSelector = () => {
        const cachedGroups = episodeGroupsCache.get(show.id) || [];
        SeasonListView.renderEpisodeGroupSelector(cachedGroups, prevGroupId, show.episodeGroupName || null);
    };

    isSyncing = true;
    SeasonListView.setEpisodeGroupSelectDisabled(true);
    if (refreshSeasonsBtn) {
        refreshSeasonsBtn.disabled = true;
    }

    try {
        let nextSeasons = null;
        let targetGroupName = null;

        if (targetGroupId) {
            const cachedGroups = episodeGroupsCache.get(show.id) || [];
            const cachedEntry = cachedGroups.find(g => g.id === targetGroupId);
            if (cachedEntry && Array.isArray(cachedEntry._seasons) && cachedEntry._seasons.length > 0) {
                nextSeasons = cachedEntry._seasons;
                targetGroupName = cachedEntry.name || 'Alternate Grouping';
            } else {
                const groupDetails = await ApiService.getTvEpisodeGroupDetails(targetGroupId, showMessage);
                if (!groupDetails || !Array.isArray(groupDetails.seasons) || groupDetails.seasons.length === 0) {
                    revertSelector();
                    return null;
                }
                nextSeasons = groupDetails.seasons;
                targetGroupName = groupDetails.name || 'Alternate Grouping';
            }
        } else {
            const details = await ApiService.getTvShowDetails(show.id, showMessage);
            if (!details || !Array.isArray(details.seasons) || details.seasons.length === 0) {
                revertSelector();
                return null;
            }
            nextSeasons = details.seasons;
            targetGroupName = null;
        }

        const model = getModel();
        const existingSeasons = model.getSeasonsForShow(show.entryId);
        const incomingNums = new Set(nextSeasons.map(s => Number(s.season_number)));
        const trackedRemoved = existingSeasons.filter(s =>
            !incomingNums.has(Number(s.season_number)) && (
                (s.watchStatus && s.watchStatus !== 'not_watched') ||
                Number(s.userRating) > 0 ||
                Boolean(s.startDate) ||
                Boolean(s.finishDate) ||
                Boolean(s.customPoster)
            )
        );

        if (trackedRemoved.length > 0 && window.electronAPI && typeof window.electronAPI.invoke === 'function') {
            const confirmed = await window.electronAPI.invoke('show-confirm-dialog', {
                title: 'Switch Season Grouping',
                message: `Switching to ${targetGroupName || 'Default TMDB Seasons'} will remove ${trackedRemoved.length} tracked season${trackedRemoved.length === 1 ? '' : 's'}.`,
                detail: 'Seasons that exist in both groupings keep their ratings, dates, and custom posters. Removed seasons cannot be restored automatically.',
                confirmLabel: 'Switch Grouping',
                cancelLabel: 'Cancel'
            });
            if (!confirmed) {
                revertSelector();
                return null;
            }
        }

        const synced = await model.persistSyncSeasons(show.entryId, nextSeasons, showMessage, { pruneRemoved: true });
        if (!synced) {
            revertSelector();
            return null;
        }

        // Clear cached season posters for this show since season numbers may map differently now
        for (const key of Array.from(seasonPosterCache.keys())) {
            if (key.startsWith(`${show.id}:`)) {
                seasonPosterCache.delete(key);
            }
        }

        const releasedSynced = synced.filter(s => !isSeasonUnreleased(s));
        const totalEpisodes = releasedSynced.reduce((sum, s) => sum + (Number(s.episode_count) || 0), 0);
        const latestShow = model.findByEntryId(show.entryId) || show;
        // Never modify watchStatus when changing season grouping/order
        const updatedShow = {
            ...latestShow,
            episodeGroupId: targetGroupId,
            episodeGroupName: targetGroupName,
            number_of_seasons: releasedSynced.length,
            number_of_episodes: totalEpisodes
        };
        model.updateItem(show.entryId, updatedShow);
        await model.persistUpdate(show.entryId, updatedShow, showMessage);

        SeasonListView.resetExpandedSeason();
        if (activeShowEntryId === show.entryId) {
            renderActiveSeasons(false);
            const cachedGroups = episodeGroupsCache.get(show.id) || [];
            SeasonListView.renderEpisodeGroupSelector(cachedGroups, updatedShow.episodeGroupId, updatedShow.episodeGroupName);
        }
        if (onShowUpdatedCallback) {
            onShowUpdatedCallback(updatedShow);
        }

        const label = targetGroupName || 'Default TMDB Seasons';
        showMessage(`Switched ${updatedShow.title} to ${label} (${synced.length} ${synced.length === 1 ? 'season' : 'seasons'}).`, 'success');
        return synced;
    } finally {
        isSyncing = false;
        SeasonListView.setEpisodeGroupSelectDisabled(false);
        if (refreshSeasonsBtn) {
            refreshSeasonsBtn.disabled = false;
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

    // Smart auto-fill only when date is currently blank:
    // - Start Date auto-fills when switching to Watching
    // - Finish Date auto-fills ONLY when finishing a season (Watching -> Watched);
    //   clicking Not Watched -> Watched leaves Finish Date blank for backfilling old seasons
    if (newStatus === 'watching' && !season.startDate) {
        patch.startDate = today;
    }
    if (newStatus === 'watched' && season.watchStatus === 'watching' && !season.finishDate) {
        patch.finishDate = today;
    }

    const updatedSeason = await model.persistUpdateSeason(show.entryId, seasonEntryId, patch, showMessage);
    if (!updatedSeason) return null;

    // Composite status rollup to parent TV show (never overrides manual Paused/Dropped or demotes Watched)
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

    const cacheKey = show.episodeGroupId ? `${show.id}:group` : `${show.id}:s${season.season_number}`;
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
        // Episode group seasons don't map to TMDB /season/{n}/images, so jump straight to show posters
        const posters = show.episodeGroupId
            ? await ApiService.getAllPosters(show.id, showMessage, 'tv')
            : await ApiService.getSeasonPosters(show.id, season.season_number, showMessage);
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
 * Opens the Season Notes & Format sub-modal for a specific season, pre-populated
 * with dynamic format suggestions from previously entered seasons.
 * @param {string} seasonEntryId
 */
export const handleOpenSeasonDetails = (seasonEntryId) => {
    const show = getActiveShow();
    if (!show || !seasonEntryId) return;

    const model = getModel();
    const season = model.getSeasonsForShow(show.entryId).find(s => s.seasonEntryId === seasonEntryId);
    if (!season) return;

    const suggestions = typeof model.getFormatSuggestions === 'function'
        ? model.getFormatSuggestions(show.entryId)
        : { allSuggestions: [], userHistory: [], showDefaultFormat: '' };

    editingDetailsSeasonEntryId = seasonEntryId;
    ModalManager.push('seasonDetails', { show, season, suggestions });
};

/**
 * Persists format, rewatch flag, and comment from the Season Notes & Format modal.
 * @param {Event} event
 */
export const handleSeasonDetailsSubmit = async (event) => {
    if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
    }
    if (!editingDetailsSeasonEntryId) return null;

    const formData = SeasonListView.getSeasonDetailsFormData();
    const updated = await handleFieldChange(editingDetailsSeasonEntryId, {
        format: formData.format,
        isRewatch: formData.isRewatch,
        comment: formData.comment
    });
    if (updated) {
        editingDetailsSeasonEntryId = null;
        ModalManager.pop();
        showMessage(`${updated.name} details saved!`, 'success');
    }
    return updated;
};

/**
 * Wires delegated event listeners for Refresh Seasons and inline Season rows.
 */
export const setupEventListeners = () => {
    if (tvEpisodeGroupSelect) {
        tvEpisodeGroupSelect.addEventListener('change', (event) => {
            handleEpisodeGroupChange(event.target.value);
        });
    }

    if (refreshSeasonsBtn) {
        refreshSeasonsBtn.addEventListener('click', () => {
            const show = getActiveShow();
            if (show) {
                syncSeasonsFromTmdb(show, { notify: true });
            }
        });
    }

    if (seasonDetailsForm) {
        seasonDetailsForm.addEventListener('submit', (event) => {
            handleSeasonDetailsSubmit(event);
        });
    }
    if (seasonDetailsCloseBtn) {
        seasonDetailsCloseBtn.addEventListener('click', () => {
            editingDetailsSeasonEntryId = null;
            ModalManager.pop();
        });
    }
    if (seasonDetailsCancelBtn) {
        seasonDetailsCancelBtn.addEventListener('click', () => {
            editingDetailsSeasonEntryId = null;
            ModalManager.pop();
        });
    }
    if (seasonFormatChips) {
        seasonFormatChips.addEventListener('click', (event) => {
            const chip = event.target.closest('.season-format-chip-btn');
            if (!chip) return;
            SeasonListView.setSeasonFormatInputValue(chip.dataset.format || '');
        });
    }
    if (seasonFormatInput) {
        seasonFormatInput.addEventListener('input', (event) => {
            SeasonListView.syncFormatChipSelection(event.target.value);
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

        // Notes & Format details modal button
        const detailsBtn = event.target.closest('.season-details-btn');
        if (detailsBtn) {
            event.stopPropagation();
            handleOpenSeasonDetails(detailsBtn.dataset.seasonEntryId);
            return;
        }

        // Toggle inline expandable editor when clicking a released season's row header
        const rowHeader = event.target.closest('.season-row-header');
        if (rowHeader && !rowHeader.classList.contains('season-row-header--upcoming')) {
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
