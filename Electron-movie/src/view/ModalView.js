/**
 * ModalView - Handles all modal rendering and display logic for Movies and TV Shows.
 */

import { renderStarsHtml, selectRating, formatDateDMY } from './UIHelpers.js';
import { TV_STATUS_LABELS } from '../model/TvShowModel.js';

// DOM element references
let detailsModal = null;
let detailsModalTitle = null;
let saveBtn = null;
let tvStatusInput = null;
let watchDateInput = null;
let rewatchCheckbox = null;
let commentInput = null;
let formatInput = null;
let customPosterInput = null;
let detailsModalMessageBox = null;

let infoModal = null;
let infoTitle = null;
let infoDirector = null;
let infoGenres = null;
let infoRuntime = null;
let infoDate = null;
let infoRewatch = null;
let infoFormat = null;
let infoFormatP = null;
let infocomment = null;
let infocommentP = null;
let infoTvStatus = null;
let infoFirstAirDate = null;
let infoSeasons = null;
let infoEpisodes = null;
let infoTvRating = null;
let infoTvRatingP = null;
let imdbBtn = null;
let letterboxdBtn = null;
let letterboxdReviewBtn = null;

let deleteConfirmModal = null;
let deleteConfirmMessage = null;
let settingsModal = null;
let backupModal = null;
let searchOverlay = null;

/**
 * Initialize ModalView with DOM elements.
 * @param {Object} elements - Object containing DOM element references
 */
export const initModalView = (elements) => {
    detailsModal = elements.detailsModal;
    detailsModalTitle = elements.detailsModalTitle;
    saveBtn = elements.saveBtn;
    tvStatusInput = elements.tvStatusInput || null;
    watchDateInput = elements.watchDateInput;
    rewatchCheckbox = elements.rewatchCheckbox;
    commentInput = elements.commentInput;
    formatInput = elements.formatInput;
    customPosterInput = elements.customPosterInput;
    detailsModalMessageBox = elements.detailsModalMessageBox;

    infoModal = elements.infoModal;
    infoTitle = elements.infoTitle;
    infoDirector = elements.infoDirector;
    infoGenres = elements.infoGenres;
    infoRuntime = elements.infoRuntime;
    infoDate = elements.infoDate;
    infoRewatch = elements.infoRewatch;
    infoFormat = elements.infoFormat;
    infoFormatP = elements.infoFormatP;
    infocomment = elements.infocomment;
    infocommentP = elements.infocommentP;
    infoTvStatus = elements.infoTvStatus || null;
    infoFirstAirDate = elements.infoFirstAirDate || null;
    infoSeasons = elements.infoSeasons || null;
    infoEpisodes = elements.infoEpisodes || null;
    infoTvRating = elements.infoTvRating || null;
    infoTvRatingP = elements.infoTvRatingP || null;
    imdbBtn = elements.imdbBtn;
    letterboxdBtn = elements.letterboxdBtn;
    letterboxdReviewBtn = elements.letterboxdReviewBtn;

    deleteConfirmModal = elements.deleteConfirmModal;
    deleteConfirmMessage = elements.deleteConfirmMessage || null;
    settingsModal = elements.settingsModal;
    backupModal = elements.backupModal;
    searchOverlay = elements.searchOverlay;
};

/**
 * Shows elements matching the active media scope ('movie' or 'tv') inside a modal and hides the other scope.
 * @param {HTMLElement|null} container
 * @param {boolean} isTv
 */
const applyMediaScope = (container, isTv) => {
    if (!container || typeof container.querySelectorAll !== 'function') return;
    const targetScope = isTv ? 'tv' : 'movie';
    const scopedElements = container.querySelectorAll('[data-media-scope]');
    scopedElements.forEach(el => {
        el.style.display = el.dataset.mediaScope === targetScope ? '' : 'none';
    });
};

/**
 * Opens the details modal for adding or editing a movie or TV show.
 * @param {Object} item The movie or TV show object to add or edit.
 * @param {string|null} [entryId=null] The unique ID of the entry if editing.
 * @param {Array} itemsList - Existing items list for finding saved entry data
 * @returns {Object} The item being added/edited
 */
