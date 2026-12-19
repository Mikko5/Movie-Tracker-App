const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');

async function runTests() {
    console.log('\n==============================================================');
    console.log('RUNNING PLAYWRIGHT XSS PROTECTION & RENDER VERIFICATION TESTS');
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
        const context = await browser.newContext();
        const page = await context.newPage();

        const xssTitle = '<img src=x onerror="window.__xssTriggered=true"><script>window.__xssTriggered=true</script> "O\'Brien" & Sons';
        const xssSearchTitle = 'Evil\'"<img src=x onerror="window.__xssTriggered=true">';
        const customPosterUrl = 'https://example.com/custom-poster.jpg';

        // Intercept external image & TMDB proxy requests so test runs offline and fast
        await page.route('https://example.com/**', (route) =>
            route.fulfill({
                status: 200,
                contentType: 'image/png',
                body: Buffer.from(
                    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
                    'base64'
                )
            })
        );

        await page.route('https://tmdb-proxy.movie-feed.workers.dev/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/search/movie')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: [
                            { id: 777, title: xssSearchTitle, release_date: '2025-02-01', poster_path: '/evil.jpg' }
                        ]
                    })
                });
            }
            if (url.includes('/movie/777')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 777,
                        title: xssSearchTitle,
                        poster_path: '/evil.jpg',
                        release_date: '2025-02-01',
                        runtime: 105,
                        genres: [{ name: 'Thriller' }],
                        imdb_id: 'tt0000777',
                        credits: { crew: [{ job: 'Director', name: '<b>Director</b>' }] }
                    })
                });
            }
            return route.fulfill({ status: 404, body: '{}' });
        });

        await page.addInitScript(({ xssTitle, customPosterUrl }) => {
            window.__xssTriggered = false;
            window.__mockMovies = [
                {
                    entryId: 'xss-movie-1',
                    id: 101,
                    title: xssTitle,
                    release_date: '2024-03-10',
                    poster_path: '/normal.jpg',
                    customPoster: customPosterUrl,
                    director: '<img src=x onerror="window.__xssTriggered=true">',
                    genres: ['Drama'],
                    runtime: 120,
                    userRating: 4.5,
                    watchDate: '2024-04-01',
                    format: '<b>Cinema</b>',
                    comment: '<script>window.__xssTriggered=true</script> Great film!',
                    isRewatch: false
                }
            ];

            window.electronAPI = {
                invoke: async (channel) => {
                    if (channel === 'read-json' || channel === 'db:get-all') return window.__mockMovies;
                    if (channel === 'get-backup-settings') return { backupFolder: null, autoBackupEnabled: false };
                    if (channel === 'get-letterboxd-settings') return { username: '' };
                    if (channel === 'get-app-settings') return {};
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
        }, { xssTitle, customPosterUrl });

        const htmlPath = 'file:///' + path.resolve(__dirname, '../../src/view/templates/movielist.html').replace(/\\/g, '/');
        await page.goto(htmlPath);
        await page.waitForSelector('.movie-card', { state: 'visible' });

        // TEST 1: Movie card renders literal text, supports full https:// customPoster, and executes no XSS
        const cardCheck = await page.evaluate(() => {
            const card = document.querySelector('.movie-card');
            const titleEl = card.querySelector('.movie-card-title');
            const img = card.querySelector('img');
            return {
                titleText: titleEl.textContent,
                injectedImgCount: titleEl.querySelectorAll('img').length,
                injectedScriptCount: titleEl.querySelectorAll('script').length,
                imgSrc: img.getAttribute('src'),
                xssTriggered: window.__xssTriggered
            };
        });

        assert.strictEqual(cardCheck.titleText, xssTitle, 'Movie card title should render verbatim as text');
        assert.strictEqual(cardCheck.injectedImgCount, 0, 'No <img> should be injected inside movie title');
        assert.strictEqual(cardCheck.injectedScriptCount, 0, 'No <script> should be injected inside movie title');
        assert.strictEqual(cardCheck.imgSrc, customPosterUrl, 'Full https:// customPoster URL should be used directly');
        assert.strictEqual(cardCheck.xssTriggered, false, 'XSS must NOT execute on movie list render');
        console.log('✅ TEST 1 PASS: Movie card rendered safely as literal text & loaded full https:// customPoster URL');

        // TEST 2: Clicking movie card opens Info Modal and renders all fields as safe text
        await page.click('.movie-card');
        await page.waitForSelector('#movie-info-modal', { state: 'visible' });
        const infoTitle = await page.textContent('#info-modal-title');
        const infoComment = await page.textContent('#info-comment');
        assert.strictEqual(infoTitle, xssTitle, 'Info modal title should match literal movie title');
        assert.ok(infoComment.includes('<script>'), 'Info modal comment should preserve literal text');
        assert.strictEqual(await page.evaluate(() => window.__xssTriggered), false, 'XSS must NOT execute in info modal');
        await page.keyboard.press('Escape');
        await page.waitForSelector('#movie-info-modal', { state: 'hidden' });
        console.log('✅ TEST 2 PASS: Info modal opened cleanly and displayed HTML-like fields as plain text');

        // TEST 3: Search overlay renders XSS search result safely, without inline onerror, and Add button works
        await page.click('#open-search-btn');
        await page.waitForSelector('#search-overlay', { state: 'visible' });
        await page.fill('#search-input', 'Evil');
        await page.waitForSelector('.search-result-item', { state: 'visible' });

        const searchCheck = await page.evaluate(() => {
            const item = document.querySelector('.search-result-item');
            const h4 = item.querySelector('h4');
            const img = item.querySelector('img');
            return {
                titleText: h4.textContent,
                injectedImgCount: h4.querySelectorAll('img').length,
                hasInlineOnerror: img.getAttribute('onerror') !== null,
                xssTriggered: window.__xssTriggered
            };
        });

        assert.strictEqual(searchCheck.titleText, xssSearchTitle, 'Search result title should render verbatim as text');
        assert.strictEqual(searchCheck.injectedImgCount, 0, 'No <img> should be injected inside search title');
        assert.strictEqual(searchCheck.hasInlineOnerror, false, 'Search poster <img> must NOT have inline onerror attribute');
        assert.strictEqual(searchCheck.xssTriggered, false, 'XSS must NOT execute on search render');

        // Click Add button to verify normal search -> details modal flow still works
        await page.click('.search-result-item .add-btn');
        await page.waitForSelector('#movie-details-modal', { state: 'visible' });
        const detailsHeading = await page.textContent('#modal-movie-title');
        assert.ok(detailsHeading.includes(xssSearchTitle), 'Details modal should open for selected search result');
        console.log('✅ TEST 3 PASS: Search results rendered safely (no inline onerror) and Add -> Details flow works');

        // TEST 4: Content-Security-Policy blocks even direct inline <script> injection
        const cspCheck = await page.evaluate(() => {
            const cspMeta = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
            const s = document.createElement('script');
            s.textContent = 'window.__xssTriggered = true;';
            document.body.appendChild(s);
            return {
                hasCsp: Boolean(cspMeta && cspMeta.getAttribute('content').includes("script-src 'self'")),
                xssTriggered: window.__xssTriggered
            };
        });

        assert.strictEqual(cspCheck.hasCsp, true, 'Strict CSP meta tag with script-src self must be present');
        assert.strictEqual(cspCheck.xssTriggered, false, 'CSP must block inline <script> execution');
        console.log('✅ TEST 4 PASS: CSP meta tag verified and blocked direct inline <script> execution');

        console.log('\n==============================================================');
        console.log('ALL PLAYWRIGHT XSS & RENDER VERIFICATION TESTS PASSED');
        console.log('==============================================================\n');
    } finally {
        await browser.close();
    }
}

runTests().catch(err => {
    console.error('Playwright XSS test failed:', err);
    process.exit(1);
});
