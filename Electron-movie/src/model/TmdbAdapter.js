/**
 * TmdbAdapter - Pure adapter functions normalizing TMDB Movie & TV JSON responses
 * into uniform contracts expected by controllers and views.
 */

const generateEntryId = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return Date.now().toString() + Math.random().toString(36).substring(2);
};

/**
 * Adapts a raw TMDB movie search result into the shared search result contract.
 * @param {Object} raw
 * @returns {{ id: number, title: string, date: string, poster_path: string|null, media_type: 'movie' }}
 */
export const adaptMovieSearchResult = (raw) => {
    if (!raw) return null;
    return {
        id: raw.id,
        title: raw.title || '',
        date: raw.release_date || '',
        poster_path: raw.poster_path || null,
        media_type: 'movie'
    };
};

/**
 * Adapts a raw TMDB TV search result (`name`, `first_air_date`) into the shared search result contract.
 * @param {Object} raw
 * @returns {{ id: number, title: string, date: string, poster_path: string|null, media_type: 'tv' }}
 */
export const adaptTvSearchResult = (raw) => {
    if (!raw) return null;
    return {
        id: raw.id,
        title: raw.name || raw.title || '',
        date: raw.first_air_date || '',
        poster_path: raw.poster_path || null,
        media_type: 'tv'
    };
};

/**
 * Adapts a raw TMDB `/movie/{id}?append_to_response=credits` payload into an app movie record.
 * @param {Object} movieData
 * @returns {Object|null}
 */
