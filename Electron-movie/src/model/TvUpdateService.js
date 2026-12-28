/**
 * TvUpdateService - Lightweight background TV season update checker & news generator.
 *
 * Phase 1 (Local, 0 API calls, every startup):
 *   Detects previously upcoming seasons (wasUpcoming === true) whose release date
 *   has now arrived (<= today) and emits 'season_released' news items.
 *
 * Phase 2 (TMDB network check, 12-hour cooldown, throttled):
 *   Refreshes eligible active/returning shows (skipping Paused, Dropped, custom shows,
 *   Ended/Canceled shows, and Want to Watch shows whose Season 1 is already out).
 *   - First run for pre-existing shows without `lastSyncedAt`: silent baseline
 *     (populates tmdbStatus, lastSyncedAt, and missing upcoming seasons without spam).
 *   - Subsequent runs: diffs incoming seasons to detect newly released seasons,
 *     newly announced upcoming seasons, and TBA seasons receiving official release dates.
 */

import * as ApiService from './ApiService.js';
import { isShowUnreleased, isSeasonUnreleased } from './TmdbAdapter.js';

export const TV_UPDATE_COOLDOWN_MS = 12 * 60 * 60 * 1000; // 12 hours
export const MAX_CONCURRENT_CHECKS = 2;
export const STAGGER_DELAY_MS = 650; // Keeps background refresh ~25 req/10s (well below Worker's 40/10s cap)

const FINISHED_TMDB_STATUSES = new Set(['ended', 'canceled', 'cancelled']);
const KNOWN_DATE_RE = /^(\d{4}-\d{2}-\d{2}|\d{4})$/;
const noop = () => {};

/**
 * Returns true when TMDB reports a series will never receive new seasons.
 * @param {string|null|undefined} status
 * @returns {boolean}
 */
export const isTmdbStatusFinished = (status) => {
    if (!status || typeof status !== 'string') return false;
    return FINISHED_TMDB_STATUSES.has(status.trim().toLowerCase());
};

/**
 * Determines whether a show is allowed to generate a specific TV news event:
 * - Paused / Dropped: never eligible.
 * - Want to Watch: ONLY eligible for Season 1 release ('season_released', seasonNumber === 1).
 * - Watching / Watched: eligible for all 3 event types regardless of season progress.
 * @param {Object} show
 * @param {number} seasonNumber
 * @param {'season_released'|'season_announced'|'season_date_announced'} eventType
 * @returns {boolean}
 */
export const isShowEligibleForNews = (show, seasonNumber, eventType) => {
    if (!show || !show.watchStatus) return false;
    const status = show.watchStatus;
    if (status === 'paused' || status === 'dropped') {
        return false;
    }
    if (status === 'want_to_watch') {
        return eventType === 'season_released' && Number(seasonNumber) === 1;
    }
    if (status === 'watching' || status === 'watched') {
        return eventType === 'season_released' ||
            eventType === 'season_announced' ||
            eventType === 'season_date_announced';
    }
    return false;
};

/**
 * Determines whether a TV show should be queried against TMDB during the 12h background check.
 * @param {Object} show
 * @param {Array} seasons
 * @param {string} todayIso
 * @param {number} nowMs
 * @param {number} [cooldownMs=TV_UPDATE_COOLDOWN_MS]
 * @returns {boolean}
 */
export const isShowEligibleForTmdbRefresh = (
    show,
    seasons = [],
    todayIso = new Date().toISOString().split('T')[0],
    nowMs = Date.now(),
    cooldownMs = TV_UPDATE_COOLDOWN_MS
) => {
    if (!show || show.media_type !== 'tv' || !show.id) return false;
    if (show.watchStatus === 'paused' || show.watchStatus === 'dropped') return false;
    if (isTmdbStatusFinished(show.tmdbStatus)) return false;

    // If an interrupted run already synced this specific show recently, skip re-fetching it
    if (show.lastSyncedAt) {
        const parsed = Date.parse(show.lastSyncedAt);
        if (Number.isFinite(parsed) && (nowMs - parsed) < cooldownMs) {
            return false;
        }
    }

    if (show.watchStatus === 'want_to_watch') {
        // Only check Want to Watch shows that have NOT premiered yet (waiting on Season 1)
        const season1 = Array.isArray(seasons) ? seasons.find(s => Number(s.season_number) === 1) : null;
        if (season1) {
            return isSeasonUnreleased(season1, todayIso);
        }
        return isShowUnreleased(show, todayIso);
    }

    return show.watchStatus === 'watching' || show.watchStatus === 'watched';
};

