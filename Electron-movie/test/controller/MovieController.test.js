/**
 * Tests for MovieController (extends BaseMediaController)
 */

jest.mock('../../src/model/ApiService.js', () => ({
    searchMoviesByTitle: jest.fn(),
    getMovieDetails: jest.fn(),
    getAllPosters: jest.fn()
}));

jest.mock('../../src/view/MovieListView.js', () => ({
    renderMovies: jest.fn()
}));

jest.mock('../../src/view/ModalView.js', () => ({
    getDetailsFormData: jest.fn(),
    setCustomPosterInput: jest.fn()
}));

jest.mock('../../src/view/UIHelpers.js', () => ({
    showMessage: jest.fn(),
    showDetailsModalMessage: jest.fn()
}));

jest.mock('../../src/controller/ModalManager.js', () => ({
    push: jest.fn(),
    pop: jest.fn()
}));

import { MovieController } from '../../src/controller/MovieController.js';
import { MovieModel } from '../../src/model/MovieModel.js';
import * as ApiService from '../../src/model/ApiService.js';
import * as MovieListView from '../../src/view/MovieListView.js';
import * as ModalView from '../../src/view/ModalView.js';
import * as ModalManager from '../../src/controller/ModalManager.js';
import { showMessage, showDetailsModalMessage } from '../../src/view/UIHelpers.js';

