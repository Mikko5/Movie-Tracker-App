/**
 * Tests for SeasonController - Lazy backfill, Refresh Seasons, 3-state status + smart Today auto-fill,
 * Composite status rollup, instant auto-save, and season poster picker/reset.
 */

jest.mock('../../src/model/ApiService.js', () => ({
    getTvShowDetails: jest.fn(),
    getSeasonPosters: jest.fn()
}));

jest.mock('../../src/view/SeasonListView.js', () => ({
    renderSeasons: jest.fn(),
    resetExpandedSeason: jest.fn(),
    toggleExpandedSeason: jest.fn()
}));

jest.mock('../../src/controller/ModalManager.js', () => ({
    push: jest.fn(),
    pop: jest.fn()
}));

jest.mock('../../src/view/UIHelpers.js', () => ({
    showMessage: jest.fn()
}));

import * as SeasonController from '../../src/controller/SeasonController.js';
import { TvShowModel } from '../../src/model/TvShowModel.js';
import * as ApiService from '../../src/model/ApiService.js';
import * as SeasonListView from '../../src/view/SeasonListView.js';
import * as ModalManager from '../../src/controller/ModalManager.js';
import { showMessage } from '../../src/view/UIHelpers.js';

describe('SeasonController', () => {
    let model;
    let tvSeasonsList;
    let refreshSeasonsBtn;
    let onShowUpdated;

    const show = {
        entryId: 'tv-bcs',
        id: 60059,
        media_type: 'tv',
        title: 'Better Call Saul',
        watchStatus: 'want_to_watch',
        userRating: 0,
        number_of_seasons: 2,
        number_of_episodes: 20
    };

    beforeEach(() => {
        jest.clearAllMocks();
        SeasonController.clearPosterCache();
        model = new TvShowModel();
        model.setItems([{ ...show }]);

        tvSeasonsList = document.createElement('ul');
        refreshSeasonsBtn = document.createElement('button');
        onShowUpdated = jest.fn();

        SeasonController.initSeasonController(
            { tvSeasonsList, refreshSeasonsBtn },
            { getModel: () => model, onShowUpdated }
        );
    });

    test('openForShow lazily backfills seasons from TMDB when tv_seasons has no rows', async () => {
        window.electronAPI.invoke.mockImplementation((channel, ...args) => {
            if (channel === 'db:get-seasons') return Promise.resolve([]);
            if (channel === 'db:sync-seasons') {
                return Promise.resolve([
                    { seasonEntryId: 'tv-bcs:s1', parentEntryId: 'tv-bcs', season_number: 1, name: 'Season 1', episode_count: 10, watchStatus: 'not_watched', userRating: 0, startDate: '', finishDate: '' }
                ]);
            }
            return Promise.resolve(null);
        });

        ApiService.getTvShowDetails.mockResolvedValueOnce({
            id: 60059,
            seasons: [{ tmdbSeasonId: 60223, season_number: 1, name: 'Season 1', episode_count: 10 }]
        });

        await SeasonController.openForShow(model.findByEntryId('tv-bcs'));

        expect(ApiService.getTvShowDetails).toHaveBeenCalledWith(60059, showMessage);
        expect(model.getSeasonsForShow('tv-bcs')).toHaveLength(1);
        expect(SeasonListView.renderSeasons).toHaveBeenLastCalledWith(
            expect.objectContaining({ entryId: 'tv-bcs' }),
            expect.arrayContaining([expect.objectContaining({ season_number: 1 })]),
            expect.any(Object),
            { loading: false }
        );
    });

    test('handleStatusChange auto-fills Start Date on watching, Finish Date on watched, and rolls up Show Status', async () => {
        const s1 = { seasonEntryId: 'tv-bcs:s1', parentEntryId: 'tv-bcs', season_number: 1, name: 'Season 1', watchStatus: 'not_watched', startDate: '', finishDate: '', userRating: 0 };
        const s2 = { seasonEntryId: 'tv-bcs:s2', parentEntryId: 'tv-bcs', season_number: 2, name: 'Season 2', watchStatus: 'not_watched', startDate: '', finishDate: '', userRating: 0 };
        model.setSeasonsForShow('tv-bcs', [s1, s2]);

        window.electronAPI.invoke.mockImplementation((channel, id, updates) => {
            if (channel === 'db:update-season') {
                const current = model.getSeasonsForShow('tv-bcs').find(s => s.seasonEntryId === id);
                return Promise.resolve({ ...current, ...updates });
            }
            if (channel === 'db:update-media') return Promise.resolve(updates);
            return Promise.resolve(null);
        });

        await SeasonController.openForShow(model.findByEntryId('tv-bcs'));

        const today = new Date().toISOString().split('T')[0];

        // 1. Mark S1 watching -> auto-fills startDate, show status rolls up to watching
        await SeasonController.handleStatusChange('tv-bcs:s1', 'watching');
        expect(window.electronAPI.invoke).toHaveBeenCalledWith('db:update-season', 'tv-bcs:s1', {
            watchStatus: 'watching',
            startDate: today
        });
        expect(model.findByEntryId('tv-bcs').watchStatus).toBe('watching');
        expect(onShowUpdated).toHaveBeenCalled();

        // 2. Mark S1 & S2 watched -> auto-fills finishDate, show status rolls up to watched
        await SeasonController.handleStatusChange('tv-bcs:s1', 'watched');
        await SeasonController.handleStatusChange('tv-bcs:s2', 'watched');
        expect(model.findByEntryId('tv-bcs').watchStatus).toBe('watched');
        expect(model.getSeasonsForShow('tv-bcs')[1].finishDate).toBe(today);
    });

    test('handleFetchSeasonPoster opens poster picker and auto-saves chosen poster, and reset clears it', async () => {
        const s1 = { seasonEntryId: 'tv-bcs:s1', parentEntryId: 'tv-bcs', season_number: 1, name: 'Season 1', watchStatus: 'watched', customPoster: '' };
        model.setSeasonsForShow('tv-bcs', [s1]);

        window.electronAPI.invoke.mockImplementation((channel, id, updates) => {
            if (channel === 'db:update-season') {
                const current = model.getSeasonsForShow('tv-bcs').find(s => s.seasonEntryId === id);
                return Promise.resolve({ ...current, ...updates, customPoster: updates.customPoster || '' });
            }
            return Promise.resolve(null);
        });

        ApiService.getSeasonPosters.mockResolvedValueOnce(['/alt-s1.jpg']);

        await SeasonController.openForShow(model.findByEntryId('tv-bcs'));
        await SeasonController.handleFetchSeasonPoster('tv-bcs:s1');

        expect(ApiService.getSeasonPosters).toHaveBeenCalledWith(60059, 1, showMessage);
        expect(ModalManager.push).toHaveBeenCalledWith('poster', expect.objectContaining({
            posters: ['/alt-s1.jpg']
        }));

        // Simulate user clicking poster in modal
        const { callback } = ModalManager.push.mock.calls[0][1];
        await callback('/alt-s1.jpg');
        expect(model.getSeasonsForShow('tv-bcs')[0].customPoster).toBe('/alt-s1.jpg');

        // Reset custom poster
        await SeasonController.handleResetSeasonPoster('tv-bcs:s1');
        expect(window.electronAPI.invoke).toHaveBeenCalledWith('db:update-season', 'tv-bcs:s1', { customPoster: null });
        expect(model.getSeasonsForShow('tv-bcs')[0].customPoster).toBe('');
    });
});