const buildNewsItem = (show, seasonNumber, seasonName, type, releaseDate = '', createdAt = new Date().toISOString()) => ({
    newsId: `${show.entryId}:s${seasonNumber}:${type}`,
    parentEntryId: show.entryId,
    showTitle: show.title || 'TV Show',
    seasonNumber: Number(seasonNumber),
    seasonName: seasonName || `Season ${seasonNumber}`,
    type,
    releaseDate: releaseDate ? String(releaseDate).trim() : '',
    createdAt
});

/**
 * Phase 1 (0 API calls): scans locally stored seasons for previously upcoming rows
 * (`wasUpcoming === true`) whose release date has now arrived (`<= todayIso`).
 * @param {Array} shows
 * @param {Function} getSeasonsForShow - (parentEntryId) => Array
 * @param {string} [todayIso]
 * @returns {{ releasedSeasonEntryIds: Array<string>, newsItems: Array<Object>, affectedShowIds: Set<string> }}
 */
export const detectLocalReleases = (
    shows,
    getSeasonsForShow,
    todayIso = new Date().toISOString().split('T')[0]
) => {
    const releasedSeasonEntryIds = [];
    const newsItems = [];
    const affectedShowIds = new Set();

    if (!Array.isArray(shows)) {
        return { releasedSeasonEntryIds, newsItems, affectedShowIds };
    }

    const nowIso = new Date().toISOString();

    for (const show of shows) {
        if (!show || show.watchStatus === 'paused' || show.watchStatus === 'dropped') {
            continue;
        }
        const seasons = typeof getSeasonsForShow === 'function' ? (getSeasonsForShow(show.entryId) || []) : [];
        for (const season of seasons) {
            if (!season || !season.wasUpcoming) continue;
            if (!isSeasonUnreleased(season, todayIso)) {
                if (season.seasonEntryId) {
                    releasedSeasonEntryIds.push(season.seasonEntryId);
                }
                affectedShowIds.add(show.entryId);
                if (isShowEligibleForNews(show, season.season_number, 'season_released')) {
                    newsItems.push(buildNewsItem(
                        show,
                        season.season_number,
                        season.name,
                        'season_released',
                        season.air_date || '',
                        nowIso
                    ));
                }
            }
        }
    }

    return { releasedSeasonEntryIds, newsItems, affectedShowIds };
};

/**
 * Pure diff between a show's existing stored seasons and freshly fetched TMDB seasons.
 * - First-run baseline (`!show.lastSyncedAt`): stays silent for newly discovered upcoming seasons
 *   so existing libraries are never flooded on day 1.
 * - Subsequent syncs: detects newly announced seasons, newly released seasons, and TBA seasons
 *   that just received an official release date.
 * @param {Object} show
 * @param {Array} existingSeasons
 * @param {Array} incomingSeasons
 * @param {string} [todayIso]
 * @returns {{ newsItems: Array<Object>, releasedSeasonEntryIds: Array<string> }}
 */
