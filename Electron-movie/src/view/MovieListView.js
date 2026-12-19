/**
 * MovieListView - Handles rendering of movie cards, filters, and search results
 */

import { MOVIE_LIST_IMAGE_BASE_URL, SEARCH_IMAGE_BASE_URL, PLACEHOLDER_BASE_URL } from '../model/MovieModel.js';
import { renderStarsHtml, createPosterImage, formatDateDMY } from './UIHelpers.js';

// DOM element references
let movieList = null;
let searchResultsContainer = null;
let filterGenreSelect = null;
let filterDirectorSelect = null;
let filterYearSelect = null;
let filterFormatSelect = null;
let filterPanel = null;
let sortSelect = null;

// Progressive viewport rendering state
const INITIAL_RENDER_COUNT = 60;
const CHUNK_RENDER_SIZE = 60;
let activeMoviesList = [];
let renderedCount = 0;
let listObserver = null;
let listSentinel = null;

/**
 * Initialize MovieListView with DOM elements
 * @param {Object} elements - Object containing DOM element references
 */
export const initMovieListView = (elements) => {
    movieList = elements.movieList;
    searchResultsContainer = elements.searchResultsContainer;
    filterGenreSelect = elements.filterGenreSelect;
    filterDirectorSelect = elements.filterDirectorSelect;
    filterYearSelect = elements.filterYearSelect;
    filterFormatSelect = elements.filterFormatSelect;
    filterPanel = elements.filterPanel;
    sortSelect = elements.sortSelect;
};

/**
 * Populates all filter dropdowns based on the current movie list.
 * @param {Array} watchedMovies - The array of watched movies
 * @param {Object} currentFilters - Current filter values
 */
export const renderFilters = (watchedMovies, currentFilters) => {
    if (filterPanel && filterPanel.style.display !== 'none') {
        filterPanel.style.display = 'block';
    }

    const genres = new Set();
    const directors = new Set();
    const years = new Set();
    const formats = new Set();

    watchedMovies.forEach(movie => {
        if (movie.genres) {
            movie.genres.forEach(genre => genres.add(genre));
        }
        if (movie.director) {
            directors.add(movie.director);
        }
        if (movie.release_date) {
            years.add(movie.release_date.substring(0, 4));
        }
        if (movie.format) {
            formats.add(movie.format);
        }
    });

    // Populate Genre Filter
    filterGenreSelect.innerHTML = '<option value="all">All Genres</option>';
    Array.from(genres).sort().forEach(genre => {
        const option = document.createElement('option');
        option.value = genre;
        option.textContent = genre;
        filterGenreSelect.appendChild(option);
    });
    filterGenreSelect.value = currentFilters.genre;

    // Populate Director Filter
    filterDirectorSelect.innerHTML = '<option value="all">All Directors</option>';
    Array.from(directors).sort().forEach(director => {
        const option = document.createElement('option');
        option.value = director;
        option.textContent = director;
        filterDirectorSelect.appendChild(option);
    });
    filterDirectorSelect.value = currentFilters.director;

    // Populate Year Filter
    filterYearSelect.innerHTML = '<option value="all">All Years</option>';
    Array.from(years)
        .sort((a, b) => b - a)
        .forEach(year => {
            const option = document.createElement('option');
            option.value = year;
            option.textContent = year;
            filterYearSelect.appendChild(option);
        });
    filterYearSelect.value = currentFilters.year;

    // Populate Format Filter
    filterFormatSelect.innerHTML = '<option value="all">All Formats</option>';
    Array.from(formats).sort().forEach(format => {
        const option = document.createElement('option');
        option.value = format;
        option.textContent = format;
        filterFormatSelect.appendChild(option);
    });
    filterFormatSelect.value = currentFilters.format;
};

/**
 * Helper to resolve poster URL (supports both full https:// URLs and TMDB relative paths).
 */
