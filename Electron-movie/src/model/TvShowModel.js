/**
 * TvShowModel - Handles TV show state, season tracking cache, Composite rollups,
 * status/genre/year filtering, and sorting.
 */

import { MediaModel } from './MediaModel.js';
import { TvShowComposite } from './MediaComposite.js';

export const TV_STATUS_OPTIONS = [
    { value: 'watching', label: 'Watching' },
    { value: 'watched', label: 'Watched' },
    { value: 'want_to_watch', label: 'Want to Watch' },
    { value: 'paused', label: 'Paused' },
    { value: 'dropped', label: 'Dropped' }
];

export const TV_STATUS_LABELS = {
    watching: 'Watching',
    watched: 'Watched',
    want_to_watch: 'Want to Watch',
    paused: 'Paused',
    dropped: 'Dropped'
};

export const VALID_TV_STATUSES = new Set(Object.keys(TV_STATUS_LABELS));

export const SEASON_STATUS_OPTIONS = [
    { value: 'not_watched', label: 'Not Watched' },
    { value: 'watching', label: 'Watching' },
    { value: 'watched', label: 'Watched' }
];

export const SEASON_STATUS_LABELS = {
    not_watched: 'Not Watched',
    watching: 'Watching',
    watched: 'Watched'
};

export const VALID_SEASON_STATUSES = new Set(Object.keys(SEASON_STATUS_LABELS));

export class TvShowModel extends MediaModel {
    constructor() {
        super('tv', 'added-desc', {
            status: 'all',
            genre: 'all',
            year: 'all'
        });
        this.seasonsByShow = new Map();
        this.compositeCache = new Map();
    }

    // --- Items Overrides (keep Composite cache synchronized) ---

    setItems(items) {
        super.setItems(items);
        this.compositeCache.clear();
    }

    addItem(item) {
        super.addItem(item);
        if (item && item.entryId) {
            this.compositeCache.delete(item.entryId);
        }
    }

    updateItem(entryId, updatedItem) {
        const updated = super.updateItem(entryId, updatedItem);
        if (updated) {
            this.compositeCache.delete(entryId);
        }
        return updated;
    }

    // --- Seasons In-Memory State ---

    setAllSeasons(groupedSeasons) {
        this.seasonsByShow.clear();
        this.compositeCache.clear();
        if (!groupedSeasons || typeof groupedSeasons !== 'object') return;
        for (const [parentEntryId, seasons] of Object.entries(groupedSeasons)) {
            this.setSeasonsForShow(parentEntryId, seasons);
        }
    }

    getSeasonsForShow(parentEntryId) {
        return this.seasonsByShow.get(parentEntryId) || [];
    }

    setSeasonsForShow(parentEntryId, seasons) {
        if (!parentEntryId) return;
        const normalized = (Array.isArray(seasons) ? seasons : [])
            .filter(s => s && Number(s.season_number) > 0)
            .sort((a, b) => Number(a.season_number) - Number(b.season_number));
        this.seasonsByShow.set(parentEntryId, normalized);
        this.compositeCache.delete(parentEntryId);
    }

    updateSeasonInMemory(parentEntryId, updatedSeason) {
        if (!parentEntryId || !updatedSeason) return false;
        const list = this.getSeasonsForShow(parentEntryId);
        const index = list.findIndex(s => s.seasonEntryId === updatedSeason.seasonEntryId);
        if (index > -1) {
            const next = [...list];
            next[index] = updatedSeason;
            this.seasonsByShow.set(parentEntryId, next);
            this.compositeCache.delete(parentEntryId);
            return true;
        }
        return false;
    }

    deleteSeasonsForShow(parentEntryId) {
        this.seasonsByShow.delete(parentEntryId);
        this.compositeCache.delete(parentEntryId);
    }

    deleteItem(entryId) {
        const deleted = super.deleteItem(entryId);
        if (deleted) {
            this.deleteSeasonsForShow(entryId);
        }
        return deleted;
    }

    /**
     * Builds dynamic Format autofill suggestions from all previously entered TV seasons:
     *   1. Formats already used on other seasons of the same show (first)
     *   2. Most frequently used formats across all tracked TV seasons
     *   3. Common streaming/platform defaults for any not already present
     * @param {string|null} [parentEntryId=null]
     * @returns {{ allSuggestions: Array<string>, userHistory: Array<string>, showDefaultFormat: string }}
     */
    getFormatSuggestions(parentEntryId = null) {
        const DEFAULT_FORMATS = ['Netflix', 'Prime', 'Disney+', 'HBO', 'Apple TV+', 'NPO Start', 'Crunchyroll', 'Online', 'TV'];

        // Count global frequency per normalized key, preserving most-common display casing
        const freqByKey = new Map();
        const labelByKey = new Map();
        const showKeys = [];
        const showKeySet = new Set();

        for (const [showId, seasons] of this.seasonsByShow.entries()) {
            if (!Array.isArray(seasons)) continue;
            for (const season of seasons) {
                const raw = season && typeof season.format === 'string' ? season.format.trim() : '';
                if (!raw) continue;
                const key = raw.toLowerCase();
                freqByKey.set(key, (freqByKey.get(key) || 0) + 1);
                if (!labelByKey.has(key)) {
                    labelByKey.set(key, raw);
                }
                if (parentEntryId && showId === parentEntryId && !showKeySet.has(key)) {
                    showKeySet.add(key);
                    showKeys.push(key);
                }
            }
        }

        const otherUserKeys = Array.from(freqByKey.keys())
            .filter(key => !showKeySet.has(key))
            .sort((a, b) => {
                const diff = (freqByKey.get(b) || 0) - (freqByKey.get(a) || 0);
                return diff !== 0 ? diff : labelByKey.get(a).localeCompare(labelByKey.get(b));
            });

        const orderedUserKeys = [...showKeys, ...otherUserKeys];
        const userHistory = orderedUserKeys.map(key => labelByKey.get(key));

        const seen = new Set(orderedUserKeys);
        const allSuggestions = [...userHistory];
        for (const def of DEFAULT_FORMATS) {
            const key = def.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                allSuggestions.push(def);
            }
        }

