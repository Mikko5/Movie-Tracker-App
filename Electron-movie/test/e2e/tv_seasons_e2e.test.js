const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert');
const DatabaseService = require('../../src/core/DatabaseService');

async function runTests() {
    console.log('\n==============================================================');
    console.log('RUNNING PLAYWRIGHT TV SHOW SEASONS (PHASE 2) E2E TESTS');
    console.log('==============================================================\n');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'movie-tracker-seasons-e2e-'));
    const dataDir = path.join(tmpDir, 'data');
    const userDataDir = path.join(tmpDir, 'userData');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(userDataDir, { recursive: true });

    DatabaseService.init({
        isDev: true,
        userDataPath: userDataDir,
        dataDir
    });

    // Put background startup TV sync inside its 12h cooldown so manual "Refresh Seasons" (Test 5)
    // is tested cleanly without background startup pre-fetching Season 3 first
    DatabaseService.setTvSyncMeta({ lastTvUpdateCheckAt: new Date().toISOString() });

    // Seed Better Call Saul with manual userRating=0 so season-average rating shines on the card
    DatabaseService.insertMedia({
        entryId: 'e2e-bcs',
        id: 60059,
        media_type: 'tv',
        title: 'Better Call Saul',
        poster_path: '/bcs.jpg',
        first_air_date: '2015-02-08',
        genres: ['Crime', 'Drama'],
        number_of_seasons: 2,
        number_of_episodes: 20,
        imdb_id: 'tt3032476',
        watchStatus: 'watching',
        userRating: 0
    });

    DatabaseService.syncShowSeasons('e2e-bcs', [
        { id: 64929, season_number: 0, name: 'Specials', episode_count: 6, poster_path: '/spec.jpg' },
        { id: 60223, season_number: 1, name: 'Season 1', air_date: '2015-02-08', episode_count: 10, poster_path: '/s1.jpg', watchStatus: 'watched', userRating: 4.5, startDate: '2026-08-11', finishDate: '2026-09-06' },
        { id: 72040, season_number: 2, name: 'Season 2', air_date: '2016-02-15', episode_count: 10, poster_path: '/s2.jpg', watchStatus: 'watching', userRating: 0, startDate: '2026-09-13', finishDate: '' }
    ], false);

    // Also seed Kaiju No. 8 (1 flattened TMDB season -> can switch to 2-season TMDB Episode Group)
    DatabaseService.insertMedia({
        entryId: 'e2e-kaiju',
        id: 207468,
        media_type: 'tv',
        title: 'Kaiju No. 8',
        poster_path: '/kaiju.jpg',
        first_air_date: '2024-04-13',
        genres: ['Animation', 'Action & Adventure'],
        number_of_seasons: 1,
        number_of_episodes: 23,
        imdb_id: 'tt21975436',
        watchStatus: 'watched',
        userRating: 0
    });
    DatabaseService.syncShowSeasons('e2e-kaiju', [
        { id: 303500, season_number: 1, name: 'Season 1', air_date: '2024-04-13', episode_count: 23, poster_path: '/kaiju-s1.jpg', watchStatus: 'watched', userRating: 4.5 }
    ], false);

    // Seed INVINCIBLE (S1-S4 released + S5 releasing 17-02-2027) and Silo (S1-S3 released + S4 releasing 08-07-2027)
    DatabaseService.insertMedia({
        entryId: 'e2e-invincible',
        id: 95557,
        media_type: 'tv',
        title: 'INVINCIBLE',
        poster_path: '/inv.jpg',
        first_air_date: '2021-03-25',
        genres: ['Animation', 'Sci-Fi & Fantasy', 'Action & Adventure'],
        number_of_seasons: 4,
        number_of_episodes: 32,
        imdb_id: 'tt6741278',
        watchStatus: 'watched',
        userRating: 0
    });
    DatabaseService.syncShowSeasons('e2e-invincible', [
        { id: 136020, season_number: 1, name: 'Season 1', air_date: '2021-03-25', episode_count: 8, poster_path: '/inv-s1.jpg', watchStatus: 'watched', userRating: 4.5 },
        { id: 325266, season_number: 2, name: 'Season 2', air_date: '2023-11-02', episode_count: 8, poster_path: '/inv-s2.jpg', watchStatus: 'watched', userRating: 4 },
        { id: 423637, season_number: 3, name: 'Season 3', air_date: '2025-02-06', episode_count: 8, poster_path: '/inv-s3.jpg', watchStatus: 'watched', userRating: 4.5 },
        { id: 480006, season_number: 4, name: 'Season 4', air_date: '2026-03-18', episode_count: 8, poster_path: '/inv-s4.jpg', watchStatus: 'watched', userRating: 4.5 },
        { id: 480007, season_number: 5, name: 'Season 5', air_date: '2027-02-17', episode_count: 8, poster_path: null, watchStatus: 'not_watched', userRating: 0 }
    ], false);

    DatabaseService.insertMedia({
        entryId: 'e2e-silo',
        id: 125988,
        media_type: 'tv',
        title: 'Silo',
        poster_path: '/silo.jpg',
        first_air_date: '2023-05-04',
        genres: ['Sci-Fi & Fantasy', 'Drama'],
        number_of_seasons: 3,
        number_of_episodes: 30,
        imdb_id: 'tt14688458',
        watchStatus: 'watched',
        userRating: 0
    });
    DatabaseService.syncShowSeasons('e2e-silo', [
        { id: 196076, season_number: 1, name: 'Season 1', air_date: '2023-05-04', episode_count: 10, poster_path: '/silo-s1.jpg', watchStatus: 'watched', userRating: 4.5 },
        { id: 404198, season_number: 2, name: 'Season 2', air_date: '2024-11-14', episode_count: 10, poster_path: '/silo-s2.jpg', watchStatus: 'watched', userRating: 4 },
        { id: 512220, season_number: 3, name: 'Season 3', air_date: '2026-07-02', episode_count: 10, poster_path: '/silo-s3.jpg', watchStatus: 'not_watched', userRating: 0 },
        { id: 532506, season_number: 4, name: 'Season 4', air_date: '2027-07-08', episode_count: 1, poster_path: null, watchStatus: 'not_watched', userRating: 0 }
    ], false);

    let browser;
    const launchArgs = ['--allow-file-access-from-files'];
    try {
        browser = await chromium.launch({ headless: true, args: launchArgs });
    } catch (_) {
        try {
            browser = await chromium.launch({ headless: true, channel: 'msedge', args: launchArgs });
        } catch (_) {
            browser = await chromium.launch({ headless: true, channel: 'chrome', args: launchArgs });
        }
    }

    try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
        const page = await context.newPage();

        const pageErrors = [];
        page.on('pageerror', err => pageErrors.push(err.message));

        // Mock TMDB endpoints for Season Poster picker, Refresh Seasons, and Episode Groups
        await page.route('https://tmdb-proxy.movie-feed.workers.dev/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/tv/60059/episode_groups') || url.includes('/tv/95557/episode_groups') || url.includes('/tv/125988/episode_groups')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ results: [] })
                });
            }
            if (url.includes('/tv/207468/episode_groups')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: [
                            // TMDB raw summary includes order-0 Specials (3 groups, 59 eps) — UI must enrich to exact 2 seasons, 23 eps!
                            { id: 'grp-kaiju-seasons', name: 'Seasons', type: 6, group_count: 3, episode_count: 59 }
                        ]
                    })
                });
            }
            if (url.includes('/tv/episode_group/grp-kaiju-seasons')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 'grp-kaiju-seasons',
                        name: 'Seasons',
                        type: 6,
                        groups: [
                            { order: 0, name: 'Specials', episodes: Array.from({ length: 36 }, (_, i) => ({ id: 900 + i, air_date: '2024-12-06' })) },
                            { order: 1, name: 'Season 1', episodes: Array.from({ length: 12 }, (_, i) => ({ id: i + 1, air_date: '2024-04-13' })) },
                            { order: 2, name: 'Season 2', episodes: Array.from({ length: 11 }, (_, i) => ({ id: i + 13, air_date: '2025-07-19' })) }
                        ]
                    })
                });
            }
            if (url.includes('/tv/60059/season/1/images')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        posters: Array.from({ length: 30 }, (_, i) => ({ file_path: i === 0 ? '/bcs-s1-alt.jpg' : `/bcs-s1-${i}.jpg` }))
                    })
                });
            }
            if (url.includes('/tv/60059/images')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        posters: Array.from({ length: 30 }, (_, i) => ({ file_path: `/bcs-show-${i}.jpg` }))
                    })
                });
            }
            if (url.includes('/tv/60059')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 60059,
                        name: 'Better Call Saul',
                        poster_path: '/bcs.jpg',
                        first_air_date: '2015-02-08',
                        genres: [{ name: 'Crime' }, { name: 'Drama' }],
                        number_of_seasons: 3,
                        number_of_episodes: 30,
                        external_ids: { imdb_id: 'tt3032476' },
                        seasons: [
                            { id: 64929, season_number: 0, name: 'Specials', episode_count: 6 },
                            { id: 60223, season_number: 1, name: 'Season 1', air_date: '2015-02-08', episode_count: 10, poster_path: '/s1.jpg' },
                            { id: 72040, season_number: 2, name: 'Season 2', air_date: '2016-02-15', episode_count: 10, poster_path: '/s2.jpg' },
                            { id: 83956, season_number: 3, name: 'Season 3', air_date: '2017-04-10', episode_count: 10, poster_path: '/s3.jpg' }
                        ]
                    })
                });
            }
            return route.fulfill({ status: 404, body: '{}' });
        });

        await page.exposeFunction('__nodeInvoke', async (channel, ...args) => {
            if (channel === 'db:get-all' || channel === 'read-json') return DatabaseService.getAllMedia(args[0]);
            if (channel === 'db:get-all-seasons') return DatabaseService.getAllSeasonsGrouped();
            if (channel === 'db:get-seasons') return DatabaseService.getSeasonsByShow(args[0]);
            if (channel === 'db:sync-seasons') return DatabaseService.syncShowSeasons(args[0], args[1], true, args[2] || {});
            if (channel === 'db:get-tv-news') return DatabaseService.getTvNews();
            if (channel === 'db:get-tv-sync-meta') return DatabaseService.getTvSyncMeta();
            if (channel === 'db:set-tv-sync-meta') return DatabaseService.setTvSyncMeta(args[0]);
            if (channel === 'db:mark-seasons-released') return DatabaseService.markSeasonsReleased(args[0]);
            if (channel === 'show-confirm-dialog') return true;
            if (channel === 'db:update-season') return DatabaseService.updateSeason(args[0], args[1]);
            if (channel === 'db:add-media' || channel === 'db:add-movie') return DatabaseService.insertMedia(args[0]);
            if (channel === 'db:update-media' || channel === 'db:update-movie') return DatabaseService.updateMedia(args[0], args[1]);
            if (channel === 'db:delete-media' || channel === 'db:delete-movie') return DatabaseService.deleteMedia(args[0]);
            if (channel === 'get-backup-settings') return DatabaseService.getBackupSettings();
            if (channel === 'get-letterboxd-settings') return { username: '' };
            if (channel === 'get-app-settings') return {};
            if (channel === 'get-api-key') return null;
            if (channel === 'is-dev') return true;
            if (channel === 'is-packaged') return false;
            if (channel === 'get-app-version') return '1.0.0';
            return { success: true };
        });

        await page.addInitScript(() => {
            window.electronAPI = {
                invoke: (channel, ...args) => window.__nodeInvoke(channel, ...args),
                send: () => {},
                onJsonUpdated: () => {},
                onBackupStatus: () => {},
                onUpdaterStatus: () => {}
            };
        });

        const htmlPath = 'file:///' + path.resolve(__dirname, '../../src/view/templates/movielist.html').replace(/\\/g, '/');
        await page.goto(htmlPath);

        // 1. Switch to TV Shows tab -> defaults to Watching pill (only BCS shown, Kaiju filtered out) and shows 1/2 Seasons + 4.5 star rating
        await page.click('.media-tab-btn[data-tab="tv"]');
        await page.waitForSelector('.movie-card.tv-card[data-entry-id="e2e-bcs"]', { state: 'visible' });

        const watchingActive = await page.locator('.status-pill[data-status="watching"]').evaluate(el => el.classList.contains('active'));
        assert.strictEqual(watchingActive, true, 'Expected Watching status pill to be active by default when opening TV tab');
        assert.strictEqual(await page.locator('.movie-card.tv-card').count(), 1, 'Expected only Watching shows on initial TV tab open');
        assert.strictEqual(await page.textContent('.movie-card.tv-card[data-entry-id="e2e-bcs"] .tv-card-progress'), '1/2 Seasons');
        assert.strictEqual(await page.locator('.movie-card.tv-card[data-entry-id="e2e-bcs"] .rating-star-card.filled').count(), 4);
        assert.strictEqual(await page.locator('.movie-card.tv-card[data-entry-id="e2e-bcs"] .rating-star-card.half').count(), 1);
        console.log('✅ TEST 1 PASS: TV tab defaults to Watching pill and BCS card shows Composite "1/2 Seasons" progress + 4.5★ rating');

        // 2. Click BCS card -> Info modal displays Seasons 1-2 (no Season 0 Specials), Episode Group select stays hidden (0 groups)
        await page.click('.movie-card.tv-card[data-entry-id="e2e-bcs"]');
        await page.waitForSelector('#tv-seasons-list .season-row', { state: 'visible' });
        await page.waitForTimeout(100);
        assert.strictEqual(await page.locator('#tv-episode-group-select').isVisible(), false);
        assert.strictEqual(await page.locator('#tv-seasons-list .season-row').count(), 2);
        assert.strictEqual(await page.textContent('#tv-seasons-progress-text'), '1/2 Seasons Watched (50%)');
        const posterDims = await page.evaluate(() => {
            const img = document.querySelector('.season-poster');
            const rect = img.getBoundingClientRect();
            return { w: Math.round(rect.width), h: Math.round(rect.height) };
        });
        assert.strictEqual(posterDims.w, 56);
        assert.strictEqual(posterDims.h, 84);
        console.log('✅ TEST 2 PASS: Info modal excludes Season 0 Specials and renders 56x84px season posters');

        // 3. 1-click mark Season 2 Watched -> auto-fills Finish Date = Today, Show rolls up to Watched,
        // Watching tab stays visible & active at 0 showing "It is quite empty in here"
        await page.click('.season-status-btn[data-season-entry-id="e2e-bcs:s2"][data-status="watched"]');
        await page.waitForTimeout(150);

        const today = new Date().toISOString().split('T')[0];
        const s2Db = DatabaseService.getSeasonsByShow('e2e-bcs').find(s => s.season_number === 2);
        assert.strictEqual(s2Db.watchStatus, 'watched');
        assert.strictEqual(s2Db.finishDate, today);
        assert.strictEqual(DatabaseService.getMediaById('e2e-bcs').watchStatus, 'watched');
        assert.strictEqual(await page.textContent('#tv-seasons-progress-text'), '2/2 Seasons Watched (100%)');
        assert.strictEqual(await page.textContent('#movie-list .empty-list-message'), 'It is quite empty in here');
        console.log('✅ TEST 3 PASS: 1-click Watched auto-filled Finish Date, rolled up Show Status to Watched, Watching tab shows empty message');

        // 4. Expand Season 1 inline -> verify NO raw poster URL input, auto-save rating/dates, Fetch Poster + Reset Poster
        await page.click('.season-row-header[data-season-entry-id="e2e-bcs:s1"]');
        await page.waitForSelector('.season-editor-drawer', { state: 'visible' });
        assert.strictEqual(await page.locator('.season-editor-drawer input[type="text"]').count(), 0);

        await page.selectOption('.season-rating-select[data-season-entry-id="e2e-bcs:s1"]', '5');
        await page.waitForTimeout(100);
        assert.strictEqual(DatabaseService.getSeasonsByShow('e2e-bcs')[0].userRating, 5);

        await page.click('.season-fetch-poster-btn[data-season-entry-id="e2e-bcs:s1"]');
        await page.waitForSelector('#poster-modal .poster-item', { state: 'visible' });
        // Scroll poster grid down, select a poster, then open show poster modal and verify scrollTop resets to 0
        await page.evaluate(() => {
            const grid = document.getElementById('poster-grid');
            grid.scrollTop = 400;
        });
        await page.click('#poster-modal .poster-item');
        await page.waitForSelector('.season-reset-poster-btn', { state: 'visible' });
        assert.strictEqual(DatabaseService.getSeasonsByShow('e2e-bcs')[0].customPoster, '/bcs-s1-alt.jpg');

        await page.click('#info-change-poster-btn');
        await page.waitForSelector('#poster-modal .poster-item', { state: 'visible' });
        const reopenedScrollTop = await page.evaluate(() => document.getElementById('poster-grid').scrollTop);
        assert.strictEqual(reopenedScrollTop, 0, `Expected poster grid scrollTop to reset to 0, got ${reopenedScrollTop}`);
        await page.keyboard.press('Escape');
        await page.waitForSelector('#poster-modal', { state: 'hidden' });

        // Open Notes & Format modal via button right next to Fetch Poster -> save Format, Rewatch & Comment
        await page.click('.season-details-btn[data-season-entry-id="e2e-bcs:s1"]');
        await page.waitForSelector('#season-details-modal', { state: 'visible' });
        await page.fill('#season-format-input', 'Apple TV+');
        await page.check('#season-rewatch-checkbox');
        await page.fill('#season-comment-input', 'Brilliant first season');
        await page.click('#season-details-save-btn');
        await page.waitForSelector('#season-details-modal', { state: 'hidden' });

        const s1Updated = DatabaseService.getSeasonsByShow('e2e-bcs')[0];
        assert.strictEqual(s1Updated.format, 'Apple TV+');
        assert.strictEqual(s1Updated.isRewatch, true);
        assert.strictEqual(s1Updated.comment, 'Brilliant first season');
        // Option 1 layout: Format pill on Line 1, subtle Rewatch & Letterboxd-lines Note icons on Line 2
        assert.strictEqual(await page.textContent('.season-row[data-season-entry-id="e2e-bcs:s1"] .season-title-row .season-format-pill'), 'Apple TV+');
        assert.strictEqual(await page.locator('.season-row[data-season-entry-id="e2e-bcs:s1"] .season-sub-info .season-rewatch-icon svg').count(), 1);
        assert.strictEqual(await page.locator('.season-row[data-season-entry-id="e2e-bcs:s1"] .season-sub-info .season-note-icon svg').count(), 1);
        assert.strictEqual(
            await page.locator('.season-row[data-season-entry-id="e2e-bcs:s1"] .season-sub-info .season-note-icon').getAttribute('title'),
            'Brilliant first season'
        );
        assert.strictEqual(await page.textContent('.season-row[data-season-entry-id="e2e-bcs:s1"] .season-extra-comment'), 'Brilliant first season');

        // Expand Season 2 and open Notes & Format -> verify "Apple TV+" auto-populates first in datalist & quick-pick chips
        await page.click('.season-row-header[data-season-entry-id="e2e-bcs:s2"]');
        await page.waitForSelector('.season-details-btn[data-season-entry-id="e2e-bcs:s2"]', { state: 'visible' });
        await page.click('.season-details-btn[data-season-entry-id="e2e-bcs:s2"]');
        await page.waitForSelector('#season-details-modal', { state: 'visible' });
        const firstDatalistVal = await page.locator('#season-formats option').first().getAttribute('value');
        assert.strictEqual(firstDatalistVal, 'Apple TV+');
        await page.click('#season-format-chips .season-format-chip-btn[data-format="Apple TV+"]');
        assert.strictEqual(await page.locator('#season-format-input').inputValue(), 'Apple TV+');
        await page.click('#season-details-save-btn');
        await page.waitForSelector('#season-details-modal', { state: 'hidden' });
        assert.strictEqual(DatabaseService.getSeasonsByShow('e2e-bcs')[1].format, 'Apple TV+');
        // Re-expand Season 1 so Test 6's Reset Poster button is visible
        await page.click('.season-row-header[data-season-entry-id="e2e-bcs:s1"]');
        await page.waitForSelector('.season-reset-poster-btn', { state: 'visible' });
        console.log('✅ TEST 4 PASS: Inline editor & Notes & Format modal saved rating, poster, format (with autofill chips), rewatch, and comment');

        // 5. Refresh Seasons pulls new Season 3 WITHOUT overwriting S1 customPoster/rating/dates
        await page.click('#refresh-seasons-btn');
        await page.waitForFunction(() => document.querySelectorAll('#tv-seasons-list .season-row').length === 3);
        const allSeasonsAfter = DatabaseService.getSeasonsByShow('e2e-bcs');
        assert.strictEqual(allSeasonsAfter.length, 3);
        assert.strictEqual(allSeasonsAfter[0].customPoster, '/bcs-s1-alt.jpg');
        assert.strictEqual(allSeasonsAfter[0].userRating, 5);
        assert.strictEqual(allSeasonsAfter[2].watchStatus, 'not_watched');
        console.log('✅ TEST 5 PASS: Refresh Seasons merged Season 3 while preserving S1 custom poster, dates, and rating');

        // 6. Reset Poster clears customPoster cleanly
        await page.click('.season-reset-poster-btn[data-season-entry-id="e2e-bcs:s1"]');
        await page.waitForTimeout(100);
        assert.strictEqual(DatabaseService.getSeasonsByShow('e2e-bcs')[0].customPoster, '');
        assert.strictEqual(await page.locator('.season-reset-poster-btn').count(), 0);

        // 7. Setting ALL seasons to Not Watched rolls Show Status down to "Want to Watch"
        await page.click('.season-status-btn[data-season-entry-id="e2e-bcs:s1"][data-status="not_watched"]');
        await page.click('.season-status-btn[data-season-entry-id="e2e-bcs:s2"][data-status="not_watched"]');
        await page.waitForTimeout(150);
        assert.strictEqual(DatabaseService.getMediaById('e2e-bcs').watchStatus, 'want_to_watch');
        assert.ok((await page.textContent('#info-tv-status')).includes('Want to Watch'));
        console.log('✅ TEST 6 PASS: Reset Poster worked and setting all seasons Not Watched auto-rolled show to Want to Watch');

        // 8. Close BCS modal, switch to All tab, open Kaiju No. 8 -> Episode Group selector appears, switches 1 flat season -> 2 seasons cleanly!
        await page.keyboard.press('Escape');
        await page.waitForSelector('#movie-info-modal', { state: 'hidden' });

        await page.click('.status-pill[data-status="all"]');
        await page.waitForSelector('.movie-card.tv-card[data-entry-id="e2e-kaiju"]', { state: 'visible' });
        await page.click('.movie-card.tv-card[data-entry-id="e2e-kaiju"]');
        await page.waitForSelector('#tv-episode-group-select', { state: 'visible' });
        assert.strictEqual(await page.locator('#tv-seasons-list .season-row').count(), 1);
        // Verify dropdown label shows exact filtered count (2 seasons, 23 eps), NOT raw TMDB 3 seasons / 59 eps
        const groupOptionLabel = await page.textContent('#tv-episode-group-select option[value="grp-kaiju-seasons"]');
        assert.strictEqual(groupOptionLabel, 'Seasons (2 seasons, 23 eps)');

        await page.selectOption('#tv-episode-group-select', 'grp-kaiju-seasons');
        await page.waitForFunction(() => document.querySelectorAll('#tv-seasons-list .season-row').length === 2);

        const kaijuDb = DatabaseService.getMediaById('e2e-kaiju');
        const kaijuSeasons = DatabaseService.getSeasonsByShow('e2e-kaiju');
        assert.strictEqual(kaijuDb.episodeGroupId, 'grp-kaiju-seasons');
        assert.strictEqual(kaijuDb.watchStatus, 'watched'); // stays Watched when switching grouping adds unwatched S2
        assert.strictEqual(kaijuSeasons.length, 2);
        assert.strictEqual(kaijuSeasons[0].episode_count, 12);
        assert.strictEqual(kaijuSeasons[0].watchStatus, 'watched'); // preserved!
        assert.strictEqual(kaijuSeasons[0].userRating, 4.5); // preserved!
        assert.strictEqual(kaijuSeasons[1].episode_count, 11);
        assert.strictEqual(kaijuSeasons[1].watchStatus, 'not_watched');
        assert.strictEqual(await page.textContent('.movie-card.tv-card[data-entry-id="e2e-kaiju"] .tv-card-progress'), '1/2 Seasons');
        await page.keyboard.press('Escape');
        await page.waitForSelector('#movie-info-modal', { state: 'hidden' });
        console.log('✅ TEST 7 PASS: Kaiju No. 8 switched to TMDB Episode Group (2 seasons: 12 & 11 eps) while preserving S1 progress');

        // 9. INVINCIBLE & Silo upcoming seasons render with exact release dates, stay non-expandable, and don't distort progress
        assert.strictEqual(await page.textContent('.movie-card.tv-card[data-entry-id="e2e-invincible"] .tv-card-progress'), '4/4 Seasons');
        await page.click('.movie-card.tv-card[data-entry-id="e2e-invincible"]');
        await page.waitForSelector('#tv-seasons-list .season-row--upcoming', { state: 'visible' });
        assert.strictEqual(await page.locator('#tv-seasons-list .season-row').count(), 5);
        assert.strictEqual(await page.textContent('#tv-seasons-progress-text'), '4/4 Seasons Watched (100%)');
        assert.strictEqual(await page.textContent('#info-episodes'), '32');
        assert.strictEqual(
            await page.textContent('.season-row[data-season-entry-id="e2e-invincible:s5"] .season-release-text'),
            'This season will release on 17-02-2027'
        );
        assert.strictEqual(await page.textContent('.season-row[data-season-entry-id="e2e-invincible:s5"] .season-upcoming-badge'), 'Upcoming');
        assert.strictEqual(await page.locator('.season-row[data-season-entry-id="e2e-invincible:s5"] .season-status-btn').count(), 0);
        await page.click('.season-row[data-season-entry-id="e2e-invincible:s5"] .season-row-header');
        assert.strictEqual(await page.locator('.season-row[data-season-entry-id="e2e-invincible:s5"] .season-editor-drawer').count(), 0);
        await page.keyboard.press('Escape');
        await page.waitForSelector('#movie-info-modal', { state: 'hidden' });

        assert.strictEqual(await page.textContent('.movie-card.tv-card[data-entry-id="e2e-silo"] .tv-card-progress'), '2/3 Seasons');
        await page.click('.movie-card.tv-card[data-entry-id="e2e-silo"]');
        await page.waitForSelector('#tv-seasons-list .season-row--upcoming', { state: 'visible' });
        assert.strictEqual(await page.locator('#tv-seasons-list .season-row').count(), 4);
        assert.strictEqual(await page.textContent('#tv-seasons-progress-text'), '2/3 Seasons Watched (67%)');
        assert.strictEqual(await page.textContent('#info-episodes'), '30');
        assert.strictEqual(
            await page.textContent('.season-row[data-season-entry-id="e2e-silo:s4"] .season-release-text'),
            'This season will release on 08-07-2027'
        );
        assert.strictEqual(await page.locator('.season-row[data-season-entry-id="e2e-silo:s4"] .season-status-btn').count(), 0);
        await page.keyboard.press('Escape');
        await page.waitForSelector('#movie-info-modal', { state: 'hidden' });
        assert.strictEqual(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join('; ')}`);
        console.log('✅ TEST 8 PASS: INVINCIBLE S5 (17-02-2027) and Silo S4 (08-07-2027) render cleanly as Upcoming seasons');

        console.log('\n==============================================================');
        console.log('ALL PLAYWRIGHT TV SEASONS (PHASE 2) E2E TESTS PASSED');
        console.log('==============================================================\n');
    } finally {
        await browser.close();
        DatabaseService.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

runTests().catch(err => {
    console.error('TV Seasons E2E test failed:', err);
    process.exit(1);
});