const resolvePosterUrl = (poster) => {
    if (!poster) return null;
    if (/^https?:\/\//i.test(poster)) return poster;
    return `${MOVIE_LIST_IMAGE_BASE_URL}${poster}`;
};

/**
 * Builds a DocumentFragment containing movie cards for slice [startIndex, endIndex).
 */
const buildMovieCardsFragment = (movies, startIndex, endIndex, starTemplateCache) => {
    const fragment = document.createDocumentFragment();

    for (let i = startIndex; i < endIndex; i++) {
        const movie = movies[i];
        const movieCard = document.createElement('li');
        movieCard.classList.add('movie-card');
        movieCard.dataset.entryId = movie.entryId;

        const watchDate = movie.watchDate ? formatDateDMY(movie.watchDate) : 'N/A';
        const releaseYear = movie.release_date ? movie.release_date.substring(0, 4) : 'N/A';

        const customPosterUrl = resolvePosterUrl(movie.customPoster);
        const originalPosterUrl = resolvePosterUrl(movie.poster_path);
        const placeholderUrl = `${PLACEHOLDER_BASE_URL}/300x450/303030/dcdcdc?text=${encodeURIComponent(movie.title || '')}`;

        const posterUrls = [customPosterUrl, originalPosterUrl, placeholderUrl].filter(Boolean);
        const img = createPosterImage(posterUrls, `Poster for ${movie.title || ''}`);

        const infoDiv = document.createElement('div');
        infoDiv.className = 'movie-info';

        const titleEl = document.createElement('h3');
        titleEl.className = 'movie-card-title';
        titleEl.textContent = movie.title || '';

        const yearEl = document.createElement('p');
        yearEl.className = 'movie-card-year';
        yearEl.textContent = releaseYear;

        const detailsDiv = document.createElement('div');
        detailsDiv.className = 'movie-card-details';

        const dateSpan = document.createElement('span');
        dateSpan.className = 'movie-card-date';
        dateSpan.textContent = watchDate;

        const ratingDiv = document.createElement('div');
        ratingDiv.className = 'rating-stars-card';
        if (movie.userRating) {
            let cachedStars = starTemplateCache.get(movie.userRating);
            if (!cachedStars) {
                const tpl = document.createElement('div');
                tpl.innerHTML = renderStarsHtml(movie.userRating, true);
                cachedStars = tpl;
                starTemplateCache.set(movie.userRating, cachedStars);
            }
            ratingDiv.append(...Array.from(cachedStars.childNodes, n => n.cloneNode(true)));
        } else {
            ratingDiv.style.height = '1.2rem';
        }

        detailsDiv.appendChild(dateSpan);
        detailsDiv.appendChild(ratingDiv);
        infoDiv.appendChild(titleEl);
        infoDiv.appendChild(yearEl);
        infoDiv.appendChild(detailsDiv);

        movieCard.appendChild(img);
        movieCard.appendChild(infoDiv);

        fragment.appendChild(movieCard);
    }

    return fragment;
};

/**
 * Disconnects any active IntersectionObserver for incremental rendering.
 */
const cleanupListObserver = () => {
    if (listObserver) {
        listObserver.disconnect();
        listObserver = null;
    }
    if (listSentinel && listSentinel.parentNode) {
        listSentinel.parentNode.removeChild(listSentinel);
    }
    listSentinel = null;
};

/**
 * Renders the movies from the array to the DOM.
 * Uses viewport-first incremental rendering for large libraries (> 60 movies)
 * so initial app open paints in milliseconds while scrolling loads more seamlessly.
 * @param {Array} movies - Filtered and sorted movies array
 * @param {Object} [options={}] - Render options
 * @param {boolean} [options.preserveScroll=false] - Whether to preserve current scroll position
 */
export const renderMovies = (movies, options = {}) => {
    const { preserveScroll = false } = options;
    const prevScrollY = (preserveScroll && typeof window !== 'undefined')
        ? (window.scrollY || (document.documentElement && document.documentElement.scrollTop) || 0)
        : 0;
    const prevRenderedCount = preserveScroll ? renderedCount : 0;

    cleanupListObserver();

    // Prevent container height collapse during re-rendering
    if (movieList && preserveScroll && movieList.offsetHeight > 0) {
        movieList.style.minHeight = `${movieList.offsetHeight}px`;
    }

    if (movies.length === 0) {
        activeMoviesList = [];
        renderedCount = 0;
        movieList.innerHTML = `<p style="text-align: center; color: #aaa;">No movies match the current filter/sort options.</p>`;
        if (movieList) movieList.style.minHeight = '';
        return;
    }

    activeMoviesList = movies;
    const starTemplateCache = new Map();
    const supportsIncremental = typeof IntersectionObserver !== 'undefined' && movies.length > INITIAL_RENDER_COUNT;
    const initialCount = supportsIncremental
        ? Math.min(movies.length, Math.max(INITIAL_RENDER_COUNT, prevRenderedCount))
        : movies.length;

    const fragment = buildMovieCardsFragment(movies, 0, initialCount, starTemplateCache);
    renderedCount = initialCount;

    if (movieList.replaceChildren) {
        movieList.replaceChildren(fragment);
    } else {
        movieList.innerHTML = '';
        movieList.appendChild(fragment);
    }

    // Attach IntersectionObserver sentinel for seamless loading of remaining chunks
    if (supportsIncremental && renderedCount < movies.length) {
        listSentinel = document.createElement('li');
        listSentinel.className = 'movie-list-sentinel';
        listSentinel.setAttribute('aria-hidden', 'true');
        listSentinel.style.height = '1px';
        listSentinel.style.gridColumn = '1 / -1';
        movieList.appendChild(listSentinel);

        listObserver = new IntersectionObserver((entries) => {
            if (!entries.some(e => e.isIntersecting)) return;
            if (renderedCount >= activeMoviesList.length) {
                cleanupListObserver();
                return;
            }
            const nextEnd = Math.min(renderedCount + CHUNK_RENDER_SIZE, activeMoviesList.length);
            const nextFragment = buildMovieCardsFragment(activeMoviesList, renderedCount, nextEnd, starTemplateCache);
            renderedCount = nextEnd;
            if (listSentinel && listSentinel.parentNode === movieList) {
                movieList.insertBefore(nextFragment, listSentinel);
            } else {
                movieList.appendChild(nextFragment);
            }
            if (renderedCount >= activeMoviesList.length) {
                cleanupListObserver();
            }
        }, { rootMargin: '800px 0px' });

        listObserver.observe(listSentinel);
    }

    // Reset minHeight lock
    if (movieList) {
        movieList.style.minHeight = '';
    }

    // Restore scroll position
    if (preserveScroll && prevScrollY > 0 && typeof window !== 'undefined' && window.scrollTo) {
        window.scrollTo({ top: prevScrollY, behavior: 'instant' });
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => {
                window.scrollTo({ top: prevScrollY, behavior: 'instant' });
            });
        }
    }
};

