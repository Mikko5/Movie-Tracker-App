/**
 * TvShowModel - Handles TV show state, status/genre/year filtering, and sorting.
 */

import { MediaModel } from './MediaModel.js';

export const TV_STATUS_OPTIONS = [
    { value: 'watching', label: 'Watching' },
    { value: 'watched', label: 'Watched' },
    { value: 'want_to_watch', label: 'Want to Watch' }
];

export const TV_STATUS_LABELS = {
    watching: 'Watching',
    watched: 'Watched',
    want_to_watch: 'Want to Watch'
};

export const VALID_TV_STATUSES = new Set(Object.keys(TV_STATUS_LABELS));

export class TvShowModel extends MediaModel {
    constructor() {
        super('tv', 'added-desc', {
            status: 'all',
            genre: 'all',
            year: 'all'
        });
    }

    matchesFilters(show) {
        const { status, genre, year } = this.filters;
        const matchesStatus = status === 'all' || show.watchStatus === status;
        const matchesGenre = genre === 'all' || (Array.isArray(show.genres) && show.genres.includes(genre));
        const firstAirYear = (show.first_air_date || '').substring(0, 4);
        const matchesYear = year === 'all' || firstAirYear === year;

        return matchesStatus && matchesGenre && matchesYear;
    }

    /**
     * Returns item counts per watch status for the 1-click status filter pills.
     * @returns {{ all: number, watching: number, watched: number, want_to_watch: number }}
     */
    getStatusCounts() {
        const counts = {
            all: this.items.length,
            watching: 0,
            watched: 0,
            want_to_watch: 0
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
