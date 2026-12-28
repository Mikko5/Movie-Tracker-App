/**
 * Tests for TvShowController & BaseMediaController (Template Method + Factory Method + immutable buildItem)
 */

jest.mock('../../src/model/ApiService.js', () => ({
    searchTvShowsByTitle: jest.fn(),
    getTvShowDetails: jest.fn(),
    getAllPosters: jest.fn()
}));

jest.mock('../../src/view/MovieListView.js', () => ({
    renderMovies: jest.fn()
}));

jest.mock('../../src/view/ModalView.js', () => ({
    getDetailsFormData: jest.fn(),
    setCustomPosterInput: jest.fn(),
    openInfoModal: jest.fn(),
    closeInfoPopovers: jest.fn()
}));

jest.mock('../../src/view/UIHelpers.js', () => ({
    showMessage: jest.fn(),
    showDetailsModalMessage: jest.fn()
}));

jest.mock('../../src/controller/ModalManager.js', () => ({
    push: jest.fn(),
    pop: jest.fn()
}));

jest.mock('../../src/controller/SeasonController.js', () => ({
    openForShow: jest.fn()
}));

import { TvShowController } from '../../src/controller/TvShowController.js';
import { TvShowModel } from '../../src/model/TvShowModel.js';
import * as ApiService from '../../src/model/ApiService.js';
import * as ModalView from '../../src/view/ModalView.js';
import * as ModalManager from '../../src/controller/ModalManager.js';
import { showMessage, showDetailsModalMessage } from '../../src/view/UIHelpers.js';

