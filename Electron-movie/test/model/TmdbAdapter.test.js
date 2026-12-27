/**
 * Tests for TmdbAdapter - Pure adapter functions normalizing TMDB Movie & TV JSON responses
 */

import {
    adaptMovieSearchResult,
    adaptTvSearchResult,
    adaptMovieDetails,
    adaptTvDetails,
    adaptTvSeasons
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

        test('adaptTvSeasons excludes Season 0 and sorts ascending', () => {
            const adapted = adaptTvSeasons([
                { id: 3, season_number: 2, name: 'Season 2', episode_count: 10 },
                { id: 1, season_number: 0, name: 'Specials', episode_count: 6 },
                { id: 2, season_number: 1, name: 'Season 1', episode_count: 10 }
            ]);
            expect(adapted.map(s => s.season_number)).toEqual([1, 2]);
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
    });
});