        return {
            allSuggestions,
            userHistory,
            showDefaultFormat: showKeys.length > 0 ? labelByKey.get(showKeys[0]) : ''
        };
    }

    /**
     * Returns a cached Composite node for a TV show and its regular seasons,
     * rebuilding automatically when the show or season snapshot changes.
     * @param {string|Object} showOrEntryId
     * @returns {TvShowComposite}
     */
    getComposite(showOrEntryId) {
        const show = typeof showOrEntryId === 'string'
            ? this.findByEntryId(showOrEntryId)
            : showOrEntryId;
        if (!show || !show.entryId) {
            return new TvShowComposite(show, []);
        }
        const seasons = this.getSeasonsForShow(show.entryId);
        const cached = this.compositeCache.get(show.entryId);
        if (cached && cached.show === show && cached.seasons === seasons) {
            return cached.composite;
        }
        const composite = new TvShowComposite(show, seasons);
        this.compositeCache.set(show.entryId, { show, seasons, composite });
        return composite;
    }

    // --- Granular Season SQLite IPC ---

    async loadSeasonsFromDb(parentEntryId) {
        try {
            const result = await window.electronAPI.invoke('db:get-seasons', parentEntryId);
            if (Array.isArray(result)) {
                this.setSeasonsForShow(parentEntryId, result);
                return result;
            }
        } catch (err) {
            console.error('Error loading TV seasons:', err);
        }
        return this.getSeasonsForShow(parentEntryId);
    }

    async persistSyncSeasons(parentEntryId, tmdbSeasons, showMessage, options = null) {
        try {
            const result = options
                ? await window.electronAPI.invoke('db:sync-seasons', parentEntryId, tmdbSeasons, options)
                : await window.electronAPI.invoke('db:sync-seasons', parentEntryId, tmdbSeasons);
            if (result && result.error) {
                if (showMessage) showMessage('Failed to sync TV seasons.', 'error');
                console.error('Error syncing TV seasons:', result.error);
                return null;
            }
            if (Array.isArray(result)) {
                this.setSeasonsForShow(parentEntryId, result);
                return result;
            }
            return [];
        } catch (err) {
            if (showMessage) showMessage('Failed to sync TV seasons.', 'error');
            console.error('Error syncing TV seasons:', err);
            return null;
        }
    }

    async persistUpdateSeason(parentEntryId, seasonEntryId, updates, showMessage) {
        try {
            const result = await window.electronAPI.invoke('db:update-season', seasonEntryId, updates);
            if (!result || result.error) {
                if (showMessage) showMessage('Failed to save season update.', 'error');
                console.error('Error updating TV season:', result && result.error);
                return null;
            }
            this.updateSeasonInMemory(parentEntryId, result);
            return result;
        } catch (err) {
            if (showMessage) showMessage('Failed to save season update.', 'error');
            console.error('Error updating TV season:', err);
            return null;
        }
    }

    // --- Filtering & Sorting ---

    matchesFilters(show) {
        const { status, genre, year } = this.filters;
        const matchesStatus = status === 'all' || show.watchStatus === status;
        const matchesGenre = genre === 'all' || (Array.isArray(show.genres) && show.genres.includes(genre));
        const firstAirYear = (show.first_air_date || '').substring(0, 4);
        const matchesYear = year === 'all' || firstAirYear === year;

        return matchesStatus && matchesGenre && matchesYear;
    }

    compareItems(a, b, sortKey) {
        if (sortKey === 'rating-desc') {
            return this.getComposite(b).getRating() - this.getComposite(a).getRating();
        }
        if (sortKey === 'rating-asc') {
            return this.getComposite(a).getRating() - this.getComposite(b).getRating();
        }
        return super.compareItems(a, b, sortKey);
    }

    /**
     * Returns item counts per watch status for the 1-click status filter pills.
     * @returns {{ all: number, watching: number, watched: number, want_to_watch: number, paused: number, dropped: number }}
     */
    getStatusCounts() {
        const counts = {
            all: this.items.length,
            watching: 0,
            watched: 0,
            want_to_watch: 0,
            paused: 0,
            dropped: 0
        };

        for (const show of this.items) {
            if (show.watchStatus && Object.prototype.hasOwnProperty.call(counts, show.watchStatus)) {
                counts[show.watchStatus]++;
            }
        }
        return counts;
    }
}

export const tvShowModel = new TvShowModel();