describe('TvShowController & BaseMediaController', () => {
    let model;
    let controller;
    let onRefreshFilters;
    let onClearSearch;

    beforeEach(() => {
        jest.clearAllMocks();
        model = new TvShowModel();
        controller = new TvShowController(model);
        onRefreshFilters = jest.fn();
        onClearSearch = jest.fn();
        controller.init({ showPostersBtn: document.createElement('button') }, {
            onRefreshFilters,
            onClearSearch,
            isActive: () => true
        });
        window.electronAPI.invoke.mockResolvedValue({ success: true });
    });

    test('uses createModel() Factory Method when no model is injected', () => {
        const defaultController = new TvShowController();
        expect(defaultController.model).toBeInstanceOf(TvShowModel);
        expect(defaultController.mediaType).toBe('tv');
    });

    test('findExistingEntryForSearch returns existing TV show by TMDB ID to avoid duplicates', () => {
        const existing = { entryId: 'tv-1', id: 1396, title: 'Breaking Bad', media_type: 'tv' };
        model.setItems([existing]);

        expect(controller.findExistingEntryForSearch(1396)).toEqual(existing);
        expect(controller.findExistingEntryForSearch(9999)).toBeNull();
    });

    test('validates watchStatus is required while allowing optional rating (0)', async () => {
        const baseShow = {
            entryId: 'tv-new',
            id: 1396,
            title: 'Breaking Bad',
            media_type: 'tv',
            first_air_date: '2008-01-20',
            genres: ['Drama'],
            number_of_seasons: 5,
            number_of_episodes: 62,
            imdb_id: 'tt0903747',
            _availablePosters: ['/p1.jpg']
        };
        model.setItemToAdd(baseShow);
        model.setCurrentEntryId(null);

        // Missing status or add-disallowed status (paused/dropped) -> validation error
        ModalView.getDetailsFormData.mockReturnValueOnce({
            watchStatus: '',
            userRating: 0,
            customPoster: ''
        });
        await controller.onFormSubmit({ preventDefault: jest.fn() });
        expect(showDetailsModalMessage).toHaveBeenCalledWith('Please select a watch status.');
        expect(controller.validateFormData({ watchStatus: 'paused' })).toBe('Please select a watch status.');
        expect(controller.validateFormData({ watchStatus: 'dropped' })).toBe('Please select a watch status.');
        expect(model.getItems()).toHaveLength(0);

        // Valid status + unrated (0) -> succeeds with immutable object and stripped _availablePosters
        ModalView.getDetailsFormData.mockReturnValueOnce({
            watchStatus: 'want_to_watch',
            userRating: 0,
            customPoster: '/custom.jpg'
        });
        await controller.onFormSubmit({ preventDefault: jest.fn() });

        expect(model.getItems()).toHaveLength(1);
        const saved = model.getItems()[0];
        expect(saved.watchStatus).toBe('want_to_watch');
        expect(saved.userRating).toBe(0);
        expect(saved.customPoster).toBe('/custom.jpg');
        expect(saved._availablePosters).toBeUndefined();
        expect(saved).not.toBe(baseShow); // immutable copy
        expect(window.electronAPI.invoke).toHaveBeenCalledWith('db:add-media', saved);
        expect(showMessage).toHaveBeenCalledWith('Breaking Bad added successfully!', 'success');
        expect(ModalManager.pop).toHaveBeenCalled();
        expect(onClearSearch).toHaveBeenCalled();
    });

    test('updates existing TV show inline (status, manual rating, and poster) via granular db:update-media IPC', async () => {
        const existing = {
            entryId: 'tv-1',
            id: 1396,
            title: 'Breaking Bad',
            media_type: 'tv',
            watchStatus: 'want_to_watch',
            userRating: 0
        };
        model.setItems([existing]);
        controller.openEditByEntryId('tv-1');

        expect(ModalManager.push).toHaveBeenCalledWith('info', existing);

        await controller.updateCurrentShowStatus('watched');
        expect(model.findByEntryId('tv-1').watchStatus).toBe('watched');
        expect(window.electronAPI.invoke).toHaveBeenCalledWith(
            'db:update-media',
            'tv-1',
            expect.objectContaining({ watchStatus: 'watched' })
        );

        await controller.updateCurrentShowRating(4.5);
        expect(model.findByEntryId('tv-1').userRating).toBe(4.5);
        expect(window.electronAPI.invoke).toHaveBeenCalledWith(
            'db:update-media',
            'tv-1',
            expect.objectContaining({ userRating: 4.5 })
        );

        // Fetch Show Poster directly from Info modal and Reset Poster
        ApiService.getAllPosters.mockResolvedValueOnce(['/bb-custom.jpg']);
        await controller.fetchCurrentShowPoster();
        const posterCall = ModalManager.push.mock.calls.find(c => c[0] === 'poster');
        expect(posterCall).toBeTruthy();
        await posterCall[1].callback('/bb-custom.jpg');
        expect(model.findByEntryId('tv-1').customPoster).toBe('/bb-custom.jpg');

        await controller.resetCurrentShowPoster();
        expect(model.findByEntryId('tv-1').customPoster).toBe('');
    });

    test('fetches TV posters using mediaType="tv"', async () => {
        const show = { entryId: 'tv-1', id: 1396, title: 'Breaking Bad', media_type: 'tv' };
        model.setItemToAdd(show);
        ApiService.getAllPosters.mockResolvedValueOnce(['/tv-poster.jpg']);

        await controller.onShowPosters();

        expect(ApiService.getAllPosters).toHaveBeenCalledWith(1396, showMessage, 'tv');
        expect(ModalManager.push).toHaveBeenCalledWith('poster', expect.objectContaining({
            posters: ['/tv-poster.jpg']
        }));
    });

    test('returns "It is quite empty in here" only when Watching filter has 0 watching shows', () => {
        model.setItems([{ entryId: 'tv-1', title: 'Breaking Bad', watchStatus: 'watched' }]);
        model.setFilter('status', 'watching');
        expect(controller.getEmptyStateMessage()).toBe('It is quite empty in here');

        model.setFilter('status', 'all');
        expect(controller.getEmptyStateMessage()).toBe('No TV shows match the current filter/sort options.');

        model.setItems([{ entryId: 'tv-2', title: 'Severance', watchStatus: 'watching', genres: ['Sci-Fi'] }]);
        model.setFilter('status', 'watching');
        model.setFilter('genre', 'Comedy');
        expect(controller.getEmptyStateMessage()).toBe('No TV shows match the current filter/sort options.');
    });
});
