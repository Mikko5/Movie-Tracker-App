const path = require('path');
const fs = require('fs');

// We use an isolated temporary test directory
const TEST_DIR = path.join(__dirname, '..', '..', 'scratch_test_db');
const TEST_DATA_DIR = path.join(TEST_DIR, 'data');
const TEST_USER_DIR = path.join(TEST_DIR, 'userData');
const TEST_BACKUP_DIR = path.join(TEST_DIR, 'backups');

describe('DatabaseService', () => {
    let DatabaseService;

    beforeAll(() => {
        // Clean up any previous test directory
        if (fs.existsSync(TEST_DIR)) {
            fs.rmSync(TEST_DIR, { recursive: true, force: true });
        }
        fs.mkdirSync(TEST_DATA_DIR, { recursive: true });
        fs.mkdirSync(TEST_USER_DIR, { recursive: true });
        fs.mkdirSync(TEST_BACKUP_DIR, { recursive: true });

        DatabaseService = require('../../src/core/DatabaseService');
    });

    afterAll(() => {
        if (DatabaseService) {
            DatabaseService.close();
        }
        if (fs.existsSync(TEST_DIR)) {
            try {
                fs.rmSync(TEST_DIR, { recursive: true, force: true });
            } catch (_) { }
        }
    });

    test('clean install initializes empty database with zero errors', () => {
        DatabaseService.init({
            isDev: true,
            userDataPath: TEST_USER_DIR,
            dataDir: TEST_DATA_DIR,
            legacyJsonPath: path.join(TEST_DATA_DIR, 'non-existent.json')
        });

        const items = DatabaseService.getAllMedia();
        expect(Array.isArray(items)).toBe(true);
        expect(items.length).toBe(0);
    });

    test('CRUD operations work properly and return mapped fields', () => {
        const movie1 = {
            entryId: 'test-entry-1',
            id: 101,
            title: 'Inception',
            director: 'Christopher Nolan',
            genres: ['Action', 'Sci-Fi'],
            userRating: 4.5,
            score: 88,
            watchDate: '2026-01-15',
            format: '4K Blu-ray',
            comment: 'Mind-bending masterpiece',
            isRewatch: true
        };

        const inserted = DatabaseService.insertMedia(movie1);
        expect(inserted.entryId).toBe('test-entry-1');
        expect(inserted.title).toBe('Inception');
        expect(inserted.media_type).toBe('movie');
        expect(inserted.genres).toEqual(['Action', 'Sci-Fi']);
        expect(inserted.isRewatch).toBe(true);
        expect(inserted.userRating).toBe(4.5);

        // Fetch all
        const all = DatabaseService.getAllMedia();
        expect(all.length).toBe(1);
        expect(all[0].title).toBe('Inception');

        // Update
        const updated = DatabaseService.updateMedia('test-entry-1', {
            ...movie1,
            userRating: 5.0,
            comment: 'Updated review'
        });
        expect(updated.userRating).toBe(5.0);
        expect(updated.comment).toBe('Updated review');

        // Delete
        const deleted = DatabaseService.deleteMedia('test-entry-1');
        expect(deleted).toBe(true);
        expect(DatabaseService.getAllMedia().length).toBe(0);
    });

    test('supports future-proof media_type (movies and tv shows)', () => {
        DatabaseService.insertMedia({
            entryId: 'movie-1',
            title: 'Interstellar',
            media_type: 'movie',
            genres: ['Sci-Fi']
        });

        DatabaseService.insertMedia({
            entryId: 'tv-1',
            title: 'Breaking Bad',
            media_type: 'tv',
            genres: ['Drama', 'Crime']
        });

        const all = DatabaseService.getAllMedia();
        expect(all.length).toBe(2);

        const onlyMovies = DatabaseService.getAllMedia('movie');
        expect(onlyMovies.length).toBe(1);
        expect(onlyMovies[0].title).toBe('Interstellar');

        const onlyTv = DatabaseService.getAllMedia('tv');
        expect(onlyTv.length).toBe(1);
        expect(onlyTv[0].title).toBe('Breaking Bad');

        // Cleanup
        DatabaseService.deleteMedia('movie-1');
        DatabaseService.deleteMedia('tv-1');
    });

    test('migrates legacy JSON data, preserves Letterboxd fields, and archives JSON', () => {
        DatabaseService.close();

        // Prepare fresh subfolder for migration test
        const migDataDir = path.join(TEST_DIR, 'migration_data');
        fs.mkdirSync(migDataDir, { recursive: true });

        const legacyJsonPath = path.join(migDataDir, 'movie-data.dev.json');
        const seedMovies = [
            {
                id: 1368337,
                entryId: 'odyssey-1',
                title: 'The Odyssey',
                genres: ['Adventure', 'Action', 'Fantasy'],
                director: 'Christopher Nolan',
                userRating: 4.5,
                watchDate: '2026-07-21',
                isRewatch: false,
                letterboxdSyncId: 'letterboxd-review-1408366198',
                letterboxdUrl: 'https://letterboxd.com/ikbenmikko/film/the-odyssey-2026/'
            }
        ];
        fs.writeFileSync(legacyJsonPath, JSON.stringify(seedMovies, null, 2), 'utf8');

        DatabaseService.init({
            isDev: true,
            userDataPath: TEST_USER_DIR,
            dataDir: migDataDir,
            legacyJsonPath: legacyJsonPath
        });

        const items = DatabaseService.getAllMedia();
        expect(items.length).toBe(1);
        expect(items[0].title).toBe('The Odyssey');
        expect(items[0].letterboxdSyncId).toBe('letterboxd-review-1408366198');
        expect(items[0].letterboxdUrl).toBe('https://letterboxd.com/ikbenmikko/film/the-odyssey-2026/');
        expect(items[0].genres).toEqual(['Adventure', 'Action', 'Fantasy']);

        // Check safety backup archive was created
        const backupFile = `${legacyJsonPath}.migrated.bak`;
        expect(fs.existsSync(backupFile)).toBe(true);
    });

    test('SQLite online backup and restore work correctly', async () => {
        // Set backup folder
        const setRes = await DatabaseService.setBackupFolder(TEST_BACKUP_DIR);
        expect(setRes.success).toBe(true);

        const backupFile = path.join(TEST_BACKUP_DIR, 'movies-backup.db');
        expect(fs.existsSync(backupFile)).toBe(true);

        // Insert new movie
        DatabaseService.insertMedia({
            entryId: 'backup-test-1',
            title: 'Dunkirk',
            genres: ['War', 'Action']
        });

        // Trigger manual backup
        const manualBackup = await DatabaseService.performBackup();
        expect(manualBackup.success).toBe(true);

        // Now delete the movie to test restore
        DatabaseService.deleteMedia('backup-test-1');
        expect(DatabaseService.getMediaById('backup-test-1')).toBeNull();

        // Restore from backup
        const restoreRes = DatabaseService.restoreDatabase(backupFile);
        expect(restoreRes.success).toBe(true);

        // Verify the movie is restored
        const restoredItem = DatabaseService.getMediaById('backup-test-1');
        expect(restoredItem).not.toBeNull();
        expect(restoredItem.title).toBe('Dunkirk');
    });

    test('debounced backup timer resets on repeated calls and executes', () => {
        jest.useFakeTimers();
        const backupSpy = jest.spyOn(DatabaseService, 'performBackup').mockResolvedValue({ success: true });

        DatabaseService.scheduleDebouncedBackup();
        expect(DatabaseService.hasPendingBackup).toBe(true);

        // Fast-forward 10 seconds and call again
        jest.advanceTimersByTime(10000);
        DatabaseService.scheduleDebouncedBackup();

        // Advance 25 seconds (total 35s, but only 25s since last call)
        jest.advanceTimersByTime(25000);
        expect(backupSpy).not.toHaveBeenCalled();

        // Advance remaining 5 seconds (30s since last call)
        jest.advanceTimersByTime(5000);
        expect(backupSpy).toHaveBeenCalledTimes(1);

        backupSpy.mockRestore();
        jest.useRealTimers();
    });

    test('flushPendingBackup checkpoints WAL and copies latest edits into standalone backup DB', () => {
        const Database = require('better-sqlite3');
        const destFile = path.join(TEST_BACKUP_DIR, 'movies-backup.db');
        if (fs.existsSync(destFile)) fs.unlinkSync(destFile);

        // Insert a brand-new movie in WAL mode (triggers 30s debounced backup, not written yet)
        DatabaseService.insertMedia({
            entryId: 'wal-quit-movie',
            title: 'Saved Right Before Quit',
            userRating: 4.5,
            comment: 'Must survive immediate quit flush'
        });

        expect(DatabaseService.hasPendingBackup).toBe(true);
        DatabaseService.flushPendingBackup();

        expect(fs.existsSync(destFile)).toBe(true);
        expect(fs.existsSync(`${destFile}.tmp`)).toBe(false);
        expect(DatabaseService.hasPendingBackup).toBe(false);

        // Open the copied backup DB directly (no -wal file beside it) and verify the movie is present
        const backupDb = new Database(destFile, { readonly: true });
        try {
            expect(backupDb.pragma('quick_check', { simple: true })).toBe('ok');
            const row = backupDb.prepare('SELECT title, userRating, comment FROM media_items WHERE entryId = ?').get('wal-quit-movie');
            expect(row).toEqual({
                title: 'Saved Right Before Quit',
                userRating: 4.5,
                comment: 'Must survive immediate quit flush'
            });
        } finally {
            backupDb.close();
            DatabaseService.deleteMedia('wal-quit-movie');
        }
    });

    test('sanitizes edge-case and malformed fields gracefully', () => {
        const malformed = {
            title: null,
            runtime: '120 min',
            score: '95.5',
            genres: 'not-an-array',
            userRating: '4',
            isRewatch: 'yes'
        };

        const inserted = DatabaseService.insertMedia(malformed);
        expect(inserted.title).toBe('Untitled');
        expect(inserted.runtime).toBe(120);
        expect(inserted.score).toBe(95.5);
        expect(inserted.userRating).toBe(4);
        expect(inserted.genres).toEqual([]);
        expect(inserted.isRewatch).toBe(true);

        DatabaseService.deleteMedia(inserted.entryId);
    });

    test('performBackup returns error when backup folder is not configured', async () => {
        const originalFolder = DatabaseService.getBackupFolder();
        DatabaseService.saveBackupSettings({ backupFolder: null });

        const result = await DatabaseService.performBackup();
        expect(result.error).toMatch(/not configured/i);

        // Restore
        DatabaseService.saveBackupSettings({ backupFolder: originalFolder });
    });

    test('exportDatabase creates an isolated snapshot without altering auto-backup settings', async () => {
        const snapshotDir = path.join(TEST_DIR, 'snapshots');
        const snapshotFile = path.join(snapshotDir, 'manual-snapshot.db');

        // Set an active auto-backup folder first
        await DatabaseService.setBackupFolder(TEST_BACKUP_DIR);
        const settingsBefore = DatabaseService.getBackupSettings();
        expect(settingsBefore.backupFolder).toBe(TEST_BACKUP_DIR);

        // Export snapshot to a completely separate path
        const exportRes = await DatabaseService.exportDatabase(snapshotFile);
        expect(exportRes.success).toBe(true);
        expect(fs.existsSync(snapshotFile)).toBe(true);

        // Verify settings were NOT overwritten by export path
        const settingsAfter = DatabaseService.getBackupSettings();
        expect(settingsAfter.backupFolder).toBe(TEST_BACKUP_DIR);
        expect(settingsAfter.autoBackupEnabled).toBe(true);
    });

    test('snapshot exported while auto-backup is live remains frozen when new movies are added', async () => {
        const snapshotFile = path.join(TEST_DIR, 'snapshots', 'point-in-time.db');

        // Insert initial baseline movie
        DatabaseService.insertMedia({
            entryId: 'baseline-movie',
            title: 'The Dark Knight',
            genres: ['Action', 'Crime']
        });

        // Sync to auto-backup
        await DatabaseService.performBackup();

        // Export snapshot now
        const exportRes = await DatabaseService.exportDatabase(snapshotFile);
        expect(exportRes.success).toBe(true);

        // Now add a brand new movie that should ONLY go into the active DB and subsequent auto-backups
        DatabaseService.insertMedia({
            entryId: 'after-snapshot-movie',
            title: 'Oppenheimer',
            genres: ['Biography', 'Drama']
        });
        await DatabaseService.performBackup();

        // Auto-backup destination has Oppenheimer
        const autoBackupPath = path.join(TEST_BACKUP_DIR, 'movies-backup.db');
        DatabaseService.restoreDatabase(autoBackupPath);
        expect(DatabaseService.getMediaById('baseline-movie')).not.toBeNull();
        expect(DatabaseService.getMediaById('after-snapshot-movie')).not.toBeNull();

        // Restore from snapshot: Oppenheimer MUST NOT exist, verifying the snapshot was frozen and untouched
        DatabaseService.restoreDatabase(snapshotFile);
        expect(DatabaseService.getMediaById('baseline-movie')).not.toBeNull();
        expect(DatabaseService.getMediaById('after-snapshot-movie')).toBeNull();
    });

    test('auto-disables and clears folder when backup folder is deleted on disk', async () => {
        const missingTestDir = path.join(TEST_DIR, 'doomed_folder');
        fs.mkdirSync(missingTestDir, { recursive: true });

        let statusNotification = null;
        DatabaseService.statusCallback = (data) => {
            statusNotification = data;
        };

        await DatabaseService.setBackupFolder(missingTestDir);
        expect(DatabaseService.getBackupFolder()).toBe(missingTestDir);

        // Delete folder from disk simulating user deleting it in Explorer
        fs.rmSync(missingTestDir, { recursive: true, force: true });
        expect(fs.existsSync(missingTestDir)).toBe(false);

        // Trigger debounced backup check
        DatabaseService.scheduleDebouncedBackup();

        // Verify it auto-disabled immediately
        const settings = DatabaseService.getBackupSettings();
        expect(settings.backupFolder).toBeNull();
        expect(settings.autoBackupEnabled).toBe(false);
        expect(statusNotification).not.toBeNull();
        expect(statusNotification.status).toBe('disabled');
        expect(statusNotification.message).toMatch(/deleted or missing/i);
    });

    test('setAutoBackupEnabled and removeBackupFolder handle keep vs delete file options', async () => {
        const testFolder = path.join(TEST_DIR, 'keep_delete_test');
        fs.mkdirSync(testFolder, { recursive: true });

        // 1. Setup backup in this folder
        await DatabaseService.setBackupFolder(testFolder);
        const backupFile = path.join(testFolder, 'movies-backup.db');
        expect(fs.existsSync(backupFile)).toBe(true);

        // 2. Disable with deleteExistingFile = false (keep archive)
        DatabaseService.setAutoBackupEnabled(false, false);
        expect(DatabaseService.getBackupSettings().autoBackupEnabled).toBe(false);
        expect(fs.existsSync(backupFile)).toBe(true); // Preserved!

        // 3. Re-enable, then disable with deleteExistingFile = true (delete file)
        DatabaseService.setAutoBackupEnabled(true, false);
        DatabaseService.setAutoBackupEnabled(false, true);
        expect(fs.existsSync(backupFile)).toBe(false); // Deleted!

        // 4. Test removeBackupFolder
        await DatabaseService.setBackupFolder(testFolder);
        expect(fs.existsSync(backupFile)).toBe(true);

        // Remove folder and delete file
        DatabaseService.removeBackupFolder(true);
        expect(DatabaseService.getBackupFolder()).toBeNull();
        expect(fs.existsSync(backupFile)).toBe(false);
    });

    describe('syncMediaList', () => {
        beforeEach(() => {
            DatabaseService.syncMediaList([], false);
        });

        test('inserts new movies and deletes omitted movies atomically', () => {
            const initialMovies = [
                { entryId: 'sync-1', title: 'Inception', genres: ['Sci-Fi'] },
                { entryId: 'sync-2', title: 'Interstellar', genres: ['Sci-Fi'] },
                { entryId: 'sync-3', title: 'Tenet', genres: ['Action'] }
            ];

            const res1 = DatabaseService.syncMediaList(initialMovies, false);
            expect(res1.insertedOrUpdated).toBe(3);
            expect(res1.deleted).toBe(0);

            let all = DatabaseService.getAllMedia();
            expect(all).toHaveLength(3);

            // Now simulate deleting 'sync-2' (Interstellar) and updating 'sync-1' (Inception)
            const updatedMovies = [
                { entryId: 'sync-1', title: 'Inception (Updated)', genres: ['Sci-Fi', 'Thriller'] },
                { entryId: 'sync-3', title: 'Tenet', genres: ['Action'] },
                { entryId: 'sync-4', title: 'Oppenheimer', genres: ['Drama'] }
            ];

            const res2 = DatabaseService.syncMediaList(updatedMovies, false);
            expect(res2.insertedOrUpdated).toBe(3);
            expect(res2.deleted).toBe(1); // 'sync-2' was deleted!

            all = DatabaseService.getAllMedia();
            expect(all).toHaveLength(3);
            expect(DatabaseService.getMediaById('sync-2')).toBeNull();
            expect(DatabaseService.getMediaById('sync-1').title).toBe('Inception (Updated)');
            expect(DatabaseService.getMediaById('sync-4').title).toBe('Oppenheimer');

            // Cleanup
            DatabaseService.deleteMedia('sync-1');
            DatabaseService.deleteMedia('sync-3');
            DatabaseService.deleteMedia('sync-4');
        });

        test('syncMediaList with empty array deletes all records', () => {
            DatabaseService.insertMedia({ entryId: 'del-all-1', title: 'Movie 1' });
            DatabaseService.insertMedia({ entryId: 'del-all-2', title: 'Movie 2' });

            expect(DatabaseService.getAllMedia().length).toBeGreaterThanOrEqual(2);

            const res = DatabaseService.syncMediaList([], false);
            expect(res.insertedOrUpdated).toBe(0);
            expect(res.deleted).toBeGreaterThanOrEqual(2);

            expect(DatabaseService.getAllMedia()).toHaveLength(0);
        });

        test('generates missing entryIds gracefully during sync', () => {
            const moviesWithoutId = [
                { title: 'No ID Movie', genres: ['Comedy'] }
            ];

            const res = DatabaseService.syncMediaList(moviesWithoutId, false);
            expect(res.insertedOrUpdated).toBe(1);

            const all = DatabaseService.getAllMedia();
            expect(all).toHaveLength(1);
            expect(all[0].title).toBe('No ID Movie');
            expect(all[0].entryId).toBeDefined();

            // Cleanup
            DatabaseService.deleteMedia(all[0].entryId);
        });

        test('preserves original createdAt timestamps across syncMediaList calls', () => {
            const olderTs = '2026-12-19T09:00:00.000Z';
            const newerTs = '2026-12-19T21:00:00.000Z';

            DatabaseService.syncMediaList([
                { entryId: 'ts-1', title: 'Morning Film', watchDate: '2026-12-19', createdAt: olderTs },
                { entryId: 'ts-2', title: 'Evening Film', watchDate: '2026-12-19', createdAt: newerTs }
            ], false);

            // Re-sync simulating another save later
            const allBefore = DatabaseService.getAllMedia();
            expect(allBefore.map(m => m.title)).toEqual(['Evening Film', 'Morning Film']);

            DatabaseService.syncMediaList(allBefore, false);
            const allAfter = DatabaseService.getAllMedia();
            expect(allAfter.map(m => m.title)).toEqual(['Evening Film', 'Morning Film']);
            expect(DatabaseService.getMediaById('ts-1').createdAt).toBe(olderTs);
            expect(DatabaseService.getMediaById('ts-2').createdAt).toBe(newerTs);

            DatabaseService.syncMediaList([], false);
        });
    });

    describe('restoreDatabase validation', () => {
        test('rejects non-SQLite / corrupted files without modifying active database', () => {
            DatabaseService.insertMedia({ entryId: 'keep-me-1', title: 'Keep Me Safe' });

            const badFile = path.join(TEST_DIR, 'corrupted.db');
            fs.writeFileSync(badFile, 'this is not a sqlite database at all', 'utf8');

            const res = DatabaseService.restoreDatabase(badFile);
            expect(res.error).toMatch(/not a valid SQLite database/i);
            expect(DatabaseService.getMediaById('keep-me-1')).not.toBeNull();

            DatabaseService.deleteMedia('keep-me-1');
        });

        test('rejects valid SQLite file that is missing media_items table', () => {
            DatabaseService.insertMedia({ entryId: 'keep-me-2', title: 'Still Safe' });

            const Database = require('better-sqlite3');
            const wrongSchemaFile = path.join(TEST_DIR, 'wrong-schema.db');
            const otherDb = new Database(wrongSchemaFile);
            otherDb.exec('CREATE TABLE other_table (id INTEGER PRIMARY KEY, name TEXT)');
            otherDb.close();

            const res = DatabaseService.restoreDatabase(wrongSchemaFile);
            expect(res.error).toMatch(/missing media_items table/i);
            expect(DatabaseService.getMediaById('keep-me-2')).not.toBeNull();

            DatabaseService.deleteMedia('keep-me-2');
        });

        test('creates pre-restore.bak copy when restoring a valid backup', async () => {
            DatabaseService.insertMedia({ entryId: 'before-restore', title: 'Before Restore' });
            const validBackup = path.join(TEST_DIR, 'valid-restore-snapshot.db');
            await DatabaseService.exportDatabase(validBackup);

            DatabaseService.insertMedia({ entryId: 'extra-movie', title: 'Extra Movie' });

            const res = DatabaseService.restoreDatabase(validBackup);
            expect(res.success).toBe(true);
            expect(fs.existsSync(`${DatabaseService.dbPath}.pre-restore.bak`)).toBe(true);
            expect(DatabaseService.getMediaById('before-restore')).not.toBeNull();
            expect(DatabaseService.getMediaById('extra-movie')).toBeNull();

            DatabaseService.deleteMedia('before-restore');
        });

        test('automatically migrates legacy backup lacking TV columns upon restore', () => {
            const Database = require('better-sqlite3');
            const legacyBackupFile = path.join(TEST_DIR, 'legacy-no-tv-columns.db');
            const legacyDb = new Database(legacyBackupFile);
            legacyDb.exec(`
                CREATE TABLE media_items (
                    entryId TEXT PRIMARY KEY,
                    id INTEGER,
                    media_type TEXT NOT NULL DEFAULT 'movie',
                    title TEXT NOT NULL,
                    poster_path TEXT,
                    customPoster TEXT,
                    release_date TEXT,
                    runtime INTEGER,
                    genres TEXT,
                    imdb_id TEXT,
                    director TEXT,
                    score REAL,
                    userRating REAL,
                    watchDate TEXT,
                    format TEXT,
                    comment TEXT,
                    isRewatch INTEGER DEFAULT 0,
                    letterboxdSyncId TEXT,
                    letterboxdUrl TEXT,
                    createdAt TEXT DEFAULT (datetime('now')),
                    updatedAt TEXT DEFAULT (datetime('now'))
                );
                INSERT INTO media_items (entryId, id, media_type, title) VALUES ('legacy-m1', 100, 'movie', 'Old Movie');
            `);
            legacyDb.close();

            const res = DatabaseService.restoreDatabase(legacyBackupFile);
            expect(res.success).toBe(true);
            expect(DatabaseService.getMediaById('legacy-m1').title).toBe('Old Movie');

            // Verify TV insert works immediately after restoring legacy DB
            const tvSaved = DatabaseService.insertMedia({
                entryId: 'migrated-tv-1',
                id: 1396,
                media_type: 'tv',
                title: 'Breaking Bad',
                first_air_date: '2008-01-20',
                number_of_seasons: 5,
                number_of_episodes: 62,
                watchStatus: 'watching',
                genres: ['Drama', 'Crime'],
                imdb_id: 'tt0903747',
                userRating: 4.5
            });
            expect(tvSaved.watchStatus).toBe('watching');
            expect(tvSaved.first_air_date).toBe('2008-01-20');
            expect(tvSaved.number_of_seasons).toBe(5);
            expect(tvSaved.number_of_episodes).toBe(62);
            expect(tvSaved.imdb_id).toBe('tt0903747');

            // Verify multiple TV rows with the same TMDB id can coexist (future-proof schema)
            const tvSecondEntry = DatabaseService.insertMedia({
                entryId: 'migrated-tv-2',
                id: 1396,
                media_type: 'tv',
                title: 'Breaking Bad',
                watchStatus: 'watched'
            });
            expect(tvSecondEntry.entryId).toBe('migrated-tv-2');
            expect(DatabaseService.getAllMedia('tv')).toHaveLength(2);
            expect(DatabaseService.getAllMedia('movie')).toHaveLength(1);

            DatabaseService.syncMediaList([], false);
        });
    });

    describe('tv_seasons child table & safe merge', () => {
        test('syncShowSeasons excludes Season 0, preserves user data/customPoster on refresh, and cascades on show delete', () => {
            DatabaseService.insertMedia({
                entryId: 'tv-cascade-1',
                id: 60059,
                media_type: 'tv',
                title: 'Better Call Saul',
                watchStatus: 'watching'
            });

            // Initial sync with Season 0 Specials + S1 + S2
            const initial = DatabaseService.syncShowSeasons('tv-cascade-1', [
                { id: 64929, season_number: 0, name: 'Specials', episode_count: 6, poster_path: '/spec.jpg' },
                { id: 60223, season_number: 1, name: 'Season 1', air_date: '2015-02-08', episode_count: 10, poster_path: '/s1.jpg' },
                { id: 72040, season_number: 2, name: 'Season 2', air_date: '2016-02-15', episode_count: 10, poster_path: '/s2.jpg' }
            ], false);

            expect(initial).toHaveLength(2);
            expect(initial.map(s => s.season_number)).toEqual([1, 2]);

            // User edits S1 (watched, rating, dates, custom poster, Excel-ready fields)
            const edited = DatabaseService.updateSeason('tv-cascade-1:s1', {
                watchStatus: 'watched',
                userRating: 4.5,
                startDate: '2026-08-11',
                finishDate: '2026-09-06',
                customPoster: '/my-custom-s1.jpg',
                format: 'Netflix',
                isRewatch: true,
                comment: 'met fleur'
            });
            expect(edited.watchStatus).toBe('watched');
            expect(edited.customPoster).toBe('/my-custom-s1.jpg');
            expect(edited.format).toBe('Netflix');
            expect(edited.isRewatch).toBe(true);

            // Refresh from TMDB with updated episode count + new Season 3
            const refreshed = DatabaseService.syncShowSeasons('tv-cascade-1', [
                { id: 60223, season_number: 1, name: 'Season 1', air_date: '2015-02-08', episode_count: 10, poster_path: '/s1-new-tmdb.jpg' },
                { id: 72040, season_number: 2, name: 'Season 2', air_date: '2016-02-15', episode_count: 10, poster_path: '/s2.jpg' },
                { id: 83956, season_number: 3, name: 'Season 3', air_date: '2017-04-10', episode_count: 10, poster_path: '/s3.jpg' }
            ], false);

            expect(refreshed).toHaveLength(3);
            // User data on S1 MUST be preserved while TMDB poster_path updated cleanly
            expect(refreshed[0].watchStatus).toBe('watched');
            expect(refreshed[0].userRating).toBe(4.5);
            expect(refreshed[0].startDate).toBe('2026-08-11');
            expect(refreshed[0].finishDate).toBe('2026-09-06');
            expect(refreshed[0].customPoster).toBe('/my-custom-s1.jpg');
            expect(refreshed[0].poster_path).toBe('/s1-new-tmdb.jpg');
            expect(refreshed[2].watchStatus).toBe('not_watched');

            // Grouped query returns seasons keyed by parentEntryId
            const grouped = DatabaseService.getAllSeasonsGrouped();
            expect(grouped['tv-cascade-1']).toHaveLength(3);

            // Deleting parent TV show cascades and deletes all child tv_seasons rows
            DatabaseService.deleteMedia('tv-cascade-1');
            expect(DatabaseService.getSeasonsByShow('tv-cascade-1')).toHaveLength(0);
        });

        test('persists episodeGroupId/Name and prunes stale seasons only when pruneRemoved is true', () => {
            const saved = DatabaseService.insertMedia({
                entryId: 'tv-kaiju-eg',
                id: 207468,
                media_type: 'tv',
                title: 'Kaiju No. 8',
                watchStatus: 'watching',
                episodeGroupId: 'grp-seasons',
                episodeGroupName: 'Seasons'
            });
            expect(saved.episodeGroupId).toBe('grp-seasons');
            expect(saved.episodeGroupName).toBe('Seasons');

            // Sync 2 grouped seasons and track S1
            DatabaseService.syncShowSeasons('tv-kaiju-eg', [
                { season_number: 1, name: 'Season 1', episode_count: 12 },
                { season_number: 2, name: 'Season 2', episode_count: 11 }
            ], false, { pruneRemoved: true });
            DatabaseService.updateSeason('tv-kaiju-eg:s1', { watchStatus: 'watched', userRating: 4.5 });

            // Revert to 1-season default with pruneRemoved: true -> S1 preserved, S2 pruned
            const reverted = DatabaseService.syncShowSeasons('tv-kaiju-eg', [
                { season_number: 1, name: 'Season 1', episode_count: 23 }
            ], false, { pruneRemoved: true });

            expect(reverted).toHaveLength(1);
            expect(reverted[0].watchStatus).toBe('watched');
            expect(reverted[0].userRating).toBe(4.5);
            expect(reverted[0].episode_count).toBe(23);

            // Upcoming/unreleased seasons (future date, 0-ep TBA, null air_date) are preserved in tv_seasons
            // so the UI can display their release date, while _migrateSchema keeps media_items counts on released seasons only
            const withUpcoming = DatabaseService.syncShowSeasons('tv-kaiju-eg', [
                { id: 101, season_number: 1, name: 'Season 1', air_date: '2024-04-13', episode_count: 23 },
                { id: 500, season_number: 4, name: 'Season 4', air_date: null, episode_count: 0 },
                { id: 600, season_number: 5, name: 'Season 5', air_date: '2099-02-17', episode_count: 8 }
            ], false);
            expect(withUpcoming.map(s => s.season_number)).toEqual([1, 4, 5]);

            DatabaseService.db.prepare('UPDATE media_items SET number_of_seasons = 5, number_of_episodes = 99 WHERE entryId = ?').run('tv-kaiju-eg');
            DatabaseService._migrateSchema();
            expect(DatabaseService.getSeasonsByShow('tv-kaiju-eg').map(s => s.season_number)).toEqual([1, 4, 5]);
            expect(DatabaseService.getMediaById('tv-kaiju-eg').number_of_seasons).toBe(1);
            expect(DatabaseService.getMediaById('tv-kaiju-eg').number_of_episodes).toBe(23);

            DatabaseService.deleteMedia('tv-kaiju-eg');
        });

        test('persists tmdbStatus, lastSyncedAt, wasUpcoming, tv_news deduplication/superseding/cascade, and tv_sync_meta', () => {
            const saved = DatabaseService.insertMedia({
                entryId: 'tv-news-show',
                id: 95557,
                media_type: 'tv',
                title: 'INVINCIBLE',
                watchStatus: 'watched',
                tmdbStatus: 'Returning Series',
                lastSyncedAt: '2026-12-27T10:00:00.000Z'
            });
            expect(saved.tmdbStatus).toBe('Returning Series');
            expect(saved.lastSyncedAt).toBe('2026-12-27T10:00:00.000Z');

            // Syncing an upcoming season tags wasUpcoming = true while released seasons stay false
            const seasons = DatabaseService.syncShowSeasons('tv-news-show', [
                { id: 1, season_number: 1, name: 'Season 1', air_date: '2021-03-25', episode_count: 8 },
                { id: 5, season_number: 5, name: 'Season 5', air_date: '2099-02-17', episode_count: 8 }
            ], false);
            expect(seasons[0].wasUpcoming).toBe(false);
            expect(seasons[1].wasUpcoming).toBe(true);

            // markSeasonsReleased flips wasUpcoming back to false
            expect(DatabaseService.markSeasonsReleased(['tv-news-show:s5'], false)).toBe(1);
            expect(DatabaseService.getSeasonsByShow('tv-news-show')[1].wasUpcoming).toBe(false);

            // Insert announcement -> deduplicates on repeat -> superseded when season_released arrives
            DatabaseService.addTvNews([
                { parentEntryId: 'tv-news-show', showTitle: 'INVINCIBLE', seasonNumber: 5, seasonName: 'Season 5', type: 'season_announced', releaseDate: '2099-02-17' },
                { parentEntryId: 'tv-news-show', showTitle: 'INVINCIBLE', seasonNumber: 5, seasonName: 'Season 5', type: 'season_announced', releaseDate: '2099-02-17' }
            ], false);
            expect(DatabaseService.getTvNews()).toHaveLength(1);

            const afterRelease = DatabaseService.addTvNews([
                { parentEntryId: 'tv-news-show', showTitle: 'INVINCIBLE', seasonNumber: 5, seasonName: 'Season 5', type: 'season_released', releaseDate: '2026-12-28' }
            ], false);
            expect(afterRelease).toHaveLength(1);
            expect(afterRelease[0].type).toBe('season_released');

            // Dismiss single and dismiss all
            expect(DatabaseService.dismissTvNews(afterRelease[0].newsId, false)).toBe(true);
            expect(DatabaseService.getTvNews()).toHaveLength(0);

            // Re-insert and verify ON DELETE CASCADE clears tv_news when parent TV show is deleted
            DatabaseService.addTvNews([
                { parentEntryId: 'tv-news-show', showTitle: 'INVINCIBLE', seasonNumber: 6, seasonName: 'Season 6', type: 'season_announced', releaseDate: '' }
            ], false);
            expect(DatabaseService.getTvNews()).toHaveLength(1);
            DatabaseService.deleteMedia('tv-news-show');
            expect(DatabaseService.getTvNews()).toHaveLength(0);

            // Sync cooldown metadata persists in tv_sync_meta
            expect(DatabaseService.getTvSyncMeta().lastTvUpdateCheckAt).toBeNull();
            const meta = DatabaseService.setTvSyncMeta({ lastTvUpdateCheckAt: '2026-12-28T12:00:00.000Z' });
            expect(meta.lastTvUpdateCheckAt).toBe('2026-12-28T12:00:00.000Z');
            DatabaseService.setTvSyncMeta({ lastTvUpdateCheckAt: null });
        });
    });
});
