/**
 * MediaComposite - Composite pattern modeling TV Shows -> Seasons (-> future Episodes).
 *
 * Every node implements the same uniform interface:
 *   - getStatus()
 *   - getRating()
 *   - getProgress()  -> { completed, total, percentage }
 *   - getEpisodeCount()
 *
 * In Phase 3, SeasonNode can aggregate child EpisodeNode instances without
 * changing TvShowComposite or any caller.
 */

import { isSeasonUnreleased } from './TmdbAdapter.js';

export class MediaNode {
    getStatus() {
        return 'not_watched';
    }

    getRating() {
        return 0;
    }

    getProgress() {
        return { completed: 0, total: 0, percentage: 0 };
    }

    getEpisodeCount() {
        return 0;
    }
}

export class SeasonNode extends MediaNode {
    /**
     * @param {Object} seasonData - Row from tv_seasons
     * @param {Array<MediaNode>} [episodes=[]] - Future Phase 3 child EpisodeNodes
     */
    constructor(seasonData, episodes = []) {
        super();
        this.data = seasonData || {};
        this.children = Array.isArray(episodes) ? episodes : [];
    }

    getSeasonNumber() {
        return Number(this.data.season_number) || 0;
    }

    isUnreleased(todayIso) {
        return isSeasonUnreleased(this.data, todayIso);
    }

    getStatus() {
        if (this.children.length > 0) {
            const watchedEps = this.children.filter(ep => ep.getStatus() === 'watched').length;
            if (watchedEps === this.children.length) return 'watched';
            if (watchedEps > 0) return 'watching';
        }
        return this.data.watchStatus || 'not_watched';
    }

    getRating() {
        const rating = Number(this.data.userRating);
        return Number.isFinite(rating) && rating > 0 ? rating : 0;
    }

    getProgress() {
        if (this.children.length > 0) {
            const completed = this.children.reduce((sum, ep) => sum + ep.getProgress().completed, 0);
            const total = this.children.reduce((sum, ep) => sum + ep.getProgress().total, 0);
            const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
            return { completed, total, percentage };
        }
        const isWatched = this.getStatus() === 'watched';
        return {
            completed: isWatched ? 1 : 0,
            total: 1,
            percentage: isWatched ? 100 : 0
        };
    }

    getEpisodeCount() {
        if (this.children.length > 0) {
            return this.children.length;
        }
        return Number(this.data.episode_count) || 0;
    }
}

export class TvShowComposite extends MediaNode {
    /**
     * @param {Object} showData - TV show row from media_items
     * @param {Array<Object|SeasonNode>} [seasons=[]] - Regular seasons (Season 0 Specials excluded)
     */
    constructor(showData, seasons = []) {
        super();
        this.show = showData || {};
        this.children = (Array.isArray(seasons) ? seasons : [])
            .map(s => (s instanceof SeasonNode ? s : new SeasonNode(s)))
            .filter(node => node.getSeasonNumber() > 0)
            .sort((a, b) => a.getSeasonNumber() - b.getSeasonNumber());
        this._progress = null;
        this._effectiveRatingInfo = null;
    }

    getChildren() {
        return this.children;
    }

    /**
     * Returns only released/trackable regular seasons (excluding upcoming/unreleased seasons).
     * @param {string} [todayIso]
     * @returns {Array<SeasonNode>}
     */
    getReleasedChildren(todayIso) {
        return this.children.filter(node => !node.isUnreleased(todayIso));
    }

    getStatus() {
        return this.show.watchStatus || 'want_to_watch';
    }

    /**
     * Counts completed released regular seasons out of total released regular seasons.
     * Upcoming/unreleased seasons are excluded so progress stays accurate (e.g. 4/4 instead of 4/5).
     * @returns {{ completed: number, total: number, percentage: number }}
     */
    getProgress() {
        if (this._progress) {
            return this._progress;
        }
        const released = this.getReleasedChildren();
        const total = released.length;
        if (total === 0) {
            this._progress = { completed: 0, total: 0, percentage: 0 };
            return this._progress;
        }
        const completed = released.filter(node => node.getStatus() === 'watched').length;
        const percentage = Math.round((completed / total) * 100);
        this._progress = { completed, total, percentage };
        return this._progress;
    }

    getEpisodeCount() {
        const released = this.getReleasedChildren();
        if (released.length > 0) {
            return released.reduce((sum, node) => sum + node.getEpisodeCount(), 0);
        }
        return Number(this.show.number_of_episodes) || 0;
    }

    /**
     * Derives the suggested parent TV show status from released child seasons:
     * - Manual hold states (Paused / Dropped) are NEVER changed by season updates, refreshes, or grouping switches.
     * - An already-Watched show stays Watched whenever >=1 season is Watched and none are Watching
     *   (including when switching groupings, refreshing seasons, or toggling individual seasons).
     * @param {string|null} [currentStatus=null]
     * @returns {'watching'|'watched'|'want_to_watch'|'paused'|'dropped'}
     */
    deriveShowStatus(currentStatus = null) {
        const existing = currentStatus || this.getStatus();
        if (existing === 'paused' || existing === 'dropped') {
            return existing;
        }
        const released = this.getReleasedChildren();
        if (released.length === 0) {
            return existing;
        }

        const hasWatching = released.some(node => node.getStatus() === 'watching');
        const watchedCount = released.filter(node => node.getStatus() === 'watched').length;

        if (hasWatching) {
            return 'watching';
        }
        if (watchedCount === released.length) {
            return 'watched';
        }
        if (watchedCount > 0) {
            if (existing === 'watched') {
                return 'watched';
            }
            return 'watching';
        }
        // All tracked regular seasons are Not Watched -> Want to Watch
        return 'want_to_watch';
    }

    /**
     * Exact average across rated seasons (> 0), rounded to 1 decimal place.
     * @returns {number}
     */
    getAverageSeasonRating() {
        const rated = this.children.map(node => node.getRating()).filter(r => r > 0);
        if (rated.length === 0) return 0;
        const avg = rated.reduce((sum, r) => sum + r, 0) / rated.length;
        return Math.round(avg * 10) / 10;
    }

    /**
     * Effective star rating (in 0.5 increments): manual Show Rating if set,
     * otherwise falls back to the Composite average of rated seasons.
     * @returns {number}
     */
    getRating() {
        return this.getEffectiveRatingInfo().starsValue;
    }

    /**
     * Detailed rating info distinguishing manual Show Rating vs derived season average.
     * Cached lazily on this immutable Composite snapshot for O(1) repeated sort comparisons.
     * @returns {{ starsValue: number, exactValue: number, isDerivedFromSeasons: boolean }}
     */
    getEffectiveRatingInfo() {
        if (this._effectiveRatingInfo) {
            return this._effectiveRatingInfo;
        }
        const manual = Number(this.show.userRating);
        if (Number.isFinite(manual) && manual > 0) {
            this._effectiveRatingInfo = {
                starsValue: manual,
                exactValue: manual,
                isDerivedFromSeasons: false
            };
            return this._effectiveRatingInfo;
        }
        const avg = this.getAverageSeasonRating();
        this._effectiveRatingInfo = {
            starsValue: avg > 0 ? Math.round(avg * 2) / 2 : 0,
            exactValue: avg,
            isDerivedFromSeasons: avg > 0
        };
        return this._effectiveRatingInfo;
    }
}
