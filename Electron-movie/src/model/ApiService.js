/**
 * ApiService - Handles all TMDB API calls
 */

import { API_BASE_URL, APP_CLIENT_KEY, SEARCH_IMAGE_BASE_URL } from './MovieModel.js';
import {
    adaptMovieDetails,
    adaptTvDetails,
    adaptTvEpisodeGroups,
    adaptEpisodeGroupToSeasons
} from './TmdbAdapter.js';

let tmdbApiKey = null;
const DIRECT_TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const postersSessionCache = new Map();

/**
 * Clears the in-memory session poster cache (useful for tests).
 */
export const clearPostersCache = () => {
    postersSessionCache.clear();
};

/**
 * Sets the API key for TMDB requests (from .env or local storage)
 * @param {string} key - The API key
 */
export const setApiKey = (key) => {
    tmdbApiKey = key;
};

/**
 * Gets the current API key
 * @returns {string|null} The API key
 */
export const getApiKey = () => tmdbApiKey;

/**
 * Executes an API request with automatic fallback.
 * - Primary (Default): Always routes through the Cloudflare Worker edge proxy first to benefit
 *   from global edge caching, 0ms repeated views, and 50% request reduction.
 * - Automatic Fallback: ONLY if the proxy is not working (network failure or 5xx server error)
 *   AND a personal API key is available (via .env or local storage), it automatically retries directly
 *   against api.themoviedb.org using the fallback key.
 *
 * @param {string} endpointAndQuery - The endpoint path and query string (e.g. '/search/movie?query=Avatar')
 * @returns {Promise<Response>} The HTTP Response object
 */
export const fetchWithFallback = async (endpointAndQuery) => {
    const proxyUrl = `${API_BASE_URL}${endpointAndQuery}`;
    const proxyHeaders = {
        'Accept': 'application/json',
        'X-App-Key': APP_CLIENT_KEY
    };

    let proxyError = null;
    let proxyResponse = null;

    try {
        proxyResponse = await fetch(proxyUrl, { headers: proxyHeaders });
        // Return immediately on success or standard client errors (e.g. 404).
        // Allow fallback on 5xx, network errors, 403, or 429 rate-limit bursts.
        if (proxyResponse.ok || (proxyResponse.status < 500 && proxyResponse.status !== 403 && proxyResponse.status !== 429 && proxyResponse.status !== 0)) {
            return proxyResponse;
        }
    } catch (err) {
        proxyError = err;
    }

    // Proxy is down or returned a 5xx server error -> attempt direct fallback if .env / local key is present
    if (tmdbApiKey) {
        console.warn('Cloudflare proxy unavailable. Retrying directly with fallback TMDB key...');
        let directUrl = `${DIRECT_TMDB_BASE_URL}${endpointAndQuery}`;
        const directHeaders = { 'Accept': 'application/json' };

        if (tmdbApiKey.length > 100) {
            directHeaders['Authorization'] = `Bearer ${tmdbApiKey}`;
        } else {
            const separator = directUrl.includes('?') ? '&' : '?';
            directUrl = `${directUrl}${separator}api_key=${tmdbApiKey}`;
        }

        try {
            return await fetch(directUrl, { headers: directHeaders });
        } catch (fallbackErr) {
            console.error('Fallback direct TMDB fetch also failed:', fallbackErr);
            throw fallbackErr;
        }
    }

    // If no fallback key exists, throw the original proxy error or return the 5xx response
    if (proxyError) {
        throw proxyError;
    }
    return proxyResponse;
};

/**
 * Fetches movies from TMDB based on a search query.
 * @param {string} query The movie title to search for.
 * @param {Function} showMessage - Callback to display error messages
 * @returns {Promise<Array|null>} The search results array or null on failure.
 */
export const searchMoviesByTitle = async (query, showMessage) => {
    if (!query || !query.trim()) {
        return null;
    }
    
    try {
        const searchResponse = await fetchWithFallback(`/search/movie?query=${encodeURIComponent(query.trim())}`);
        if (!searchResponse.ok) {
            const errorData = await searchResponse.json().catch(() => ({}));
            showMessage(`API Error: ${errorData.error || errorData.status_message || 'Could not fetch search results.'}`, 'error');
            return null;
        }
        const searchData = await searchResponse.json();
        return searchData.results || [];
    } catch (error) {
        showMessage('Failed to fetch search results. Please check your network connection.', 'error');
        console.error('Fetch error:', error);
        return null;
    }
};

