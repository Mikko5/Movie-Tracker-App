/**
 * MovieListView - Handles rendering of movie & TV show cards, filters, status pills, and search results.
 */

import { MOVIE_LIST_IMAGE_BASE_URL, SEARCH_IMAGE_BASE_URL, PLACEHOLDER_BASE_URL } from '../model/MovieModel.js';
import { TV_STATUS_LABELS } from '../model/TvShowModel.js';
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
let tvStatusPills = null;

// Progressive viewport rendering state
const INITIAL_RENDER_COUNT = 60;
const CHUNK_RENDER_SIZE = 60;
let activeMoviesList = [];
let renderedCount = 0;
let listObserver = null;
let listSentinel = null;

const STATUS_PILL_LABELS = {
    all: 'All',
    watching: 'Watching',
    watched: 'Watched',
    want_to_watch: 'Want to Watch',
    paused: 'Paused',
    dropped: 'Dropped'
};

/**
 * Initialize MovieListView with DOM elements.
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
    tvStatusPills = elements.tvStatusPills || null;
};

/**
 * Updates 1-click TV status pill active state and optional counts.
 * @param {string} activeStatus
 * @param {Object|null} statusCounts
 */
export const renderStatusPills = (activeStatus = 'all', statusCounts = null) => {
    if (!tvStatusPills) return;
    const pills = tvStatusPills.querySelectorAll('.status-pill');
    pills.forEach(pill => {
        const statusKey = pill.dataset.status || 'all';
        const isCurrent = statusKey === activeStatus;
        pill.classList.toggle('active', isCurrent);
        pill.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');

        const baseLabel = STATUS_PILL_LABELS[statusKey] || statusKey;
        if (statusCounts && typeof statusCounts[statusKey] === 'number') {
            const count = statusCounts[statusKey];
            // Hide unused status filter pills (count === 0); always keep "Watching" and "All" visible
            pill.style.display = (statusKey === 'all' || statusKey === 'watching' || count > 0) ? '' : 'none';
            pill.textContent = '';
            pill.appendChild(document.createTextNode(`${baseLabel} `));
            const countSpan = document.createElement('span');
            countSpan.className = 'status-pill-count';
            countSpan.textContent = String(count);
            pill.appendChild(countSpan);
        } else {
            pill.style.display = '';
            pill.textContent = baseLabel;
        }
    });
};

/**
 * Populates all filter dropdowns (and TV status pills) based on the current media list.
 * @param {Array} mediaItems - The array of movies or TV shows
 * @param {Object} currentFilters - Current filter values
 * @param {Object} [options={}] - Optional mediaType and statusCounts
 */
