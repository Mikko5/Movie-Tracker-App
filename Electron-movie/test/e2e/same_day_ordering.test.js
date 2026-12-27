const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert');
const AdmZip = require('adm-zip');

const DatabaseService = require('../../src/core/DatabaseService');
const { parseLetterboxdRSS, getNewMovies } = require('../../src/core/LetterboxdService');
const { parseLetterboxdZip } = require('../../src/core/LetterboxdImportService');

const MOCK_RSS_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:letterboxd="https://letterboxd.com" xmlns:tmdb="https://themoviedb.org">
  <channel>
    <item>
      <guid>letterboxd-watch-9002</guid>
      <link>https://letterboxd.com/mikko/film/rss-later-night/</link>
      <pubDate>Fri, 18 Dec 2026 22:30:00 +0000</pubDate>
      <letterboxd:watchedDate>2026-12-18</letterboxd:watchedDate>
      <letterboxd:filmTitle>RSS Later Night</letterboxd:filmTitle>
      <letterboxd:filmYear>2024</letterboxd:filmYear>
      <letterboxd:memberRating>4.5</letterboxd:memberRating>
      <letterboxd:rewatch>No</letterboxd:rewatch>
      <tmdb:movieId>5002</tmdb:movieId>
    </item>
    <item>
      <guid>letterboxd-watch-9001</guid>
      <link>https://letterboxd.com/mikko/film/rss-earlier-afternoon/</link>
      <pubDate>Fri, 18 Dec 2026 14:00:00 +0000</pubDate>
      <letterboxd:watchedDate>2026-12-18</letterboxd:watchedDate>
      <letterboxd:filmTitle>RSS Earlier Afternoon</letterboxd:filmTitle>
      <letterboxd:filmYear>2023</letterboxd:filmYear>
      <letterboxd:memberRating>4.0</letterboxd:memberRating>
      <letterboxd:rewatch>No</letterboxd:rewatch>
      <tmdb:movieId>5001</tmdb:movieId>
    </item>
  </channel>
