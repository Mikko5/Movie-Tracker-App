/**
 * Tests for SeasonController - Lazy backfill, Refresh Seasons, 3-state status + smart Today auto-fill,
 * Composite status rollup, instant auto-save, and season poster picker/reset.
 */

jest.mock('../../src/model/ApiService.js', () => ({
    getTvShowDetails: jest.fn(),
    getSeasonPosters: jest.fn(),
    getAllPosters: jest.fn(),
    getTvEpisodeGroups: jest.fn().mockResolvedValue([]),
    getTvEpisodeGroupDetails: jest.fn()
}));

jest.mock('../../src/view/SeasonListView.js', () => ({
    renderSeasons: jest.fn(),
    resetExpandedSeason: jest.fn(),
    toggleExpandedSeason: jest.fn(),
    renderEpisodeGroupSelector: jest.fn(),
    setEpisodeGroupSelectDisabled: jest.fn(),
    getSeasonDetailsFormData: jest.fn(),
    setSeasonFormatInputValue: jest.fn(),
    syncFormatChipSelection: jest.fn()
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

        // 2. Mark S1 (watching -> watched) auto-fills finishDate; S2 (not_watched -> watched) leaves finishDate blank
        await SeasonController.handleStatusChange('tv-bcs:s1', 'watched');
        await SeasonController.handleStatusChange('tv-bcs:s2', 'watched');
        expect(model.findByEntryId('tv-bcs').watchStatus).toBe('watched');
        expect(model.getSeasonsForShow('tv-bcs')[0].finishDate).toBe(today);
        expect(model.getSeasonsForShow('tv-bcs')[1].finishDate).toBe('');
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

    test('handleEpisodeGroupChange switches flattened anime show to multi-season Episode Group and Refresh preserves it', async () => {
        const kaiju = {
            entryId: 'tv-kaiju',
            id: 207468,
            media_type: 'tv',
            title: 'Kaiju No. 8',
            watchStatus: 'watched',
            userRating: 0,
            number_of_seasons: 1,
            number_of_episodes: 23,
            episodeGroupId: null,
            episodeGroupName: null
        };
        model.setItems([kaiju]);
        model.setSeasonsForShow('tv-kaiju', [
            { seasonEntryId: 'tv-kaiju:s1', parentEntryId: 'tv-kaiju', season_number: 1, name: 'Season 1', episode_count: 23, watchStatus: 'watched', userRating: 4.5 }
        ]);

        ApiService.getTvEpisodeGroups.mockResolvedValueOnce([
            { id: 'grp-seasons', name: 'Seasons', type: 7, typeLabel: 'TV', group_count: 2, episode_count: 23 }
        ]);
        ApiService.getTvEpisodeGroupDetails.mockResolvedValue({
            id: 'grp-seasons',
            name: 'Seasons',
            type: 7,
            seasons: [
                { tmdbSeasonId: null, season_number: 1, name: 'Season 1', air_date: '2024-04-13', episode_count: 12, poster_path: null },
                { tmdbSeasonId: null, season_number: 2, name: 'Season 2', air_date: '2025-07-19', episode_count: 11, poster_path: null }
            ]
        });

        window.electronAPI.invoke.mockImplementation((channel, ...args) => {
            if (channel === 'db:sync-seasons') {
                const [parentId, incoming] = args;
                return Promise.resolve(incoming.map(s => ({
                    seasonEntryId: `${parentId}:s${s.season_number}`,
                    parentEntryId: parentId,
                    ...s,
                    watchStatus: s.season_number === 1 ? 'watched' : 'not_watched',
                    userRating: s.season_number === 1 ? 4.5 : 0
                })));
            }
            if (channel === 'db:update-media') return Promise.resolve(args[1]);
            return Promise.resolve(null);
        });

        await SeasonController.openForShow(model.findByEntryId('tv-kaiju'));
        await SeasonController.handleEpisodeGroupChange('grp-seasons');

        const updatedShow = model.findByEntryId('tv-kaiju');
        expect(updatedShow.episodeGroupId).toBe('grp-seasons');
        expect(updatedShow.episodeGroupName).toBe('Seasons');
        expect(updatedShow.number_of_seasons).toBe(2);
        // Switching grouping on a Watched show keeps it Watched even when an unwatched season appears
        expect(updatedShow.watchStatus).toBe('watched');
        expect(model.getSeasonsForShow('tv-kaiju')).toHaveLength(2);
        expect(window.electronAPI.invoke).toHaveBeenCalledWith(
            'db:sync-seasons',
            'tv-kaiju',
            expect.any(Array),
            { pruneRemoved: true }
        );

        // Refresh Seasons uses the active Episode Group instead of reverting to default Season 1
        ApiService.getTvShowDetails.mockClear();
        ApiService.getTvEpisodeGroupDetails.mockClear();
        await SeasonController.syncSeasonsFromTmdb(updatedShow, { notify: true });
        expect(ApiService.getTvEpisodeGroupDetails).toHaveBeenCalledWith('grp-seasons', showMessage);
        expect(ApiService.getTvShowDetails).not.toHaveBeenCalled();

        // Fetch Poster for an Episode Group season goes directly to show posters
        ApiService.getAllPosters.mockResolvedValueOnce(['/kaiju-s2-poster.jpg']);
        await SeasonController.handleFetchSeasonPoster('tv-kaiju:s2');
        expect(ApiService.getAllPosters).toHaveBeenCalledWith(207468, showMessage, 'tv');
    });

    test('handleEpisodeGroupChange never alters show watchStatus even if all grouped seasons are not_watched', async () => {
        const watchingShow = {
            entryId: 'tv-watching',
            id: 99999,
            media_type: 'tv',
            title: 'Blue Lock',
            watchStatus: 'watching',
            userRating: 0,
            number_of_seasons: 1,
            number_of_episodes: 24,
            episodeGroupId: null,
            episodeGroupName: null
        };
        model.setItems([watchingShow]);
        model.setSeasonsForShow('tv-watching', [
            { seasonEntryId: 'tv-watching:s1', parentEntryId: 'tv-watching', season_number: 1, name: 'Season 1', episode_count: 24, watchStatus: 'not_watched', userRating: 0 }
        ]);

        ApiService.getTvEpisodeGroups.mockResolvedValueOnce([
            { id: 'grp-bluelock', name: 'Seasons', type: 7, typeLabel: 'TV', group_count: 2, episode_count: 38 }
        ]);
        ApiService.getTvEpisodeGroupDetails.mockResolvedValue({
            id: 'grp-bluelock',
            name: 'Seasons',
            type: 7,
            seasons: [
                { tmdbSeasonId: null, season_number: 1, name: 'Season 1', air_date: '2022-10-09', episode_count: 24, poster_path: null },
                { tmdbSeasonId: null, season_number: 2, name: 'Season 2', air_date: '2024-10-05', episode_count: 14, poster_path: null }
            ]
        });

        window.electronAPI.invoke.mockImplementation((channel, ...args) => {
            if (channel === 'db:sync-seasons') {
                const [parentId, incoming] = args;
                return Promise.resolve(incoming.map(s => ({
                    seasonEntryId: `${parentId}:s${s.season_number}`,
                    parentEntryId: parentId,
                    ...s,
                    watchStatus: 'not_watched',
                    userRating: 0
                })));
            }
            if (channel === 'db:update-media') return Promise.resolve(args[1]);
            return Promise.resolve(null);
        });

        await SeasonController.openForShow(model.findByEntryId('tv-watching'));
        await SeasonController.handleEpisodeGroupChange('grp-bluelock');

        expect(model.findByEntryId('tv-watching').watchStatus).toBe('watching');
        expect(model.findByEntryId('tv-watching').episodeGroupId).toBe('grp-bluelock');
    });

    test('handleOpenSeasonDetails & handleSeasonDetailsSubmit save format, isRewatch, and comment with dynamic suggestions', async () => {
        const s1 = { seasonEntryId: 'tv-bcs:s1', parentEntryId: 'tv-bcs', season_number: 1, name: 'Season 1', watchStatus: 'watched', format: 'Netflix', isRewatch: false, comment: '' };
        const s2 = { seasonEntryId: 'tv-bcs:s2', parentEntryId: 'tv-bcs', season_number: 2, name: 'Season 2', watchStatus: 'watching', format: '', isRewatch: false, comment: '' };
        model.setSeasonsForShow('tv-bcs', [s1, s2]);

        window.electronAPI.invoke.mockImplementation((channel, id, updates) => {
            if (channel === 'db:update-season') {
                const current = model.getSeasonsForShow('tv-bcs').find(s => s.seasonEntryId === id);
                return Promise.resolve({ ...current, ...updates });
            }
            return Promise.resolve(null);
        });

        await SeasonController.openForShow(model.findByEntryId('tv-bcs'));
        SeasonController.handleOpenSeasonDetails('tv-bcs:s2');

        expect(ModalManager.push).toHaveBeenCalledWith('seasonDetails', expect.objectContaining({
            season: expect.objectContaining({ seasonEntryId: 'tv-bcs:s2' }),
            suggestions: expect.objectContaining({ showDefaultFormat: 'Netflix' })
        }));

        SeasonListView.getSeasonDetailsFormData.mockReturnValueOnce({
            format: 'Netflix',
            isRewatch: true,
            comment: 'Even better on rewatch'
        });
        await SeasonController.handleSeasonDetailsSubmit({ preventDefault: jest.fn() });

        expect(window.electronAPI.invoke).toHaveBeenCalledWith('db:update-season', 'tv-bcs:s2', {
            format: 'Netflix',
            isRewatch: true,
            comment: 'Even better on rewatch'
        });
        expect(model.getSeasonsForShow('tv-bcs')[1]).toMatchObject({
            format: 'Netflix',
            isRewatch: true,
            comment: 'Even better on rewatch'
        });
        expect(ModalManager.pop).toHaveBeenCalled();
    });
});
