/**
 * Tests for TmdbAdapter - Pure adapter functions normalizing TMDB Movie & TV JSON responses
 */

import {
    adaptMovieSearchResult,
    adaptTvSearchResult,
    adaptMovieDetails,
    adaptTvDetails,
    adaptTvSeasons,
    adaptTvEpisodeGroups,
    adaptEpisodeGroupToSeasons,
    isShowUnreleased,
    isSeasonUnreleased
} from '../../src/model/TmdbAdapter.js';

describe('TmdbAdapter', () => {
    describe('adaptMovieSearchResult', () => {
        test('maps movie search result to unified search contract', () => {
            const adapted = adaptMovieSearchResult({
                id: 550,
                title: 'Fight Club',
                release_date: '1999-10-15',
                poster_path: '/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg'
            });

            expect(adapted).toEqual({
                id: 550,
                title: 'Fight Club',
                date: '1999-10-15',
                poster_path: '/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg',
                media_type: 'movie'
            });
        });

        test('returns null for nullish input and fills safe defaults for missing fields', () => {
            expect(adaptMovieSearchResult(null)).toBeNull();
            expect(adaptMovieSearchResult({ id: 1 })).toEqual({
                id: 1,
                title: '',
                date: '',
                poster_path: null,
                media_type: 'movie'
            });
        });
    });

    describe('adaptTvSearchResult', () => {
        test('adapts TMDB TV name and first_air_date into title and date', () => {
            const adapted = adaptTvSearchResult({
                id: 1396,
                name: 'Breaking Bad',
                first_air_date: '2008-01-20',
                poster_path: '/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg'
            });

            expect(adapted).toEqual({
                id: 1396,
                title: 'Breaking Bad',
                date: '2008-01-20',
                poster_path: '/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg',
                media_type: 'tv'
            });
        });

        test('returns null for nullish input and handles missing fields', () => {
            expect(adaptTvSearchResult(undefined)).toBeNull();
            expect(adaptTvSearchResult({ id: 42 })).toEqual({
                id: 42,
                title: '',
                date: '',
                poster_path: null,
                media_type: 'tv'
            });
        });
    });

    describe('adaptMovieDetails', () => {
        test('maps movie details including director and genre names', () => {
            const adapted = adaptMovieDetails({
                id: 27205,
                title: 'Inception',
                poster_path: '/inception.jpg',
                release_date: '2010-07-16',
                runtime: 148,
                genres: [{ id: 28, name: 'Action' }, { id: 878, name: 'Sci-Fi' }],
                imdb_id: 'tt1375666',
                credits: {
                    crew: [{ job: 'Director', name: 'Christopher Nolan' }]
                }
            });

            expect(adapted).toMatchObject({
                id: 27205,
                media_type: 'movie',
                title: 'Inception',
                poster_path: '/inception.jpg',
                release_date: '2010-07-16',
                runtime: 148,
                genres: ['Action', 'Sci-Fi'],
                director: 'Christopher Nolan',
                imdb_id: 'tt1375666'
            });
            expect(adapted.entryId).toBeTruthy();
        });
    });

    describe('adaptTvDetails', () => {
        test('maps TV show details including seasons, episodes, genres, and external_ids.imdb_id', () => {
            const adapted = adaptTvDetails({
                id: 1396,
                name: 'Breaking Bad',
                poster_path: '/bb.jpg',
                first_air_date: '2008-01-20',
                genres: [{ id: 18, name: 'Drama' }, { id: 80, name: 'Crime' }],
                number_of_seasons: 5,
                number_of_episodes: 62,
                external_ids: {
                    imdb_id: 'tt0903747'
                },
                seasons: [
                    { id: 10, season_number: 0, name: 'Specials', episode_count: 5 },
                    { id: 11, season_number: 1, name: 'Season 1', air_date: '2008-01-20', episode_count: 7, poster_path: '/s1.jpg' }
                ]
            });

            expect(adapted).toMatchObject({
                id: 1396,
                media_type: 'tv',
                title: 'Breaking Bad',
                poster_path: '/bb.jpg',
                first_air_date: '2008-01-20',
                genres: ['Drama', 'Crime'],
                number_of_seasons: 5,
                number_of_episodes: 62,
                imdb_id: 'tt0903747',
                seasons: [
                    { tmdbSeasonId: 11, season_number: 1, name: 'Season 1', air_date: '2008-01-20', episode_count: 7, poster_path: '/s1.jpg' }
                ]
            });
            expect(adapted.entryId).toBeTruthy();
        });

        test('adaptTvSeasons excludes Season 0 while preserving upcoming/unreleased regular seasons sorted ascending', () => {
            const adapted = adaptTvSeasons([
                { id: 3, season_number: 2, name: 'Season 2', episode_count: 10, air_date: '2023-11-02' },
                { id: 1, season_number: 0, name: 'Specials', episode_count: 6, air_date: '2023-07-21' },
                { id: 4, season_number: 4, name: 'Season 4', episode_count: 0, air_date: null },
                { id: 5, season_number: 5, name: 'Season 5', episode_count: 8, air_date: '2099-02-17' },
                { id: 2, season_number: 1, name: 'Season 1', episode_count: 10, air_date: '2021-03-25' }
            ]);
            expect(adapted.map(s => s.season_number)).toEqual([1, 2, 4, 5]);
        });

        test('isSeasonUnreleased detects future dates, future years, 0-ep TBAs, and null-date TMDB TBAs', () => {
            // Invincible S5 & Silo S4 (future ISO dates)
            expect(isSeasonUnreleased({ tmdbSeasonId: 480007, air_date: '2027-02-17', episode_count: 8, watchStatus: 'not_watched' }, '2026-12-28')).toBe(true);
            expect(isSeasonUnreleased({ tmdbSeasonId: 532506, air_date: '2027-07-08', episode_count: 1, watchStatus: 'not_watched' }, '2026-12-28')).toBe(true);
            // Year-only future date
            expect(isSeasonUnreleased({ tmdbSeasonId: 700, air_date: '2028', episode_count: 8, watchStatus: 'not_watched' }, '2026-12-28')).toBe(true);
            // SPY x FAMILY S4 (TBA 0-ep / null date)
            expect(isSeasonUnreleased({ tmdbSeasonId: 566622, air_date: null, episode_count: 0, watchStatus: 'not_watched' }, '2026-12-28')).toBe(true);
            // Released seasons (Invincible S4 & Silo S3)
            expect(isSeasonUnreleased({ tmdbSeasonId: 480006, air_date: '2026-03-18', episode_count: 8, watchStatus: 'not_watched' }, '2026-12-28')).toBe(false);
            expect(isSeasonUnreleased({ tmdbSeasonId: 512220, air_date: '2026-07-02', episode_count: 10, watchStatus: 'not_watched' }, '2026-12-28')).toBe(false);
            // Once release date arrives -> released
            expect(isSeasonUnreleased({ tmdbSeasonId: 480007, air_date: '2027-02-17', episode_count: 8, watchStatus: 'not_watched' }, '2027-02-17')).toBe(false);
            // Custom non-TMDB season with blank air_date -> treated as released
            expect(isSeasonUnreleased({ tmdbSeasonId: null, air_date: '', episode_count: 8, watchStatus: 'not_watched' }, '2026-12-28')).toBe(false);
        });

        test('handles missing external_ids and null counts cleanly', () => {
            const adapted = adaptTvDetails({
                id: 999,
                name: 'Mystery Show',
                genres: []
            });

            expect(adapted).toMatchObject({
                id: 999,
                media_type: 'tv',
                title: 'Mystery Show',
                first_air_date: '',
                genres: [],
                number_of_seasons: null,
                number_of_episodes: null,
                imdb_id: ''
            });
        });

        test('isShowUnreleased identifies future and TBA TMDB shows without flagging released or custom shows', () => {
            expect(isShowUnreleased({ id: 1, first_air_date: '2027-05-14' }, '2026-12-28')).toBe(true);
            expect(isShowUnreleased({ id: 2, first_air_date: '' }, '2026-12-28')).toBe(true);
            expect(isShowUnreleased({ id: 3, first_air_date: null }, '2026-12-28')).toBe(true);
            expect(isShowUnreleased({ id: 4, first_air_date: '2026-12-28' }, '2026-12-28')).toBe(false);
            expect(isShowUnreleased({ id: 5, first_air_date: '2020-01-01' }, '2026-12-28')).toBe(false);
            expect(isShowUnreleased({ id: null, first_air_date: '' }, '2026-12-28')).toBe(false);
            expect(isShowUnreleased({ id: 6 }, '2026-12-28')).toBe(false);
        });
    });

    describe('adaptTvEpisodeGroups & adaptEpisodeGroupToSeasons', () => {
        test('normalizes TMDB episode groups and filters out empty groupings', () => {
            const adapted = adaptTvEpisodeGroups([
                { id: 'grp-empty', name: 'Empty', type: 6, group_count: 0, episode_count: 0 },
                { id: 'grp-seasons', name: 'Seasons', type: 7, group_count: 2, episode_count: 23, description: 'Broadcast seasons' }
            ]);

            expect(adapted).toEqual([
                {
                    id: 'grp-seasons',
                    name: 'Seasons',
                    type: 7,
                    typeLabel: 'TV',
                    group_count: 2,
                    episode_count: 23,
                    description: 'Broadcast seasons'
                }
            ]);
        });

        test('converts episode group sub-groups into normalized seasons, excluding order-0 Specials and 0-episode groups', () => {
            const seasons = adaptEpisodeGroupToSeasons({
                id: 'grp-kaiju',
                name: 'Seasons',
                groups: [
                    { order: 0, name: 'Specials', episodes: [{ id: 1, air_date: '2025-07-05' }] },
                    { order: 3, name: 'Season 3 (TBA)', episodes: [] },
                    {
                        order: 2,
                        name: 'Season 2',
                        episodes: [
                            { id: 13, air_date: '2025-07-19' },
                            { id: 14, air_date: '2025-07-26' }
                        ]
                    },
                    {
                        order: 1,
                        name: 'Season 1',
                        episodes: [
                            { id: 2, air_date: '2024-04-20' },
                            { id: 1, air_date: '2024-04-13' }
                        ]
                    }
                ]
            });

            expect(seasons).toEqual([
                { tmdbSeasonId: null, season_number: 1, name: 'Season 1', air_date: '2024-04-13', episode_count: 2, poster_path: null },
                { tmdbSeasonId: null, season_number: 2, name: 'Season 2', air_date: '2025-07-19', episode_count: 2, poster_path: null }
            ]);
        });
    });
});
