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

/**
 * Adapts a raw TMDB `/tv/{series_id}?append_to_response=external_ids` payload into an app TV show record.
 * @param {Object} tvData
 * @returns {Object|null}
 */
export const adaptTvDetails = (tvData) => {
    if (!tvData) return null;
    const genres = Array.isArray(tvData.genres) ? tvData.genres.map(genre => genre.name) : [];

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
            : null,
        number_of_episodes: tvData.number_of_episodes !== undefined && tvData.number_of_episodes !== null
            ? Number(tvData.number_of_episodes)
            : null,
        imdb_id: tvData.external_ids?.imdb_id || tvData.imdb_id || ''
    };
};