/**
 * Renders search results to the DOM.
 * @param {Array} results The array of movie results from the API.
 * @param {string} searchValue Current search input value
 */
export const renderSearchResults = (results, searchValue = '') => {
    searchResultsContainer.innerHTML = '';
    if (results.length === 0 && searchValue.trim() !== '') {
        searchResultsContainer.innerHTML = `<p style="text-align: center; color: #aaa;">No results found. Try a different title.</p>`;
        return;
    }

    results.forEach(movie => {
        const resultItem = document.createElement('li');
        resultItem.classList.add('search-result-item');
        const placeholderUrl = `${PLACEHOLDER_BASE_URL}/92x138/303030/dcdcdc?text=${encodeURIComponent(movie.title || '')}`;
        const posterUrls = movie.poster_path
            ? [`${SEARCH_IMAGE_BASE_URL}${movie.poster_path}`, placeholderUrl]
            : [placeholderUrl];

        const img = createPosterImage(posterUrls, `Poster for ${movie.title || ''}`);

        const resultInfo = document.createElement('div');
        resultInfo.className = 'result-info';

        const titleEl = document.createElement('h4');
        titleEl.textContent = movie.title || '';

        const yearEl = document.createElement('p');
        yearEl.textContent = movie.release_date ? movie.release_date.substring(0, 4) : 'N/A';

        resultInfo.appendChild(titleEl);
        resultInfo.appendChild(yearEl);

        const addBtn = document.createElement('button');
        addBtn.className = 'add-btn';
        addBtn.dataset.tmdbId = String(movie.id);
        addBtn.textContent = 'Add';

        resultItem.appendChild(img);
        resultItem.appendChild(resultInfo);
        resultItem.appendChild(addBtn);

        searchResultsContainer.appendChild(resultItem);
    });
};

/**
 * Clears the search results container
 */
export const clearSearchResults = () => {
    if (searchResultsContainer) {
        searchResultsContainer.innerHTML = '';
    }
};
