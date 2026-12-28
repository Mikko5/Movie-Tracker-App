/**
 * Tests for MediaComposite - Composite pattern (TvShowComposite -> SeasonNode -> future EpisodeNode)
 */

import { MediaNode, SeasonNode, TvShowComposite } from '../../src/model/MediaComposite.js';

describe('MediaComposite', () => {
    test('excludes Season 0 (Specials) and sorts regular seasons ascending', () => {
        const show = { entryId: 'tv-1', title: 'Better Call Saul', watchStatus: 'watching', userRating: 0 };
        const composite = new TvShowComposite(show, [
            { season_number: 2, watchStatus: 'not_watched', episode_count: 10 },
            { season_number: 0, name: 'Specials', watchStatus: 'watched', episode_count: 6 },
            { season_number: 1, watchStatus: 'watched', episode_count: 10, userRating: 4.5 }
        ]);

        expect(composite.getChildren().map(n => n.getSeasonNumber())).toEqual([1, 2]);
        expect(composite.getProgress()).toEqual({ completed: 1, total: 2, percentage: 50 });
        expect(composite.getEpisodeCount()).toBe(20);
    });

    test('deriveShowStatus rolls up watching, partial watched, all watched, and preserves want_to_watch', () => {
        const show = { entryId: 'tv-1', watchStatus: 'want_to_watch' };

        // 0 watched, 0 watching -> preserves want_to_watch
        const none = new TvShowComposite(show, [
            { season_number: 1, watchStatus: 'not_watched' },
            { season_number: 2, watchStatus: 'not_watched' }
        ]);
        expect(none.deriveShowStatus()).toBe('want_to_watch');

        // Any watching -> watching
        const watching = new TvShowComposite(show, [
            { season_number: 1, watchStatus: 'watching' },
            { season_number: 2, watchStatus: 'not_watched' }
        ]);
        expect(watching.deriveShowStatus()).toBe('watching');

        // Partial watched -> watching
        const partial = new TvShowComposite(show, [
            { season_number: 1, watchStatus: 'watched' },
            { season_number: 2, watchStatus: 'not_watched' }
        ]);
        expect(partial.deriveShowStatus()).toBe('watching');

        // All watched -> watched
        const allWatched = new TvShowComposite(show, [
            { season_number: 1, watchStatus: 'watched' },
            { season_number: 2, watchStatus: 'watched' }
        ]);
        expect(allWatched.deriveShowStatus()).toBe('watched');

        // Unchecking all seasons from either watched or watching -> want_to_watch
        const demotedFromWatched = new TvShowComposite({ entryId: 'tv-1', watchStatus: 'watched' }, [
            { season_number: 1, watchStatus: 'not_watched' }
        ]);
        expect(demotedFromWatched.deriveShowStatus()).toBe('want_to_watch');

        const demotedFromWatching = new TvShowComposite({ entryId: 'tv-1', watchStatus: 'watching' }, [
            { season_number: 1, watchStatus: 'not_watched' }
        ]);
        expect(demotedFromWatching.deriveShowStatus()).toBe('want_to_watch');

        // Manual Paused / Dropped are NEVER changed by season updates or refreshes (must be changed on the show itself)
        const droppedPartial = new TvShowComposite({ entryId: 'tv-1', watchStatus: 'dropped' }, [
            { season_number: 1, watchStatus: 'watched' },
            { season_number: 2, watchStatus: 'watching' }
        ]);
        expect(droppedPartial.deriveShowStatus('dropped')).toBe('dropped');

        const pausedAllWatched = new TvShowComposite({ entryId: 'tv-1', watchStatus: 'paused' }, [
            { season_number: 1, watchStatus: 'watched' }
        ]);
        expect(pausedAllWatched.deriveShowStatus('paused')).toBe('paused');

        const pausedZero = new TvShowComposite({ entryId: 'tv-1', watchStatus: 'paused' }, [
            { season_number: 1, watchStatus: 'not_watched' }
        ]);
        expect(pausedZero.deriveShowStatus('paused')).toBe('paused');

        // An already-Watched show stays Watched even if some seasons are Not Watched (e.g. toggling seasons or switching groupings)
        const alreadyWatchedPartial = new TvShowComposite({ entryId: 'tv-1', watchStatus: 'watched' }, [
            { season_number: 1, watchStatus: 'watched' },
            { season_number: 2, watchStatus: 'not_watched' },
            { season_number: 3, watchStatus: 'watched' }
        ]);
        expect(alreadyWatchedPartial.deriveShowStatus('watched')).toBe('watched');
    });

    test('uses manual Show Rating when set, otherwise falls back to average of rated seasons', () => {
        const seasons = [
            { season_number: 1, watchStatus: 'watched', userRating: 4.0 },
            { season_number: 2, watchStatus: 'watched', userRating: 4.5 },
            { season_number: 3, watchStatus: 'watching', userRating: 0 }
        ];

        // No manual rating -> derived from seasons (avg 4.25 -> exact 4.3, stars 4.5)
        const derived = new TvShowComposite({ entryId: 'tv-1', userRating: 0 }, seasons);
        expect(derived.getAverageSeasonRating()).toBe(4.3);
        expect(derived.getRating()).toBe(4.5);
        expect(derived.getEffectiveRatingInfo()).toEqual({
            starsValue: 4.5,
            exactValue: 4.3,
            isDerivedFromSeasons: true
        });

        // Manual show rating overrides season average
        const manual = new TvShowComposite({ entryId: 'tv-1', userRating: 5 }, seasons);
        expect(manual.getRating()).toBe(5);
        expect(manual.getEffectiveRatingInfo()).toEqual({
            starsValue: 5,
            exactValue: 5,
            isDerivedFromSeasons: false
        });
    });

    test('SeasonNode supports future child EpisodeNodes cleanly via MediaNode interface', () => {
        class MockEpisodeNode extends MediaNode {
            constructor(watched) {
                super();
                this.watched = watched;
            }
            getStatus() { return this.watched ? 'watched' : 'not_watched'; }
            getProgress() { return { completed: this.watched ? 1 : 0, total: 1, percentage: this.watched ? 100 : 0 }; }
        }

        const season = new SeasonNode({ season_number: 1 }, [
            new MockEpisodeNode(true),
            new MockEpisodeNode(false)
        ]);
        expect(season.getStatus()).toBe('watching');
        expect(season.getProgress()).toEqual({ completed: 1, total: 2, percentage: 50 });
        expect(season.getEpisodeCount()).toBe(2);
    });

    test('excludes upcoming/unreleased seasons from progress, episode count, and status rollup (Invincible S5 / Silo S4)', () => {
        const invincible = new TvShowComposite({ entryId: 'tv-inv', title: 'INVINCIBLE', watchStatus: 'watching' }, [
            { season_number: 1, air_date: '2021-03-25', episode_count: 8, watchStatus: 'watched', userRating: 4.5 },
            { season_number: 2, air_date: '2023-11-02', episode_count: 8, watchStatus: 'watched', userRating: 4.0 },
            { season_number: 3, air_date: '2025-02-06', episode_count: 8, watchStatus: 'watched', userRating: 4.5 },
            { season_number: 4, air_date: '2026-03-18', episode_count: 8, watchStatus: 'watched', userRating: 4.0 },
            { season_number: 5, tmdbSeasonId: 480007, air_date: '2099-02-17', episode_count: 8, watchStatus: 'not_watched', userRating: 0 }
        ]);

        expect(invincible.getChildren()).toHaveLength(5);
        expect(invincible.getReleasedChildren()).toHaveLength(4);
        expect(invincible.getProgress()).toEqual({ completed: 4, total: 4, percentage: 100 });
        expect(invincible.getEpisodeCount()).toBe(32);
        expect(invincible.deriveShowStatus('watching')).toBe('watched');
    });
});