export const openDetailsModal = (item, entryId, itemsList) => {
    const isTv = Boolean(item && item.media_type === 'tv');
    if (detailsModalMessageBox) {
        detailsModalMessageBox.style.display = 'none';
    }

    applyMediaScope(detailsModal, isTv);

    if (entryId !== null) { // Edit mode
        detailsModalTitle.textContent = `Edit details for: ${item.title}`;
        saveBtn.textContent = 'Save Changes';

        const itemToEdit = Array.isArray(itemsList)
            ? itemsList.find(m => m.entryId === entryId)
            : item;

        if (itemToEdit) {
            const rating = itemToEdit.userRating || '0';
            const stars = Number(rating) > 0
                ? `<div class="rating-stars-card">${renderStarsHtml(Number(rating), true)}</div> <span>(${rating})</span>`
                : 'Select a rating...';
            selectRating(rating.toString(), stars);

            if (isTv) {
                if (tvStatusInput) {
                    tvStatusInput.value = itemToEdit.watchStatus || 'watching';
                }
            } else {
                if (watchDateInput) watchDateInput.value = itemToEdit.watchDate || '';
                if (rewatchCheckbox) rewatchCheckbox.checked = itemToEdit.isRewatch || false;
                if (commentInput) commentInput.value = itemToEdit.comment || '';
                if (formatInput) formatInput.value = itemToEdit.format || '';
            }
            if (customPosterInput) customPosterInput.value = itemToEdit.customPoster || '';
        }
    } else { // Add mode
        detailsModalTitle.textContent = `Add details for: ${item.title}`;
        saveBtn.textContent = 'Add to List';

        selectRating('0', 'Select a rating...');

        if (isTv) {
            if (tvStatusInput) tvStatusInput.value = 'watching';
        } else {
            if (watchDateInput) watchDateInput.value = new Date().toISOString().split('T')[0];
            if (rewatchCheckbox) rewatchCheckbox.checked = false;
            if (commentInput) commentInput.value = '';
            if (formatInput) formatInput.value = '';
        }
        if (customPosterInput) customPosterInput.value = '';
    }

    detailsModal.style.display = 'block';
    return item;
};

/**
 * Closes the details modal.
 */
export const closeDetailsModal = () => {
    if (detailsModal) {
        detailsModal.style.display = 'none';
    }
};

/**
 * Opens the modal to view movie or TV show details.
 * @param {Object} item The movie or TV show object to display.
 */
export const openInfoModal = (item) => {
    const isTv = Boolean(item && item.media_type === 'tv');
    applyMediaScope(infoModal, isTv);

    infoTitle.textContent = item.title;
    infoGenres.textContent = item.genres && item.genres.length > 0 ? item.genres.join(', ') : 'N/A';

    if (isTv) {
        if (infoTvStatus) {
            const statusKey = item.watchStatus || 'want_to_watch';
            infoTvStatus.textContent = '';
            const badge = document.createElement('span');
            badge.className = `status-badge status-badge--${statusKey}`;
            badge.textContent = TV_STATUS_LABELS[statusKey] || 'N/A';
            infoTvStatus.appendChild(badge);
        }
        if (infoFirstAirDate) {
            infoFirstAirDate.textContent = item.first_air_date ? formatDateDMY(item.first_air_date) : 'N/A';
        }
        if (infoSeasons) {
            infoSeasons.textContent = item.number_of_seasons !== null && item.number_of_seasons !== undefined
                ? String(item.number_of_seasons)
                : 'N/A';
        }
        if (infoEpisodes) {
            infoEpisodes.textContent = item.number_of_episodes !== null && item.number_of_episodes !== undefined
                ? String(item.number_of_episodes)
                : 'N/A';
        }
        if (infoTvRating && infoTvRatingP) {
            if (item.userRating && item.userRating > 0) {
                infoTvRating.innerHTML = `<div class="rating-stars-card">${renderStarsHtml(item.userRating, true)}</div> <span class="info-rating-number">(${item.userRating})</span>`;
                infoTvRatingP.style.display = '';
            } else {
                infoTvRating.innerHTML = '';
                infoTvRatingP.style.display = 'none';
            }
        }

        // IMDb link only for TV shows (hidden if TMDB has no imdb_id for this show)
        if (imdbBtn) {
            if (item.imdb_id) {
                imdbBtn.style.display = 'inline-block';
                imdbBtn.onclick = () => {
                    window.electronAPI.send('open-external-link', `https://www.imdb.com/title/${item.imdb_id}`);
                };
            } else {
                imdbBtn.style.display = 'none';
                imdbBtn.onclick = null;
            }
        }
        if (letterboxdBtn) {
            letterboxdBtn.style.display = 'none';
            letterboxdBtn.onclick = null;
        }
        if (letterboxdReviewBtn) {
            letterboxdReviewBtn.style.display = 'none';
            letterboxdReviewBtn.onclick = null;
        }
        if (infoFormatP) infoFormatP.style.display = 'none';
        if (infocommentP) infocommentP.style.display = 'none';
    } else {
        infoDirector.textContent = item.director || 'N/A';
        infoRuntime.textContent = item.runtime ? `${item.runtime} min` : 'N/A';
        infoDate.textContent = item.watchDate || 'N/A';
        infoRewatch.textContent = item.isRewatch ? 'Yes' : 'No';

        if (imdbBtn) {
            imdbBtn.style.display = '';
            imdbBtn.onclick = () => {
                window.electronAPI.send('open-external-link', `https://www.imdb.com/title/${item.imdb_id}`);
            };
        }
        if (letterboxdBtn) {
            letterboxdBtn.style.display = '';
            letterboxdBtn.onclick = () => {
                window.electronAPI.send('open-external-link', getLetterboxdMovieUrl(item));
            };
        }

        if (letterboxdReviewBtn) {
            if (item.letterboxdUrl) {
                letterboxdReviewBtn.style.display = 'inline-block';
                letterboxdReviewBtn.onclick = () => {
                    window.electronAPI.send('open-external-link', item.letterboxdUrl);
                };
            } else {
                letterboxdReviewBtn.style.display = 'none';
                letterboxdReviewBtn.onclick = null;
            }
        }

        if (item.format) {
            infoFormat.textContent = item.format;
            infoFormatP.style.display = 'block';
        } else {
            infoFormatP.style.display = 'none';
        }

        if (item.comment) {
            infocomment.textContent = item.comment;
            infocommentP.style.display = 'block';
        } else {
            infocommentP.style.display = 'none';
        }
    }

    infoModal.style.display = 'block';
};

