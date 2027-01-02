const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert');
const DatabaseService = require('../../src/core/DatabaseService');

async function runTests() {
    console.log('\n==============================================================');
    console.log('RUNNING PLAYWRIGHT TV STARTUP REFRESH & TV UPDATES MODAL E2E');
    console.log('==============================================================\n');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'movie-tracker-tv-news-e2e-'));
    const dataDir = path.join(tmpDir, 'data');
    const userDataDir = path.join(tmpDir, 'userData');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(userDataDir, { recursive: true });

    DatabaseService.init({
        isDev: true,
        userDataPath: userDataDir,
        dataDir
    });

    const today = new Date().toISOString().split('T')[0];
    const staleSync = '2026-01-01T00:00:00.000Z';

    // Seed 1 movie so app launches on Movies tab
    DatabaseService.insertMedia({
        entryId: 'e2e-m1',
        id: 27205,
        media_type: 'movie',
        title: 'Inception',
        release_date: '2010-07-16',
        userRating: 5,
        watchDate: '2026-01-15'
    });

    // 1. INVINCIBLE (Watched, synced recently so TMDB skipped, S5 wasUpcoming=1 & air_date=today -> Phase 1 LOCAL release!)
    DatabaseService.insertMedia({
        entryId: 'news-inv',
        id: 95557,
        media_type: 'tv',
        title: 'INVINCIBLE',
        first_air_date: '2021-03-25',
        watchStatus: 'watched',
        tmdbStatus: 'Returning Series',
        lastSyncedAt: new Date().toISOString()
    });
    DatabaseService.syncShowSeasons('news-inv', [
        { id: 1, season_number: 4, name: 'Season 4', air_date: '2026-03-18', episode_count: 8, watchStatus: 'watched', userRating: 4.5, wasUpcoming: false },
        { id: 5, season_number: 5, name: 'Season 5', air_date: today, episode_count: 8, watchStatus: 'not_watched', wasUpcoming: true }
    ], false);

    // 2. Silo (Watched, stale sync -> TMDB returns brand-new Season 5 in 2099 -> Announced!)
    DatabaseService.insertMedia({
        entryId: 'news-silo',
        id: 125988,
        media_type: 'tv',
        title: 'Silo',
        first_air_date: '2023-05-04',
        watchStatus: 'watched',
        tmdbStatus: 'Returning Series',
        lastSyncedAt: staleSync
    });
    DatabaseService.syncShowSeasons('news-silo', [
        { id: 10, season_number: 1, name: 'Season 1', air_date: '2023-05-04', episode_count: 10, watchStatus: 'watched', wasUpcoming: false }
    ], false);

    // 3. SPY x FAMILY (Watching, stale sync, existing TBA S4 -> TMDB returns official date 2099-10-05 -> Release Date!)
    DatabaseService.insertMedia({
        entryId: 'news-spy',
        id: 120089,
        media_type: 'tv',
        title: 'SPY x FAMILY',
        first_air_date: '2022-04-09',
        watchStatus: 'watching',
        tmdbStatus: 'Returning Series',
        lastSyncedAt: staleSync
    });
    DatabaseService.syncShowSeasons('news-spy', [
        { id: 20, season_number: 3, name: 'Season 3', air_date: '2025-10-04', episode_count: 13, watchStatus: 'watching', wasUpcoming: false },
        { id: 21, season_number: 4, name: 'Season 4', air_date: null, episode_count: 0, watchStatus: 'not_watched', wasUpcoming: true }
    ], false);

    // 4. Want to Watch (already premiered S1) -> MUST NOT trigger TMDB call or S3 news
    DatabaseService.insertMedia({
        entryId: 'news-wtw',
        id: 83867,
        media_type: 'tv',
        title: 'Andor',
        first_air_date: '2022-09-21',
        watchStatus: 'want_to_watch',
        tmdbStatus: 'Returning Series',
        lastSyncedAt: staleSync
    });
    DatabaseService.syncShowSeasons('news-wtw', [
        { id: 30, season_number: 1, name: 'Season 1', air_date: '2022-09-21', episode_count: 12, wasUpcoming: false }
    ], false);

    // 5. Paused show -> MUST NOT trigger TMDB call or news
    DatabaseService.insertMedia({
        entryId: 'news-paused',
        id: 70523,
        media_type: 'tv',
        title: 'Dark',
        first_air_date: '2017-12-01',
        watchStatus: 'paused',
        tmdbStatus: 'Returning Series',
        lastSyncedAt: staleSync
    });

    // 6. Ended show -> MUST NOT trigger TMDB call
    DatabaseService.insertMedia({
        entryId: 'news-ended',
        id: 1396,
        media_type: 'tv',
        title: 'Breaking Bad',
        first_air_date: '2008-01-20',
        watchStatus: 'watched',
        tmdbStatus: 'Ended',
        lastSyncedAt: staleSync
    });

    // 7. Pre-existing show with lastSyncedAt=null -> SILENT first-run baseline (0 news!)
    DatabaseService.insertMedia({
        entryId: 'news-baseline',
        id: 95396,
        media_type: 'tv',
        title: 'Severance',
        first_air_date: '2022-02-18',
        watchStatus: 'watched',
        tmdbStatus: '',
        lastSyncedAt: null
    });
    DatabaseService.syncShowSeasons('news-baseline', [
        { id: 40, season_number: 1, name: 'Season 1', air_date: '2022-02-18', episode_count: 9, watchStatus: 'watched', wasUpcoming: false }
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
        const requestedTmdbUrls = [];
        page.on('pageerror', err => pageErrors.push(err.message));

        await page.route('https://tmdb-proxy.movie-feed.workers.dev/**', async (route) => {
            const url = route.request().url();
            requestedTmdbUrls.push(url);

            if (url.includes('/episode_groups')) {
                return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: [] }) });
            }
            if (url.includes('/tv/125988')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 125988,
                        name: 'Silo',
                        status: 'Returning Series',
                        first_air_date: '2023-05-04',
                        seasons: [
                            { id: 10, season_number: 1, name: 'Season 1', air_date: '2023-05-04', episode_count: 10 },
                            { id: 15, season_number: 5, name: 'Season 5', air_date: '2099-07-08', episode_count: 10 }
                        ]
                    })
                });
            }
            if (url.includes('/tv/120089')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 120089,
                        name: 'SPY x FAMILY',
                        status: 'Returning Series',
                        first_air_date: '2022-04-09',
                        seasons: [
                            { id: 20, season_number: 3, name: 'Season 3', air_date: '2025-10-04', episode_count: 13 },
                            { id: 21, season_number: 4, name: 'Season 4', air_date: '2099-10-05', episode_count: 12 }
                        ]
                    })
                });
            }
            if (url.includes('/tv/95396')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 95396,
                        name: 'Severance',
                        status: 'Returning Series',
                        first_air_date: '2022-02-18',
                        seasons: [
                            { id: 40, season_number: 1, name: 'Season 1', air_date: '2022-02-18', episode_count: 9 },
                            { id: 41, season_number: 2, name: 'Season 2', air_date: '2099-01-17', episode_count: 10 }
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
            if (channel === 'db:mark-seasons-released') return DatabaseService.markSeasonsReleased(args[0]);
            if (channel === 'db:get-tv-news') return DatabaseService.getTvNews();
            if (channel === 'db:add-tv-news') return DatabaseService.addTvNews(args[0]);
            if (channel === 'db:dismiss-tv-news') return DatabaseService.dismissTvNews(args[0]);
            if (channel === 'db:dismiss-all-tv-news') return DatabaseService.dismissAllTvNews();
            if (channel === 'db:get-tv-sync-meta') return DatabaseService.getTvSyncMeta();
            if (channel === 'db:set-tv-sync-meta') return DatabaseService.setTvSyncMeta(args[0]);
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

        // 1. While on Movies tab, wait for background check -> TV Shows tab badge shows "3", header Updates button stays hidden
        await page.waitForFunction(() => {
            const badge = document.getElementById('tv-news-tab-badge');
            return badge && badge.style.display !== 'none' && badge.textContent === '3';
        }, { timeout: 8000 });
        assert.strictEqual(await page.locator('#tv-news-btn').isVisible(), false, 'Header Updates button must stay hidden on Movies tab');
        assert.strictEqual(await page.locator('#tv-news-modal').isVisible(), false);

        // Verify skipped shows were NEVER requested from TMDB
        assert.strictEqual(requestedTmdbUrls.some(u => u.includes('/tv/83867')), false, 'Premiered Want to Watch show must be skipped');
        assert.strictEqual(requestedTmdbUrls.some(u => u.includes('/tv/70523')), false, 'Paused show must be skipped');
        assert.strictEqual(requestedTmdbUrls.some(u => u.includes('/tv/1396')), false, 'Ended show must be skipped');
        // Verify baseline show (Severance) synced silently: has S2 in DB & tmdbStatus set, 0 news emitted
        assert.strictEqual(DatabaseService.getMediaById('news-baseline').tmdbStatus, 'Returning Series');
        assert.strictEqual(DatabaseService.getSeasonsByShow('news-baseline').length, 2);
        console.log('✅ TEST 1 PASS: TV tab badge shows 3 on Movies tab; header Updates button hidden; skipped Ended/Paused/premiered WTW & ran silent baseline');

        // 2. Switch to TV Shows tab -> header Updates button appears with count 3; clicking opens grouped modal with mini posters
        await page.click('.media-tab-btn[data-tab="tv"]');
        await page.waitForSelector('#tv-news-btn', { state: 'visible' });
        assert.strictEqual(await page.textContent('#tv-news-btn-count'), '3');

        await page.click('#tv-news-btn');
        await page.waitForSelector('#tv-news-modal', { state: 'visible' });

        assert.strictEqual(await page.locator('#tv-news-modal .tv-news-group--released .tv-news-row').count(), 1);
        assert.strictEqual(await page.locator('#tv-news-modal .tv-news-group--upcoming .tv-news-row').count(), 2);
        assert.strictEqual(await page.locator('#tv-news-modal .tv-news-poster').count(), 3);

        const titles = await page.locator('#tv-news-modal .tv-news-open-btn').allTextContents();
        assert.deepStrictEqual(titles.sort(), ['INVINCIBLE', 'SPY x FAMILY', 'Silo']);

        const subtitles = await page.locator('#tv-news-modal .tv-news-subtitle').allTextContents();
        assert.ok(subtitles.some(s => s.startsWith('Season 5 is out now')), `Missing Invincible subtitle in ${JSON.stringify(subtitles)}`);
        assert.ok(subtitles.includes('Season 5 · Releases 08-07-2099'), `Missing Silo subtitle in ${JSON.stringify(subtitles)}`);
        assert.ok(subtitles.includes('Season 4 · Releases 05-10-2099'), `Missing SPY x FAMILY subtitle in ${JSON.stringify(subtitles)}`);

        const tags = await page.locator('#tv-news-modal .tv-news-tag').allTextContents();
        assert.deepStrictEqual(tags.sort(), ['Announced', 'Release Date']);
        console.log('✅ TEST 2 PASS: Header Updates button opens grouped TV Updates modal with Out Now & Upcoming sections and mini posters');

        // 3. Click Silo inside TV Updates modal -> opens Silo Info modal stacked on top; Escape returns to TV Updates modal without dismissing
        await page.click('#tv-news-modal .tv-news-open-btn[data-entry-id="news-silo"]');
        await page.waitForSelector('#movie-info-modal', { state: 'visible' });
        assert.strictEqual(await page.textContent('#info-modal-title'), 'Silo');
        await page.keyboard.press('Escape');
        await page.waitForSelector('#movie-info-modal', { state: 'hidden' });
        assert.strictEqual(await page.locator('#tv-news-modal').isVisible(), true, 'TV Updates modal should remain open after closing stacked Info modal');
        assert.strictEqual(await page.locator('#tv-news-modal .tv-news-row').count(), 3);
        console.log('✅ TEST 3 PASS: Clicking a show stacks Info modal on top and Escape returns cleanly to TV Updates modal');

        // 4. Click "+ Want to Watch" on INVINCIBLE -> updates DB status, dismisses item, removes Out Now section, count becomes 2
        await page.click('#tv-news-modal .tv-news-action-btn[data-entry-id="news-inv"]');
        await page.waitForFunction(() => document.querySelectorAll('#tv-news-modal .tv-news-row').length === 2);
        assert.strictEqual(DatabaseService.getMediaById('news-inv').watchStatus, 'want_to_watch');
        assert.strictEqual(await page.locator('#tv-news-modal .tv-news-group--released').count(), 0);
        assert.strictEqual(await page.textContent('#tv-news-btn-count'), '2');
        assert.strictEqual(await page.textContent('#tv-news-tab-badge'), '2');
        console.log('✅ TEST 4 PASS: 1-click "+ Want to Watch" updated show status, dismissed item, and updated counts');

        // 5. Reload app -> remaining 2 unread news items persist in SQLite AND 12h cooldown avoids re-fetching TMDB!
        const requestCountBeforeReload = requestedTmdbUrls.length;
        await page.reload();
        await page.waitForFunction(() => {
            const badge = document.getElementById('tv-news-tab-badge');
            return badge && badge.style.display !== 'none' && badge.textContent === '2';
        });
        await page.waitForTimeout(400);
        assert.strictEqual(requestedTmdbUrls.length, requestCountBeforeReload, '12h cooldown should prevent re-fetching TMDB on immediate reload');
        console.log('✅ TEST 5 PASS: Unread news persisted across restart and 12h cooldown skipped redundant TMDB requests');

        // 6. Switch to TV Shows tab, open TV Updates modal & click "Dismiss all" -> closes modal and completely hides header Updates button + tab badge
        await page.click('.media-tab-btn[data-tab="tv"]');
        await page.waitForSelector('#tv-news-btn', { state: 'visible' });
        await page.click('#tv-news-btn');
        await page.waitForSelector('#tv-news-dismiss-all-btn', { state: 'visible' });
        await page.click('#tv-news-dismiss-all-btn');
        await page.waitForSelector('#tv-news-modal', { state: 'hidden' });
        assert.strictEqual(await page.locator('#tv-news-btn').isVisible(), false, 'Header Updates button must disappear when 0 updates remain');
        assert.strictEqual(await page.locator('#tv-news-tab-badge').isVisible(), false);
        assert.strictEqual(DatabaseService.getTvNews().length, 0);
        assert.strictEqual(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join('; ')}`);
        console.log('✅ TEST 6 PASS: Dismiss all cleared SQLite tv_news, auto-closed modal, and hid header Updates button + tab badge');

        console.log('\n==============================================================');
        console.log('ALL PLAYWRIGHT TV STARTUP REFRESH & TV UPDATES MODAL E2E PASSED');
        console.log('==============================================================\n');
    } finally {
        await browser.close();
        DatabaseService.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

runTests().catch(err => {
    console.error('TV News E2E test failed:', err);
    process.exit(1);
});