/**
 * Fetches a single movie's details and credits in a single combined request via append_to_response=credits.
 * @param {number} tmdbId The TMDB ID of the movie.
 * @param {Function} showMessage - Callback to display error messages
 * @returns {Promise<Object|null>} The movie details object or null on failure.
 */
export const getMovieDetails = async (tmdbId, showMessage) => {
    if (!tmdbId) {
        return null;
    }
    
    try {
        const movieResponse = await fetchWithFallback(`/movie/${tmdbId}?append_to_response=credits`);
        if (!movieResponse.ok) {
            const errorData = await movieResponse.json().catch(() => ({}));
            if (movieResponse.status !== 404) {
                showMessage(`API Error: ${errorData.error || errorData.status_message || 'Could not fetch movie details.'}`, 'error');
            }
            return null;
        }
        
        const movieData = await movieResponse.json();
        return adaptMovieDetails(movieData);
    } catch (error) {
        console.error('Fetch details error:', error);
        return null;
    }
};

/**
 * Fetches TV shows from TMDB based on a title search query.
 * @param {string} query The TV show title to search for.
 * @param {Function} showMessage - Callback to display error messages
 * @returns {Promise<Array|null>} The search results array or null on failure.
 */
export const searchTvShowsByTitle = async (query, showMessage) => {
    if (!query || !query.trim()) {
        return null;
    }

    try {
        const searchResponse = await fetchWithFallback(`/search/tv?query=${encodeURIComponent(query.trim())}`);
        if (!searchResponse.ok) {
            const errorData = await searchResponse.json().catch(() => ({}));
            showMessage(`API Error: ${errorData.error || errorData.status_message || 'Could not fetch TV show search results.'}`, 'error');
            return null;
        }
        const searchData = await searchResponse.json();
        return searchData.results || [];
    } catch (error) {
        showMessage('Failed to fetch TV show search results. Please check your network connection.', 'error');
        console.error('Fetch TV search error:', error);
        return null;
    }
};

/**
 * Fetches a single TV show's details and external IDs (IMDb) in one combined request.
 * @param {number} tmdbId The TMDB series ID.
 * @param {Function} showMessage - Callback to display error messages
 * @returns {Promise<Object|null>} The adapted TV show details object or null on failure.
 */
export const getTvShowDetails = async (tmdbId, showMessage) => {
    if (!tmdbId) {
        return null;
    }

    try {
        const tvResponse = await fetchWithFallback(`/tv/${tmdbId}?append_to_response=external_ids`);
        if (!tvResponse.ok) {
            const errorData = await tvResponse.json().catch(() => ({}));
            if (tvResponse.status !== 404) {
                showMessage(`API Error: ${errorData.error || errorData.status_message || 'Could not fetch TV show details.'}`, 'error');
            }
            return null;
        }

        const tvData = await tvResponse.json();
        return adaptTvDetails(tvData);
    } catch (error) {
        console.error('Fetch TV details error:', error);
        return null;
    }
};

/**
 * Fetches available TMDB alternate Episode Groups for a TV series (e.g., anime multi-season splits).
 * Gracefully returns an empty array if unavailable or unsupported.
 * @param {number} tmdbId
 * @returns {Promise<Array>}
 */
export const getTvEpisodeGroups = async (tmdbId) => {
    if (!tmdbId) return [];

    try {
        const response = await fetchWithFallback(`/tv/${tmdbId}/episode_groups`);
        if (!response.ok) {
            return [];
        }
        const data = await response.json();
        return adaptTvEpisodeGroups(data.results);
    } catch (error) {
        console.warn('Fetch TV episode groups failed:', error);
        return [];
    }
};

/**
 * Fetches a specific TMDB Episode Group and adapts its sub-groups into app seasons.
 * @param {string} groupId
 * @param {Function} [showMessage]
 * @returns {Promise<{ id: string, name: string, type: number, seasons: Array }|null>}
 */
