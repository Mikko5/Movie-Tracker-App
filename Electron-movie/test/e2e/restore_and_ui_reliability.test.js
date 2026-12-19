const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert');
const DatabaseService = require('../../src/core/DatabaseService');

async function runTests() {
    console.log('\n==============================================================');
    console.log('RUNNING PLAYWRIGHT RESTORE VALIDATION & UI RELIABILITY TESTS');
    console.log('==============================================================\n');

    // Setup a real temporary SQLite DB via DatabaseService for end-to-end restore verification
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'movie-tracker-e2e-'));
    const dataDir = path.join(tmpDir, 'data');
    const userDataDir = path.join(tmpDir, 'userData');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(userDataDir, { recursive: true });

    DatabaseService.init({
        isDev: true,
        userDataPath: userDataDir,
        dataDir
    });

    DatabaseService.insertMedia({
        entryId: 'e2e-movie-1',
        id: 27205,
        title: 'Inception',
        release_date: '2010-07-15',
        poster_path: '/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg',
        userRating: 4.5,
        watchDate: '2024-05-01'
    });

    // Export a valid snapshot and create a corrupted file
    const validBackupPath = path.join(tmpDir, 'valid-backup.db');
    await DatabaseService.exportDatabase(validBackupPath);

    const corruptBackupPath = path.join(tmpDir, 'corrupt-backup.db');
    fs.writeFileSync(corruptBackupPath, 'NOT A SQLITE DATABASE', 'utf8');

    // Add a second movie (unenriched) so we can verify both restore AND startup enrichment resume
    DatabaseService.insertMedia({
        entryId: 'e2e-unenriched-2',
        id: null,
        title: 'Interstellar',
        release_date: '2014-01-01',
        poster_path: null,
        userRating: 5,
        watchDate: '2024-06-01'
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
        const context = await browser.newContext();
        const page = await context.newPage();

        let nextRestoreTarget = corruptBackupPath;
        const confirmDialogsShown = [];
        const dbUpdates = [];

        // Intercept TMDB proxy requests so background enrichment succeeds offline
        await page.route('https://tmdb-proxy.movie-feed.workers.dev/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/search/movie')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: [{ id: 157336, title: 'Interstellar', release_date: '2014-11-05' }]
                    })
                });
            }
            if (url.includes('/movie/157336')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 157336,
                        title: 'Interstellar',
                        poster_path: '/interstellar.jpg',
                        release_date: '2014-11-05',
                        runtime: 169,
                        genres: [{ name: 'Sci-Fi' }],
                        imdb_id: 'tt0816692',
                        credits: { crew: [{ job: 'Director', name: 'Christopher Nolan' }] }
                    })
                });
            }
            return route.fulfill({ status: 404, body: '{}' });
        });

        await page.exposeFunction('__nodeInvoke', async (channel, ...args) => {
            if (channel === 'read-json' || channel === 'db:get-all') {
                return DatabaseService.getAllMedia();
            }
            if (channel === 'db:update-movie') {
                dbUpdates.push(args);
                return DatabaseService.updateMedia(args[0], args[1]);
            }
            if (channel === 'show-confirm-dialog') {
                confirmDialogsShown.push(args[0]);
                return true;
            }
            if (channel === 'restore-from-backup') {
                return DatabaseService.restoreDatabase(nextRestoreTarget);
            }
            if (channel === 'get-backup-settings') {
                return DatabaseService.getBackupSettings();
            }
            if (channel === 'get-letterboxd-settings') {
                return { username: '' };
            }
            if (channel === 'get-app-settings') {
                return {};
            }
            if (channel === 'get-api-key') return null;
            if (channel === 'is-dev') return true;
            if (channel === 'is-packaged') return false;
            if (channel === 'get-app-version') return '1.0.0';
            return {};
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

        // TEST 1: Auto-resume background enrichment on startup (Point 6)
        await page.waitForTimeout(900);
        assert.strictEqual(dbUpdates.length, 1, 'Expected 1 unenriched movie to auto-resume enrichment on startup');
        const enrichedMovie = DatabaseService.getMediaById('e2e-unenriched-2');
        assert.strictEqual(enrichedMovie.id, 157336, 'Expected enriched TMDB ID to be saved');
        assert.strictEqual(enrichedMovie.poster_path, '/interstellar.jpg', 'Expected poster_path to be saved');
        assert.strictEqual(enrichedMovie.customPoster, '', 'Expected customPoster to remain empty');
        console.log('✅ TEST 1 PASS: Startup auto-resumed background enrichment without overwriting customPoster');

        // TEST 2: Modal stack stays in sync after backdrop click + Escape (Point 6)
        await page.click('#settings-btn');
        await page.waitForSelector('#settings-modal', { state: 'visible' });
        await page.click('#open-backup-modal-btn');
        await page.waitForSelector('#backup-modal', { state: 'visible' });

        // Click backdrop of backup modal (top-left corner outside modal-content)
        await page.mouse.click(5, 5);
        await page.waitForSelector('#backup-modal', { state: 'hidden' });

        // Now pressing Escape should immediately close settings modal (no stale stack entry)
        await page.keyboard.press('Escape');
        await page.waitForSelector('#settings-modal', { state: 'hidden' });
        console.log('✅ TEST 2 PASS: ModalManager stack stayed synchronized across backdrop click and Escape');

        // TEST 3: Restore from corrupted DB file is rejected cleanly via IPC confirm dialog (Point 2 & 6)
        await page.click('#settings-btn');
        await page.waitForSelector('#settings-modal', { state: 'visible' });
        await page.click('#open-backup-modal-btn');
        await page.waitForSelector('#backup-modal', { state: 'visible' });

        nextRestoreTarget = corruptBackupPath;
        await page.click('#restore-backup-btn');
        await page.waitForTimeout(300);

        assert.strictEqual(confirmDialogsShown.length, 1, 'Expected native show-confirm-dialog IPC to be invoked');
        const errorText = (await page.textContent('#message-box')).trim();
        assert.ok(errorText.includes('Restore failed'), `Expected restore error message, got: "${errorText}"`);
        assert.strictEqual(DatabaseService.getAllMedia().length, 2, 'Active DB should remain untouched after rejected restore');
        console.log(`✅ TEST 3 PASS: Corrupt backup rejected cleanly ("${errorText}") and active DB preserved`);

        // TEST 4: Restore from valid DB snapshot succeeds & creates .pre-restore.bak (Point 2)
        nextRestoreTarget = validBackupPath;
        await page.click('#restore-backup-btn');
        await page.waitForTimeout(400);

        const successText = (await page.textContent('#message-box')).trim();
        assert.ok(successText.includes('restored successfully'), `Expected restore success message, got: "${successText}"`);
        assert.strictEqual(DatabaseService.getAllMedia().length, 1, 'Restored DB should contain the 1 snapshot movie');
        assert.ok(fs.existsSync(`${DatabaseService.dbPath}.pre-restore.bak`), 'Expected .pre-restore.bak safety file to exist');
        console.log('✅ TEST 4 PASS: Valid backup restored cleanly with .pre-restore.bak created');

        console.log('\n==============================================================');
        console.log('ALL PLAYWRIGHT RESTORE & UI RELIABILITY TESTS PASSED');
        console.log('==============================================================\n');
    } finally {
        await browser.close();
        DatabaseService.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

runTests().catch(err => {
    console.error('Playwright E2E test failed:', err);
    process.exit(1);
});
