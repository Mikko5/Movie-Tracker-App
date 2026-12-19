const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert');
const Database = require('better-sqlite3');
const DatabaseService = require('../../src/core/DatabaseService');

async function runTests() {
    console.log('\n==============================================================');
    console.log('RUNNING PLAYWRIGHT WAL QUICK-QUIT BACKUP E2E TESTS');
    console.log('==============================================================\n');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'movie-tracker-wal-e2e-'));
    const dataDir = path.join(tmpDir, 'data');
    const userDataDir = path.join(tmpDir, 'userData');
    const backupDir = path.join(tmpDir, 'OneDriveBackup');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.mkdirSync(backupDir, { recursive: true });

    let statusEvents = [];
    let pageRef = null;

    DatabaseService.init({
        isDev: true,
        userDataPath: userDataDir,
        dataDir,
        statusCallback: (data) => {
            statusEvents.push(data);
            if (pageRef) {
                pageRef.evaluate((payload) => {
                    if (window.__triggerBackupStatus) window.__triggerBackupStatus(payload);
                }, data).catch(() => {});
            }
        }
    });

    // Seed 1 baseline movie and configure automatic backup folder (creates initial movies-backup.db)
    DatabaseService.insertMedia({
        entryId: 'baseline-1',
        id: 27205,
        title: 'Inception',
        release_date: '2010-07-15',
        poster_path: '/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg',
        director: 'Christopher Nolan',
        genres: ['Sci-Fi'],
        runtime: 148,
        userRating: 4,
        watchDate: '2024-01-10',
        format: 'Blu-ray',
        comment: 'Original comment'
    });
    await DatabaseService.setBackupFolder(backupDir);

    const backupFile = path.join(backupDir, 'movies-backup.db');
    assert.ok(fs.existsSync(backupFile), 'Initial automatic backup file should exist');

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
        pageRef = page;

        // Intercept TMDB proxy so Search -> Add flow runs completely offline
        await page.route('https://tmdb-proxy.movie-feed.workers.dev/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/search/movie')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: [{ id: 157336, title: 'Interstellar', release_date: '2014-11-05', poster_path: '/interstellar.jpg' }]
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
                        genres: [{ name: 'Sci-Fi' }, { name: 'Drama' }],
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
            if (channel === 'write-json' || channel === 'db:sync-media') {
                DatabaseService.syncMediaList(args[0]);
                return { success: true };
            }
            if (channel === 'get-backup-settings') {
                return DatabaseService.getBackupSettings();
            }
            if (channel === 'get-letterboxd-settings') return { username: '' };
            if (channel === 'get-app-settings') return {};
            if (channel === 'get-api-key') return null;
            if (channel === 'is-dev') return true;
            if (channel === 'is-packaged') return false;
            if (channel === 'get-app-version') return '1.0.0';
            return { success: true };
        });

        await page.addInitScript(() => {
            const backupListeners = [];
            window.__triggerBackupStatus = (data) => {
                backupListeners.forEach(cb => cb(data));
            };
            window.electronAPI = {
                invoke: (channel, ...args) => window.__nodeInvoke(channel, ...args),
                send: () => {},
                onJsonUpdated: () => {},
                onBackupStatus: (cb) => backupListeners.push(cb),
                onUpdaterStatus: () => {}
            };
        });

        const htmlPath = 'file:///' + path.resolve(__dirname, '../../src/view/templates/movielist.html').replace(/\\/g, '/');
        await page.goto(htmlPath);
        await page.waitForSelector('.movie-card', { state: 'visible' });

        // STEP 1: Add a brand-new movie via the real UI (Search -> Add -> Rating/Comment/Format -> Save)
        await page.click('#open-search-btn');
        await page.waitForSelector('#search-overlay', { state: 'visible' });
        await page.fill('#search-input', 'Interstellar');
        await page.waitForSelector('.search-result-item .add-btn', { state: 'visible' });
        await page.click('.search-result-item .add-btn');
        await page.waitForSelector('#movie-details-modal', { state: 'visible' });

        // Select 4.5 star rating in custom dropdown
        await page.click('#rating-trigger');
        await page.click('.custom-option[data-value="4.5"]');
        await page.fill('#watch-date-input', '2026-12-19');
        await page.fill('#format-input', 'Cinema');
        await page.fill('#comment-input', 'Saved 1 second before closing app!');
        await page.click('#save-btn');
        await page.waitForSelector('#movie-details-modal', { state: 'hidden' });

        // Verify the UI rendered both movies and a pending 30s backup is armed
        const cardCount = await page.locator('.movie-card').count();
        assert.strictEqual(cardCount, 2, 'UI should display 2 movies after adding Interstellar');
        assert.strictEqual(DatabaseService.hasPendingBackup, true, '30s debounced backup should be pending');

        // Confirm writes are actually sitting in the WAL file before quit flush
        const walPath = `${DatabaseService.dbPath}-wal`;
        const walSizeBeforeFlush = fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;
        assert.ok(walSizeBeforeFlush > 0, `Expected uncheckpointed data in movies.dev.db-wal (size=${walSizeBeforeFlush})`);
        console.log(`✅ TEST 1 PASS: Added "Interstellar" via UI; verified ${walSizeBeforeFlush} bytes sitting in -wal with 30s backup pending`);

        // STEP 2: Immediately simulate closing the app BEFORE the 30s timer fires (window-all-closed -> flushPendingBackup)
        DatabaseService.flushPendingBackup();

        // Verify WAL was truncated and no .tmp leftover exists
        const walSizeAfterFlush = fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;
        assert.strictEqual(walSizeAfterFlush, 0, 'Expected WAL to be truncated to 0 bytes by wal_checkpoint(TRUNCATE)');
        assert.strictEqual(fs.existsSync(`${backupFile}.tmp`), false, 'No temporary .tmp backup file should remain');
        assert.strictEqual(DatabaseService.hasPendingBackup, false, 'hasPendingBackup should reset to false');

        // Open movies-backup.db independently (no -wal beside it in OneDriveBackup/) and verify Interstellar is present
        let backupDb = new Database(backupFile, { readonly: true });
        try {
            assert.strictEqual(backupDb.pragma('quick_check', { simple: true }), 'ok', 'Backup DB must pass SQLite quick_check');
            const rows = backupDb.prepare('SELECT title, userRating, format, comment, watchDate FROM media_items ORDER BY title ASC').all();
            assert.strictEqual(rows.length, 2, 'Standalone movies-backup.db must contain both movies');
            const interstellar = rows.find(r => r.title === 'Interstellar');
            assert.ok(interstellar, 'Interstellar must exist in movies-backup.db');
            assert.strictEqual(interstellar.userRating, 4.5);
            assert.strictEqual(interstellar.format, 'Cinema');
            assert.strictEqual(interstellar.comment, 'Saved 1 second before closing app!');
            assert.strictEqual(interstellar.watchDate, '2026-12-19');
        } finally {
            backupDb.close();
        }
        console.log('✅ TEST 2 PASS: Quick-quit flush checkpointed WAL (0 bytes left) and standalone movies-backup.db contains "Interstellar" intact');

        // STEP 3: Edit an existing movie ("Inception") via UI Info Modal -> Edit -> Save Changes -> immediate quit flush
        await page.click('.movie-card[data-entry-id="baseline-1"]');
        await page.waitForSelector('#movie-info-modal', { state: 'visible' });
        await page.click('#edit-btn');
        await page.waitForSelector('#movie-details-modal', { state: 'visible' });
        await page.fill('#comment-input', 'Edited comment right before closing!');
        await page.click('#save-btn');
        await page.waitForSelector('#movie-details-modal', { state: 'hidden' });

        assert.strictEqual(DatabaseService.hasPendingBackup, true, 'Edit should arm pending backup');
        DatabaseService.flushPendingBackup();

        backupDb = new Database(backupFile, { readonly: true });
        try {
            assert.strictEqual(backupDb.pragma('quick_check', { simple: true }), 'ok');
            const editedRow = backupDb.prepare('SELECT comment FROM media_items WHERE entryId = ?').get('baseline-1');
            assert.strictEqual(editedRow.comment, 'Edited comment right before closing!');
        } finally {
            backupDb.close();
        }
        console.log('✅ TEST 3 PASS: Edited movie saved via UI and flushed on immediate quit into standalone movies-backup.db');

        console.log('\n==============================================================');
        console.log('ALL PLAYWRIGHT WAL QUICK-QUIT BACKUP E2E TESTS PASSED');
        console.log('==============================================================\n');
    } finally {
        pageRef = null;
        await browser.close();
        DatabaseService.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

runTests().catch(err => {
    console.error('Playwright WAL quick-quit backup test failed:', err);
    process.exit(1);
});
