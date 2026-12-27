/**
 * AppController - Thin top-level Facade coordinating top-bar tab navigation,
 * startup media loading, shared modal registration, and delegating events to
 * active media controllers, SettingsController, SearchController, and FilterController.
 */

import * as ApiService from '../model/ApiService.js';
import * as ModalView from '../view/ModalView.js';
import * as PosterGridView from '../view/PosterGridView.js';
import { initCustomRatingDropdown } from '../view/UIHelpers.js';
import { movieController } from './MovieController.js';
import { tvShowController } from './TvShowController.js';
import * as SettingsController from './SettingsController.js';
import * as SearchController from './SearchController.js';
import * as FilterController from './FilterController.js';
import * as ModalManager from './ModalManager.js';

let activeTab = 'movie';
let elementsRef = {};
let hasInitializedRatingDropdown = false;

const controllers = {
    movie: movieController,
    tv: tvShowController
};

/**
 * Returns the currently active tab identifier ('movie' | 'tv').
 * @returns {'movie'|'tv'}
 */
export const getActiveTab = () => activeTab;

/**
 * Returns the currently active BaseMediaController instance.
 * @returns {import('./BaseMediaController.js').BaseMediaController}
 */
export const getActiveController = () => controllers[activeTab] || movieController;

/**
 * Updates top-bar tab active classes and ARIA state.
 */
const updateTabButtons = () => {
    const tabButtons = elementsRef.mediaTabButtons || [];
    tabButtons.forEach((btn) => {
        const isCurrent = btn.dataset.tab === activeTab;
        btn.classList.toggle('active', isCurrent);
        btn.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
    });
};

/**
 * Switches the active top-bar tab ('movie' | 'tv') and syncs controls + grid.
 * @param {'movie'|'tv'} tab
 */
export const switchTab = (tab) => {
    const normalized = tab === 'tv' ? 'tv' : 'movie';
    if (normalized === activeTab) {
        updateTabButtons();
        return;
    }

    ModalManager.closeAll();
    SearchController.clearSearch();

    activeTab = normalized;
    updateTabButtons();
    FilterController.syncControlsForActiveTab();
    SearchController.syncPlaceholder();
    getActiveController().refreshFiltersAndView();
};

/**
 * Refreshes the Movies tab if it is currently active (used by Letterboxd background sync).
 * @param {Object} [options={}]
 */
export const refreshMoviesIfActive = (options = {}) => {
    if (activeTab === 'movie') {
        movieController.refreshFiltersAndView(options);
    }
};

/**
 * Registers all shared modals with ModalManager.
 */
const registerModals = () => {
    ModalManager.register('poster', {
        open: (data) => PosterGridView.openPosterModal(data.posters, data.callback),
        close: () => PosterGridView.closePosterModal(),
        isVisible: () => PosterGridView.isPosterModalVisible()
    });

    ModalManager.register('search', {
        open: () => ModalView.showSearchOverlay(),
        close: () => ModalView.hideSearchOverlay(),
        isVisible: () => ModalView.isSearchOverlayVisible()
    });

    ModalManager.register('deleteConfirm', {
        open: (data) => ModalView.showDeleteConfirmModal(data && data.message ? data.message : null),
        close: () => ModalView.hideDeleteConfirmModal(),
        isVisible: () => ModalView.isDeleteConfirmModalVisible()
    });

    ModalManager.register('details', {
        open: (data) => ModalView.openDetailsModal(data.movie, data.entryId, data.watchedMovies),
        close: () => ModalView.closeDetailsModal(),
        isVisible: () => ModalView.isDetailsModalVisible()
    });

    ModalManager.register('info', {
        open: (item) => ModalView.openInfoModal(item),
        close: () => ModalView.closeInfoModal(),
        isVisible: () => ModalView.isInfoModalVisible()
    });

    ModalManager.register('settings', {
        open: () => ModalView.showSettingsModal(),
        close: () => ModalView.hideSettingsModal(),
        isVisible: () => ModalView.isSettingsModalVisible()
    });

    ModalManager.register('backup', {
        open: () => ModalView.showBackupModal(),
        close: () => ModalView.hideBackupModal(),
        isVisible: () => ModalView.isBackupModalVisible()
    });
};

/**
 * Initializes AppController and wires child controllers with shared DOM refs.
 * @param {Object} elements
 */
export const initAppController = (elements) => {
    elementsRef = elements || {};
    activeTab = 'movie';

    movieController.init(elementsRef, {
        onRefreshFilters: () => FilterController.refreshFilters(),
        onClearSearch: () => SearchController.clearSearch(),
        isActive: () => activeTab === 'movie'
    });

    tvShowController.init(elementsRef, {
        onRefreshFilters: () => FilterController.refreshFilters(),
        onClearSearch: () => SearchController.clearSearch(),
        isActive: () => activeTab === 'tv'
    });

    SettingsController.initSettingsController(elementsRef, () => loadApp());
};

const handleWindowClick = (event) => {
    if (event.target && event.target.classList && event.target.classList.contains('modal')) {
        const backupModal = elementsRef.backupModal;
        const syncConfirmModal = elementsRef.syncConfirmModal;
        if (
            ModalView.isDetailsModalVisible() ||
            ModalView.isInfoModalVisible() ||
            ModalView.isDeleteConfirmModalVisible() ||
            ModalView.isSettingsModalVisible() ||
            (ModalView.isBackupModalVisible() && event.target === backupModal) ||
            (syncConfirmModal && syncConfirmModal.style.display === 'block')
        ) {
            ModalManager.pop();
        }
    }
    if (elementsRef.searchOverlay && event.target === elementsRef.searchOverlay) {
        ModalManager.pop();
    }
};