export const diffShowSeasons = (
    show,
    existingSeasons = [],
    incomingSeasons = [],
    todayIso = new Date().toISOString().split('T')[0]
) => {
    const newsItems = [];
    const releasedSeasonEntryIds = [];
    if (!show || !Array.isArray(incomingSeasons)) {
        return { newsItems, releasedSeasonEntryIds };
    }

    const isBaseline = !show.lastSyncedAt;
    const existingByNum = new Map(
        (Array.isArray(existingSeasons) ? existingSeasons : []).map(s => [Number(s.season_number), s])
    );
    const nowIso = new Date().toISOString();

    for (const incoming of incomingSeasons) {
        if (!incoming || Number(incoming.season_number) <= 0) continue;
        const seasonNum = Number(incoming.season_number);
        const prev = existingByNum.get(seasonNum);
        const incomingUpcoming = isSeasonUnreleased(incoming, todayIso);
        const incomingDate = typeof incoming.air_date === 'string' ? incoming.air_date.trim() : '';

        if (!prev) {
            // Brand-new season number from TMDB (silent during first-run baseline)
            if (isBaseline) continue;

            if (!incomingUpcoming) {
                if (isShowEligibleForNews(show, seasonNum, 'season_released')) {
                    newsItems.push(buildNewsItem(show, seasonNum, incoming.name, 'season_released', incomingDate, nowIso));
                }
            } else {
                if (isShowEligibleForNews(show, seasonNum, 'season_announced')) {
                    newsItems.push(buildNewsItem(show, seasonNum, incoming.name, 'season_announced', incomingDate, nowIso));
                }
            }
            continue;
        }

        // Existing season row
        if (prev.wasUpcoming) {
            if (!incomingUpcoming) {
                if (prev.seasonEntryId) {
                    releasedSeasonEntryIds.push(prev.seasonEntryId);
                }
                if (isShowEligibleForNews(show, seasonNum, 'season_released')) {
                    newsItems.push(buildNewsItem(show, seasonNum, incoming.name || prev.name, 'season_released', incomingDate, nowIso));
                }
            } else if (!isBaseline) {
                const prevDate = typeof prev.air_date === 'string' ? prev.air_date.trim() : '';
                if (!prevDate && KNOWN_DATE_RE.test(incomingDate)) {
                    if (isShowEligibleForNews(show, seasonNum, 'season_date_announced')) {
                        newsItems.push(buildNewsItem(show, seasonNum, incoming.name || prev.name, 'season_date_announced', incomingDate, nowIso));
                    }
                }
            }
        }
    }

    return { newsItems, releasedSeasonEntryIds };
};

const sleep = (ms) => (ms > 0 ? new Promise(resolve => setTimeout(resolve, ms)) : Promise.resolve());

/**
 * Runs the two-phase startup TV refresh:
 *   1. Instant local release check (0 API calls, every launch).
 *   2. Throttled TMDB background check (12-hour cooldown; per-show resume if closed mid-run).
 * Never alters any show's `watchStatus`.
 * @param {Object} params
 * @param {import('./TvShowModel.js').TvShowModel} params.model
 * @param {Object} [params.apiService=ApiService]
 * @param {Function} [params.invoke]
 * @param {string} [params.todayIso]
 * @param {number} [params.nowMs]
 * @param {boolean} [params.force=false]
 * @param {number} [params.staggerMs=STAGGER_DELAY_MS]
 * @param {number} [params.concurrency=MAX_CONCURRENT_CHECKS]
 * @param {Function|null} [params.onProgress=null]
 */
