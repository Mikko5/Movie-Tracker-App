const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert');
const { chromium } = require('playwright');
const DatabaseService = require('../../src/core/DatabaseService');
const { fetchLetterboxdRSS, getNewMovies } = require('../../src/core/LetterboxdService');

const repoRoot = path.resolve(__dirname, '../..');
const htmlUrl = 'file:///' + path.resolve(repoRoot, 'src/view/templates/movielist.html').replace(/\\/g, '/');

async function launchBrowser() {
    const launchArgs = ['--allow-file-access-from-files'];
    try {
        return await chromium.launch({ headless: true, args: launchArgs });
    } catch (_) {
        try {
            return await chromium.launch({ headless: true, channel: 'msedge', args: launchArgs });
        } catch (_) {
            return await chromium.launch({ headless: true, channel: 'chrome', args: launchArgs });
        }
    }
}

async function createAppPage(context, dbService, stateRef) {
    const page = await context.newPage();
    const errors = [];

    page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
    page.on('console', msg => {
        if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await page.exposeFunction('__nodeInvoke', async (channel, ...args) => {
        if (stateRef.closed) return { error: 'Window closed' };

        if (channel === 'read-json' || channel === 'db:get-all') {
            return dbService.getAllMedia();
        }
        if (channel === 'write-json' || channel === 'db:sync-media') {
            dbService.syncMediaList(args[0]);
            return { success: true };
        }
        if (channel === 'db:add-movie') {
            return dbService.insertMedia(args[0]);
        }
        if (channel === 'db:update-movie') {
            return dbService.updateMedia(args[0], args[1]);
        }
        if (channel === 'fetch-letterboxd-rss') {
            const items = await fetchLetterboxdRSS(args[0]);
            return { success: true, newMovies: getNewMovies(items, args[1]) };
        }
        if (channel === 'get-letterboxd-settings') return { username: 'ikbenmikko' };
        if (channel === 'set-letterboxd-settings') return { success: true };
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

    await page.goto(htmlUrl);
    await page.waitForSelector('#settings-btn', { state: 'visible' });
    return { page, errors };
}

async function runScenarioA(browser) {
    console.log('\n=== Scenario A: Confirm -> Swap to Close button -> Close modal -> Sync finishes in background ===');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-e2e-rss-bg-a-'));
    const dataDir = path.join(tmpDir, 'data');
    const userDataDir = path.join(tmpDir, 'userData');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(userDataDir, { recursive: true });

    DatabaseService.init({ isDev: true, userDataPath: userDataDir, dataDir });
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const stateRef = { closed: false };

    try {
        const { page, errors } = await createAppPage(context, DatabaseService, stateRef);

        // Open Settings & trigger RSS sync for ikbenmikko
        await page.click('#settings-btn');
        await page.waitForSelector('#settings-modal', { state: 'visible' });
        await page.click('#sync-letterboxd-btn');
        await page.waitForSelector('#sync-confirm-modal', { state: 'visible', timeout: 20000 });

        const totalMovies = await page.locator('#sync-movies-list li').count();
        console.log(`Fetched ${totalMovies} movies from ikbenmikko RSS feed.`);
        assert(totalMovies >= 2, `Expected at least 2 movies from ikbenmikko RSS, got ${totalMovies}`);

        // Verify initial buttons: Cancel + Confirm visible, Close hidden
        assert.strictEqual(await page.isVisible('#cancel-sync-btn'), true, 'Cancel button should be visible before confirm');
        assert.strictEqual(await page.isVisible('#confirm-sync-btn'), true, 'Confirm button should be visible before confirm');
        assert.strictEqual(await page.isVisible('#close-sync-btn'), false, 'Close button should be hidden before confirm');

        // Click Confirm & Add
        await page.click('#confirm-sync-btn');

        // Verify Cancel + Confirm disappear and Close button appears
        await page.waitForSelector('#close-sync-btn', { state: 'visible', timeout: 5000 });
        assert.strictEqual(await page.isVisible('#cancel-sync-btn'), false, 'Cancel button must hide after confirm');
        assert.strictEqual(await page.isVisible('#confirm-sync-btn'), false, 'Confirm button must hide after confirm');
        assert.strictEqual((await page.textContent('#close-sync-btn')).trim(), 'Close');

        // Close modal immediately while sync is running in background (should close BOTH sync modal and Settings)
        await page.click('#close-sync-btn');
        await page.waitForSelector('#sync-confirm-modal', { state: 'hidden', timeout: 5000 });
        await page.waitForSelector('#settings-modal', { state: 'hidden', timeout: 5000 });

        // Re-open Settings to verify Sync button is disabled and shows progress
        await page.click('#settings-btn');
        await page.waitForSelector('#settings-modal', { state: 'visible' });
        const btnDisabledDuringSync = await page.isDisabled('#sync-letterboxd-btn');
        const btnTextDuringSync = await page.textContent('#sync-letterboxd-btn');
        console.log(`After clicking Close: sync + settings modals both hidden; sync btn disabled=${btnDisabledDuringSync}, text="${btnTextDuringSync}"`);
        assert.strictEqual(btnDisabledDuringSync, true, 'Sync button should be disabled while background sync runs');
        assert(btnTextDuringSync.startsWith('Syncing ('), `Expected Syncing progress text, got "${btnTextDuringSync}"`);

        // Wait until background sync finishes completely (should also auto-close Settings so user views movies)
        await page.waitForFunction(() => {
            const btn = document.getElementById('sync-letterboxd-btn');
            return btn && !btn.disabled && btn.textContent.trim() === 'Sync Recent Activity';
        }, { timeout: 60000 });
        await page.waitForSelector('#settings-modal', { state: 'hidden', timeout: 5000 });

        const savedCount = DatabaseService.getAllMedia().length;
        const renderedCards = await page.locator('#movie-list .movie-card').count();
        const statusText = (await page.textContent('#letterboxd-sync-status')).trim();
        console.log(`Background sync finished: settings auto-closed, DB=${savedCount}/${totalMovies}, rendered=${renderedCards}, status="${statusText}"`);

        assert.strictEqual(savedCount, totalMovies, `Expected ${totalMovies} movies in SQLite, got ${savedCount}`);
        assert.strictEqual(renderedCards, totalMovies, `Expected ${totalMovies} rendered movie cards, got ${renderedCards}`);
        assert.strictEqual(errors.length, 0, `Expected 0 page/console errors, got: ${errors.join('; ')}`);

        // Re-open Settings and click Sync again -> should immediately say "Already up to date!"
        await page.click('#settings-btn');
        await page.waitForSelector('#settings-modal', { state: 'visible' });
        await page.click('#sync-letterboxd-btn');
        await page.waitForFunction(() => {
            const el = document.getElementById('letterboxd-sync-status');
            return el && el.textContent.includes('Already up to date!');
        }, { timeout: 20000 });
        assert.strictEqual(await page.isVisible('#sync-confirm-modal'), false, 'Confirm modal should not open when up to date');

        console.log('Scenario A PASSED!');
    } finally {
        stateRef.closed = true;
        await context.close();
        DatabaseService.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

async function runScenarioB(browser) {
    console.log('\n=== Scenario B: Close entire app mid-sync -> Reopen -> Resume remaining movies ===');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-e2e-rss-bg-b-'));
    const dataDir = path.join(tmpDir, 'data');
    const userDataDir = path.join(tmpDir, 'userData');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(userDataDir, { recursive: true });

    DatabaseService.init({ isDev: true, userDataPath: userDataDir, dataDir });
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });

    try {
        // --- Session 1: Start sync, close window after 3 movies are persisted ---
        const stateRef1 = { closed: false };
        const { page: page1, errors: errors1 } = await createAppPage(context, DatabaseService, stateRef1);

        await page1.click('#settings-btn');
        await page1.waitForSelector('#settings-modal', { state: 'visible' });
        await page1.click('#sync-letterboxd-btn');
        await page1.waitForSelector('#sync-confirm-modal', { state: 'visible', timeout: 20000 });

        const totalMovies = await page1.locator('#sync-movies-list li').count();
        assert(totalMovies >= 5, `Expected at least 5 movies for mid-sync close test, got ${totalMovies}`);

        await page1.click('#confirm-sync-btn');
        await page1.waitForSelector('#close-sync-btn', { state: 'visible', timeout: 5000 });

        // Poll SQLite until at least 3 movies have been persisted, then immediately close the app window
        const deadline = Date.now() + 30000;
        while (DatabaseService.getAllMedia().length < 3 && Date.now() < deadline) {
            await new Promise(r => setTimeout(r, 100));
        }

        stateRef1.closed = true;
        await page1.close();

        const partialCount = DatabaseService.getAllMedia().length;
        console.log(`App closed mid-sync with ${partialCount}/${totalMovies} movies persisted in SQLite.`);
        assert(partialCount >= 3 && partialCount < totalMovies, `Expected partial save between 3 and ${totalMovies - 1}, got ${partialCount}`);
        assert.strictEqual(errors1.length, 0, `Expected 0 errors in Session 1, got: ${errors1.join('; ')}`);

        // --- Session 2: Reopen app, verify partial movies loaded, click Sync to resume remaining ---
        const stateRef2 = { closed: false };
        const { page: page2, errors: errors2 } = await createAppPage(context, DatabaseService, stateRef2);

        await page2.waitForFunction(
            expected => document.querySelectorAll('#movie-list .movie-card').length === expected,
            partialCount,
            { timeout: 10000 }
        );
        console.log(`Reopened app loaded ${partialCount} previously synced movies from SQLite.`);

        // Open Settings & click Sync Recent Activity again
        await page2.click('#settings-btn');
        await page2.waitForSelector('#settings-modal', { state: 'visible' });
        await page2.click('#sync-letterboxd-btn');
        await page2.waitForSelector('#sync-confirm-modal', { state: 'visible', timeout: 20000 });

        const remainingListed = await page2.locator('#sync-movies-list li').count();
        const expectedRemaining = totalMovies - partialCount;
        const confirmText = (await page2.textContent('#confirm-sync-btn')).trim();
        const confirmDisabled = await page2.isDisabled('#confirm-sync-btn');

        console.log(`Resume modal: remaining=${remainingListed} (expected ${expectedRemaining}), confirmBtn="${confirmText}", disabled=${confirmDisabled}`);
        assert.strictEqual(remainingListed, expectedRemaining, `Expected ${expectedRemaining} remaining movies, got ${remainingListed}`);
        assert.strictEqual(confirmText, 'Confirm & Add', `Confirm button should read "Confirm & Add", got "${confirmText}"`);
        assert.strictEqual(confirmDisabled, false, 'Confirm button must NOT be frozen/disabled');
        assert.strictEqual(await page2.isVisible('#cancel-sync-btn'), true);
        assert.strictEqual(await page2.isVisible('#close-sync-btn'), false);

        // Confirm and complete remaining movies (staying on sync modal -> should close both modals when done)
        await page2.click('#confirm-sync-btn');
        await page2.waitForSelector('#close-sync-btn', { state: 'visible', timeout: 5000 });
        await page2.waitForFunction(() => {
            const btn = document.getElementById('sync-letterboxd-btn');
            return btn && !btn.disabled && btn.textContent.trim() === 'Sync Recent Activity';
        }, { timeout: 60000 });
        await page2.waitForSelector('#sync-confirm-modal', { state: 'hidden', timeout: 5000 });
        await page2.waitForSelector('#settings-modal', { state: 'hidden', timeout: 5000 });

        const finalDbCount = DatabaseService.getAllMedia().length;
        const finalCards = await page2.locator('#movie-list .movie-card').count();
        console.log(`Resume completed: DB=${finalDbCount}/${totalMovies}, rendered=${finalCards}`);

        assert.strictEqual(finalDbCount, totalMovies, `Expected exactly ${totalMovies} movies (no duplicates), got ${finalDbCount}`);
        assert.strictEqual(finalCards, totalMovies, `Expected ${totalMovies} rendered cards, got ${finalCards}`);
        assert.strictEqual(errors2.length, 0, `Expected 0 errors in Session 2, got: ${errors2.join('; ')}`);

        stateRef2.closed = true;
        console.log('Scenario B PASSED!');
    } finally {
        await context.close();
        DatabaseService.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

async function main() {
    const browser = await launchBrowser();
    try {
        await runScenarioA(browser);
        await runScenarioB(browser);
        console.log('\nALL PLAYWRIGHT RSS BACKGROUND SYNC TESTS PASSED!');
    } finally {
        await browser.close();
    }
}

main().catch(err => {
    console.error('\nTEST FAILED:', err);
    process.exit(1);
});
