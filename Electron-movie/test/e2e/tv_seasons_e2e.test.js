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

        // Mock TMDB endpoints for Season Poster picker and Refresh Seasons (adding Season 3)
        await page.route('https://tmdb-proxy.movie-feed.workers.dev/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/tv/60059/season/1/images')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        posters: [{ file_path: '/bcs-s1-alt.jpg' }]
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
            if (channel === 'db:sync-seasons') return DatabaseService.syncShowSeasons(args[0], args[1]);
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

        // 1. Switch to TV Shows tab -> card shows 1/2 Seasons progress + derived 4.5 star rating
        await page.click('.media-tab-btn[data-tab="tv"]');
        await page.waitForSelector('.movie-card.tv-card', { state: 'visible' });

        assert.strictEqual(await page.textContent('.tv-card-progress'), '1/2 Seasons');
        assert.strictEqual(await page.locator('.movie-card.tv-card .rating-star-card.filled').count(), 4);
        assert.strictEqual(await page.locator('.movie-card.tv-card .rating-star-card.half').count(), 1);
        console.log('✅ TEST 1 PASS: TV card shows Composite "1/2 Seasons" progress and season-average 4.5★ rating');

        // 2. Click TV card -> Info modal displays Seasons 1-2 (no Season 0 Specials) with larger 56x84 posters
        await page.click('.movie-card.tv-card');
        await page.waitForSelector('#tv-seasons-list .season-row', { state: 'visible' });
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

        // 3. 1-click mark Season 2 Watched -> auto-fills Finish Date = Today, Show rolls up to Watched, card becomes 2/2 Seasons
        await page.click('.season-status-btn[data-season-entry-id="e2e-bcs:s2"][data-status="watched"]');
        await page.waitForTimeout(150);

        const today = new Date().toISOString().split('T')[0];
        const s2Db = DatabaseService.getSeasonsByShow('e2e-bcs').find(s => s.season_number === 2);
        assert.strictEqual(s2Db.watchStatus, 'watched');
        assert.strictEqual(s2Db.finishDate, today);
        assert.strictEqual(DatabaseService.getMediaById('e2e-bcs').watchStatus, 'watched');
        assert.strictEqual(await page.textContent('#tv-seasons-progress-text'), '2/2 Seasons Watched (100%)');
        assert.strictEqual(await page.textContent('.tv-card-progress'), '2/2 Seasons');
        console.log('✅ TEST 3 PASS: 1-click Watched auto-filled Finish Date, rolled up Show Status to Watched, updated card to 2/2');

        // 4. Expand Season 1 inline -> verify NO raw poster URL input, auto-save rating/dates, Fetch Poster + Reset Poster
        await page.click('.season-row-header[data-season-entry-id="e2e-bcs:s1"]');
        await page.waitForSelector('.season-editor-drawer', { state: 'visible' });
        assert.strictEqual(await page.locator('.season-editor-drawer input[type="text"]').count(), 0);

        await page.selectOption('.season-rating-select[data-season-entry-id="e2e-bcs:s1"]', '5');
        await page.waitForTimeout(100);
        assert.strictEqual(DatabaseService.getSeasonsByShow('e2e-bcs')[0].userRating, 5);

        await page.click('.season-fetch-poster-btn[data-season-entry-id="e2e-bcs:s1"]');
        await page.waitForSelector('#poster-modal .poster-item', { state: 'visible' });
        await page.click('#poster-modal .poster-item');
        await page.waitForSelector('.season-reset-poster-btn', { state: 'visible' });
        assert.strictEqual(DatabaseService.getSeasonsByShow('e2e-bcs')[0].customPoster, '/bcs-s1-alt.jpg');
        console.log('✅ TEST 4 PASS: Inline editor auto-saved rating & custom season poster with no URL text field or Save button');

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
        assert.strictEqual(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join('; ')}`);
        console.log('✅ TEST 6 PASS: Reset Poster worked and setting all seasons Not Watched auto-rolled show to Want to Watch');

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