export const runStartupTvCheck = async ({
    model,
    apiService = ApiService,
    invoke = (ch, ...args) => window.electronAPI.invoke(ch, ...args),
    todayIso = new Date().toISOString().split('T')[0],
    nowMs = Date.now(),
    force = false,
    staggerMs = STAGGER_DELAY_MS,
    concurrency = MAX_CONCURRENT_CHECKS,
    onProgress = null
} = {}) => {
    if (!model) {
        return { ranNetworkSync: false, checkedCount: 0, localNewsCount: 0, networkNewsCount: 0, hadFailures: false };
    }

    // --- Phase 1: Local release check (0 API calls) ---
    const shows = model.getItems();
    const localResult = detectLocalReleases(shows, (id) => model.getSeasonsForShow(id), todayIso);

    if (localResult.releasedSeasonEntryIds.length > 0) {
        await invoke('db:mark-seasons-released', localResult.releasedSeasonEntryIds).catch(() => 0);
        const releasedSet = new Set(localResult.releasedSeasonEntryIds);
        for (const showId of localResult.affectedShowIds) {
            const currentSeasons = model.getSeasonsForShow(showId).map(s => (
                releasedSet.has(s.seasonEntryId) ? { ...s, wasUpcoming: false } : s
            ));
            model.setSeasonsForShow(showId, currentSeasons);

            const show = model.findByEntryId(showId);
            if (show) {
                const released = currentSeasons.filter(s => !isSeasonUnreleased(s, todayIso));
                if (released.length > 0) {
                    const totalEpisodes = released.reduce((sum, s) => sum + (Number(s.episode_count) || 0), 0);
                    const updated = {
                        ...show,
                        number_of_seasons: released.length,
                        number_of_episodes: totalEpisodes
                    };
                    model.updateItem(showId, updated);
                }
            }
        }
    }

    if (localResult.newsItems.length > 0) {
        await invoke('db:add-tv-news', localResult.newsItems).catch(() => null);
        if (typeof onProgress === 'function') {
            onProgress({ phase: 'local', newItemsCount: localResult.newsItems.length });
        }
    }

    // --- Phase 2: Cooldown-gated TMDB network check ---
    const syncMeta = await invoke('db:get-tv-sync-meta').catch(() => ({ lastTvUpdateCheckAt: null }));
    if (!force && syncMeta && syncMeta.lastTvUpdateCheckAt) {
        const lastCheckMs = Date.parse(syncMeta.lastTvUpdateCheckAt);
        if (Number.isFinite(lastCheckMs) && (nowMs - lastCheckMs) < TV_UPDATE_COOLDOWN_MS) {
            return {
                ranNetworkSync: false,
                checkedCount: 0,
                localNewsCount: localResult.newsItems.length,
                networkNewsCount: 0,
                hadFailures: false
            };
        }
    }

    const eligibleShows = model.getItems().filter(show =>
        isShowEligibleForTmdbRefresh(show, model.getSeasonsForShow(show.entryId), todayIso, nowMs, TV_UPDATE_COOLDOWN_MS)
    );

    if (eligibleShows.length === 0) {
        await invoke('db:set-tv-sync-meta', { lastTvUpdateCheckAt: new Date(nowMs).toISOString() }).catch(() => null);
        return {
            ranNetworkSync: true,
            checkedCount: 0,
            localNewsCount: localResult.newsItems.length,
            networkNewsCount: 0,
            hadFailures: false
        };
    }

    let cursor = 0;
    let checkedCount = 0;
    let networkNewsCount = 0;
    let hadFailures = false;

    const processShow = async (show) => {
        try {
            let incomingSeasons = null;
            let fetchedTmdbStatus = show.tmdbStatus || '';
            let fetchedFirstAirDate = show.first_air_date || '';

            if (show.episodeGroupId && typeof apiService.getTvEpisodeGroupDetails === 'function') {
                const groupDetails = await apiService.getTvEpisodeGroupDetails(show.episodeGroupId, noop);
                if (!groupDetails || !Array.isArray(groupDetails.seasons)) {
                    hadFailures = true;
                    return;
                }
                incomingSeasons = groupDetails.seasons;

                // Fetch tmdbStatus once if not yet cached so Ended/Canceled grouped shows are skipped in future
                if (!fetchedTmdbStatus && typeof apiService.getTvShowDetails === 'function') {
                    const showDetails = await apiService.getTvShowDetails(show.id, noop);
                    if (showDetails) {
                        fetchedTmdbStatus = showDetails.tmdbStatus || '';
                        fetchedFirstAirDate = showDetails.first_air_date || fetchedFirstAirDate;
                    }
                }
            } else {
                const details = await apiService.getTvShowDetails(show.id, noop);
                if (!details || !Array.isArray(details.seasons)) {
                    hadFailures = true;
                    return;
                }
                incomingSeasons = details.seasons;
                fetchedTmdbStatus = details.tmdbStatus || fetchedTmdbStatus;
                fetchedFirstAirDate = details.first_air_date || fetchedFirstAirDate;
            }

            // Re-read latest show state in case user edited or deleted it while fetch was in flight
            const latestShow = model.findByEntryId(show.entryId);
            if (!latestShow) return;

            const existingSeasons = model.getSeasonsForShow(latestShow.entryId);
            const { newsItems, releasedSeasonEntryIds } = diffShowSeasons(
                latestShow,
                existingSeasons,
                incomingSeasons,
                todayIso
            );

            const synced = await model.persistSyncSeasons(
                latestShow.entryId,
                incomingSeasons,
                null,
                latestShow.episodeGroupId ? { pruneRemoved: true } : null
            );
            if (!synced) {
                hadFailures = true;
                return;
            }

            if (releasedSeasonEntryIds.length > 0) {
                await invoke('db:mark-seasons-released', releasedSeasonEntryIds).catch(() => 0);
                const releasedSet = new Set(releasedSeasonEntryIds);
                model.setSeasonsForShow(
                    latestShow.entryId,
                    model.getSeasonsForShow(latestShow.entryId).map(s => (
                        releasedSet.has(s.seasonEntryId) ? { ...s, wasUpcoming: false } : s
                    ))
                );
            }

            const currentSeasons = model.getSeasonsForShow(latestShow.entryId);
            const releasedSeasons = currentSeasons.filter(s => !isSeasonUnreleased(s, todayIso));
            const totalEpisodes = releasedSeasons.reduce((sum, s) => sum + (Number(s.episode_count) || 0), 0);

            // Re-read show right before update so concurrent user status/rating edits are never clobbered
            const freshestShow = model.findByEntryId(latestShow.entryId);
            if (!freshestShow) return;

            const updatedShow = {
                ...freshestShow,
                first_air_date: fetchedFirstAirDate || freshestShow.first_air_date,
                tmdbStatus: fetchedTmdbStatus,
                lastSyncedAt: new Date(nowMs).toISOString(),
                number_of_seasons: releasedSeasons.length > 0 ? releasedSeasons.length : freshestShow.number_of_seasons,
                number_of_episodes: releasedSeasons.length > 0 ? totalEpisodes : freshestShow.number_of_episodes
            };
            model.updateItem(freshestShow.entryId, updatedShow);
            await model.persistUpdate(freshestShow.entryId, updatedShow, null);

            if (newsItems.length > 0) {
                await invoke('db:add-tv-news', newsItems).catch(() => null);
                networkNewsCount += newsItems.length;
                if (typeof onProgress === 'function') {
                    onProgress({ phase: 'network', newItemsCount: newsItems.length, show: updatedShow });
                }
            }

            checkedCount++;
        } catch (err) {
            console.warn(`Background TV update check failed for "${show.title}":`, err);
            hadFailures = true;
        }
    };

    const workerCount = Math.max(1, Math.min(concurrency, eligibleShows.length));
    const workers = Array.from({ length: workerCount }, async (_, workerIdx) => {
        if (workerIdx > 0 && staggerMs > 0) {
            await sleep(workerIdx * staggerMs);
        }
        while (cursor < eligibleShows.length) {
            const idx = cursor++;
            await processShow(eligibleShows[idx]);
            if (cursor < eligibleShows.length && staggerMs > 0) {
                await sleep(staggerMs);
            }
        }
    });

    await Promise.all(workers);

    // Only stamp the global 12h cooldown if the entire batch completed cleanly
    if (!hadFailures) {
        await invoke('db:set-tv-sync-meta', { lastTvUpdateCheckAt: new Date(nowMs).toISOString() }).catch(() => null);
    }

    return {
        ranNetworkSync: true,
        checkedCount,
        localNewsCount: localResult.newsItems.length,
        networkNewsCount,
        hadFailures
    };
};
