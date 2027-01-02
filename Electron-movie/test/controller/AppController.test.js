/**
 * Tests for AppController (Facade) - Tab switching, startup partitioning, and active-tab routing
 */

jest.mock('../../src/model/ApiService.js', () => ({
    setApiKey: jest.fn()
}));

jest.mock('../../src/view/MovieListView.js', () => ({
    renderMovies: jest.fn(),
    renderFilters: jest.fn(),
    renderSearchResults: jest.fn()
}));

jest.mock('../../src/view/ModalView.js', () => ({
    openDetailsModal: jest.fn(),
    closeDetailsModal: jest.fn(),
    openInfoModal: jest.fn(),
    closeInfoModal: jest.fn(),
    showDeleteConfirmModal: jest.fn(),
    hideDeleteConfirmModal: jest.fn(),
    showSettingsModal: jest.fn(),
    hideSettingsModal: jest.fn(),
    showBackupModal: jest.fn(),
    hideBackupModal: jest.fn(),
    showSearchOverlay: jest.fn(),
    hideSearchOverlay: jest.fn(),
    isDetailsModalVisible: jest.fn(() => false),
    isInfoModalVisible: jest.fn(() => false),
    isDeleteConfirmModalVisible: jest.fn(() => false),
    isSettingsModalVisible: jest.fn(() => false),
    isBackupModalVisible: jest.fn(() => false),
    isSearchOverlayVisible: jest.fn(() => false)
}));

jest.mock('../../src/view/PosterGridView.js', () => ({
    openPosterModal: jest.fn(),
    closePosterModal: jest.fn(),
    isPosterModalVisible: jest.fn(() => false)
}));

jest.mock('../../src/view/SeasonListView.js', () => ({
    openSeasonDetailsModal: jest.fn(),
    closeSeasonDetailsModal: jest.fn(),
    isSeasonDetailsModalVisible: jest.fn(() => false)
}));

jest.mock('../../src/view/TvNewsView.js', () => ({
    openNewsModal: jest.fn(),
    closeNewsModal: jest.fn(),
    isNewsModalVisible: jest.fn(() => false)
}));

jest.mock('../../src/view/UIHelpers.js', () => ({
    showMessage: jest.fn(),
    showDetailsModalMessage: jest.fn(),
    initCustomRatingDropdown: jest.fn()
}));

jest.mock('../../src/controller/SettingsController.js', () => ({
    initSettingsController: jest.fn(),
    setupEventListeners: jest.fn(),
    applyAppSettings: jest.fn(),
    hydrateSettingsUI: jest.fn().mockResolvedValue(undefined)
}));

jest.mock('../../src/controller/SeasonController.js', () => ({
    initSeasonController: jest.fn(),
    setupEventListeners: jest.fn(),
    openForShow: jest.fn()
}));

jest.mock('../../src/controller/TvNewsController.js', () => ({
    initTvNewsController: jest.fn(),
    setupEventListeners: jest.fn(),
    loadUnreadNews: jest.fn().mockResolvedValue([]),
    render: jest.fn(),
    startBackgroundCheck: jest.fn().mockResolvedValue(null)
}));

jest.mock('../../src/controller/SearchController.js', () => ({
    setupSearchListeners: jest.fn(),
    syncPlaceholder: jest.fn(),
    clearSearch: jest.fn()
}));

jest.mock('../../src/controller/FilterController.js', () => ({
    setupFilterListeners: jest.fn(),
    syncControlsForActiveTab: jest.fn(),
    refreshFilters: jest.fn()
}));

jest.mock('../../src/controller/ModalManager.js', () => ({
    register: jest.fn(),
    push: jest.fn(),
    pop: jest.fn(),
    closeAll: jest.fn(),
    handleEscape: jest.fn()
}));

import * as AppController from '../../src/controller/AppController.js';
import { movieController } from '../../src/controller/MovieController.js';
import { tvShowController } from '../../src/controller/TvShowController.js';
import * as FilterController from '../../src/controller/FilterController.js';
import * as SearchController from '../../src/controller/SearchController.js';
import * as MovieListView from '../../src/view/MovieListView.js';
import * as ModalManager from '../../src/controller/ModalManager.js';

