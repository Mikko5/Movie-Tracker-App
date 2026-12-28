/**
 * Tests for TvShowModel & MediaModel base class
 */

import { TvShowModel } from '../../src/model/TvShowModel.js';

describe('TvShowModel & MediaModel', () => {
    let model;

    beforeEach(() => {
        model = new TvShowModel();
        jest.clearAllMocks();
    });

    test('initializes with tv mediaType and default filters/sort', () => {
        expect(model.getMediaType()).toBe('tv');
        expect(model.getCurrentSort()).toBe('added-desc');
        expect(model.getFilters()).toEqual({ status: 'all', genre: 'all', year: 'all' });
    });

    test('adds, finds by entryId and tmdbId, updates, and deletes TV shows', () => {
        const show = {
            entryId: 'tv-1',
            id: 1396,
            title: 'Breaking Bad',
            watchStatus: 'watching',
            first_air_date: '2008-01-20',
            genres: ['Drama', 'Crime']
        };

        model.addItem(show);
        expect(model.getItems()).toHaveLength(1);
        expect(model.findByEntryId('tv-1').title).toBe('Breaking Bad');
        expect(model.findByTmdbId(1396).entryId).toBe('tv-1');
        expect(model.findByTmdbId('1396').entryId).toBe('tv-1');

        expect(model.updateItem('tv-1', { ...show, watchStatus: 'watched', userRating: 5 })).toBe(true);
        expect(model.findByEntryId('tv-1').watchStatus).toBe('watched');

        expect(model.deleteItem('tv-1')).toBe(true);
        expect(model.getItems()).toHaveLength(0);
    });

    test('filters by status, genre, and first_air_date year and computes status counts', () => {
        model.setItems([
            { entryId: '1', title: 'Breaking Bad', watchStatus: 'watched', genres: ['Drama', 'Crime'], first_air_date: '2008-01-20', userRating: 5, createdAt: '2026-01-01T10:00:00Z' },
            { entryId: '2', title: 'Severance', watchStatus: 'watching', genres: ['Drama', 'Sci-Fi'], first_air_date: '2022-02-18', userRating: 4.5, createdAt: '2026-01-03T10:00:00Z' },
            { entryId: '3', title: 'Andor', watchStatus: 'want_to_watch', genres: ['Sci-Fi'], first_air_date: '2022-09-21', userRating: 0, createdAt: '2026-01-02T10:00:00Z' },
            { entryId: '4', title: 'Dark', watchStatus: 'paused', genres: ['Sci-Fi'], first_air_date: '2017-12-01', userRating: 4, createdAt: '2026-01-04T10:00:00Z' },
            { entryId: '5', title: 'Westworld', watchStatus: 'dropped', genres: ['Sci-Fi'], first_air_date: '2016-10-02', userRating: 2.5, createdAt: '2026-01-05T10:00:00Z' }
        ]);

        expect(model.getStatusCounts()).toEqual({
            all: 5,
            watching: 1,
            watched: 1,
            want_to_watch: 1,
            paused: 1,
            dropped: 1
        });

        model.setFilter('status', 'watching');
        expect(model.getFilteredAndSortedItems().map(s => s.title)).toEqual(['Severance']);

        model.setFilter('status', 'paused');
        expect(model.getFilteredAndSortedItems().map(s => s.title)).toEqual(['Dark']);

        model.setFilter('status', 'dropped');
        expect(model.getFilteredAndSortedItems().map(s => s.title)).toEqual(['Westworld']);

        model.resetFilters();
        model.setFilter('genre', 'Sci-Fi');
        model.setFilter('year', '2022');
        expect(model.getFilteredAndSortedItems().map(s => s.title)).toEqual(['Severance', 'Andor']);
    });

    test('sorts by date added, rating, and title', () => {
        model.setItems([
            { entryId: '1', title: 'Zulu', userRating: 3, createdAt: '2026-01-01T00:00:00Z' },
            { entryId: '2', title: 'Alpha', userRating: 5, createdAt: '2026-01-03T00:00:00Z' },
            { entryId: '3', title: 'Middle', userRating: 0, createdAt: '2026-01-02T00:00:00Z' }
        ]);

        model.setCurrentSort('added-desc');
        expect(model.getFilteredAndSortedItems().map(s => s.title)).toEqual(['Alpha', 'Middle', 'Zulu']);

        model.setCurrentSort('added-asc');
        expect(model.getFilteredAndSortedItems().map(s => s.title)).toEqual(['Zulu', 'Middle', 'Alpha']);

        model.setCurrentSort('rating-desc');
        expect(model.getFilteredAndSortedItems().map(s => s.title)).toEqual(['Alpha', 'Zulu', 'Middle']);

        model.setCurrentSort('title-asc');
        expect(model.getFilteredAndSortedItems().map(s => s.title)).toEqual(['Alpha', 'Middle', 'Zulu']);
    });

    test('persists add, update, and delete via granular DB IPC channels', async () => {
        const showMessage = jest.fn();
        window.electronAPI.invoke.mockResolvedValue({ success: true });

        const item = { entryId: 'tv-99', title: 'Dark', media_type: 'tv', watchStatus: 'watching' };
        expect(await model.persistAdd(item, showMessage)).toBe(true);
        expect(window.electronAPI.invoke).toHaveBeenCalledWith('db:add-media', item);

        expect(await model.persistUpdate('tv-99', item, showMessage)).toBe(true);
        expect(window.electronAPI.invoke).toHaveBeenCalledWith('db:update-media', 'tv-99', item);

        expect(await model.persistDelete('tv-99', showMessage)).toBe(true);
        expect(window.electronAPI.invoke).toHaveBeenCalledWith('db:delete-media', 'tv-99');
        expect(showMessage).not.toHaveBeenCalled();
    });

    test('caches TvShowComposite instances and invalidates cleanly on show or season mutations', () => {
        const show = { entryId: 'tv-cache', title: 'Better Call Saul', watchStatus: 'watching', userRating: 0 };
        model.setItems([show]);
        model.setSeasonsForShow('tv-cache', [
            { seasonEntryId: 'tv-cache:s1', season_number: 1, watchStatus: 'watched', userRating: 4.0 },
            { seasonEntryId: 'tv-cache:s2', season_number: 2, watchStatus: 'watching', userRating: 0 }
        ]);

        const first = model.getComposite('tv-cache');
        const second = model.getComposite(show);
        expect(second).toBe(first);
        expect(first.getRating()).toBe(4.0);
        expect(first.getProgress().completed).toBe(1);

        // Season update invalidates cache and reflects new rating/progress
        model.updateSeasonInMemory('tv-cache', {
            seasonEntryId: 'tv-cache:s2',
            season_number: 2,
            watchStatus: 'watched',
            userRating: 5.0
        });
        const afterSeasonUpdate = model.getComposite('tv-cache');
        expect(afterSeasonUpdate).not.toBe(first);
        expect(afterSeasonUpdate.getRating()).toBe(4.5);
        expect(afterSeasonUpdate.getProgress().completed).toBe(2);

        // Show update (manual rating override) invalidates cache
        const updatedShow = { ...show, userRating: 5 };
        model.updateItem('tv-cache', updatedShow);
        const afterShowUpdate = model.getComposite('tv-cache');
        expect(afterShowUpdate).not.toBe(afterSeasonUpdate);
        expect(afterShowUpdate.getRating()).toBe(5);

        // Passing an unsaved/modified clone bypasses stale cache entry
        const previewClone = { ...updatedShow, userRating: 3 };
        expect(model.getComposite(previewClone).getRating()).toBe(3);

        // Deleting show clears cache entry
        model.deleteItem('tv-cache');
        expect(model.compositeCache.has('tv-cache')).toBe(false);
    });

    test('getFormatSuggestions prioritizes current show formats, then most-used library formats, then defaults', () => {
        model.setSeasonsForShow('show-a', [
            { seasonEntryId: 'show-a:s1', season_number: 1, format: 'Apple TV+' },
            { seasonEntryId: 'show-a:s2', season_number: 2, format: 'apple tv+' }
        ]);
        model.setSeasonsForShow('show-b', [
            { seasonEntryId: 'show-b:s1', season_number: 1, format: 'Crunchyroll' },
            { seasonEntryId: 'show-b:s2', season_number: 2, format: 'Crunchyroll' },
            { seasonEntryId: 'show-b:s3', season_number: 3, format: 'Videoland' }
        ]);

        const forShowA = model.getFormatSuggestions('show-a');
        expect(forShowA.showDefaultFormat).toBe('Apple TV+');
        expect(forShowA.userHistory).toEqual(['Apple TV+', 'Crunchyroll', 'Videoland']);
        expect(forShowA.allSuggestions.slice(0, 3)).toEqual(['Apple TV+', 'Crunchyroll', 'Videoland']);
        expect(forShowA.allSuggestions).toContain('Netflix');
        // No case-insensitive duplicates
        expect(forShowA.allSuggestions.filter(f => f.toLowerCase() === 'apple tv+')).toHaveLength(1);
    });
});
