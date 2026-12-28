const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert');
const DatabaseService = require('../../src/core/DatabaseService');

async function runTests() {
    console.log('\n==============================================================');
    console.log('RUNNING PLAYWRIGHT TV SHOWS FULL END-TO-END TESTS');
    console.log('==============================================================\n');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'movie-tracker-tv-e2e-'));
    const dataDir = path.join(tmpDir, 'data');
    const userDataDir = path.join(tmpDir, 'userData');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(userDataDir, { recursive: true });

    DatabaseService.init({
        isDev: true,
        userDataPath: userDataDir,
        dataDir
    });

    // Seed 1 movie so we can verify complete tab & DB isolation
    DatabaseService.insertMedia({
        entryId: 'e2e-movie-1',
        id: 27205,
        media_type: 'movie',
        title: 'Inception',
        release_date: '2010-07-16',
        poster_path: '/inception.jpg',
        director: 'Christopher Nolan',
        genres: ['Action', 'Sci-Fi'],
        runtime: 148,
        imdb_id: 'tt1375666',
        userRating: 5,
        watchDate: '2026-01-15'
    });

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

        const consoleErrors = [];
        page.on('pageerror', err => consoleErrors.push(err.message));

        const openedExternalLinks = [];

        // Mock TMDB proxy endpoints for TV search, details, and posters
        await page.route('https://tmdb-proxy.movie-feed.workers.dev/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/search/tv')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: [
                            { id: 1396, name: 'Breaking Bad', first_air_date: '2008-01-20', poster_path: '/bb.jpg' },
                            { id: 95396, name: 'Future Sci-Fi', first_air_date: '2099-05-14', poster_path: '/future.jpg' }
                        ]
                    })
                });
            }
            if (url.includes('/tv/95396/episode_groups')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ results: [] })
                });
            }
            if (url.includes('/tv/95396')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 95396,
                        name: 'Future Sci-Fi',
                        poster_path: '/future.jpg',
                        first_air_date: '2099-05-14',
                        genres: [{ id: 10765, name: 'Sci-Fi & Fantasy' }],
                        number_of_seasons: 1,
                        number_of_episodes: 8,
                        external_ids: { imdb_id: '' },
                        seasons: [
                            { id: 9991, season_number: 1, name: 'Season 1', air_date: '2099-05-14', episode_count: 8 }
                        ]
                    })
                });
            }
            if (url.includes('/tv/1396/images')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        posters: [{ file_path: '/bb-alt-poster.jpg' }]
                    })
                });
            }
            if (url.includes('/tv/1396')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 1396,
                        name: 'Breaking Bad',
                        poster_path: '/bb.jpg',
                        first_air_date: '2008-01-20',
                        genres: [{ id: 18, name: 'Drama' }, { id: 80, name: 'Crime' }],
                        number_of_seasons: 5,
                        number_of_episodes: 62,
                        external_ids: { imdb_id: 'tt0903747' }
                    })
                });
            }
            return route.fulfill({ status: 404, body: '{}' });
        });

        await page.exposeFunction('__nodeInvoke', async (channel, ...args) => {
            if (channel === 'db:get-all' || channel === 'read-json') return DatabaseService.getAllMedia(args[0]);
            if (channel === 'db:add-media' || channel === 'db:add-movie') return DatabaseService.insertMedia(args[0]);
            if (channel === 'db:update-media' || channel === 'db:update-movie') return DatabaseService.updateMedia(args[0], args[1]);
            if (channel === 'db:delete-media' || channel === 'db:delete-movie') return DatabaseService.deleteMedia(args[0]);
            if (channel === 'get-backup-settings') return DatabaseService.getBackupSettings();
            if (channel === 'get-letterboxd-settings') return { username: '' };
            if (channel === 'get-app-settings') return {};
            if (channel === 'set-app-settings') return { success: true };
            if (channel === 'get-api-key') return null;
            if (channel === 'is-dev') return true;
            if (channel === 'is-packaged') return false;
            if (channel === 'get-app-version') return '1.0.0';
            return { success: true };
        });

        await page.exposeFunction('__nodeSend', (channel, url) => {
            if (channel === 'open-external-link') openedExternalLinks.push(url);
        });

        await page.addInitScript(() => {
            window.electronAPI = {
                invoke: (channel, ...args) => window.__nodeInvoke(channel, ...args),
                send: (channel, ...args) => window.__nodeSend(channel, ...args),
                onJsonUpdated: () => {},
                onBackupStatus: () => {},
                onUpdaterStatus: () => {}
            };
        });

        const htmlPath = 'file:///' + path.resolve(__dirname, '../../src/view/templates/movielist.html').replace(/\\/g, '/');
        await page.goto(htmlPath);
        await page.waitForSelector('.movie-card', { state: 'visible' });

        // 1. Movies tab renders initial seeded movie; TV status pills are hidden
        assert.strictEqual(await page.locator('.movie-card').count(), 1);
        assert.strictEqual(await page.locator('#tv-status-pills').isVisible(), false);
        console.log('✅ TEST 1 PASS: Movies tab renders seeded movie and hides TV status pills');

        // 2. Switch to TV Shows tab -> Watching stays visible & active even with 0 shows, centered empty text
        await page.click('.media-tab-btn[data-tab="tv"]');
        await page.waitForSelector('#tv-status-pills', { state: 'visible' });
        assert.strictEqual(await page.locator('.status-pill[data-status="watching"]').isVisible(), true);
        assert.strictEqual(
            await page.locator('.status-pill[data-status="watching"]').evaluate(el => el.classList.contains('active')),
            true
        );
        assert.strictEqual(await page.locator('.status-pill[data-status="watched"]').isVisible(), false);
        assert.strictEqual(await page.locator('.status-pill[data-status="all"]').isVisible(), true);
        const emptyText = await page.textContent('#movie-list .empty-list-message');
        assert.strictEqual(emptyText, 'It is quite empty in here');
        const emptyIsCentered = await page.evaluate(() => {
            const listRect = document.getElementById('movie-list').getBoundingClientRect();
            const msgRect = document.querySelector('#movie-list .empty-list-message').getBoundingClientRect();
            const listMid = listRect.left + listRect.width / 2;
            const msgMid = msgRect.left + msgRect.width / 2;
            return Math.abs(listMid - msgMid) <= 2;
        });
        assert.strictEqual(emptyIsCentered, true, 'Expected empty Watching message to be centered horizontally');
        console.log('✅ TEST 2 PASS: Empty TV tab keeps Watching active and shows centered "It is quite empty in here"');

        // 3. Search TV show and add with status "Want to Watch" and NO rating
        await page.click('#open-search-btn');
        await page.waitForSelector('#search-overlay.search-overlay-visible', { state: 'visible' });
        const placeholder = await page.getAttribute('#search-input', 'placeholder');
        assert.strictEqual(placeholder, 'Search for a TV show title...');

        await page.fill('#search-input', 'Breaking');
        await page.waitForSelector('.search-result-item .add-btn', { state: 'visible' });
        await page.click('.search-result-item .add-btn[data-tmdb-id="1396"]');
        await page.waitForSelector('#movie-details-modal', { state: 'visible' });

        // Verify movie-only form inputs (including poster URL text box) are hidden, TV status is visible,
        // and Add modal ONLY offers Watching / Watched / Want to Watch (no Paused / Dropped)
        assert.strictEqual(await page.locator('#tv-status-input').isVisible(), true);
        const addStatusValues = await page.locator('#tv-status-input option').evaluateAll(opts => opts.map(o => o.value));
        assert.deepStrictEqual(addStatusValues, ['watching', 'watched', 'want_to_watch']);
        assert.strictEqual(await page.locator('#tv-status-input').inputValue(), 'watching');
        assert.strictEqual(await page.locator('#watch-date-input').isVisible(), false);
        assert.strictEqual(await page.locator('#comment-input').isVisible(), false);
        assert.strictEqual(await page.locator('#custom-poster-input').isVisible(), false);
        assert.strictEqual(await page.locator('#show-poster-btn').isVisible(), true);

        await page.selectOption('#tv-status-input', 'want_to_watch');
        await page.click('#save-btn');
        // Want to Watch pill appears with count 1; switch to it to inspect the newly added show card
        await page.waitForSelector('.status-pill[data-status="want_to_watch"]', { state: 'visible' });
        await page.click('.status-pill[data-status="want_to_watch"]');
        await page.waitForSelector('.movie-card.tv-card', { state: 'visible' });

        assert.strictEqual(await page.textContent('.movie-card.tv-card .movie-card-year'), '2008');
        assert.strictEqual(await page.textContent('.movie-card.tv-card .status-badge'), 'Want to Watch');
        assert.strictEqual(await page.locator('.movie-card.tv-card .rating-star-card').count(), 0);
        assert.strictEqual(DatabaseService.getAllMedia('tv').length, 1);
        assert.strictEqual(DatabaseService.getAllMedia('movie').length, 1);
        console.log('✅ TEST 3 PASS: TV show added with Want to Watch & no rating, isolated from movies in SQLite');

        // 4. Search the same show again -> button reads "Open" and opens Show Info modal directly (no Edit button)
        await page.click('#open-search-btn');
        await page.fill('#search-input', 'Breaking');
        await page.waitForSelector('.search-result-item .edit-existing-btn', { state: 'visible' });
        assert.strictEqual(await page.textContent('.search-result-item .edit-existing-btn'), 'Open');

        await page.click('.search-result-item .edit-existing-btn');
        await page.waitForSelector('#movie-info-modal', { state: 'visible' });
        assert.strictEqual(await page.locator('#edit-btn').isVisible(), false);
        assert.strictEqual(await page.locator('#info-change-poster-btn').isVisible(), true);

        // Update status inline via Status popover -> verify ALL 5 options (Watching, Watched, Want to Watch, Paused, Dropped) are unclipped & clickable
        await page.click('#info-tv-status');
        await page.waitForSelector('#info-status-menu', { state: 'visible' });
        const statusHitTest = await page.evaluate(() => {
            return Array.from(document.querySelectorAll('#info-status-menu [data-tv-status]')).map(el => {
                const r = el.getBoundingClientRect();
                const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                return { status: el.dataset.tvStatus, hitIsSelf: Boolean(hit && (hit === el || el.contains(hit))) };
            });
        });
        assert.deepStrictEqual(statusHitTest, [
            { status: 'watching', hitIsSelf: true },
            { status: 'watched', hitIsSelf: true },
            { status: 'want_to_watch', hitIsSelf: true },
            { status: 'paused', hitIsSelf: true },
            { status: 'dropped', hitIsSelf: true }
        ], `Expected all 5 status popover options to be unclipped and clickable, got: ${JSON.stringify(statusHitTest)}`);

        await page.click('#info-status-menu [data-tv-status="paused"]');
        await page.waitForTimeout(80);
        assert.ok((await page.textContent('#info-tv-status')).includes('Paused'));

        await page.click('#info-tv-status');
        await page.waitForSelector('#info-status-menu', { state: 'visible' });
        await page.click('#info-status-menu [data-tv-status="dropped"]');
        await page.waitForTimeout(80);
        assert.ok((await page.textContent('#info-tv-status')).includes('Dropped'));

        await page.click('#info-tv-status');
        await page.waitForSelector('#info-status-menu', { state: 'visible' });
        await page.click('#info-status-menu [data-tv-status="watched"]');
        await page.waitForTimeout(100);

        // Update manual rating inline via Rating popover -> verify popover is unclipped, right-aligned inside modal, and hit-testable
        await page.click('#info-tv-rating');
        await page.waitForSelector('#info-rating-menu', { state: 'visible' });
        const ratingHitTest = await page.evaluate(() => {
            const modalRect = document.querySelector('#movie-info-modal .modal-content').getBoundingClientRect();
            const menuRect = document.getElementById('info-rating-menu').getBoundingClientRect();
            const firstOpt = document.querySelector('#info-rating-menu [data-tv-rating="0"]');
            const optRect = firstOpt.getBoundingClientRect();
            const hit = document.elementFromPoint(optRect.left + optRect.width / 2, optRect.top + optRect.height / 2);
            return {
                withinModalRight: menuRect.right <= modalRect.right + 1,
                hitIsSelf: Boolean(hit && (hit === firstOpt || firstOpt.contains(hit)))
            };
        });
        assert.strictEqual(ratingHitTest.withinModalRight, true, 'Rating popover should stay inside modal right edge');
        assert.strictEqual(ratingHitTest.hitIsSelf, true, 'Rating popover options must be unclipped and clickable');
        await page.click('#info-rating-menu [data-tv-rating="5"]');
        await page.waitForTimeout(100);

        // Change show poster directly via Fetch Poster button at bottom (no URL input!)
        await page.click('#info-change-poster-btn');
        await page.waitForSelector('#poster-modal .poster-item', { state: 'visible' });
        await page.click('#poster-modal .poster-item');
        await page.waitForSelector('#info-reset-poster-btn', { state: 'visible' });

        assert.strictEqual(await page.textContent('.movie-card.tv-card .status-badge'), 'Watched');
        assert.strictEqual(await page.locator('.movie-card.tv-card .rating-star-card.filled').count(), 5);
        assert.strictEqual(DatabaseService.getAllMedia('tv').length, 1);
        assert.strictEqual(DatabaseService.getAllMedia('tv')[0].customPoster, '/bb-alt-poster.jpg');
        console.log('✅ TEST 4 PASS: Duplicate TV search opened Show Info directly, updated status/rating/poster inline with no Edit modal');

        // 5. Verify Info modal shows TV metadata and IMDb-only link (Letterboxd hidden)
        assert.ok((await page.textContent('#info-tv-status')).includes('Watched'));
        assert.strictEqual(await page.textContent('#info-first-air-date'), '20-01-2008');
        assert.strictEqual(await page.textContent('#info-genres'), 'Drama, Crime');
        assert.strictEqual(await page.textContent('#info-seasons'), '5');
        assert.strictEqual(await page.textContent('#info-episodes'), '62');
        assert.strictEqual(await page.locator('#imdb-btn').isVisible(), true);
        assert.strictEqual(await page.locator('#letterboxd-btn').isVisible(), false);
        assert.strictEqual(await page.locator('#info-director').isVisible(), false);

        await page.click('#imdb-btn');
        assert.strictEqual(openedExternalLinks[0], 'https://www.imdb.com/title/tt0903747');
        await page.keyboard.press('Escape');
        await page.waitForSelector('#movie-info-modal', { state: 'hidden' });
        console.log('✅ TEST 5 PASS: TV Info modal renders all TV metadata and IMDb-only link');

        // 6. Test 1-click Status pills: Watching (0) + All always visible, other 0-count states hidden, All at far right
        assert.strictEqual(await page.locator('.status-pill[data-status="watching"]').isVisible(), true);
        assert.strictEqual(await page.locator('.status-pill[data-status="watched"]').isVisible(), true);
        assert.strictEqual(await page.locator('.status-pill[data-status="all"]').isVisible(), true);
        assert.strictEqual(await page.locator('.status-pill[data-status="want_to_watch"]').isVisible(), false);
        assert.strictEqual(await page.locator('.status-pill[data-status="paused"]').isVisible(), false);
        assert.strictEqual(await page.locator('.status-pill[data-status="dropped"]').isVisible(), false);

        const allIsFarRight = await page.evaluate(() => {
            const watchedRect = document.querySelector('.status-pill[data-status="watched"]').getBoundingClientRect();
            const allRect = document.querySelector('.status-pill[data-status="all"]').getBoundingClientRect();
            return allRect.left > watchedRect.right;
        });
        assert.strictEqual(allIsFarRight, true, 'Expected All pill to be positioned at the far right');

        await page.click('.status-pill[data-status="watching"]');
        assert.strictEqual(await page.textContent('#movie-list .empty-list-message'), 'It is quite empty in here');
        await page.click('.status-pill[data-status="watched"]');
        assert.strictEqual(await page.locator('.movie-card.tv-card').count(), 1);
        await page.click('.status-pill[data-status="all"]');
        assert.strictEqual(await page.locator('.movie-card.tv-card').count(), 1);
        console.log('✅ TEST 6 PASS: Watching stays visible at 0 with empty message, other unused pills hidden, All at far right');

        // 7. Unreleased TV show auto-selects Want to Watch when adding & displays clear release-date message in Info modal
        await page.click('#open-search-btn');
        await page.fill('#search-input', 'Future');
        await page.waitForSelector('.search-result-item .add-btn[data-tmdb-id="95396"]', { state: 'visible' });
        await page.click('.search-result-item .add-btn[data-tmdb-id="95396"]');
        await page.waitForSelector('#movie-details-modal', { state: 'visible' });
        assert.strictEqual(await page.locator('#tv-status-input').inputValue(), 'want_to_watch');

        await page.click('#save-btn');
        await page.waitForSelector('.status-pill[data-status="want_to_watch"]', { state: 'visible' });
        await page.click('.status-pill[data-status="want_to_watch"]');
        await page.waitForSelector('.movie-card.tv-card', { state: 'visible' });
        await page.click('.movie-card.tv-card');
        await page.waitForSelector('#movie-info-modal', { state: 'visible' });
        assert.strictEqual(await page.textContent('#tv-seasons-progress-text'), 'Not released yet');
        assert.strictEqual(
            await page.textContent('#tv-seasons-list .seasons-empty-msg'),
            'This show will be released on 14-05-2099. Seasons will appear here once it premieres.'
        );
        await page.keyboard.press('Escape');
        await page.waitForSelector('#movie-info-modal', { state: 'hidden' });
        console.log('✅ TEST 7 PASS: Unreleased show auto-selected Want to Watch and displayed clear release-date message');

        // 8. Switch back to Movies tab -> Inception intact and Movies controls restored
        await page.click('.media-tab-btn[data-tab="movie"]');
        assert.strictEqual(await page.locator('#tv-status-pills').isVisible(), false);
        assert.strictEqual(await page.locator('.movie-card').count(), 1);
        assert.strictEqual(await page.textContent('.movie-card .movie-card-title'), 'Inception');
        assert.strictEqual(consoleErrors.length, 0, `Unexpected renderer page errors: ${consoleErrors.join('; ')}`);
        console.log('✅ TEST 7 PASS: Movies tab remains completely intact with zero renderer errors');

        console.log('\n==============================================================');
        console.log('ALL PLAYWRIGHT TV SHOWS E2E TESTS PASSED');
        console.log('==============================================================\n');
    } finally {
        await browser.close();
        DatabaseService.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

runTests().catch(err => {
    console.error('TV Shows E2E test failed:', err);
    process.exit(1);
});