const handleEscapeKey = (event) => {
    if (event.key === 'Escape') {
        ModalManager.handleEscape();
    }
};

/**
 * Sets up all top-level and delegated event listeners.
 */
export const setupEventListeners = () => {
    registerModals();

    // Top-bar Movies / TV Shows tab buttons
    const tabButtons = elementsRef.mediaTabButtons || [];
    tabButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            switchTab(btn.dataset.tab);
        });
    });

    // Media card click (delegated to active controller)
    if (elementsRef.movieList) {
        elementsRef.movieList.addEventListener('click', (event) => {
            const card = event.target.closest('.movie-card');
            if (card) {
                getActiveController().onCardClick(card.dataset.entryId);
            }
        });
    }

    // Shared Info modal actions
    if (elementsRef.editBtn) {
        elementsRef.editBtn.addEventListener('click', () => getActiveController().onEditClick());
    }
    if (elementsRef.deleteBtn) {
        elementsRef.deleteBtn.addEventListener('click', () => getActiveController().onDeleteClick());
    }
    if (elementsRef.infoCloseBtn) {
        elementsRef.infoCloseBtn.addEventListener('click', () => ModalManager.pop());
    }

    // Shared Delete confirmation actions
    if (elementsRef.confirmDeleteBtn) {
        elementsRef.confirmDeleteBtn.addEventListener('click', async () => {
            await getActiveController().onDeleteConfirm();
            ModalManager.pop();
        });
    }
    if (elementsRef.cancelDeleteBtn) {
        elementsRef.cancelDeleteBtn.addEventListener('click', () => ModalManager.pop());
    }

    // Shared Details modal actions
    if (elementsRef.detailsCloseBtn) {
        elementsRef.detailsCloseBtn.addEventListener('click', () => ModalManager.pop());
    }
    if (elementsRef.cancelBtn) {
        elementsRef.cancelBtn.addEventListener('click', () => ModalManager.pop());
    }
    if (elementsRef.todayBtn && elementsRef.watchDateInput) {
        elementsRef.todayBtn.addEventListener('click', () => {
            elementsRef.watchDateInput.value = new Date().toISOString().split('T')[0];
        });
    }
    if (elementsRef.detailsForm) {
        elementsRef.detailsForm.addEventListener('submit', (event) => getActiveController().onFormSubmit(event));
    }
    if (elementsRef.showPostersBtn) {
        elementsRef.showPostersBtn.addEventListener('click', () => getActiveController().onShowPosters());
    }

    // Global modal navigation & external reload
    window.addEventListener('click', handleWindowClick);
    window.addEventListener('keydown', handleEscapeKey);

    if (window.electronAPI && window.electronAPI.onJsonUpdated) {
        window.electronAPI.onJsonUpdated(() => {
            loadApp();
        });
    }

    // Subsystem listeners
    SettingsController.setupEventListeners();
    SearchController.setupSearchListeners(getActiveController);
    FilterController.setupFilterListeners(getActiveController, () => getActiveController().refreshView());
};

/**
 * Loads all media (movies & TV shows), API key, and app settings in parallel,
 * paints the active tab immediately, and defers non-critical UI hydration.
 */
export const loadApp = async () => {
    const [allMedia, apiKey, appSettings] = await Promise.all([
        window.electronAPI.invoke('db:get-all').catch(() => window.electronAPI.invoke('read-json').catch(() => [])),
        window.electronAPI.invoke('get-api-key').catch(() => null),
        window.electronAPI.invoke('get-app-settings').catch(() => ({}))
    ]);

    if (Array.isArray(allMedia)) {
        const movies = [];
        const tvShows = [];
        for (const item of allMedia) {
            if (item && item.media_type === 'tv') {
                tvShows.push(item);
            } else if (item) {
                movies.push(item);
            }
        }
        movieController.model.setItems(movies);
        tvShowController.model.setItems(tvShows);
    } else {
        movieController.model.setItems([]);
        tvShowController.model.setItems([]);
        if (allMedia && allMedia.error) console.error('Error loading media:', allMedia.error);
    }

    movieController.model.resetSortAndFilters();
    tvShowController.model.resetSortAndFilters();

    if (elementsRef.searchInput) elementsRef.searchInput.disabled = false;
    if (elementsRef.searchBtn) elementsRef.searchBtn.disabled = false;

    if (apiKey) {
        ApiService.setApiKey(apiKey);
    }

    SettingsController.applyAppSettings(appSettings);

    updateTabButtons();
    FilterController.syncControlsForActiveTab();
    SearchController.syncPlaceholder();

    // Paint active tab cards immediately
    getActiveController().refreshView();

    // Defer non-critical hidden filter dropdowns, rating dropdown, and settings/backup hydration
    const hydrateNonCriticalUI = async () => {
        FilterController.refreshFilters();
        if (!hasInitializedRatingDropdown) {
            initCustomRatingDropdown();
            hasInitializedRatingDropdown = true;
        }
        await SettingsController.hydrateSettingsUI();
    };

    if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => { hydrateNonCriticalUI(); });
    } else {
        await hydrateNonCriticalUI();
    }
};
