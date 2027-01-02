/**
 * App Entry Point - Bootstraps MVC layers through the AppController Facade.
 */

import * as UIHelpers from './view/UIHelpers.js';
import * as MovieListView from './view/MovieListView.js';
import * as ModalView from './view/ModalView.js';
import * as SeasonListView from './view/SeasonListView.js';
import * as TvNewsView from './view/TvNewsView.js';
import * as PosterGridView from './view/PosterGridView.js';
import * as AppController from './controller/AppController.js';
import * as TvNewsController from './controller/TvNewsController.js';
import * as SearchController from './controller/SearchController.js';
import * as FilterController from './controller/FilterController.js';
import * as LetterboxdController from './controller/LetterboxdController.js';
import * as ModalManager from './controller/ModalManager.js';

/**
 * Gets all DOM element references.
 * @returns {Object} Object containing all DOM element references
 */
const getDOMElements = () => {
    return {
        // Navigation tabs & TV Updates modal
        mediaTabButtons: Array.from(document.querySelectorAll('.media-tab-btn')),
        tvNewsTabBadge: document.getElementById('tv-news-tab-badge'),
        tvNewsBtn: document.getElementById('tv-news-btn'),
        tvNewsBtnCount: document.getElementById('tv-news-btn-count'),
        tvNewsModal: document.getElementById('tv-news-modal'),
        tvNewsModalCount: document.getElementById('tv-news-modal-count'),
        tvNewsDismissAllBtn: document.getElementById('tv-news-dismiss-all-btn'),
        tvNewsCloseBtn: document.querySelector('.tv-news-close-btn'),
        tvNewsModalBody: document.getElementById('tv-news-modal-body'),

        // Message boxes
        messageBox: document.getElementById('message-box'),
        detailsModalMessageBox: document.getElementById('modal-message-box'),

        // Rating dropdown
        ratingValue: document.getElementById('rating-value'),
        ratingText: document.getElementById('rating-text'),
        ratingContainer: document.querySelector('.custom-select-container'),
        ratingOptions: document.getElementById('rating-options'),
        ratingTrigger: document.getElementById('rating-trigger'),

        // Media list
        movieList: document.getElementById('movie-list'),

        // Search
        searchInput: document.getElementById('search-input'),
        searchBtn: document.getElementById('search-btn'),
        searchResultsContainer: document.getElementById('search-results'),
        searchOverlay: document.getElementById('search-overlay'),
        openSearchBtn: document.getElementById('open-search-btn'),
        closeSearchBtn: document.getElementById('close-search-btn'),

        // Filters & TV Status Pills
        tvStatusPills: document.getElementById('tv-status-pills'),
        filterToggleBtn: document.getElementById('filter-toggle-btn'),
        filterPanel: document.getElementById('filter-panel'),
        sortSelect: document.getElementById('sort-select'),
        filterGenreSelect: document.getElementById('filter-genre-select'),
        filterDirectorSelect: document.getElementById('filter-director-select'),
        filterDirectorGroup: document.getElementById('filter-director-group'),
        filterYearSelect: document.getElementById('filter-year-select'),
        filterYearLabel: document.getElementById('filter-year-label'),
        filterFormatSelect: document.getElementById('filter-format-select'),
        filterFormatGroup: document.getElementById('filter-format-group'),
        resetFiltersBtn: document.getElementById('reset-filters-btn'),

        // Details modal
        detailsModal: document.getElementById('movie-details-modal'),
        detailsModalTitle: document.getElementById('modal-movie-title'),
        detailsForm: document.getElementById('details-form'),
        detailsCloseBtn: document.querySelector('.add-close-btn'),
        saveBtn: document.getElementById('save-btn'),
        cancelBtn: document.getElementById('cancel-btn'),
        tvStatusInput: document.getElementById('tv-status-input'),
        watchDateInput: document.getElementById('watch-date-input'),
        todayBtn: document.getElementById('today-btn'),
        rewatchCheckbox: document.getElementById('rewatch-checkbox'),
        commentInput: document.getElementById('comment-input'),
        formatInput: document.getElementById('format-input'),
        customPosterInput: document.getElementById('custom-poster-input'),
        tvPosterSelectedHint: document.getElementById('tv-poster-selected-hint'),
        showPostersBtn: document.getElementById('show-poster-btn'),

        // Info modal
        infoModal: document.getElementById('movie-info-modal'),
        infoCloseBtn: document.querySelector('.info-close-btn'),
        infoTitle: document.getElementById('info-modal-title'),
        infoDirector: document.getElementById('info-director'),
        infoGenres: document.getElementById('info-genres'),
        infoRuntime: document.getElementById('info-runtime'),
        infoDate: document.getElementById('info-date'),
        infoRewatch: document.getElementById('info-rewatch'),
        infoFormat: document.getElementById('info-format'),
        infoFormatP: document.getElementById('info-format-p'),
        infocomment: document.getElementById('info-comment'),
        infocommentP: document.getElementById('info-comment-p'),
        infoTvStatus: document.getElementById('info-tv-status'),
        infoStatusMenu: document.getElementById('info-status-menu'),
        infoFirstAirDate: document.getElementById('info-first-air-date'),
        infoSeasons: document.getElementById('info-seasons'),
        infoEpisodes: document.getElementById('info-episodes'),
        infoTvRating: document.getElementById('info-tv-rating'),
        infoTvRatingP: document.getElementById('info-tv-rating-p'),
        infoRatingMenu: document.getElementById('info-rating-menu'),
        tvSeasonsSection: document.getElementById('tv-seasons-section'),
        tvSeasonsProgressText: document.getElementById('tv-seasons-progress-text'),
        tvSeasonsProgressFill: document.getElementById('tv-seasons-progress-fill'),
        tvSeasonsList: document.getElementById('tv-seasons-list'),
        tvEpisodeGroupSelect: document.getElementById('tv-episode-group-select'),
        refreshSeasonsBtn: document.getElementById('refresh-seasons-btn'),
        editBtn: document.getElementById('edit-btn'),
        infoChangePosterBtn: document.getElementById('info-change-poster-btn'),
        infoResetPosterBtn: document.getElementById('info-reset-poster-btn'),
        deleteBtn: document.getElementById('delete-btn'),
        imdbBtn: document.getElementById('imdb-btn'),
        letterboxdBtn: document.getElementById('letterboxd-btn'),
        letterboxdReviewBtn: document.getElementById('letterboxd-review-btn'),

        // Delete confirmation modal
        deleteConfirmModal: document.getElementById('delete-confirm-modal'),
        deleteConfirmMessage: document.getElementById('delete-confirm-message'),
        confirmDeleteBtn: document.getElementById('confirm-delete-btn'),
        cancelDeleteBtn: document.getElementById('cancel-delete-btn'),

        // Settings modal
        settingsBtn: document.getElementById('settings-btn'),
        settingsModal: document.getElementById('settings-modal'),
        settingsCloseBtn: document.querySelector('.settings-close-btn'),
        openBackupModalBtn: document.getElementById('open-backup-modal-btn'),

        // Backup & Storage modal
        backupModal: document.getElementById('backup-modal'),
        backupCloseBtn: document.querySelector('.backup-close-btn'),
        selectSaveLocationBtn: document.getElementById('select-save-location-btn'),
        selectBackupLocationBtn: document.getElementById('select-backup-location-btn'),
        backupNowBtn: document.getElementById('backup-now-btn'),
        removeBackupFolderBtn: document.getElementById('remove-backup-folder-btn'),
        toggleAutoBackupCheckbox: document.getElementById('toggle-auto-backup-checkbox'),
        exportSnapshotBtn: document.getElementById('export-snapshot-btn'),
        restoreBackupBtn: document.getElementById('restore-backup-btn'),
        backupFolderDisplay: document.getElementById('backup-folder-display'),
        backupStatusDisplay: document.getElementById('backup-status-display'),
        backupModalStatusDisplay: document.getElementById('backup-modal-status-display'),
        uiThemeSelect: document.getElementById('ui-theme-select'),
        themeStylesheet: document.getElementById('theme-stylesheet'),
        bgColorPicker: document.getElementById('bg-color-picker'),
        resetBgColorBtn: document.getElementById('reset-bg-color-btn'),
        appVersionText: document.getElementById('app-version-text'),
        checkUpdateBtn: document.getElementById('check-update-btn'),
        downloadUpdateBtn: document.getElementById('download-update-btn'),
        installUpdateBtn: document.getElementById('install-update-btn'),
        updateStatusText: document.getElementById('update-status-text'),

        // Poster selection modal
        posterModal: document.getElementById('poster-modal'),
        posterGrid: document.getElementById('poster-grid'),
        posterCloseBtn: document.querySelector('.poster-close-btn'),

        // Season Notes & Format modal
        seasonDetailsModal: document.getElementById('season-details-modal'),
        seasonDetailsModalTitle: document.getElementById('season-details-modal-title'),
        seasonDetailsForm: document.getElementById('season-details-form'),
        seasonDetailsCloseBtn: document.querySelector('.season-details-close-btn'),
        seasonDetailsCancelBtn: document.getElementById('season-details-cancel-btn'),
        seasonFormatInput: document.getElementById('season-format-input'),
        seasonFormatsDatalist: document.getElementById('season-formats'),
        seasonFormatChips: document.getElementById('season-format-chips'),
        seasonRewatchCheckbox: document.getElementById('season-rewatch-checkbox'),
        seasonCommentInput: document.getElementById('season-comment-input'),

        // Letterboxd Sync & Bulk Import
        letterboxdUsernameInput: document.getElementById('letterboxd-username-input'),
        saveLetterboxdBtn: document.getElementById('save-letterboxd-btn'),
        syncLetterboxdBtn: document.getElementById('sync-letterboxd-btn'),
        letterboxdSyncStatus: document.getElementById('letterboxd-sync-status'),
        letterboxdExportLink: document.getElementById('letterboxd-export-link'),
        letterboxdDropZone: document.getElementById('letterboxd-drop-zone'),
        letterboxdFileInput: document.getElementById('letterboxd-file-input'),
        letterboxdBulkStatusContainer: document.getElementById('letterboxd-bulk-status-container'),
        letterboxdBulkStatus: document.getElementById('letterboxd-bulk-status'),
        letterboxdEnrichmentBarContainer: document.getElementById('letterboxd-enrichment-bar-container'),
        letterboxdEnrichmentBar: document.getElementById('letterboxd-enrichment-bar'),
        syncModalTitle: document.getElementById('sync-modal-title'),
        syncConfirmStats: document.getElementById('sync-confirm-stats'),
        syncConfirmModal: document.getElementById('sync-confirm-modal'),
        syncConfirmMessage: document.getElementById('sync-confirm-message'),
        syncMoviesList: document.getElementById('sync-movies-list'),
        cancelSyncBtn: document.getElementById('cancel-sync-btn'),
        confirmSyncBtn: document.getElementById('confirm-sync-btn'),
        closeSyncBtn: document.getElementById('close-sync-btn')
    };
};