/**
 * Closes the media info modal.
 */
export const closeInfoModal = () => {
    if (infoModal) {
        infoModal.style.display = 'none';
    }
};

/**
 * Shows the delete confirmation modal with optional media-specific message.
 * @param {string|null} [message=null]
 */
export const showDeleteConfirmModal = (message = null) => {
    if (deleteConfirmMessage && message) {
        deleteConfirmMessage.textContent = message;
    }
    if (deleteConfirmModal) {
        deleteConfirmModal.style.display = 'block';
    }
};

/**
 * Hides the delete confirmation modal.
 */
export const hideDeleteConfirmModal = () => {
    if (deleteConfirmModal) {
        deleteConfirmModal.style.display = 'none';
    }
};

export const showSettingsModal = () => {
    if (settingsModal) {
        settingsModal.style.display = 'block';
    }
};

export const hideSettingsModal = () => {
    if (settingsModal) {
        settingsModal.style.display = 'none';
    }
};

export const showBackupModal = () => {
    if (backupModal) {
        backupModal.style.display = 'block';
    }
};

export const hideBackupModal = () => {
    if (backupModal) {
        backupModal.style.display = 'none';
    }
};

export const showSearchOverlay = () => {
    if (searchOverlay) {
        searchOverlay.classList.remove('search-overlay-hidden');
        searchOverlay.classList.add('search-overlay-visible');
    }
};

export const hideSearchOverlay = () => {
    if (searchOverlay) {
        searchOverlay.classList.remove('search-overlay-visible');
        searchOverlay.classList.add('search-overlay-hidden');
    }
};

export const isSearchOverlayVisible = () => {
    return searchOverlay && searchOverlay.classList.contains('search-overlay-visible');
};

export const isDetailsModalVisible = () => {
    return detailsModal && detailsModal.style.display === 'block';
};

export const isInfoModalVisible = () => {
    return infoModal && infoModal.style.display === 'block';
};

export const isDeleteConfirmModalVisible = () => {
    return deleteConfirmModal && deleteConfirmModal.style.display === 'block';
};

export const isSettingsModalVisible = () => {
    return settingsModal && settingsModal.style.display === 'block';
};

export const isBackupModalVisible = () => {
    return backupModal && backupModal.style.display === 'block';
};

/**
 * Gets form data from the details modal (supports both Movies and TV Shows).
 * @returns {Object} Form data
 */
export const getDetailsFormData = () => {
    const ratingEl = document.getElementById('rating-value');
    return {
        userRating: ratingEl ? parseFloat(ratingEl.value) : 0,
        watchDate: watchDateInput ? watchDateInput.value : '',
        isRewatch: rewatchCheckbox ? rewatchCheckbox.checked : false,
        comment: commentInput ? commentInput.value.trim() : '',
        format: formatInput ? formatInput.value.trim() : '',
        customPoster: customPosterInput ? customPosterInput.value.trim() : '',
        watchStatus: tvStatusInput ? tvStatusInput.value : ''
    };
};

export const setCustomPosterInput = (value) => {
    if (customPosterInput) {
        customPosterInput.value = value;
    }
};

/**
 * Resolves the official Letterboxd movie page URL using TMDb / IMDb redirect routes.
 * @param {Object} movie
 * @returns {string} Letterboxd URL
 */
export const getLetterboxdMovieUrl = (movie) => {
    if (!movie) return 'https://letterboxd.com';
    const tmdbId = movie.id || movie.tmdbId;
    if (tmdbId) {
        return `https://letterboxd.com/tmdb/${tmdbId}/`;
    }
    if (movie.imdb_id) {
        return `https://letterboxd.com/imdb/${movie.imdb_id}/`;
    }
    if (movie.letterboxdUrl) {
        const filmSlugMatch = movie.letterboxdUrl.match(/\/film\/([^/]+)/);
        if (filmSlugMatch) {
            return `https://letterboxd.com/film/${filmSlugMatch[1]}/`;
        }
    }
    return `https://letterboxd.com/search/films/${encodeURIComponent(movie.title || '')}/`;
};