export const renderFilters = (mediaItems, currentFilters, options = {}) => {
    const { mediaType = 'movie', statusCounts = null } = options;

    if (filterPanel && filterPanel.style.display !== 'none') {
        filterPanel.style.display = 'block';
    }

    const genres = new Set();
    const directors = new Set();
    const years = new Set();
    const formats = new Set();

    mediaItems.forEach(item => {
        if (item.genres) {
            item.genres.forEach(genre => genres.add(genre));
        }
        if (mediaType !== 'tv' && item.director) {
            directors.add(item.director);
        }
        const dateStr = mediaType === 'tv'
            ? (item.first_air_date || '')
            : (item.release_date || '');
        if (dateStr) {
            years.add(dateStr.substring(0, 4));
        }
        if (mediaType !== 'tv' && item.format) {
            formats.add(item.format);
        }
    });

    // Populate Genre Filter
    if (filterGenreSelect) {
        filterGenreSelect.innerHTML = '<option value="all">All Genres</option>';
        Array.from(genres).sort().forEach(genre => {
            const option = document.createElement('option');
            option.value = genre;
            option.textContent = genre;
            filterGenreSelect.appendChild(option);
        });
        filterGenreSelect.value = currentFilters.genre || 'all';
    }

    // Populate Director Filter (Movies)
    if (filterDirectorSelect && mediaType !== 'tv') {
        filterDirectorSelect.innerHTML = '<option value="all">All Directors</option>';
        Array.from(directors).sort().forEach(director => {
            const option = document.createElement('option');
            option.value = director;
            option.textContent = director;
            filterDirectorSelect.appendChild(option);
        });
        filterDirectorSelect.value = currentFilters.director || 'all';
    }

    // Populate Year Filter
    if (filterYearSelect) {
        filterYearSelect.innerHTML = '<option value="all">All Years</option>';
        Array.from(years)
            .sort((a, b) => b - a)
            .forEach(year => {
                const option = document.createElement('option');
                option.value = year;
                option.textContent = year;
                filterYearSelect.appendChild(option);
            });
        filterYearSelect.value = currentFilters.year || 'all';
    }

    // Populate Format Filter (Movies)
    if (filterFormatSelect && mediaType !== 'tv') {
        filterFormatSelect.innerHTML = '<option value="all">All Formats</option>';
        Array.from(formats).sort().forEach(format => {
            const option = document.createElement('option');
            option.value = format;
            option.textContent = format;
            filterFormatSelect.appendChild(option);
        });
        filterFormatSelect.value = currentFilters.format || 'all';
    }

    // Update 1-click Status Pills (TV Shows)
    if (mediaType === 'tv') {
        renderStatusPills(currentFilters.status || 'all', statusCounts);
    }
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
 * Builds a DocumentFragment containing media cards for slice [startIndex, endIndex).
 */
const buildMovieCardsFragment = (items, startIndex, endIndex, starTemplateCache, getComposite = null) => {
    const fragment = document.createDocumentFragment();

    for (let i = startIndex; i < endIndex; i++) {
        const item = items[i];
        const isTv = item.media_type === 'tv';
        const composite = isTv && typeof getComposite === 'function' ? getComposite(item) : null;

        const card = document.createElement('li');
        card.classList.add('movie-card');
        if (isTv) card.classList.add('tv-card');
        card.dataset.entryId = item.entryId;

        const yearDateStr = isTv ? item.first_air_date : item.release_date;
        const releaseYear = yearDateStr ? yearDateStr.substring(0, 4) : 'N/A';

        const customPosterUrl = resolvePosterUrl(item.customPoster);
        const originalPosterUrl = resolvePosterUrl(item.poster_path);
        const placeholderUrl = `${PLACEHOLDER_BASE_URL}/300x450/303030/dcdcdc?text=${encodeURIComponent(item.title || '')}`;

        const posterUrls = [customPosterUrl, originalPosterUrl, placeholderUrl].filter(Boolean);
        const img = createPosterImage(posterUrls, `Poster for ${item.title || ''}`);

        const infoDiv = document.createElement('div');
        infoDiv.className = 'movie-info';

        const titleEl = document.createElement('h3');
        titleEl.className = 'movie-card-title';
        titleEl.textContent = item.title || '';

        const yearEl = document.createElement('p');
        yearEl.className = 'movie-card-year';
        yearEl.textContent = releaseYear;

        const detailsDiv = document.createElement('div');
        detailsDiv.className = 'movie-card-details';

        if (isTv) {
            const leftStack = document.createElement('div');
            leftStack.className = 'tv-card-meta-stack';

            const statusKey = item.watchStatus || 'want_to_watch';
            const badgeSpan = document.createElement('span');
            badgeSpan.className = `status-badge status-badge--${statusKey}`;
            badgeSpan.textContent = TV_STATUS_LABELS[statusKey] || statusKey;
            leftStack.appendChild(badgeSpan);

            const progress = composite ? composite.getProgress() : null;
            if (progress && progress.total > 0) {
                const progressSpan = document.createElement('span');
                progressSpan.className = 'tv-card-progress';
                progressSpan.textContent = `${progress.completed}/${progress.total} Seasons`;
                leftStack.appendChild(progressSpan);
            }

            detailsDiv.appendChild(leftStack);
        } else {
            const watchDate = item.watchDate ? formatDateDMY(item.watchDate) : 'N/A';
            const dateSpan = document.createElement('span');
            dateSpan.className = 'movie-card-date';
            dateSpan.textContent = watchDate;
            detailsDiv.appendChild(dateSpan);
        }

        const effectiveRating = isTv && composite ? composite.getRating() : (item.userRating || 0);
        const ratingDiv = document.createElement('div');
        ratingDiv.className = 'rating-stars-card';
        if (effectiveRating > 0) {
            let cachedStars = starTemplateCache.get(effectiveRating);
            if (!cachedStars) {
                const tpl = document.createElement('div');
                tpl.innerHTML = renderStarsHtml(effectiveRating, true);
                cachedStars = tpl;
                starTemplateCache.set(effectiveRating, cachedStars);
            }
            ratingDiv.append(...Array.from(cachedStars.childNodes, n => n.cloneNode(true)));
        } else {
            ratingDiv.style.height = '1.2rem';
        }

        detailsDiv.appendChild(ratingDiv);
        infoDiv.appendChild(titleEl);
        infoDiv.appendChild(yearEl);
        infoDiv.appendChild(detailsDiv);

        card.appendChild(img);
        card.appendChild(infoDiv);

        fragment.appendChild(card);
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
 * Renders the movies or TV shows from the array to the DOM.
 * Uses viewport-first incremental rendering for large libraries (> 60 items).
 * @param {Array} movies - Filtered and sorted media array
 * @param {Object} [options={}] - Render options
 * @param {boolean} [options.preserveScroll=false] - Whether to preserve current scroll position
 * @param {string} [options.emptyMessage] - Empty state message
 */
export const renderMovies = (movies, options = {}) => {
    const {
        preserveScroll = false,
        emptyMessage = 'No movies match the current filter/sort options.',
        getComposite = null
    } = options;
    const prevScrollY = (preserveScroll && typeof window !== 'undefined')
        ? (window.scrollY || (document.documentElement && document.documentElement.scrollTop) || 0)
        : 0;
    const prevRenderedCount = preserveScroll ? renderedCount : 0;

    cleanupListObserver();

    if (movieList && preserveScroll && movieList.offsetHeight > 0) {
        movieList.style.minHeight = `${movieList.offsetHeight}px`;
    }

    if (movies.length === 0) {
        activeMoviesList = [];
        renderedCount = 0;
        const p = document.createElement('p');
        p.className = 'empty-list-message';
        p.style.gridColumn = '1 / -1';
        p.style.textAlign = 'center';
        p.textContent = emptyMessage;
        movieList.innerHTML = '';
        movieList.appendChild(p);
        if (movieList) movieList.style.minHeight = '';
        return;
    }

    activeMoviesList = movies;
    const starTemplateCache = new Map();
    const supportsIncremental = typeof IntersectionObserver !== 'undefined' && movies.length > INITIAL_RENDER_COUNT;
    const initialCount = supportsIncremental
        ? Math.min(movies.length, Math.max(INITIAL_RENDER_COUNT, prevRenderedCount))
        : movies.length;

    const fragment = buildMovieCardsFragment(movies, 0, initialCount, starTemplateCache, getComposite);
    renderedCount = initialCount;

    if (movieList.replaceChildren) {
        movieList.replaceChildren(fragment);
    } else {
        movieList.innerHTML = '';
        movieList.appendChild(fragment);
    }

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
            const nextFragment = buildMovieCardsFragment(activeMoviesList, renderedCount, nextEnd, starTemplateCache, getComposite);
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

    if (movieList) {
        movieList.style.minHeight = '';
    }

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
 * Renders adapted search results (movies or TV shows) to the DOM.
 * Shows an "Edit" button when `item.existingEntryId` is present.
 * @param {Array} results - Adapted or raw search result items
 * @param {string} searchValue - Current search input value
 */
export const renderSearchResults = (results, searchValue = '') => {
    searchResultsContainer.innerHTML = '';
    if (results.length === 0 && searchValue.trim() !== '') {
        searchResultsContainer.innerHTML = '<p style="text-align: center; color: #aaa;">No results found. Try a different title.</p>';
        return;
    }

    results.forEach(item => {
        const resultItem = document.createElement('li');
        resultItem.classList.add('search-result-item');

        const title = item.title || item.name || '';
        const dateStr = item.date || item.release_date || item.first_air_date || '';
        const placeholderUrl = `${PLACEHOLDER_BASE_URL}/92x138/303030/dcdcdc?text=${encodeURIComponent(title)}`;
        const posterUrls = item.poster_path
            ? [`${SEARCH_IMAGE_BASE_URL}${item.poster_path}`, placeholderUrl]
            : [placeholderUrl];

        const img = createPosterImage(posterUrls, `Poster for ${title}`);

        const resultInfo = document.createElement('div');
        resultInfo.className = 'result-info';

        const titleEl = document.createElement('h4');
        titleEl.textContent = title;

        const yearEl = document.createElement('p');
        yearEl.textContent = dateStr ? dateStr.substring(0, 4) : 'N/A';

        resultInfo.appendChild(titleEl);
        resultInfo.appendChild(yearEl);

        const actionBtn = document.createElement('button');
        actionBtn.dataset.tmdbId = String(item.id);
        if (item.existingEntryId) {
            actionBtn.className = 'edit-existing-btn';
            actionBtn.dataset.existingEntryId = String(item.existingEntryId);
            actionBtn.textContent = 'Open';
        } else {
            actionBtn.className = 'add-btn';
            actionBtn.textContent = 'Add';
        }

        resultItem.appendChild(img);
        resultItem.appendChild(resultInfo);
        resultItem.appendChild(actionBtn);

        searchResultsContainer.appendChild(resultItem);
    });
};

/**
 * Clears the search results container.
 */
export const clearSearchResults = () => {
    if (searchResultsContainer) {
        searchResultsContainer.innerHTML = '';
    }
};
