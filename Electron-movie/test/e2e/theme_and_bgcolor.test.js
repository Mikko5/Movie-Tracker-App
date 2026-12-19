const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');

async function runTests() {
    console.log('\n==============================================================');
    console.log('RUNNING PLAYWRIGHT OBSIDIAN STUDIO THEME & BG COLOR E2E TESTS');
    console.log('==============================================================\n');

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

        await page.addInitScript(() => {
            window.__persistedSettings = {};
            window.__movies = [
                {
                    entryId: 'theme-m1', id: 1124, title: 'The Prestige', release_date: '2006-10-19',
                    poster_path: null, customPoster: '', director: 'Christopher Nolan',
                    genres: ['Drama', 'Mystery'], runtime: 130, imdb_id: 'tt0482571',
                    userRating: 4.5, watchDate: '2026-12-10', format: 'Cinema',
                    comment: 'Great movie', isRewatch: false
                }
            ];

            window.electronAPI = {
                invoke: async (channel, ...args) => {
                    if (channel === 'read-json' || channel === 'db:get-all') return window.__movies;
                    if (channel === 'get-app-settings') return { ...window.__persistedSettings };
                    if (channel === 'set-app-settings') {
                        window.__persistedSettings = { ...window.__persistedSettings, ...(args[0] || {}) };
                        return { success: true };
                    }
                    if (channel === 'get-backup-settings') return { backupFolder: null, autoBackupEnabled: false };
                    if (channel === 'get-letterboxd-settings') return { username: '' };
                    if (channel === 'get-api-key') return null;
                    if (channel === 'is-dev') return true;
                    if (channel === 'is-packaged') return false;
                    if (channel === 'get-app-version') return '1.0.0';
                    return { success: true };
                },
                send: () => {},
                onJsonUpdated: () => {},
                onBackupStatus: () => {},
                onUpdaterStatus: () => {}
            };
        });

        const htmlPath = 'file:///' + path.resolve(__dirname, '../../src/view/templates/movielist.html').replace(/\\/g, '/');
        await page.goto(htmlPath);
        await page.waitForSelector('.movie-card', { state: 'visible' });

        // TEST 1: Default loads Obsidian Studio (#0D0F12 -> rgb(13, 15, 18))
        const defaultState = await page.evaluate(() => ({
            href: document.getElementById('theme-stylesheet').getAttribute('href'),
            theme: document.body.dataset.theme,
            bg: getComputedStyle(document.body).backgroundColor
        }));
        assert.strictEqual(defaultState.href, '../styles/style.css');
        assert.strictEqual(defaultState.theme, 'modern');
        assert.strictEqual(defaultState.bg, 'rgb(13, 15, 18)');
        console.log('✅ TEST 1 PASS: Obsidian Studio loads as default theme (#0D0F12)');

        // TEST 2: Custom background color works in Obsidian Studio and persists
        await page.click('#settings-btn');
        await page.waitForSelector('#settings-modal', { state: 'visible' });
        await page.evaluate(() => {
            const picker = document.getElementById('bg-color-picker');
            picker.value = '#2a1530';
            picker.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await page.waitForTimeout(100);
        const customBg = await page.evaluate(() => ({
            bg: getComputedStyle(document.body).backgroundColor,
            saved: window.__persistedSettings
        }));
        assert.strictEqual(customBg.bg, 'rgb(42, 21, 48)');
        assert.strictEqual(customBg.saved.customBgColor, '#2a1530');
        console.log('✅ TEST 2 PASS: Custom background color applies live and persists in Obsidian Studio');

        // TEST 3: Switch to Classic Design in Settings menu while preserving customBgColor
        await page.selectOption('#ui-theme-select', 'classic');
        await page.waitForTimeout(200);
        const classicState = await page.evaluate(() => ({
            href: document.getElementById('theme-stylesheet').getAttribute('href'),
            theme: document.body.dataset.theme,
            bg: getComputedStyle(document.body).backgroundColor,
            saved: window.__persistedSettings
        }));
        assert.strictEqual(classicState.href, '../styles/style.classic.css');
        assert.strictEqual(classicState.theme, 'classic');
        assert.strictEqual(classicState.bg, 'rgb(42, 21, 48)');
        assert.strictEqual(classicState.saved.uiTheme, 'classic');
        assert.strictEqual(classicState.saved.customBgColor, '#2a1530');
        console.log('✅ TEST 3 PASS: Switched to Classic Design cleanly while preserving custom background color');

        // TEST 4: Reset Default background in Classic restores #14181c; switching back to Modern restores #0d0f12
        await page.click('#reset-bg-color-btn');
        await page.waitForTimeout(150);
        const resetClassicBg = await page.evaluate(() => ({
            picker: document.getElementById('bg-color-picker').value,
            bg: getComputedStyle(document.body).backgroundColor
        }));
        assert.strictEqual(resetClassicBg.picker, '#14181c');
        assert.strictEqual(resetClassicBg.bg, 'rgb(20, 24, 28)');

        await page.selectOption('#ui-theme-select', 'modern');
        await page.waitForTimeout(200);
        const backToModern = await page.evaluate(() => ({
            href: document.getElementById('theme-stylesheet').getAttribute('href'),
            picker: document.getElementById('bg-color-picker').value,
            bg: getComputedStyle(document.body).backgroundColor
        }));
        assert.strictEqual(backToModern.href, '../styles/style.css');
        assert.strictEqual(backToModern.picker, '#0d0f12');
        assert.strictEqual(backToModern.bg, 'rgb(13, 15, 18)');
        console.log('✅ TEST 4 PASS: Reset Default & switching back to Obsidian Studio both work cleanly');

        console.log('\n==============================================================');
        console.log('ALL PLAYWRIGHT THEME & BG COLOR E2E TESTS PASSED');
        console.log('==============================================================\n');
    } finally {
        await browser.close();
    }
}

runTests().catch(err => {
    console.error('Theme E2E test failed:', err);
    process.exit(1);
});