export const adaptMovieDetails = (movieData) => {
    if (!movieData) return null;
    const director = movieData.credits?.crew?.find(member => member.job === 'Director');
    const genres = Array.isArray(movieData.genres) ? movieData.genres.map(genre => genre.name) : [];

    return {
        id: movieData.id,
        entryId: generateEntryId(),
        media_type: 'movie',
        title: movieData.title || '',
        poster_path: movieData.poster_path || null,
        release_date: movieData.release_date || '',
        runtime: movieData.runtime || 0,
        genres,
        director: director ? director.name : 'N/A',
        imdb_id: movieData.imdb_id || ''
    };
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_ONLY_RE = /^\d{4}$/;

/**
 * Returns true if a TMDB season air_date is strictly in the future or explicitly null/empty.
 * Omitted (undefined) air_date is allowed for lightweight/synthetic fixtures.
 * @param {string|null|undefined} airDate
 * @param {string} [todayIso]
 * @returns {boolean}
 */
export const isUnreleasedAirDate = (airDate, todayIso = new Date().toISOString().split('T')[0]) => {
    if (airDate === undefined) return false;
    if (airDate === null) return true;
    const trimmed = String(airDate).trim();
    if (!trimmed) return true;
    if (ISO_DATE_RE.test(trimmed) && trimmed > todayIso) {
        return true;
    }
    if (YEAR_ONLY_RE.test(trimmed) && trimmed > todayIso.substring(0, 4)) {
        return true;
    }
    return false;
};

/**
 * Returns true if a TV season has not aired yet (future air_date, 0-episode TBA, or TMDB TBA with null/blank air_date).
 * Manually tracked seasons (watched/watching/rated/dated) are always treated as released/trackable.
 * @param {Object|null|undefined} season
 * @param {string} [todayIso]
 * @returns {boolean}
 */
export const isSeasonUnreleased = (season, todayIso = new Date().toISOString().split('T')[0]) => {
    if (!season) return false;
    const isTracked = (season.watchStatus && season.watchStatus !== 'not_watched') ||
        Number(season.userRating) > 0 ||
        Boolean(season.startDate) ||
        Boolean(season.finishDate);
    if (isTracked) return false;

    if (season.episode_count !== undefined && season.episode_count !== null && Number(season.episode_count) <= 0) {
        return true;
    }

    const airDate = season.air_date;
    if (airDate === undefined) return false;
    if (airDate === null) return true;
    const trimmed = String(airDate).trim();
    if (!trimmed) {
        return Boolean(season.tmdbSeasonId || season.id);
    }
    if (ISO_DATE_RE.test(trimmed)) {
        return trimmed > todayIso;
    }
    if (YEAR_ONLY_RE.test(trimmed)) {
        return trimmed > todayIso.substring(0, 4);
    }
    return false;
};

/**
 * Returns true if a TV show has not premiered yet (either its `first_air_date` is strictly
 * in the future, or it is a TMDB show with an explicitly empty/null `first_air_date`).
 * @param {Object|null|undefined} show
 * @param {string} [todayIso]
 * @returns {boolean}
 */
export const isShowUnreleased = (show, todayIso = new Date().toISOString().split('T')[0]) => {
    if (!show) return false;
    const rawDate = show.first_air_date;
    if (typeof rawDate === 'string') {
        const trimmed = rawDate.trim();
        if (ISO_DATE_RE.test(trimmed)) {
            return trimmed > todayIso;
        }
        if (trimmed === '' && show.id) {
            return true;
        }
        return false;
    }
    if (rawDate === null && show.id) {
        return true;
    }
    return false;
};

/**
 * Adapts TMDB TV `seasons[]` array, excluding Season 0 (Specials) and sorting regular seasons
 * (including upcoming/unreleased seasons) in ascending order.
 * @param {Array} rawSeasons
 * @returns {Array<{ tmdbSeasonId: number|null, season_number: number, name: string, air_date: string, episode_count: number, poster_path: string|null }>}
 */
export const adaptTvSeasons = (rawSeasons) => {
    if (!Array.isArray(rawSeasons)) return [];
    return rawSeasons
        .filter(s => s && Number.isInteger(Number(s.season_number)) && Number(s.season_number) > 0)
        .map(s => ({
            tmdbSeasonId: s.id !== undefined && s.id !== null ? Number(s.id) : null,
            season_number: Number(s.season_number),
            name: s.name || `Season ${s.season_number}`,
            air_date: s.air_date || '',
            episode_count: s.episode_count !== undefined && s.episode_count !== null ? Number(s.episode_count) : 0,
            poster_path: s.poster_path || null
        }))
        .sort((a, b) => a.season_number - b.season_number);
};

export const EPISODE_GROUP_TYPE_LABELS = {
    1: 'Original Air Date',
    2: 'Absolute',
    3: 'DVD',
    4: 'Digital',
    5: 'Story Arc',
    6: 'Production',
    7: 'TV'
};

/**
 * Adapts TMDB `/tv/{id}/episode_groups` results into clean selectable season groupings.
 * @param {Array} rawGroups
 * @returns {Array<{ id: string, name: string, type: number, typeLabel: string, group_count: number, episode_count: number, description: string }>}
 */
export const adaptTvEpisodeGroups = (rawGroups) => {
    if (!Array.isArray(rawGroups)) return [];
    return rawGroups
        .filter(g => g && g.id && Number(g.group_count) > 0)
        .map(g => {
            const typeNum = Number(g.type) || 0;
            return {
                id: String(g.id),
                name: g.name ? String(g.name).trim() : 'Alternate Grouping',
                type: typeNum,
                typeLabel: EPISODE_GROUP_TYPE_LABELS[typeNum] || 'Alternate',
                group_count: Number(g.group_count) || 0,
                episode_count: Number(g.episode_count) || 0,
                description: g.description ? String(g.description) : ''
            };
        });
};

/**
 * Adapts TMDB `/tv/episode_group/{group_id}` groups[] into the exact same normalized
 * season structure returned by adaptTvSeasons(), ready for tv_seasons persistence.
 * @param {Object} groupData
 * @returns {Array<{ tmdbSeasonId: null, season_number: number, name: string, air_date: string, episode_count: number, poster_path: null }>}
 */
export const adaptEpisodeGroupToSeasons = (groupData, todayIso = new Date().toISOString().split('T')[0]) => {
    if (!groupData || !Array.isArray(groupData.groups)) return [];

    const sortedGroups = [...groupData.groups]
        .filter(Boolean)
        .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
        .filter(g => !(Number(g.order) === 0 && typeof g.name === 'string' && g.name.trim().toLowerCase() === 'specials'))
        .filter(g => Array.isArray(g.episodes) && g.episodes.length > 0)
        .filter(g => {
            const dated = g.episodes
                .map(ep => ep && ep.air_date ? String(ep.air_date).trim() : '')
                .filter(d => ISO_DATE_RE.test(d))
                .sort();
            // Exclude groups whose earliest episode airs strictly in the future
            return dated.length === 0 || dated[0] <= todayIso;
        });

    return sortedGroups.map((g, idx) => {
        const episodes = Array.isArray(g.episodes) ? g.episodes : [];
        const datedEpisodes = episodes
            .map(ep => ep && ep.air_date ? String(ep.air_date) : '')
            .filter(Boolean)
            .sort();
        const seasonNum = idx + 1;

        return {
            tmdbSeasonId: null,
            season_number: seasonNum,
            name: g.name ? String(g.name).trim() : `Season ${seasonNum}`,
            air_date: datedEpisodes[0] || '',
            episode_count: episodes.length,
            poster_path: null
        };
    });
};

/**
 * Adapts a raw TMDB `/tv/{series_id}?append_to_response=external_ids` payload into an app TV show record.
 * @param {Object} tvData
 * @returns {Object|null}
 */
export const adaptTvDetails = (tvData) => {
    if (!tvData) return null;
    const genres = Array.isArray(tvData.genres) ? tvData.genres.map(genre => genre.name) : [];
    const seasons = adaptTvSeasons(tvData.seasons);

    return {
        id: tvData.id,
        entryId: generateEntryId(),
        media_type: 'tv',
        title: tvData.name || tvData.title || '',
        poster_path: tvData.poster_path || null,
        first_air_date: tvData.first_air_date || '',
        genres,
        number_of_seasons: tvData.number_of_seasons !== undefined && tvData.number_of_seasons !== null
            ? Number(tvData.number_of_seasons)
            : (seasons.length > 0 ? seasons.length : null),
        number_of_episodes: tvData.number_of_episodes !== undefined && tvData.number_of_episodes !== null
            ? Number(tvData.number_of_episodes)
            : null,
        imdb_id: tvData.external_ids?.imdb_id || tvData.imdb_id || '',
        tmdbStatus: tvData.status ? String(tvData.status) : '',
        seasons
    };
};
