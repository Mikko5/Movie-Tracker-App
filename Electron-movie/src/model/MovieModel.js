/**
 * MovieModel - Handles movie-specific state, filtering, sorting, and backward-compatible exports.
 */

import {
    MediaModel,
    API_BASE_URL,
    APP_CLIENT_KEY,
    SEARCH_IMAGE_BASE_URL,
    MOVIE_LIST_IMAGE_BASE_URL,
    PLACEHOLDER_BASE_URL
} from './MediaModel.js';

export {
    API_BASE_URL,
    APP_CLIENT_KEY,
    SEARCH_IMAGE_BASE_URL,
    MOVIE_LIST_IMAGE_BASE_URL,
    PLACEHOLDER_BASE_URL
};

export class MovieModel extends MediaModel {
    constructor() {
        super('movie', 'date-desc', {
            genre: 'all',
            director: 'all',
            year: 'all',
            format: 'all'
        });
    }

    matchesFilters(movie) {
        const { genre, director, year, format } = this.filters;
        const matchesGenre = genre === 'all' || (Array.isArray(movie.genres) && movie.genres.includes(genre));
        const matchesDirector = director === 'all' || (movie.director && movie.director === director);
        const matchesYear = year === 'all' || (movie.release_date && movie.release_date.substring(0, 4) === year);
        const matchesFormat = format === 'all' || (movie.format && movie.format === format);

        return matchesGenre && matchesDirector && matchesYear && matchesFormat;
    }

    compareItems(a, b, sortKey) {
        switch (sortKey) {
            case 'date-desc': {
                const da = a.watchDate || '';
                const db = b.watchDate || '';
                if (db !== da) return db > da ? 1 : -1;
                const ca = a.createdAt || '';
                const cb = b.createdAt || '';
                return cb > ca ? 1 : cb < ca ? -1 : 0;
            }
            case 'date-asc': {
                const da = a.watchDate || '';
                const db = b.watchDate || '';
                if (da !== db) return da > db ? 1 : -1;
                const ca = a.createdAt || '';
                const cb = b.createdAt || '';
                return ca > cb ? 1 : ca < cb ? -1 : 0;
            }
            default:
                return super.compareItems(a, b, sortKey);
        }
    }
}

// Default singleton instance for movies (used by MovieController & LetterboxdController)
export const movieModel = new MovieModel();

// --- Backward-Compatible Function Exports ---

export const getWatchedMovies = () => movieModel.getItems();
export const getMovieToAdd = () => movieModel.getItemToAdd();
export const getCurrentEntryId = () => movieModel.getCurrentEntryId();
export const getCurrentSort = () => movieModel.getCurrentSort();
export const getCurrentFilterGenre = () => movieModel.getFilter('genre');
export const getCurrentFilterDirector = () => movieModel.getFilter('director');
export const getCurrentFilterYear = () => movieModel.getFilter('year');
export const getCurrentFilterFormat = () => movieModel.getFilter('format');

export const setWatchedMovies = (movies) => movieModel.setItems(movies);
export const setMovieToAdd = (movie) => movieModel.setItemToAdd(movie);
export const setCurrentEntryId = (id) => movieModel.setCurrentEntryId(id);
export const setCurrentSort = (sort) => movieModel.setCurrentSort(sort);
export const setCurrentFilterGenre = (genre) => movieModel.setFilter('genre', genre);
export const setCurrentFilterDirector = (director) => movieModel.setFilter('director', director);
export const setCurrentFilterYear = (year) => movieModel.setFilter('year', year);
export const setCurrentFilterFormat = (format) => movieModel.setFilter('format', format);

/**
 * Loads movies from the database and ensures search controls are ready.
 * @param {Function} showMessage - Callback to display messages
 * @param {Object} elements - DOM elements object
 * @returns {Promise<string|null>} The TMDB API key if present, or null
 */
export const loadState = async (showMessage, elements = {}) => {
    const { searchInput, searchBtn } = elements;

    const [movies, tmdbApiKey] = await Promise.all([
        window.electronAPI.invoke('read-json'),
        window.electronAPI.invoke('get-api-key').catch(() => null)
    ]);

    if (Array.isArray(movies)) {
        movieModel.setItems(movies.filter(m => m.media_type !== 'tv'));
    } else {
        movieModel.setItems([]);
        if (movies && movies.error) console.error('Error reading JSON:', movies.error);
    }

    if (searchInput) searchInput.disabled = false;
    if (searchBtn) searchBtn.disabled = false;

    movieModel.resetSortAndFilters();

    return tmdbApiKey || null;
};

/**
 * Legacy full-list save helper (kept for compatibility; controllers prefer granular DB IPC).
 * @param {Function} showMessage
 */
export const saveState = async (showMessage) => {
    const result = await window.electronAPI.invoke('write-json', movieModel.getItems());
    if (result && result.error) {
        showMessage('Failed to save movies.', 'error');
        console.error('Error writing JSON:', result.error);
    }
};

export const addMovie = (movie) => movieModel.addItem(movie);
export const updateMovie = (entryId, movie) => movieModel.updateItem(entryId, movie);
export const deleteMovie = (entryId) => movieModel.deleteItem(entryId);
export const findMovieByEntryId = (entryId) => movieModel.findByEntryId(entryId);
export const getFilteredAndSortedMovies = () => movieModel.getFilteredAndSortedItems();
export const resetFilters = () => movieModel.resetFilters();