/**
 * Initializes the application through AppController (Facade).
 */
const initApp = async () => {
    const elements = getDOMElements();

    // Initialize views and controllers
    UIHelpers.initUIHelpers(elements);
    MovieListView.initMovieListView(elements);
    ModalView.initModalView(elements);
    SeasonListView.initSeasonListView(elements);
    TvNewsView.initTvNewsView(elements);
    PosterGridView.initPosterGridView(elements, () => ModalManager.pop());
    AppController.initAppController(elements);
    SearchController.initSearchController(elements);
    FilterController.initFilterController(elements);
    LetterboxdController.initLetterboxdController(elements);

    // Setup event listeners
    AppController.setupEventListeners();
    LetterboxdController.setupEventListeners();

    // Load all media and paint active tab immediately
    await AppController.loadApp();
    await LetterboxdController.loadLetterboxdState();
    LetterboxdController.startBackgroundEnrichment();
    TvNewsController.startBackgroundCheck();
};

// Global renderer error logging (moved out of inline HTML script for strict CSP)
window.addEventListener('error', (e) => {
    console.error('[UNCAUGHT RENDERER ERROR]', e.message, 'at', e.filename, ':', e.lineno);
});
window.addEventListener('unhandledrejection', (e) => {
    console.error('[UNHANDLED RENDERER REJECTION]', e.reason ? (e.reason.stack || e.reason) : e);
});

// Initialize when DOM is ready (safely handle deferred ES module loading)
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}