describe('AppController (Facade)', () => {
    let movieTabBtn;
    let tvTabBtn;
    let movieList;

    beforeEach(() => {
        jest.clearAllMocks();
        document.body.innerHTML = '';

        movieTabBtn = document.createElement('button');
        movieTabBtn.className = 'media-tab-btn active';
        movieTabBtn.dataset.tab = 'movie';

        tvTabBtn = document.createElement('button');
        tvTabBtn.className = 'media-tab-btn';
        tvTabBtn.dataset.tab = 'tv';

        movieList = document.createElement('ul');

        AppController.initAppController({
            mediaTabButtons: [movieTabBtn, tvTabBtn],
            movieList,
            searchInput: document.createElement('input'),
            searchBtn: document.createElement('button')
        });
    });

    test('loadApp partitions db:get-all results into movieModel and tvShowModel', async () => {
        window.electronAPI.invoke.mockImplementation((channel) => {
            if (channel === 'db:get-all') {
                return Promise.resolve([
                    { entryId: 'm1', title: 'Inception', media_type: 'movie', watchDate: '2026-01-01' },
                    { entryId: 't1', title: 'Breaking Bad', media_type: 'tv', watchStatus: 'watching' }
                ]);
            }
            if (channel === 'get-api-key') return Promise.resolve('test-key');
            if (channel === 'get-app-settings') return Promise.resolve({ uiTheme: 'modern' });
            return Promise.resolve(null);
        });

        await AppController.loadApp();

        expect(movieController.model.getItems()).toHaveLength(1);
        expect(movieController.model.getItems()[0].title).toBe('Inception');
        expect(tvShowController.model.getItems()).toHaveLength(1);
        expect(tvShowController.model.getItems()[0].title).toBe('Breaking Bad');
        expect(MovieListView.renderMovies).toHaveBeenCalledWith(
            expect.arrayContaining([expect.objectContaining({ title: 'Inception' })]),
            expect.any(Object)
        );
    });

    test('switchTab updates active controller, tab ARIA states, controls, and grid', () => {
        movieController.model.setItems([{ entryId: 'm1', title: 'Inception', media_type: 'movie' }]);
        tvShowController.model.setItems([
            { entryId: 't1', title: 'Severance', media_type: 'tv', watchStatus: 'watching' },
            { entryId: 't2', title: 'Breaking Bad', media_type: 'tv', watchStatus: 'watched' }
        ]);

        expect(AppController.getActiveTab()).toBe('movie');
        expect(AppController.getActiveController()).toBe(movieController);

        AppController.switchTab('tv');

        expect(AppController.getActiveTab()).toBe('tv');
        expect(AppController.getActiveController()).toBe(tvShowController);
        expect(tvShowController.model.getFilter('status')).toBe('watching');
        expect(tvTabBtn.classList.contains('active')).toBe(true);
        expect(tvTabBtn.getAttribute('aria-selected')).toBe('true');
        expect(movieTabBtn.classList.contains('active')).toBe(false);
        expect(ModalManager.closeAll).toHaveBeenCalled();
        expect(FilterController.syncControlsForActiveTab).toHaveBeenCalled();
        expect(SearchController.syncPlaceholder).toHaveBeenCalled();
        expect(MovieListView.renderMovies).toHaveBeenCalledWith(
            [expect.objectContaining({ title: 'Severance' })],
            expect.objectContaining({ emptyMessage: expect.stringContaining('TV shows') })
        );
    });

    test('switchTab to tv always defaults to Watching even when 0 shows are Watching', () => {
        tvShowController.model.setItems([
            { entryId: 't1', title: 'Severance', media_type: 'tv', watchStatus: 'watching' },
            { entryId: 't2', title: 'Breaking Bad', media_type: 'tv', watchStatus: 'watched' }
        ]);

        AppController.switchTab('tv');
        expect(tvShowController.model.getFilter('status')).toBe('watching');

        // User manually selects Watched, leaves for Movies, then comes back to TV
        tvShowController.model.setFilter('status', 'watched');
        AppController.switchTab('movie');
        AppController.switchTab('tv');
        expect(tvShowController.model.getFilter('status')).toBe('watching');

        // Even when no shows have status 'watching', opening TV tab stays on 'watching'
        tvShowController.model.setItems([
            { entryId: 't2', title: 'Breaking Bad', media_type: 'tv', watchStatus: 'watched' }
        ]);
        AppController.switchTab('movie');
        AppController.switchTab('tv');
        expect(tvShowController.model.getFilter('status')).toBe('watching');
    });

    test('refreshMoviesIfActive does not overwrite DOM while TV tab is active', () => {
        AppController.switchTab('tv');
        MovieListView.renderMovies.mockClear();

        AppController.refreshMoviesIfActive();
        expect(MovieListView.renderMovies).not.toHaveBeenCalled();

        AppController.switchTab('movie');
        MovieListView.renderMovies.mockClear();

        AppController.refreshMoviesIfActive();
        expect(MovieListView.renderMovies).toHaveBeenCalled();
    });
});