</rss>`;

async function runTests() {
    console.log('\n==============================================================');
    console.log('RUNNING PLAYWRIGHT SAME-DAY ORDERING E2E VERIFICATION TESTS');
    console.log('==============================================================\n');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'movie-tracker-order-e2e-'));
    const dataDir = path.join(tmpDir, 'data');
    const userDataDir = path.join(tmpDir, 'userData');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(userDataDir, { recursive: true });

    DatabaseService.init({ isDev: true, userDataPath: userDataDir, dataDir });

    // Seed 1 movie logged earlier today (2026-12-19 at 10:00 UTC)
    DatabaseService.insertMedia({
        entryId: 'morning-movie-1',
        id: 1001,
        title: 'Morning Movie',
        release_date: '2024-01-01',
        poster_path: null,
        userRating: 4,
        watchDate: '2026-12-19',
        format: 'Netflix',
        createdAt: '2026-12-19T10:00:00.000Z'
    });

    // Build real Letterboxd ZIP with 2 movies on the same day (2026-12-17, chronological diary.csv order)
    const zip = new AdmZip();
    zip.addFile('diary.csv', Buffer.from(
        'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n' +
        '2026-12-17,ZIP First Logged,2021,https://boxd.it/5sRy01,3.5,No,netflix,2026-12-17\n' +
        '2026-12-17,ZIP Second Logged,2022,https://boxd.it/5sRy02,4.5,No,cinema,2026-12-17\n'
    ));
    const zipPath = path.join(tmpDir, 'same-day-export.zip');
    zip.writeZip(zipPath);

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

        // Intercept TMDB proxy calls for manual add + RSS sync
        await page.route('https://tmdb-proxy.movie-feed.workers.dev/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/search/movie')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: [{ id: 2002, title: 'Evening Movie', release_date: '2025-05-01', poster_path: null }]
                    })
                });
            }
            if (url.includes('/movie/2002')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 2002, title: 'Evening Movie', poster_path: null, release_date: '2025-05-01',
                        runtime: 115, genres: [{ name: 'Thriller' }], imdb_id: 'tt2002',
                        credits: { crew: [{ job: 'Director', name: 'Dir Evening' }] }
                    })
                });
            }
            if (url.includes('/movie/5001')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 5001, title: 'RSS Earlier Afternoon', poster_path: null, release_date: '2023-03-01',
                        runtime: 100, genres: [{ name: 'Drama' }], imdb_id: 'tt5001',
                        credits: { crew: [{ job: 'Director', name: 'Dir RSS 1' }] }
                    })
                });
            }
            if (url.includes('/movie/5002')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 5002, title: 'RSS Later Night', poster_path: null, release_date: '2024-04-01',
                        runtime: 110, genres: [{ name: 'Sci-Fi' }], imdb_id: 'tt5002',
                        credits: { crew: [{ job: 'Director', name: 'Dir RSS 2' }] }
                    })
                });
            }
            return route.fulfill({ status: 404, body: '{}' });
        });

        await page.exposeFunction('__nodeInvoke', async (channel, ...args) => {
            if (channel === 'read-json' || channel === 'db:get-all') return DatabaseService.getAllMedia();
            if (channel === 'write-json' || channel === 'db:sync-media') {
                DatabaseService.syncMediaList(args[0]);
                return { success: true };
            }
            if (channel === 'db:bulk-add') return DatabaseService.bulkInsertMedia(args[0]);
            if (channel === 'db:add-media' || channel === 'db:add-movie') return DatabaseService.insertMedia(args[0]);
            if (channel === 'db:update-media' || channel === 'db:update-movie') return DatabaseService.updateMedia(args[0], args[1]);
            if (channel === 'db:delete-media' || channel === 'db:delete-movie') return DatabaseService.deleteMedia(args[0]);
            if (channel === 'fetch-letterboxd-rss') {
                const parsed = parseLetterboxdRSS(MOCK_RSS_XML);
                return { success: true, newMovies: getNewMovies(parsed, args[1]) };
            }
            if (channel === 'parse-letterboxd-zip') {
                const existing = DatabaseService.getAllMedia();
                const res = await parseLetterboxdZip(zipPath, existing);
                return { success: true, ...res };
            }
            if (channel === 'get-letterboxd-settings') return { username: 'mikko' };
            if (channel === 'get-backup-settings') return { backupFolder: null, autoBackupEnabled: false };
            if (channel === 'get-app-settings') return { uiTheme: 'modern' };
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
        await page.waitForSelector('.movie-card', { state: 'visible' });

        const getVisibleTitles = () => page.evaluate(() =>
            Array.from(document.querySelectorAll('.movie-card-title')).map(el => el.textContent.trim())
        );

        // TEST 1: Manually add "Evening Movie" on the SAME watchDate (2026-12-19)
        await page.click('#open-search-btn');
        await page.waitForSelector('#search-overlay.search-overlay-visible');
        await page.fill('#search-input', 'Evening Movie');
        await page.waitForSelector('.search-result-item .add-btn', { state: 'visible' });
        await page.click('.search-result-item .add-btn');
        await page.waitForSelector('#movie-details-modal', { state: 'visible' });
        await page.click('#rating-trigger');
        await page.click('.custom-option[data-value="4.5"]');
        await page.fill('#watch-date-input', '2026-12-19');
        await page.click('#save-btn');
        await page.waitForSelector('#movie-details-modal', { state: 'hidden' });

        let titles = await getVisibleTitles();
        assert.deepStrictEqual(titles, ['Evening Movie', 'Morning Movie'], `Expected Evening Movie first, got: ${titles}`);
        console.log(`✅ TEST 1 PASS: Manual same-day add placed "Evening Movie" FIRST: ${JSON.stringify(titles)}`);

        // TEST 2: Reload page (simulates full app restart reading from SQLite)
        await page.reload();
        await page.waitForSelector('.movie-card', { state: 'visible' });
        titles = await getVisibleTitles();
        assert.deepStrictEqual(titles, ['Evening Movie', 'Morning Movie'], `Expected order to persist after restart, got: ${titles}`);
        assert.strictEqual(DatabaseService.getMediaById('morning-movie-1').createdAt, '2026-12-19T10:00:00.000Z');
        console.log('✅ TEST 2 PASS: Same-day order and original createdAt survived full reload from SQLite');

        // TEST 3: Letterboxd RSS Sync with 2 movies on 2026-12-18 (14:00 vs 22:30 <pubDate>)
        await page.click('#settings-btn');
        await page.waitForSelector('#settings-modal', { state: 'visible' });
        await page.click('#sync-letterboxd-btn');
        await page.waitForSelector('#sync-confirm-modal', { state: 'visible' });
        await page.click('#confirm-sync-btn');
        await page.waitForSelector('#sync-confirm-modal', { state: 'hidden' });
        await page.keyboard.press('Escape');

        titles = await getVisibleTitles();
        assert.deepStrictEqual(
            titles,
            ['Evening Movie', 'Morning Movie', 'RSS Later Night', 'RSS Earlier Afternoon'],
            `Expected RSS Later Night before RSS Earlier Afternoon, got: ${titles}`
        );
        console.log(`✅ TEST 3 PASS: Letterboxd RSS same-day ordering respected <pubDate>: ${JSON.stringify(titles)}`);

        // TEST 4: Letterboxd Bulk ZIP Import with 2 movies on 2026-12-17 (chronological diary.csv order) + reload + date-asc check
        await page.click('#settings-btn');
        await page.waitForSelector('#settings-modal', { state: 'visible' });
        await page.setInputFiles('#letterboxd-file-input', zipPath);
        await page.waitForSelector('#sync-confirm-modal', { state: 'visible' });
        await page.click('#confirm-sync-btn');
        await page.waitForSelector('#sync-confirm-modal', { state: 'hidden' });
        await page.keyboard.press('Escape');

        // Reload from SQLite to confirm persistence
        await page.reload();
        await page.waitForSelector('.movie-card', { state: 'visible' });
        titles = await getVisibleTitles();
        assert.deepStrictEqual(
            titles,
            ['Evening Movie', 'Morning Movie', 'RSS Later Night', 'RSS Earlier Afternoon', 'ZIP Second Logged', 'ZIP First Logged'],
            `Expected exact newest-first same-day order across all sources, got: ${titles}`
        );

        // Verify Watch Date (Oldest First) reverses same-day ties cleanly
        await page.selectOption('#sort-select', 'date-asc');
        const ascTitles = await getVisibleTitles();
        assert.deepStrictEqual(
            ascTitles,
            ['ZIP First Logged', 'ZIP Second Logged', 'RSS Earlier Afternoon', 'RSS Later Night', 'Morning Movie', 'Evening Movie'],
            `Expected date-asc to reverse same-day ties cleanly, got: ${ascTitles}`
        );
        console.log('✅ TEST 4 PASS: Bulk ZIP same-day log order persisted across reload & date-asc reversed ties cleanly');

        console.log('\n==============================================================');
        console.log('ALL PLAYWRIGHT SAME-DAY ORDERING E2E TESTS PASSED');
        console.log('==============================================================\n');
    } finally {
        await browser.close();
        DatabaseService.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

runTests().catch(err => {
    console.error('Same-day ordering E2E test failed:', err);
    process.exit(1);
});