export const getTvEpisodeGroupDetails = async (groupId, showMessage) => {
    if (!groupId) return null;

    try {
        const response = await fetchWithFallback(`/tv/episode_group/${encodeURIComponent(groupId)}`);
        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            if (showMessage) {
                showMessage(`API Error: ${errorData.error || errorData.status_message || 'Could not fetch episode group details.'}`, 'error');
            }
            return null;
        }
        const data = await response.json();
        return {
            id: String(data.id || groupId),
            name: data.name ? String(data.name).trim() : 'Alternate Grouping',
            type: Number(data.type) || 0,
            seasons: adaptEpisodeGroupToSeasons(data)
        };
    } catch (error) {
        if (showMessage) {
            showMessage('Failed to load episode group. Please check your network connection.', 'error');
        }
        console.error('Fetch TV episode group details error:', error);
        return null;
    }
};

/**
 * Fetches all available posters for a movie or TV show.
 * @param {number} tmdbId - The TMDB ID of the movie or TV show
 * @param {Function} showMessage - Callback to display error messages
 * @param {'movie'|'tv'} [mediaType='movie'] - Media type endpoint to query
 * @returns {Promise<Array|null>} Array of poster paths or null on failure
 */
export const getAllPosters = async (tmdbId, showMessage, mediaType = 'movie') => {
    // TMDB IDs are integers. If it has a decimal, it's a fallback ID generated by our app (usually for legacy TV episodes).
    if (!tmdbId || tmdbId.toString().includes('.')) {
        showMessage('TV show and episode posters are currently not available.', 'error');
        return null;
    }

    const endpointType = mediaType === 'tv' ? 'tv' : 'movie';
    const cacheKey = `${endpointType}:${tmdbId}`;
    if (postersSessionCache.has(cacheKey)) {
        return postersSessionCache.get(cacheKey);
    }

    try {
        const posterResponse = await fetchWithFallback(`/${endpointType}/${tmdbId}/images?include_image_language=null%2Cen`);
        if (!posterResponse.ok) {
            return null;
        }
        
        const data = await posterResponse.json();
        if (data.posters && data.posters.length > 0) {
            const paths = data.posters.map(p => p.file_path);
            postersSessionCache.set(cacheKey, paths);
            return paths;
        } else {
            showMessage('No posters found.', 'error');
            return null;
        }
    } catch (error) {
        console.error(error);
        return null;
    }
};

/**
 * Fetches posters for a specific TV show season, falling back to main TV show posters
 * if TMDB has no season-specific artwork available.
 * @param {number} tmdbId - The TMDB TV series ID
 * @param {number} seasonNumber - The 1-indexed season number
 * @param {Function} showMessage - Callback to display error messages
 * @returns {Promise<Array|null>} Array of poster paths or null on failure
 */
export const getSeasonPosters = async (tmdbId, seasonNumber, showMessage) => {
    if (!tmdbId || seasonNumber === undefined || seasonNumber === null) {
        return null;
    }

    const cacheKey = `tv:${tmdbId}:s${seasonNumber}`;
    if (postersSessionCache.has(cacheKey)) {
        return postersSessionCache.get(cacheKey);
    }

    try {
        const response = await fetchWithFallback(
            `/tv/${tmdbId}/season/${seasonNumber}/images?include_image_language=null%2Cen`
        );
        if (response.ok) {
            const data = await response.json();
            if (Array.isArray(data.posters) && data.posters.length > 0) {
                const paths = data.posters.map(p => p.file_path);
                postersSessionCache.set(cacheKey, paths);
                return paths;
            }
        }
    } catch (error) {
        console.warn('Season poster fetch failed, falling back to show posters:', error);
    }

    // Automatic fallback to main TV show posters when season-specific posters are unavailable
    const fallback = await getAllPosters(tmdbId, showMessage, 'tv');
    if (fallback && fallback.length > 0) {
        postersSessionCache.set(cacheKey, fallback);
    }
    return fallback;
};

/**
 * Fetches a random poster for a movie (legacy function)
 * @param {number} tmdbId - The TMDB ID of the movie
 * @param {Function} showMessage - Callback to display error messages
 * @returns {Promise<string|null>} A random poster path or null on failure
 */
export const listAllPosters = async (tmdbId, showMessage) => {
    const posters = await getAllPosters(tmdbId, showMessage);
    if (posters && posters.length > 0) {
        return posters[Math.floor(Math.random() * posters.length)];
    }
    return null;
};