describe('MovieController', () => {
    let model;
    let controller;
    let showPostersBtn;
    let onRefreshFilters;
    let onClearSearch;

    beforeEach(() => {
        jest.clearAllMocks();
        model = new MovieModel();
        controller = new MovieController(model);
        showPostersBtn = document.createElement('button');
        onRefreshFilters = jest.fn();
        onClearSearch = jest.fn();

        controller.init({ showPostersBtn }, {
            onRefreshFilters,
            onClearSearch,
            isActive: () => true
        });
        window.electronAPI.invoke.mockResolvedValue({ success: true });
    });

    test('createModel() Factory Method returns MovieModel when no model is injected', () => {
        const defaultController = new MovieController();
        expect(defaultController.model).toBeInstanceOf(MovieModel);
        expect(defaultController.mediaType).toBe('movie');
    });

    test('findExistingEntryForSearch returns null so multiple movie diary entries are permitted', () => {
        model.setItems([{ entryId: 'm1', id: 550, title: 'Fight Club', media_type: 'movie' }]);
        expect(controller.findExistingEntryForSearch(550)).toBeNull();
    });

    test('refreshView renders filtered and sorted movies with movie empty message', () => {
        const movies = [{ entryId: 'm1', title: 'Inception', watchDate: '2026-01-01' }];
        model.setItems(movies);

        controller.refreshView({ preserveScroll: true });

        expect(MovieListView.renderMovies).toHaveBeenCalledWith(
            movies,
            expect.objectContaining({
                preserveScroll: true,
                emptyMessage: 'No movies match the current filter/sort options.'
            })
        );
    });

    test('onCardClick selects movie and opens info modal', () => {
        const movie = { entryId: 'm1', title: 'Inception' };
        model.setItems([movie]);

        controller.onCardClick('m1');

        expect(model.getCurrentEntryId()).toBe('m1');
        expect(ModalManager.push).toHaveBeenCalledWith('info', movie);
    });

    test('onEditClick closes info modal and opens details modal in edit mode', () => {
        const movie = { entryId: 'm1', title: 'Inception' };
        model.setItems([movie]);
        model.setCurrentEntryId('m1');

        controller.onEditClick();

        expect(ModalManager.pop).toHaveBeenCalled();
        expect(model.getItemToAdd()).toEqual(movie);
        expect(ModalManager.push).toHaveBeenCalledWith('details', {
            movie,
            entryId: 'm1',
            watchedMovies: [movie]
        });
    });

    test('onDeleteConfirm deletes movie granularly via db:delete-media IPC', async () => {
        const movie = { entryId: 'm1', title: 'Inception' };
        model.setItems([movie]);
        model.setCurrentEntryId('m1');

        await controller.onDeleteConfirm();

        expect(model.getItems()).toHaveLength(0);
        expect(window.electronAPI.invoke).toHaveBeenCalledWith('db:delete-media', 'm1');
        expect(onRefreshFilters).toHaveBeenCalled();
        expect(showMessage).toHaveBeenCalledWith('Movie removed successfully!', 'success');
    });

    test('onFormSubmit validates rating and watchDate are required', async () => {
        model.setItemToAdd({ entryId: 'm1', title: 'Inception' });
        model.setCurrentEntryId(null);

        ModalView.getDetailsFormData.mockReturnValueOnce({ userRating: 0, watchDate: '2026-01-01' });
        await controller.onFormSubmit({ preventDefault: jest.fn() });
        expect(showDetailsModalMessage).toHaveBeenCalledWith('Please provide a rating.');

        ModalView.getDetailsFormData.mockReturnValueOnce({ userRating: 4.5, watchDate: '' });
        await controller.onFormSubmit({ preventDefault: jest.fn() });
        expect(showDetailsModalMessage).toHaveBeenCalledWith('Please provide a date watched.');
    });

    test('onFormSubmit builds clean immutable movie and persists via db:add-media and db:update-media', async () => {
        const baseMovie = {
            entryId: 'm1',
            id: 27205,
            title: 'Inception',
            _availablePosters: ['/p1.jpg']
        };
        model.setItemToAdd(baseMovie);
        model.setCurrentEntryId(null);

        ModalView.getDetailsFormData.mockReturnValueOnce({
            userRating: 5,
            watchDate: '2026-05-01',
            isRewatch: true,
            comment: 'Great',
            format: '4K',
            customPoster: '/p1.jpg'
        });

        await controller.onFormSubmit({ preventDefault: jest.fn() });

        const added = model.findByEntryId('m1');
        expect(added).toMatchObject({
            entryId: 'm1',
            media_type: 'movie',
            userRating: 5,
            watchDate: '2026-05-01',
            isRewatch: true,
            comment: 'Great',
            format: '4K',
            customPoster: '/p1.jpg'
        });
        expect(added._availablePosters).toBeUndefined();
        expect(window.electronAPI.invoke).toHaveBeenCalledWith('db:add-media', added);
        expect(onClearSearch).toHaveBeenCalled();

        // Edit mode
        model.setCurrentEntryId('m1');
        model.setItemToAdd(added);
        ModalView.getDetailsFormData.mockReturnValueOnce({
            userRating: 4.5,
            watchDate: '2026-05-02',
            isRewatch: false,
            comment: 'Updated',
            format: 'Cinema',
            customPoster: ''
        });

        await controller.onFormSubmit({ preventDefault: jest.fn() });
        expect(window.electronAPI.invoke).toHaveBeenCalledWith(
            'db:update-media',
            'm1',
            expect.objectContaining({ userRating: 4.5, comment: 'Updated' })
        );
    });

    test('onShowPosters fetches movie posters via ApiService and caches them on item', async () => {
        const movie = { entryId: 'm1', id: 27205, title: 'Inception' };
        model.setItemToAdd(movie);
        ApiService.getAllPosters.mockResolvedValueOnce(['/p1.jpg', '/p2.jpg']);

        await controller.onShowPosters();
        expect(ApiService.getAllPosters).toHaveBeenCalledWith(27205, showMessage, 'movie');
        expect(ModalManager.push).toHaveBeenCalledWith('poster', expect.objectContaining({
            posters: ['/p1.jpg', '/p2.jpg']
        }));

        // Second call reuses cache without hitting ApiService again
        ApiService.getAllPosters.mockClear();
        await controller.onShowPosters();
        expect(ApiService.getAllPosters).not.toHaveBeenCalled();
    });
});
