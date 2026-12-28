/**
 * Tests for TvUpdateService - Local release detection, TMDB diffing, eligibility rules,
 * silent first-run baseline, 12h cooldown, interrupt resume, and Episode Group preservation.
 */

import { TvShowModel } from '../../src/model/TvShowModel.js';
import {
    TV_UPDATE_COOLDOWN_MS,
    isTmdbStatusFinished,
    isShowEligibleForNews,
    isShowEligibleForTmdbRefresh,
    detectLocalReleases,
    diffShowSeasons,
    runStartupTvCheck
} from '../../src/model/TvUpdateService.js';

describe('TvUpdateService', () => {
    const TODAY = '2027-02-17';

    describe('eligibility helpers', () => {
        test('isTmdbStatusFinished identifies Ended and Canceled statuses', () => {
            expect(isTmdbStatusFinished('Ended')).toBe(true);
            expect(isTmdbStatusFinished('Canceled')).toBe(true);
            expect(isTmdbStatusFinished('Cancelled')).toBe(true);
            expect(isTmdbStatusFinished('Returning Series')).toBe(false);
            expect(isTmdbStatusFinished('In Production')).toBe(false);
            expect(isTmdbStatusFinished('')).toBe(false);
        });

        test('isShowEligibleForNews enforces Watching/Watched all events, Want to Watch S1 release only, Paused/Dropped none', () => {
            const watching = { watchStatus: 'watching' };
            const watched = { watchStatus: 'watched' };
            const wantToWatch = { watchStatus: 'want_to_watch' };
            const paused = { watchStatus: 'paused' };
            const dropped = { watchStatus: 'dropped' };

            for (const show of [watching, watched]) {
                expect(isShowEligibleForNews(show, 5, 'season_released')).toBe(true);
                expect(isShowEligibleForNews(show, 5, 'season_announced')).toBe(true);
                expect(isShowEligibleForNews(show, 4, 'season_date_announced')).toBe(true);
            }

            // Want to Watch: ONLY Season 1 release!
            expect(isShowEligibleForNews(wantToWatch, 1, 'season_released')).toBe(true);
            expect(isShowEligibleForNews(wantToWatch, 2, 'season_released')).toBe(false);
            expect(isShowEligibleForNews(wantToWatch, 3, 'season_released')).toBe(false);
            expect(isShowEligibleForNews(wantToWatch, 1, 'season_announced')).toBe(false);
            expect(isShowEligibleForNews(wantToWatch, 3, 'season_announced')).toBe(false);
            expect(isShowEligibleForNews(wantToWatch, 1, 'season_date_announced')).toBe(false);

            // Paused & Dropped: NEVER eligible
            for (const show of [paused, dropped]) {
                expect(isShowEligibleForNews(show, 1, 'season_released')).toBe(false);
                expect(isShowEligibleForNews(show, 5, 'season_announced')).toBe(false);
                expect(isShowEligibleForNews(show, 4, 'season_date_announced')).toBe(false);
            }
        });

        test('isShowEligibleForTmdbRefresh filters out Ended, Paused, Dropped, custom, recent sync, and premiered Want to Watch', () => {
            const nowMs = Date.parse('2027-02-17T12:00:00.000Z');
            const staleSync = '2027-02-15T00:00:00.000Z';
            const recentSync = '2027-02-17T08:00:00.000Z';

            expect(isShowEligibleForTmdbRefresh({ id: 1, media_type: 'tv', watchStatus: 'watching', tmdbStatus: 'Returning Series', lastSyncedAt: staleSync }, [], TODAY, nowMs)).toBe(true);
            expect(isShowEligibleForTmdbRefresh({ id: 2, media_type: 'tv', watchStatus: 'watched', tmdbStatus: '', lastSyncedAt: null }, [], TODAY, nowMs)).toBe(true);
            expect(isShowEligibleForTmdbRefresh({ id: 3, media_type: 'tv', watchStatus: 'watched', tmdbStatus: 'Ended', lastSyncedAt: staleSync }, [], TODAY, nowMs)).toBe(false);
            expect(isShowEligibleForTmdbRefresh({ id: 4, media_type: 'tv', watchStatus: 'paused', tmdbStatus: 'Returning Series' }, [], TODAY, nowMs)).toBe(false);
            expect(isShowEligibleForTmdbRefresh({ id: 5, media_type: 'tv', watchStatus: 'dropped', tmdbStatus: 'Returning Series' }, [], TODAY, nowMs)).toBe(false);
            expect(isShowEligibleForTmdbRefresh({ id: null, media_type: 'tv', watchStatus: 'watching' }, [], TODAY, nowMs)).toBe(false);
            // Already synced within 12h (resume protection)
            expect(isShowEligibleForTmdbRefresh({ id: 6, media_type: 'tv', watchStatus: 'watching', lastSyncedAt: recentSync }, [], TODAY, nowMs)).toBe(false);
            // Want to Watch: unreleased show -> eligible; already premiered -> skipped!
            expect(isShowEligibleForTmdbRefresh({ id: 7, media_type: 'tv', watchStatus: 'want_to_watch', first_air_date: '2027-09-01' }, [], TODAY, nowMs)).toBe(true);
            expect(isShowEligibleForTmdbRefresh(
                { id: 8, media_type: 'tv', watchStatus: 'want_to_watch', first_air_date: '2022-09-21' },
                [{ season_number: 1, air_date: '2022-09-21', episode_count: 12 }],
                TODAY,
                nowMs
            )).toBe(false);
        });
    });

    describe('detectLocalReleases', () => {
        test('detects Invincible S5 releasing today locally (0 API calls) and ignores Paused/Dropped & Want-to-Watch S3', () => {
            const shows = [
                { entryId: 'inv', title: 'INVINCIBLE', watchStatus: 'watched' },
                { entryId: 'future-s1', title: 'Brand New Show', watchStatus: 'want_to_watch' },
                { entryId: 'wtw-s3', title: 'Backlog Show', watchStatus: 'want_to_watch' },
                { entryId: 'paused-1', title: 'Paused Show', watchStatus: 'paused' }
            ];
            const seasonsMap = {
                inv: [
                    { seasonEntryId: 'inv:s4', season_number: 4, name: 'Season 4', air_date: '2026-03-18', episode_count: 8, wasUpcoming: false },
                    { seasonEntryId: 'inv:s5', season_number: 5, name: 'Season 5', air_date: '2027-02-17', episode_count: 8, wasUpcoming: true }
                ],
                'future-s1': [
                    { seasonEntryId: 'future-s1:s1', season_number: 1, name: 'Season 1', air_date: '2027-02-17', episode_count: 8, wasUpcoming: true }
                ],
                'wtw-s3': [
                    { seasonEntryId: 'wtw-s3:s3', season_number: 3, name: 'Season 3', air_date: '2027-02-17', episode_count: 10, wasUpcoming: true }
                ],
                'paused-1': [
                    { seasonEntryId: 'paused-1:s2', season_number: 2, name: 'Season 2', air_date: '2027-02-17', episode_count: 8, wasUpcoming: true }
                ]
            };

            const res = detectLocalReleases(shows, (id) => seasonsMap[id], TODAY);
            expect(res.releasedSeasonEntryIds).toEqual(['inv:s5', 'future-s1:s1', 'wtw-s3:s3']);
            expect(res.newsItems.map(n => n.newsId)).toEqual([
                'inv:s5:season_released',
                'future-s1:s1:season_released'
            ]);
        });
    });

    describe('diffShowSeasons', () => {
        test('stays silent on newly discovered seasons during first-run baseline (!lastSyncedAt)', () => {
            const show = { entryId: 'silo', title: 'Silo', watchStatus: 'watched', lastSyncedAt: null };
            const existing = [
                { seasonEntryId: 'silo:s3', season_number: 3, name: 'Season 3', air_date: '2026-07-02', episode_count: 10, wasUpcoming: false }
            ];
            const incoming = [
                { season_number: 3, name: 'Season 3', air_date: '2026-07-02', episode_count: 10 },
                { season_number: 4, name: 'Season 4', air_date: '2027-07-08', episode_count: 1 }
            ];

            const diff = diffShowSeasons(show, existing, incoming, TODAY);
            expect(diff.newsItems).toHaveLength(0);
        });

        test('detects newly announced season, TBA receiving a release date, and newly released season on synced shows', () => {
            const show = { entryId: 'spy', title: 'SPY x FAMILY', watchStatus: 'watching', lastSyncedAt: '2027-02-01T00:00:00Z' };
            const existing = [
                { seasonEntryId: 'spy:s3', season_number: 3, name: 'Season 3', air_date: '2025-10-04', episode_count: 13, wasUpcoming: false },
                { seasonEntryId: 'spy:s4', season_number: 4, name: 'Season 4', air_date: '', episode_count: 0, tmdbSeasonId: 566622, wasUpcoming: true }
            ];
            const incoming = [
                { season_number: 3, name: 'Season 3', air_date: '2025-10-04', episode_count: 13 },
                { season_number: 4, name: 'Season 4', air_date: '2027-10-05', episode_count: 12, tmdbSeasonId: 566622 },
                { season_number: 5, name: 'Season 5', air_date: '', episode_count: 0, tmdbSeasonId: 600001 }
            ];

            const diff = diffShowSeasons(show, existing, incoming, TODAY);
            expect(diff.newsItems).toEqual([
                expect.objectContaining({ newsId: 'spy:s4:season_date_announced', releaseDate: '2027-10-05' }),
                expect.objectContaining({ newsId: 'spy:s5:season_announced', releaseDate: '' })
            ]);
        });
    });

    describe('runStartupTvCheck orchestration', () => {
        test('runs Phase 1 local check even during 12h cooldown and skips TMDB calls', async () => {
            const model = new TvShowModel();
            model.setItems([
                { entryId: 'inv', id: 95557, media_type: 'tv', title: 'INVINCIBLE', watchStatus: 'watched', lastSyncedAt: '2027-02-17T06:00:00.000Z' }
            ]);
            model.setSeasonsForShow('inv', [
                { seasonEntryId: 'inv:s5', season_number: 5, name: 'Season 5', air_date: '2027-02-17', episode_count: 8, wasUpcoming: true }
            ]);

            const addedNews = [];
            const markedReleased = [];
            const invoke = jest.fn(async (channel, arg) => {
                if (channel === 'db:mark-seasons-released') { markedReleased.push(...arg); return arg.length; }
                if (channel === 'db:add-tv-news') { addedNews.push(...arg); return addedNews; }
                if (channel === 'db:get-tv-sync-meta') return { lastTvUpdateCheckAt: '2027-02-17T06:00:00.000Z' };
                return null;
            });
            const apiService = { getTvShowDetails: jest.fn(), getTvEpisodeGroupDetails: jest.fn() };

            const nowMs = Date.parse('2027-02-17T10:00:00.000Z'); // Only 4h since last check (< 12h)
            const result = await runStartupTvCheck({ model, apiService, invoke, todayIso: TODAY, nowMs, staggerMs: 0 });

            expect(result.ranNetworkSync).toBe(false);
            expect(result.localNewsCount).toBe(1);
            expect(markedReleased).toEqual(['inv:s5']);
            expect(addedNews[0].newsId).toBe('inv:s5:season_released');
            expect(apiService.getTvShowDetails).not.toHaveBeenCalled();
            expect(model.findByEntryId('inv').watchStatus).toBe('watched'); // status untouched!
        });

        test('runs throttled TMDB refresh after 12h cooldown, preserves Episode Groups, and does not stamp cooldown if a fetch fails', async () => {
            const model = new TvShowModel();
            const oldSync = '2027-02-10T00:00:00.000Z';
            model.setItems([
                { entryId: 'silo', id: 125988, media_type: 'tv', title: 'Silo', watchStatus: 'watched', tmdbStatus: 'Returning Series', lastSyncedAt: oldSync },
                { entryId: 'kaiju', id: 207468, media_type: 'tv', title: 'Kaiju No. 8', watchStatus: 'watched', tmdbStatus: 'Returning Series', episodeGroupId: 'grp-kaiju', lastSyncedAt: oldSync },
                { entryId: 'bb', id: 1396, media_type: 'tv', title: 'Breaking Bad', watchStatus: 'watched', tmdbStatus: 'Ended', lastSyncedAt: oldSync }
            ]);
            model.setSeasonsForShow('silo', [
                { seasonEntryId: 'silo:s3', season_number: 3, name: 'Season 3', air_date: '2026-07-02', episode_count: 10, wasUpcoming: false }
            ]);
            model.setSeasonsForShow('kaiju', [
                { seasonEntryId: 'kaiju:s1', season_number: 1, name: 'Season 1', air_date: '2024-04-13', episode_count: 12, wasUpcoming: false }
            ]);

            // Mock model IPC calls cleanly
            window.electronAPI.invoke.mockImplementation(async (ch, ...args) => {
                if (ch === 'db:sync-seasons') {
                    return args[1].map(s => ({ ...s, seasonEntryId: `${args[0]}:s${s.season_number}`, wasUpcoming: s.season_number >= 4 }));
                }
                return { success: true };
            });

            const addedNews = [];
            const metaWrites = [];
            const invoke = jest.fn(async (channel, arg) => {
                if (channel === 'db:get-tv-sync-meta') return { lastTvUpdateCheckAt: oldSync };
                if (channel === 'db:add-tv-news') { addedNews.push(...arg); return addedNews; }
                if (channel === 'db:set-tv-sync-meta') { metaWrites.push(arg); return arg; }
                return null;
            });

            const apiService = {
                getTvShowDetails: jest.fn(async (id) => {
                    if (id === 125988) {
                        return {
                            id: 125988,
                            tmdbStatus: 'Returning Series',
                            first_air_date: '2023-05-04',
                            seasons: [
                                { season_number: 3, name: 'Season 3', air_date: '2026-07-02', episode_count: 10 },
                                { season_number: 4, name: 'Season 4', air_date: '2027-07-08', episode_count: 1 }
                            ]
                        };
                    }
                    return null;
                }),
                getTvEpisodeGroupDetails: jest.fn(async (grpId) => {
                    if (grpId === 'grp-kaiju') {
                        return {
                            id: 'grp-kaiju',
                            name: 'Seasons',
                            seasons: [
                                { season_number: 1, name: 'Season 1', air_date: '2024-04-13', episode_count: 12 },
                                { season_number: 2, name: 'Season 2', air_date: '2025-07-19', episode_count: 11 }
                            ]
                        };
                    }
                    return null;
                })
            };

            const nowMs = Date.parse('2027-02-17T12:00:00.000Z');
            const res = await runStartupTvCheck({ model, apiService, invoke, todayIso: TODAY, nowMs, staggerMs: 0 });

            expect(res.ranNetworkSync).toBe(true);
            expect(res.checkedCount).toBe(2);
            expect(res.hadFailures).toBe(false);
            // Breaking Bad (Ended) was NEVER queried!
            expect(apiService.getTvShowDetails).toHaveBeenCalledTimes(1);
            expect(apiService.getTvShowDetails).toHaveBeenCalledWith(125988, expect.any(Function));
            // Kaiju No. 8 used its Episode Group!
            expect(apiService.getTvEpisodeGroupDetails).toHaveBeenCalledWith('grp-kaiju', expect.any(Function));
            expect(addedNews.map(n => n.newsId)).toEqual([
                'silo:s4:season_announced',
                'kaiju:s2:season_released'
            ]);
            expect(metaWrites).toHaveLength(1);
            expect(model.findByEntryId('silo').watchStatus).toBe('watched');
            expect(model.findByEntryId('kaiju').watchStatus).toBe('watched');
        });

        test('does not stamp global cooldown when a network fetch fails so next launch retries remaining shows', async () => {
            const model = new TvShowModel();
            model.setItems([
                { entryId: 's1', id: 100, media_type: 'tv', title: 'Offline Show', watchStatus: 'watching', lastSyncedAt: '2027-01-01T00:00:00Z' }
            ]);
            const metaWrites = [];
            const invoke = jest.fn(async (ch, arg) => {
                if (ch === 'db:get-tv-sync-meta') return { lastTvUpdateCheckAt: null };
                if (ch === 'db:set-tv-sync-meta') { metaWrites.push(arg); return arg; }
                return null;
            });
            const apiService = { getTvShowDetails: jest.fn().mockResolvedValue(null) };

            const res = await runStartupTvCheck({
                model,
                apiService,
                invoke,
                todayIso: TODAY,
                nowMs: Date.parse('2027-02-17T12:00:00.000Z'),
                staggerMs: 0
            });

            expect(res.hadFailures).toBe(true);
            expect(metaWrites).toHaveLength(0);
            expect(TV_UPDATE_COOLDOWN_MS).toBe(12 * 60 * 60 * 1000);
        });
    });
});
