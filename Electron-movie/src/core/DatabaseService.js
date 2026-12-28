const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

class DatabaseService {
    constructor() {
        this.db = null;
        this.dbPath = null;
        this.userDataPath = null;
        this.isDev = false;
        this.debounceTimer = null;
        this.hasPendingBackup = false;
        this.statusCallback = null;
    }

    /**
     * Initializes the SQLite database, WAL mode, schema, and runs migration if necessary.
     * @param {Object} options
     * @param {boolean} options.isDev - Whether running in development mode
     * @param {string} options.userDataPath - Electron userData path
     * @param {string} options.dataDir - Local data directory (e.g., project/data)
     * @param {string} [options.legacyJsonPath] - Path to legacy JSON data file
     * @param {Function} [options.statusCallback] - Event callback for backup/db status notifications
     */
    init({ isDev, userDataPath, dataDir, legacyJsonPath, statusCallback }) {
        this.isDev = Boolean(isDev);
        this.userDataPath = userDataPath;
        this.statusCallback = statusCallback || null;

        // In dev mode, keep the DB in project data/movies.dev.db
        // In prod mode, keep it strictly in userData to avoid cloud-sync locks
        if (this.isDev) {
            this.dbPath = path.join(dataDir, 'movies.dev.db');
        } else {
            this.dbPath = path.join(userDataPath, 'movies.db');
        }

        const dbDir = path.dirname(this.dbPath);
        if (!fs.existsSync(dbDir)) {
            fs.mkdirSync(dbDir, { recursive: true });
        }

        const dbExisted = fs.existsSync(this.dbPath) && fs.statSync(this.dbPath).size > 0;
        this.db = new Database(this.dbPath);

        // Performance & concurrency settings
        this.db.pragma('journal_mode = WAL');
        this.db.pragma('foreign_keys = ON');

        // Create media_items table
        this._createSchema();

        // Only check legacy JSON migration on fresh/empty databases
        if (!dbExisted) {
            this._migrateLegacyJsonIfNeeded(legacyJsonPath, dataDir);
        }

        return this;
    }

    /**
     * Sets up the database schema, runs additive migrations, and creates indexes.
     */
    _createSchema() {
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS media_items (
                entryId TEXT PRIMARY KEY,
                id INTEGER,
                media_type TEXT NOT NULL DEFAULT 'movie',
                title TEXT NOT NULL,
                poster_path TEXT,
                customPoster TEXT,
                release_date TEXT,
                first_air_date TEXT,
                runtime INTEGER,
                number_of_seasons INTEGER,
                number_of_episodes INTEGER,
                genres TEXT,
                imdb_id TEXT,
                director TEXT,
                score REAL,
                userRating REAL,
                watchDate TEXT,
                watchStatus TEXT,
                episodeGroupId TEXT,
                episodeGroupName TEXT,
                tmdbStatus TEXT,
                lastSyncedAt TEXT,
                format TEXT,
                comment TEXT,
                isRewatch INTEGER DEFAULT 0,
                letterboxdSyncId TEXT,
                letterboxdUrl TEXT,
                createdAt TEXT DEFAULT (datetime('now')),
                updatedAt TEXT DEFAULT (datetime('now'))
            );

            CREATE INDEX IF NOT EXISTS idx_media_type ON media_items(media_type);
            CREATE INDEX IF NOT EXISTS idx_watch_date ON media_items(watchDate);
            CREATE INDEX IF NOT EXISTS idx_title ON media_items(title);
        `);

        this._migrateSchema();
    }

    /**
     * Safely adds any missing columns/indexes to existing databases (and restored backups).
     */
    _migrateSchema() {
        const columns = this.db.prepare('PRAGMA table_info(media_items)').all();
        const existingNames = new Set(columns.map(col => col.name));

        const migrations = [
            { name: 'first_air_date', sql: 'ALTER TABLE media_items ADD COLUMN first_air_date TEXT' },
            { name: 'number_of_seasons', sql: 'ALTER TABLE media_items ADD COLUMN number_of_seasons INTEGER' },
            { name: 'number_of_episodes', sql: 'ALTER TABLE media_items ADD COLUMN number_of_episodes INTEGER' },
            { name: 'watchStatus', sql: 'ALTER TABLE media_items ADD COLUMN watchStatus TEXT' },
            { name: 'episodeGroupId', sql: 'ALTER TABLE media_items ADD COLUMN episodeGroupId TEXT' },
            { name: 'episodeGroupName', sql: 'ALTER TABLE media_items ADD COLUMN episodeGroupName TEXT' },
            { name: 'tmdbStatus', sql: 'ALTER TABLE media_items ADD COLUMN tmdbStatus TEXT' },
            { name: 'lastSyncedAt', sql: 'ALTER TABLE media_items ADD COLUMN lastSyncedAt TEXT' }
        ];

        for (const migration of migrations) {
            if (!existingNames.has(migration.name)) {
                this.db.exec(migration.sql);
            }
        }

        this.db.exec(`
            CREATE INDEX IF NOT EXISTS idx_watch_status ON media_items(watchStatus);

            CREATE TABLE IF NOT EXISTS tv_seasons (
                seasonEntryId TEXT PRIMARY KEY,
                parentEntryId TEXT NOT NULL,
                tmdbSeasonId INTEGER,
                season_number INTEGER NOT NULL,
                name TEXT NOT NULL,
                air_date TEXT,
                episode_count INTEGER DEFAULT 0,
                poster_path TEXT,
                customPoster TEXT,
                watchStatus TEXT NOT NULL DEFAULT 'not_watched',
                userRating REAL DEFAULT 0,
                startDate TEXT DEFAULT '',
                finishDate TEXT DEFAULT '',
                format TEXT DEFAULT '',
                isRewatch INTEGER DEFAULT 0,
                comment TEXT DEFAULT '',
                wasUpcoming INTEGER DEFAULT 0,
                createdAt TEXT DEFAULT (datetime('now')),
                updatedAt TEXT DEFAULT (datetime('now')),
                FOREIGN KEY (parentEntryId) REFERENCES media_items(entryId) ON DELETE CASCADE
            );

            CREATE UNIQUE INDEX IF NOT EXISTS idx_tv_seasons_parent_num ON tv_seasons(parentEntryId, season_number);
            CREATE INDEX IF NOT EXISTS idx_tv_seasons_parent ON tv_seasons(parentEntryId);

            CREATE TABLE IF NOT EXISTS tv_news (
                newsId TEXT PRIMARY KEY,
                parentEntryId TEXT NOT NULL,
                showTitle TEXT NOT NULL,
                seasonNumber INTEGER NOT NULL,
                seasonName TEXT NOT NULL,
                type TEXT NOT NULL,
                releaseDate TEXT DEFAULT '',
                createdAt TEXT DEFAULT (datetime('now')),
                FOREIGN KEY (parentEntryId) REFERENCES media_items(entryId) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_tv_news_created ON tv_news(createdAt DESC);
            CREATE INDEX IF NOT EXISTS idx_tv_news_parent ON tv_news(parentEntryId);

            CREATE TABLE IF NOT EXISTS tv_sync_meta (
                key TEXT PRIMARY KEY,
                value TEXT
            );
        `);

        const seasonCols = this.db.prepare('PRAGMA table_info(tv_seasons)').all();
        const existingSeasonColNames = new Set(seasonCols.map(c => c.name));
        if (!existingSeasonColNames.has('wasUpcoming')) {
            this.db.exec('ALTER TABLE tv_seasons ADD COLUMN wasUpcoming INTEGER DEFAULT 0');
        }

        const todayIso = new Date().toISOString().split('T')[0];

        // Backfill wasUpcoming=1 on currently upcoming untouched seasons so local release detection
        // triggers automatically when their premiere date arrives (e.g. Invincible S5, Silo S4).
        this.db.prepare(`
            UPDATE tv_seasons
            SET wasUpcoming = 1
            WHERE (wasUpcoming IS NULL OR wasUpcoming = 0)
              AND watchStatus = 'not_watched'
              AND (userRating IS NULL OR userRating = 0)
              AND (startDate IS NULL OR startDate = '')
              AND (finishDate IS NULL OR finishDate = '')
              AND (
                  episode_count <= 0
                  OR (air_date IS NOT NULL AND air_date != '' AND air_date > ?)
                  OR (tmdbSeasonId IS NOT NULL AND (air_date IS NULL OR air_date = ''))
              )
        `).run(todayIso);

        // Keep media_items season/episode counts aligned with released regular seasons
        // (upcoming/unreleased seasons stay stored in tv_seasons so they render with release dates)
        this.db.prepare(`
            UPDATE media_items
            SET number_of_seasons = (
                SELECT COUNT(*) FROM tv_seasons
                WHERE tv_seasons.parentEntryId = media_items.entryId
                  AND (
                      watchStatus != 'not_watched'
                      OR (userRating IS NOT NULL AND userRating > 0)
                      OR (startDate IS NOT NULL AND startDate != '')
                      OR (finishDate IS NOT NULL AND finishDate != '')
                      OR (
                          episode_count > 0
                          AND NOT (air_date IS NOT NULL AND air_date != '' AND air_date > ?)
                          AND NOT (tmdbSeasonId IS NOT NULL AND (air_date IS NULL OR air_date = ''))
                      )
                  )
            ),
            number_of_episodes = (
                SELECT COALESCE(SUM(episode_count), 0) FROM tv_seasons
                WHERE tv_seasons.parentEntryId = media_items.entryId
                  AND (
                      watchStatus != 'not_watched'
                      OR (userRating IS NOT NULL AND userRating > 0)
                      OR (startDate IS NOT NULL AND startDate != '')
                      OR (finishDate IS NOT NULL AND finishDate != '')
                      OR (
                          episode_count > 0
                          AND NOT (air_date IS NOT NULL AND air_date != '' AND air_date > ?)
                          AND NOT (tmdbSeasonId IS NOT NULL AND (air_date IS NULL OR air_date = ''))
                      )
                  )
            )
            WHERE media_type = 'tv'
              AND EXISTS (SELECT 1 FROM tv_seasons WHERE tv_seasons.parentEntryId = media_items.entryId);
        `).run(todayIso, todayIso);
    }

    /**
     * Migrates records from a legacy JSON file into SQLite if media_items is empty.
     * @param {string} [customLegacyPath]
     * @param {string} dataDir
     */
    _migrateLegacyJsonIfNeeded(customLegacyPath, dataDir) {
        const countRow = this.db.prepare('SELECT COUNT(*) AS count FROM media_items').get();
        if (countRow && countRow.count > 0) {
            // Already populated, no migration needed
            return;
        }

        // Determine candidate paths for legacy JSON
        const candidatePaths = [];
        if (customLegacyPath && fs.existsSync(customLegacyPath)) {
            candidatePaths.push(customLegacyPath);
        }

        if (this.isDev) {
            const devJson = path.join(dataDir, 'movie-data.dev.json');
            if (fs.existsSync(devJson)) candidatePaths.push(devJson);
        } else {
            const prodJson = path.join(dataDir, 'movie-data.json');
            if (fs.existsSync(prodJson)) candidatePaths.push(prodJson);
        }

        const sourceJsonPath = candidatePaths.find(p => fs.existsSync(p));
        if (!sourceJsonPath) {
            // Clean install: no legacy JSON exists, nothing to migrate
            return;
        }

        // If this JSON was already migrated in a previous run, do not re-migrate
        // (prevents re-seeding if the user deliberately emptied their library)
        const backupJsonPath = `${sourceJsonPath}.migrated.bak`;
        if (fs.existsSync(backupJsonPath)) {
            return;
        }

        try {
            const rawContent = fs.readFileSync(sourceJsonPath, 'utf8');
            const items = JSON.parse(rawContent);

            if (Array.isArray(items) && items.length > 0) {
                console.log(`Migrating ${items.length} items from ${sourceJsonPath} into SQLite...`);
                this.bulkInsertMedia(items, false); // Don't trigger backup during initial migration

                // Non-destructive archival
                const backupJsonPath = `${sourceJsonPath}.migrated.bak`;
                if (!fs.existsSync(backupJsonPath)) {
                    fs.copyFileSync(sourceJsonPath, backupJsonPath);
                }

                if (!this.isDev) {
                    // In production, safely rename after successful migration
                    try {
                        fs.unlinkSync(sourceJsonPath);
                    } catch (_) { }
                }
                console.log('Migration to SQLite completed successfully.');
            }
        } catch (err) {
            console.error('Failed to migrate legacy JSON data to SQLite:', err);
        }
    }

    /**
     * Sanitizes and transforms raw JS item to SQLite row params.
     */
    _sanitizeItem(item) {
        const entryId = item.entryId || (Date.now().toString() + Math.random().toString(36).substring(2));
        const tmdbId = item.id !== undefined && item.id !== null ? Number(item.id) : null;
        const mediaType = item.media_type || 'movie';
        const title = item.title ? String(item.title) : 'Untitled';
        const posterPath = item.poster_path ? String(item.poster_path) : null;
        const customPoster = item.customPoster ? String(item.customPoster) : null;
        const releaseDate = item.release_date ? String(item.release_date) : null;
        const firstAirDate = item.first_air_date ? String(item.first_air_date) : null;
        const runtime = item.runtime !== undefined && item.runtime !== null ? parseInt(item.runtime, 10) : null;
        const numberOfSeasons = item.number_of_seasons !== undefined && item.number_of_seasons !== null && item.number_of_seasons !== ''
            ? parseInt(item.number_of_seasons, 10)
            : null;
        const numberOfEpisodes = item.number_of_episodes !== undefined && item.number_of_episodes !== null && item.number_of_episodes !== ''
            ? parseInt(item.number_of_episodes, 10)
            : null;
        const genres = JSON.stringify(Array.isArray(item.genres) ? item.genres : []);
        const imdbId = item.imdb_id ? String(item.imdb_id) : null;
        const director = item.director ? String(item.director) : null;
        const score = item.score !== undefined && item.score !== null ? parseFloat(item.score) : null;
        const userRating = item.userRating !== undefined && item.userRating !== null ? parseFloat(item.userRating) : 0;
        const watchDate = item.watchDate ? String(item.watchDate) : '';
        const watchStatus = item.watchStatus ? String(item.watchStatus) : null;
        const episodeGroupId = item.episodeGroupId ? String(item.episodeGroupId) : null;
        const episodeGroupName = item.episodeGroupName ? String(item.episodeGroupName) : null;
        const tmdbStatus = item.tmdbStatus ? String(item.tmdbStatus) : null;
        const lastSyncedAt = item.lastSyncedAt ? String(item.lastSyncedAt) : null;
        const format = item.format ? String(item.format) : '';
        const comment = item.comment ? String(item.comment) : '';
        const isRewatch = item.isRewatch ? 1 : 0;
        const letterboxdSyncId = item.letterboxdSyncId ? String(item.letterboxdSyncId) : null;
        const letterboxdUrl = item.letterboxdUrl ? String(item.letterboxdUrl) : null;
        const createdAt = item.createdAt ? String(item.createdAt) : new Date().toISOString();

        return {
            entryId,
            id: tmdbId,
            media_type: mediaType,
            title,
            poster_path: posterPath,
            customPoster,
            release_date: releaseDate,
            first_air_date: firstAirDate,
            runtime,
            number_of_seasons: Number.isNaN(numberOfSeasons) ? null : numberOfSeasons,
            number_of_episodes: Number.isNaN(numberOfEpisodes) ? null : numberOfEpisodes,
            genres,
            imdb_id: imdbId,
            director,
            score,
            userRating,
            watchDate,
            watchStatus,
            episodeGroupId,
            episodeGroupName,
            tmdbStatus,
            lastSyncedAt,
            format,
            comment,
            isRewatch,
            letterboxdSyncId,
            letterboxdUrl,
            createdAt
        };
    }

    /**
     * Maps a SQLite row back to the application object format expected by the frontend.
     */
    _mapRowToItem(row) {
        if (!row) return null;
        let parsedGenres = [];
        try {
            parsedGenres = JSON.parse(row.genres || '[]');
        } catch (_) {
            parsedGenres = [];
        }

        return {
            entryId: row.entryId,
            id: row.id,
            media_type: row.media_type,
            title: row.title,
            poster_path: row.poster_path,
            customPoster: row.customPoster || '',
            release_date: row.release_date || '',
            first_air_date: row.first_air_date || '',
            runtime: row.runtime || 0,
            number_of_seasons: row.number_of_seasons !== null && row.number_of_seasons !== undefined ? row.number_of_seasons : null,
            number_of_episodes: row.number_of_episodes !== null && row.number_of_episodes !== undefined ? row.number_of_episodes : null,
            genres: parsedGenres,
            imdb_id: row.imdb_id || '',
            director: row.director || '',
            score: row.score || 0,
            userRating: row.userRating !== null && row.userRating !== undefined ? row.userRating : 0,
            watchDate: row.watchDate || '',
            watchStatus: row.watchStatus || null,
            episodeGroupId: row.episodeGroupId || null,
            episodeGroupName: row.episodeGroupName || null,
            tmdbStatus: row.tmdbStatus || '',
            lastSyncedAt: row.lastSyncedAt || null,
            format: row.format || '',
            comment: row.comment || '',
            isRewatch: Boolean(row.isRewatch),
            letterboxdSyncId: row.letterboxdSyncId || null,
            letterboxdUrl: row.letterboxdUrl || null,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt
        };
    }

    // --- CRUD Operations ---

    /**
     * Gets all media items, optionally filtered by media_type.
     * @param {string} [mediaType] - 'movie', 'tv', or null for all
     * @returns {Array} List of media items
     */
    getAllMedia(mediaType = null) {
        let rows = [];
        if (mediaType) {
            const stmt = this.db.prepare('SELECT * FROM media_items WHERE media_type = ? ORDER BY watchDate DESC, createdAt DESC');
            rows = stmt.all(mediaType);
        } else {
            const stmt = this.db.prepare('SELECT * FROM media_items ORDER BY watchDate DESC, createdAt DESC');
            rows = stmt.all();
        }
        return rows.map(r => this._mapRowToItem(r));
    }

    /**
     * Gets a single media item by entryId.
     * @param {string} entryId
     * @returns {Object|null}
     */
    getMediaById(entryId) {
        const stmt = this.db.prepare('SELECT * FROM media_items WHERE entryId = ?');
        const row = stmt.get(entryId);
        return this._mapRowToItem(row);
    }

    /**
     * Inserts or replaces a media item.
     * @param {Object} item
     */
    insertMedia(item) {
        const sanitized = this._sanitizeItem(item);
        const stmt = this.db.prepare(`
            INSERT OR REPLACE INTO media_items (
                entryId, id, media_type, title, poster_path, customPoster,
                release_date, first_air_date, runtime, number_of_seasons, number_of_episodes,
                genres, imdb_id, director, score, userRating, watchDate, watchStatus, episodeGroupId, episodeGroupName, tmdbStatus, lastSyncedAt, format, comment,
                isRewatch, letterboxdSyncId, letterboxdUrl, createdAt, updatedAt
            ) VALUES (
                @entryId, @id, @media_type, @title, @poster_path, @customPoster,
                @release_date, @first_air_date, @runtime, @number_of_seasons, @number_of_episodes,
                @genres, @imdb_id, @director, @score, @userRating, @watchDate, @watchStatus, @episodeGroupId, @episodeGroupName, @tmdbStatus, @lastSyncedAt, @format, @comment,
                @isRewatch, @letterboxdSyncId, @letterboxdUrl, @createdAt, datetime('now')
            )
        `);
        stmt.run(sanitized);
        this.scheduleDebouncedBackup();
        return this.getMediaById(sanitized.entryId);
    }

    /**
     * Updates an existing media item.
     * @param {string} entryId
     * @param {Object} item
     */
    updateMedia(entryId, item) {
        const sanitized = this._sanitizeItem({ ...item, entryId });
        const stmt = this.db.prepare(`
            UPDATE media_items SET
                id = @id,
                media_type = @media_type,
                title = @title,
                poster_path = @poster_path,
                customPoster = @customPoster,
                release_date = @release_date,
                first_air_date = @first_air_date,
                runtime = @runtime,
                number_of_seasons = @number_of_seasons,
                number_of_episodes = @number_of_episodes,
                genres = @genres,
                imdb_id = @imdb_id,
                director = @director,
                score = @score,
                userRating = @userRating,
                watchDate = @watchDate,
                watchStatus = @watchStatus,
                episodeGroupId = @episodeGroupId,
                episodeGroupName = @episodeGroupName,
                tmdbStatus = @tmdbStatus,
                lastSyncedAt = @lastSyncedAt,
                format = @format,
                comment = @comment,
                isRewatch = @isRewatch,
                letterboxdSyncId = @letterboxdSyncId,
                letterboxdUrl = @letterboxdUrl,
                updatedAt = datetime('now')
            WHERE entryId = @entryId
        `);
        stmt.run(sanitized);
        this.scheduleDebouncedBackup();
        return this.getMediaById(entryId);
    }

    /**
     * Deletes a media item by entryId.
     * @param {string} entryId
     */
    deleteMedia(entryId) {
        const stmt = this.db.prepare('DELETE FROM media_items WHERE entryId = ?');
        const info = stmt.run(entryId);
        this.scheduleDebouncedBackup();
        return info.changes > 0;
    }

    /**
     * Bulk inserts multiple media items within a single transaction.
     * @param {Array} items
     * @param {boolean} [triggerBackup=true]
     */
    bulkInsertMedia(items, triggerBackup = true) {
        if (!Array.isArray(items) || items.length === 0) return 0;

        const stmt = this.db.prepare(`
            INSERT OR REPLACE INTO media_items (
                entryId, id, media_type, title, poster_path, customPoster,
                release_date, first_air_date, runtime, number_of_seasons, number_of_episodes,
                genres, imdb_id, director, score, userRating, watchDate, watchStatus, episodeGroupId, episodeGroupName, tmdbStatus, lastSyncedAt, format, comment,
                isRewatch, letterboxdSyncId, letterboxdUrl, createdAt, updatedAt
            ) VALUES (
                @entryId, @id, @media_type, @title, @poster_path, @customPoster,
                @release_date, @first_air_date, @runtime, @number_of_seasons, @number_of_episodes,
                @genres, @imdb_id, @director, @score, @userRating, @watchDate, @watchStatus, @episodeGroupId, @episodeGroupName, @tmdbStatus, @lastSyncedAt, @format, @comment,
                @isRewatch, @letterboxdSyncId, @letterboxdUrl, @createdAt, datetime('now')
            )
        `);

        const insertTransaction = this.db.transaction((mediaList) => {
            let count = 0;
            for (const raw of mediaList) {
                const sanitized = this._sanitizeItem(raw);
                stmt.run(sanitized);
                count++;
            }
            return count;
        });

        const insertedCount = insertTransaction(items);
        if (triggerBackup) {
            this.scheduleDebouncedBackup();
        }
        return insertedCount;
    }

    /**
     * Synchronizes the SQLite database with the full list of media items.
     * Inserts/updates items present in the list, and deletes items no longer present.
     * Runs within an atomic SQLite transaction.
     * @param {Array} items
     * @param {boolean} [triggerBackup=true]
     * @returns {{ insertedOrUpdated: number, deleted: number }}
     */
    syncMediaList(items, triggerBackup = true) {
        if (!Array.isArray(items)) return { insertedOrUpdated: 0, deleted: 0 };

        const syncTransaction = this.db.transaction((mediaList) => {
            if (mediaList.length === 0) {
                const info = this.db.prepare('DELETE FROM media_items').run();
                return { insertedOrUpdated: 0, deleted: info.changes };
            }

            // Ensure all incoming items have an entryId before building the ID set
            for (const item of mediaList) {
                if (!item.entryId) {
                    item.entryId = Date.now().toString() + Math.random().toString(36).substring(2);
                }
            }

            const incomingIds = new Set(mediaList.map(item => item.entryId));
            const existingRows = this.db.prepare('SELECT entryId FROM media_items').all();
            const deleteStmt = this.db.prepare('DELETE FROM media_items WHERE entryId = ?');
            let deletedCount = 0;

            for (const row of existingRows) {
                if (!incomingIds.has(row.entryId)) {
                    const info = deleteStmt.run(row.entryId);
                    deletedCount += info.changes;
                }
            }

            const insertStmt = this.db.prepare(`
                INSERT OR REPLACE INTO media_items (
                    entryId, id, media_type, title, poster_path, customPoster,
                    release_date, first_air_date, runtime, number_of_seasons, number_of_episodes,
                    genres, imdb_id, director, score, userRating, watchDate, watchStatus, episodeGroupId, episodeGroupName, tmdbStatus, lastSyncedAt, format, comment,
                    isRewatch, letterboxdSyncId, letterboxdUrl, createdAt, updatedAt
                ) VALUES (
                    @entryId, @id, @media_type, @title, @poster_path, @customPoster,
                    @release_date, @first_air_date, @runtime, @number_of_seasons, @number_of_episodes,
                    @genres, @imdb_id, @director, @score, @userRating, @watchDate, @watchStatus, @episodeGroupId, @episodeGroupName, @tmdbStatus, @lastSyncedAt, @format, @comment,
                    @isRewatch, @letterboxdSyncId, @letterboxdUrl, @createdAt, datetime('now')
                )
            `);

            let upsertedCount = 0;
            for (const raw of mediaList) {
                const sanitized = this._sanitizeItem(raw);
                insertStmt.run(sanitized);
                upsertedCount++;
            }

            return { insertedOrUpdated: upsertedCount, deleted: deletedCount };
        });

        const result = syncTransaction(items);
        if (triggerBackup) {
            this.scheduleDebouncedBackup();
        }
        return result;
    }

    // --- TV Seasons CRUD & Safe TMDB Merge ---

    /**
     * Maps a tv_seasons SQLite row into the frontend season object format.
     */
    _mapSeasonRow(row) {
        if (!row) return null;
        return {
            seasonEntryId: row.seasonEntryId,
            parentEntryId: row.parentEntryId,
            tmdbSeasonId: row.tmdbSeasonId !== null && row.tmdbSeasonId !== undefined ? row.tmdbSeasonId : null,
            season_number: row.season_number,
            name: row.name,
            air_date: row.air_date || '',
            episode_count: row.episode_count || 0,
            poster_path: row.poster_path || null,
            customPoster: row.customPoster || '',
            watchStatus: row.watchStatus || 'not_watched',
            userRating: row.userRating !== null && row.userRating !== undefined ? row.userRating : 0,
            startDate: row.startDate || '',
            finishDate: row.finishDate || '',
            format: row.format || '',
            isRewatch: Boolean(row.isRewatch),
            comment: row.comment || '',
            wasUpcoming: Boolean(row.wasUpcoming),
            createdAt: row.createdAt,
            updatedAt: row.updatedAt
        };
    }

    /**
     * Helper to determine whether an incoming or stored season row is currently unreleased/upcoming.
     */
    _isSeasonUpcoming(season, todayIso = new Date().toISOString().split('T')[0]) {
        if (!season) return false;
        const isTracked = (season.watchStatus && season.watchStatus !== 'not_watched') ||
            Number(season.userRating) > 0 ||
            Boolean(season.startDate) ||
            Boolean(season.finishDate);
        if (isTracked) return false;

        if (season.episode_count !== undefined && season.episode_count !== null && Number(season.episode_count) <= 0) {
            return true;
        }
        const airDate = season.air_date;
        if (airDate === undefined) return false;
        if (airDate === null) return true;
        const trimmed = String(airDate).trim();
        if (!trimmed) {
            return Boolean(season.tmdbSeasonId || season.id);
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
            return trimmed > todayIso;
        }
        if (/^\d{4}$/.test(trimmed)) {
            return trimmed > todayIso.substring(0, 4);
        }
        return false;
    }

    /**
     * Gets all tracked regular seasons for a specific TV show, ordered by season_number.
     * @param {string} parentEntryId
     * @returns {Array}
     */
    getSeasonsByShow(parentEntryId) {
        if (!parentEntryId) return [];
        const rows = this.db
            .prepare('SELECT * FROM tv_seasons WHERE parentEntryId = ? ORDER BY season_number ASC')
            .all(parentEntryId);
        return rows.map(r => this._mapSeasonRow(r));
    }

    /**
     * Gets all TV seasons grouped by parentEntryId in a single query (for instant startup rendering).
     * @returns {Object.<string, Array>}
     */
    getAllSeasonsGrouped() {
        const rows = this.db
            .prepare('SELECT * FROM tv_seasons ORDER BY parentEntryId ASC, season_number ASC')
            .all();
        const grouped = {};
        for (const row of rows) {
            const mapped = this._mapSeasonRow(row);
            if (!grouped[mapped.parentEntryId]) {
                grouped[mapped.parentEntryId] = [];
            }
            grouped[mapped.parentEntryId].push(mapped);
        }
        return grouped;
    }

    /**
     * Safely merges TMDB season metadata into tv_seasons for a show without overwriting
     * any user-owned tracking fields (watchStatus, userRating, startDate, finishDate, customPoster, format, isRewatch, comment).
     * Excludes Season 0 (Specials) by default.
     * When `options.pruneRemoved` is true (e.g. when switching TMDB Episode Groupings),
     * stale season_numbers no longer in `tmdbSeasons` are removed while preserving overlapping tracked seasons.
     * @param {string} parentEntryId
     * @param {Array} tmdbSeasons
     * @param {boolean} [triggerBackup=true]
     * @param {{ pruneRemoved?: boolean }} [options={}]
     * @returns {Array} Updated ordered list of seasons for this show
     */
    syncShowSeasons(parentEntryId, tmdbSeasons, triggerBackup = true, options = {}) {
        const pruneRemoved = Boolean(options && options.pruneRemoved);
        if (!parentEntryId || !Array.isArray(tmdbSeasons)) {
            return this.getSeasonsByShow(parentEntryId);
        }

        const parentExists = this.db
            .prepare('SELECT entryId FROM media_items WHERE entryId = ?')
            .get(parentEntryId);
        if (!parentExists) {
            return [];
        }

        const regularSeasons = tmdbSeasons
            .filter(s => s && Number.isInteger(Number(s.season_number)) && Number(s.season_number) > 0)
            .sort((a, b) => Number(a.season_number) - Number(b.season_number));

        const syncTx = this.db.transaction((seasonsList) => {
            const existingRows = this.db
                .prepare('SELECT seasonEntryId, season_number FROM tv_seasons WHERE parentEntryId = ?')
                .all(parentEntryId);
            const existingByNum = new Map(existingRows.map(r => [Number(r.season_number), r.seasonEntryId]));
            const incomingNums = new Set(seasonsList.map(s => Number(s.season_number)));

            if (pruneRemoved && seasonsList.length > 0) {
                const deleteStmt = this.db.prepare('DELETE FROM tv_seasons WHERE seasonEntryId = ?');
                for (const row of existingRows) {
                    if (!incomingNums.has(Number(row.season_number))) {
                        deleteStmt.run(row.seasonEntryId);
                    }
                }
            }

            const insertStmt = this.db.prepare(`
                INSERT INTO tv_seasons (
                    seasonEntryId, parentEntryId, tmdbSeasonId, season_number, name,
                    air_date, episode_count, poster_path, customPoster,
                    watchStatus, userRating, startDate, finishDate,
                    format, isRewatch, comment, wasUpcoming, createdAt, updatedAt
                ) VALUES (
                    @seasonEntryId, @parentEntryId, @tmdbSeasonId, @season_number, @name,
                    @air_date, @episode_count, @poster_path, @customPoster,
                    @watchStatus, @userRating, @startDate, @finishDate,
                    @format, @isRewatch, @comment, @wasUpcoming, datetime('now'), datetime('now')
                )
            `);

            const updateMetaStmt = this.db.prepare(`
                UPDATE tv_seasons SET
                    tmdbSeasonId = @tmdbSeasonId,
                    name = @name,
                    air_date = @air_date,
                    episode_count = @episode_count,
                    poster_path = @poster_path,
                    updatedAt = datetime('now')
                WHERE seasonEntryId = @seasonEntryId
            `);

            const todayIso = new Date().toISOString().split('T')[0];

            for (const raw of seasonsList) {
                const seasonNum = Number(raw.season_number);
                const tmdbSeasonId = raw.tmdbSeasonId !== undefined && raw.tmdbSeasonId !== null
                    ? Number(raw.tmdbSeasonId)
                    : (raw.id !== undefined && raw.id !== null ? Number(raw.id) : null);
                const name = raw.name ? String(raw.name) : `Season ${seasonNum}`;
                const airDate = raw.air_date ? String(raw.air_date) : null;
                const episodeCount = raw.episode_count !== undefined && raw.episode_count !== null
                    ? parseInt(raw.episode_count, 10) || 0
                    : 0;
                const posterPath = raw.poster_path ? String(raw.poster_path) : null;

                const existingId = existingByNum.get(seasonNum);
                if (existingId) {
                    updateMetaStmt.run({
                        seasonEntryId: existingId,
                        tmdbSeasonId,
                        name,
                        air_date: airDate,
                        episode_count: episodeCount,
                        poster_path: posterPath
                    });
                } else {
                    const seasonEntryId = raw.seasonEntryId || `${parentEntryId}:s${seasonNum}`;
                    const wasUpcoming = raw.wasUpcoming !== undefined
                        ? (raw.wasUpcoming ? 1 : 0)
                        : (this._isSeasonUpcoming({ ...raw, tmdbSeasonId, air_date: airDate, episode_count: episodeCount }, todayIso) ? 1 : 0);
                    insertStmt.run({
                        seasonEntryId,
                        parentEntryId,
                        tmdbSeasonId,
                        season_number: seasonNum,
                        name,
                        air_date: airDate,
                        episode_count: episodeCount,
                        poster_path: posterPath,
                        customPoster: raw.customPoster ? String(raw.customPoster) : null,
                        watchStatus: raw.watchStatus ? String(raw.watchStatus) : 'not_watched',
                        userRating: raw.userRating !== undefined && raw.userRating !== null ? parseFloat(raw.userRating) || 0 : 0,
                        startDate: raw.startDate ? String(raw.startDate) : '',
                        finishDate: raw.finishDate ? String(raw.finishDate) : '',
                        format: raw.format ? String(raw.format) : '',
                        isRewatch: raw.isRewatch ? 1 : 0,
                        comment: raw.comment ? String(raw.comment) : '',
                        wasUpcoming
                    });
                }
            }

            // Keep parent show's cached regular season & episode totals aligned with released seasons
            const currentRows = this.db
                .prepare('SELECT * FROM tv_seasons WHERE parentEntryId = ?')
                .all(parentEntryId)
                .map(r => this._mapSeasonRow(r));
            const releasedRows = currentRows.filter(s => !this._isSeasonUpcoming(s, todayIso));
            if (releasedRows.length > 0) {
                const totalEpisodes = releasedRows.reduce((sum, s) => sum + (parseInt(s.episode_count, 10) || 0), 0);
                this.db.prepare(`
                    UPDATE media_items SET
                        number_of_seasons = ?,
                        number_of_episodes = ?,
                        updatedAt = datetime('now')
                    WHERE entryId = ?
                `).run(releasedRows.length, totalEpisodes, parentEntryId);
            }
        });

        syncTx(regularSeasons);
        if (triggerBackup) {
            this.scheduleDebouncedBackup();
        }
        return this.getSeasonsByShow(parentEntryId);
    }

    /**
     * Updates user tracking fields on a single TV season row.
     * @param {string} seasonEntryId
     * @param {Object} updates
     * @returns {Object|null}
     */
    updateSeason(seasonEntryId, updates = {}) {
        const existing = this.db
            .prepare('SELECT * FROM tv_seasons WHERE seasonEntryId = ?')
            .get(seasonEntryId);
        if (!existing) return null;

        const watchStatus = updates.watchStatus !== undefined ? String(updates.watchStatus) : existing.watchStatus;
        const userRating = updates.userRating !== undefined && updates.userRating !== null
            ? parseFloat(updates.userRating) || 0
            : existing.userRating;
        const startDate = updates.startDate !== undefined ? String(updates.startDate || '') : (existing.startDate || '');
        const finishDate = updates.finishDate !== undefined ? String(updates.finishDate || '') : (existing.finishDate || '');
        const customPoster = updates.customPoster !== undefined
            ? (updates.customPoster ? String(updates.customPoster) : null)
            : existing.customPoster;
        const format = updates.format !== undefined ? String(updates.format || '') : (existing.format || '');
        const isRewatch = updates.isRewatch !== undefined ? (updates.isRewatch ? 1 : 0) : existing.isRewatch;
        const comment = updates.comment !== undefined ? String(updates.comment || '') : (existing.comment || '');

        this.db.prepare(`
            UPDATE tv_seasons SET
                watchStatus = @watchStatus,
                userRating = @userRating,
                startDate = @startDate,
                finishDate = @finishDate,
                customPoster = @customPoster,
                format = @format,
                isRewatch = @isRewatch,
                comment = @comment,
                updatedAt = datetime('now')
            WHERE seasonEntryId = @seasonEntryId
        `).run({
            seasonEntryId,
            watchStatus,
            userRating,
            startDate,
            finishDate,
            customPoster,
            format,
            isRewatch,
            comment
        });

        this.scheduleDebouncedBackup();
        const updated = this.db
            .prepare('SELECT * FROM tv_seasons WHERE seasonEntryId = ?')
            .get(seasonEntryId);
        return this._mapSeasonRow(updated);
    }

    /**
     * Marks previously upcoming seasons as released (wasUpcoming = 0) so release news fires once.
     * @param {Array<string>} seasonEntryIds
     * @param {boolean} [triggerBackup=true]
     * @returns {number} Number of updated rows
     */
    markSeasonsReleased(seasonEntryIds, triggerBackup = true) {
        if (!Array.isArray(seasonEntryIds) || seasonEntryIds.length === 0) return 0;
        const stmt = this.db.prepare(`
            UPDATE tv_seasons
            SET wasUpcoming = 0, updatedAt = datetime('now')
            WHERE seasonEntryId = ?
        `);
        const tx = this.db.transaction((ids) => {
            let changed = 0;
            for (const id of ids) {
                if (id) changed += stmt.run(String(id)).changes;
            }
            return changed;
        });
        const changed = tx(seasonEntryIds);
        if (changed > 0 && triggerBackup) {
            this.scheduleDebouncedBackup();
        }
        return changed;
    }

    // --- TV News & Startup Sync Metadata ---

    /**
     * Returns all unread TV news notifications ordered newest first.
     * @returns {Array}
     */
    getTvNews() {
        const rows = this.db
            .prepare('SELECT * FROM tv_news ORDER BY createdAt DESC, newsId ASC')
            .all();
        return rows.map(r => ({
            newsId: r.newsId,
            parentEntryId: r.parentEntryId,
            showTitle: r.showTitle,
            seasonNumber: Number(r.seasonNumber),
            seasonName: r.seasonName,
            type: r.type,
            releaseDate: r.releaseDate || '',
            createdAt: r.createdAt
        }));
    }

    /**
     * Persists one or more TV news items atomically with deterministic deduplication.
     * When a 'season_released' item is added, any older unread announcement items for the
     * same (parentEntryId, seasonNumber) are superseded automatically.
     * @param {Array<Object>} items
     * @param {boolean} [triggerBackup=true]
     * @returns {Array} Updated unread tv_news list
     */
    addTvNews(items, triggerBackup = true) {
        if (!Array.isArray(items) || items.length === 0) {
            return this.getTvNews();
        }

        const deleteSupersededStmt = this.db.prepare(`
            DELETE FROM tv_news
            WHERE parentEntryId = ? AND seasonNumber = ? AND type IN ('season_announced', 'season_date_announced')
        `);
        const upsertStmt = this.db.prepare(`
            INSERT OR REPLACE INTO tv_news (
                newsId, parentEntryId, showTitle, seasonNumber, seasonName, type, releaseDate, createdAt
            ) VALUES (
                @newsId, @parentEntryId, @showTitle, @seasonNumber, @seasonName, @type, @releaseDate, @createdAt
            )
        `);
        const parentCheckStmt = this.db.prepare('SELECT entryId FROM media_items WHERE entryId = ?');

        const tx = this.db.transaction((list) => {
            let written = 0;
            for (const raw of list) {
                if (!raw || !raw.parentEntryId || !raw.type || !Number.isInteger(Number(raw.seasonNumber))) continue;
                if (!parentCheckStmt.get(raw.parentEntryId)) continue;

                const seasonNumber = Number(raw.seasonNumber);
                const type = String(raw.type);
                const newsId = raw.newsId || `${raw.parentEntryId}:s${seasonNumber}:${type}`;

                if (type === 'season_released') {
                    deleteSupersededStmt.run(raw.parentEntryId, seasonNumber);
                }

                upsertStmt.run({
                    newsId,
                    parentEntryId: String(raw.parentEntryId),
                    showTitle: raw.showTitle ? String(raw.showTitle) : 'TV Show',
                    seasonNumber,
                    seasonName: raw.seasonName ? String(raw.seasonName) : `Season ${seasonNumber}`,
                    type,
                    releaseDate: raw.releaseDate ? String(raw.releaseDate) : '',
                    createdAt: raw.createdAt ? String(raw.createdAt) : new Date().toISOString()
                });
                written++;
            }
            return written;
        });

        const written = tx(items);
        if (written > 0 && triggerBackup) {
            this.scheduleDebouncedBackup();
        }
        return this.getTvNews();
    }

    /**
     * Dismisses a single unread TV news notification by newsId.
     * @param {string} newsId
     * @param {boolean} [triggerBackup=true]
     * @returns {boolean}
     */
    dismissTvNews(newsId, triggerBackup = true) {
        if (!newsId) return false;
        const info = this.db.prepare('DELETE FROM tv_news WHERE newsId = ?').run(String(newsId));
        if (info.changes > 0 && triggerBackup) {
            this.scheduleDebouncedBackup();
        }
        return info.changes > 0;
    }

    /**
     * Dismisses all unread TV news notifications.
     * @param {boolean} [triggerBackup=true]
     * @returns {number}
     */
    dismissAllTvNews(triggerBackup = true) {
        const info = this.db.prepare('DELETE FROM tv_news').run();
        if (info.changes > 0 && triggerBackup) {
            this.scheduleDebouncedBackup();
        }
        return info.changes;
    }

    /**
     * Reads TV background update sync metadata (e.g. lastTvUpdateCheckAt cooldown timestamp).
     * @returns {{ lastTvUpdateCheckAt: string|null }}
     */
    getTvSyncMeta() {
        const row = this.db.prepare('SELECT value FROM tv_sync_meta WHERE key = ?').get('lastTvUpdateCheckAt');
        return {
            lastTvUpdateCheckAt: row && row.value ? String(row.value) : null
        };
    }

    /**
     * Saves TV background update sync metadata in SQLite.
     * @param {{ lastTvUpdateCheckAt?: string|null }} meta
     * @returns {{ lastTvUpdateCheckAt: string|null }}
     */
    setTvSyncMeta(meta = {}) {
        if (meta && Object.prototype.hasOwnProperty.call(meta, 'lastTvUpdateCheckAt')) {
            if (meta.lastTvUpdateCheckAt) {
                this.db.prepare('INSERT OR REPLACE INTO tv_sync_meta (key, value) VALUES (?, ?)')
                    .run('lastTvUpdateCheckAt', String(meta.lastTvUpdateCheckAt));
            } else {
                this.db.prepare('DELETE FROM tv_sync_meta WHERE key = ?').run('lastTvUpdateCheckAt');
            }
        }
        return this.getTvSyncMeta();
    }

    // --- Backup & Recovery Engine ---

    _getBackupSettingsFilePath() {
        if (!this.userDataPath) return null;
        return path.join(this.userDataPath, 'backupSettings.json');
    }

    getBackupSettings() {
        const filePath = this._getBackupSettingsFilePath();
        if (filePath && fs.existsSync(filePath)) {
            try {
                const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
                return {
                    backupFolder: parsed.backupFolder || null,
                    autoBackupEnabled: parsed.autoBackupEnabled !== false,
                    lastBackupTime: parsed.lastBackupTime || null
                };
            } catch (_) { }
        }
        return {
            backupFolder: null,
            autoBackupEnabled: true,
            lastBackupTime: null
        };
    }

    saveBackupSettings(settings) {
        const filePath = this._getBackupSettingsFilePath();
        if (filePath) {
            try {
                const dir = path.dirname(filePath);
                if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
                fs.writeFileSync(filePath, JSON.stringify(settings, null, 2), 'utf8');
            } catch (err) {
                console.error('Failed to save backup settings:', err);
            }
        }
    }

    getBackupFolder() {
        return this.getBackupSettings().backupFolder;
    }

    isAutoBackupEnabled() {
        const settings = this.getBackupSettings();
        return Boolean(settings.backupFolder && settings.autoBackupEnabled);
    }

    /**
     * Sets the backup folder and triggers an immediate initial backup.
     * @param {string} folderPath
     */
    async setBackupFolder(folderPath) {
        const settings = this.getBackupSettings();
        settings.backupFolder = folderPath;
        settings.autoBackupEnabled = true;
        this.saveBackupSettings(settings);

        // Immediate initial backup
        if (folderPath && fs.existsSync(folderPath)) {
            return await this.performBackup();
        }
        return { success: true };
    }

    /**
     * Toggles automatic backup on or off.
     * If disabling, optionally deletes the existing backup file from the backup folder.
     * @param {boolean} enabled
     * @param {boolean} [deleteExistingFile=false]
     */
    setAutoBackupEnabled(enabled, deleteExistingFile = false) {
        const settings = this.getBackupSettings();
        const wasEnabled = settings.autoBackupEnabled;
        settings.autoBackupEnabled = Boolean(enabled);

        if (!settings.autoBackupEnabled) {
            if (this.debounceTimer) {
                clearTimeout(this.debounceTimer);
                this.debounceTimer = null;
            }
            this.hasPendingBackup = false;

            if (deleteExistingFile && settings.backupFolder) {
                const backupFile = path.join(settings.backupFolder, 'movies-backup.db');
                if (fs.existsSync(backupFile)) {
                    try {
                        fs.unlinkSync(backupFile);
                    } catch (err) {
                        console.error('Failed to delete existing backup file:', err);
                    }
                }
            }
        }

        this.saveBackupSettings(settings);
        return { success: true, settings };
    }

    /**
     * Disconnects / removes the configured backup folder.
     * Optionally removes the existing movies-backup.db file from that folder.
     * @param {boolean} [deleteExistingFile=false]
     */
    removeBackupFolder(deleteExistingFile = false) {
        const settings = this.getBackupSettings();
        const currentFolder = settings.backupFolder;

        if (this.debounceTimer) {
            clearTimeout(this.debounceTimer);
            this.debounceTimer = null;
        }
        this.hasPendingBackup = false;

        if (deleteExistingFile && currentFolder) {
            const backupFile = path.join(currentFolder, 'movies-backup.db');
            if (fs.existsSync(backupFile)) {
                try {
                    fs.unlinkSync(backupFile);
                } catch (err) {
                    console.error('Failed to delete existing backup file:', err);
                }
            }
        }

        settings.backupFolder = null;
        settings.autoBackupEnabled = false;
        this.saveBackupSettings(settings);

        if (this.statusCallback) {
            this.statusCallback({ status: 'removed', message: 'Backup folder disconnected.' });
        }

        return { success: true, settings };
    }

    /**
     * Exports a one-time isolated database snapshot to any chosen file destination.
     * Does NOT alter the backupFolder setting or register ongoing timers.
     * @param {string} destinationFilePath
     */
    async exportDatabase(destinationFilePath) {
        if (!destinationFilePath) {
            return { error: 'No destination file path provided.' };
        }
        if (!this.db) {
            return { error: 'Database is not initialized.' };
        }

        try {
            const destDir = path.dirname(destinationFilePath);
            if (!fs.existsSync(destDir)) {
                fs.mkdirSync(destDir, { recursive: true });
            }

            await this.db.backup(destinationFilePath);
            return {
                success: true,
                destinationFile: destinationFilePath,
                exportedAt: new Date().toISOString()
            };
        } catch (err) {
            console.error('Export database failed:', err);
            return { error: err.message };
        }
    }

    /**
     * Auto-disables backup and notifies listeners when the configured folder is missing or deleted.
     */
    _handleMissingBackupFolder() {
        if (this.debounceTimer) {
            clearTimeout(this.debounceTimer);
            this.debounceTimer = null;
        }
        this.hasPendingBackup = false;

        const settings = this.getBackupSettings();
        settings.backupFolder = null;
        settings.autoBackupEnabled = false;
        this.saveBackupSettings(settings);

        if (this.statusCallback) {
            this.statusCallback({
                status: 'disabled',
                message: 'Backup folder was deleted or missing. Automatic backup has been turned off.'
            });
        }
    }

    /**
     * Schedules a debounced backup with a 30-second cooldown timer.
     */
    scheduleDebouncedBackup() {
        const settings = this.getBackupSettings();
        if (!settings.autoBackupEnabled || !settings.backupFolder) {
            return;
        }

        if (!fs.existsSync(settings.backupFolder)) {
            // Folder was deleted or unmounted - auto-disable immediately so we don't keep polling
            this._handleMissingBackupFolder();
            return;
        }

        this.hasPendingBackup = true;

        if (this.debounceTimer) {
            clearTimeout(this.debounceTimer);
            this.debounceTimer = null;
        }

        if (this.statusCallback) {
            this.statusCallback({ status: 'pending', message: 'Backup scheduled in 30 seconds...' });
        }

        this.debounceTimer = setTimeout(async () => {
            this.debounceTimer = null;
            await this.performBackup();
        }, 30000); // 30 seconds cooldown
    }

    /**
     * Performs a consistent SQLite backup to the configured backup folder.
     */
    async performBackup() {
        const settings = this.getBackupSettings();
        if (!settings.backupFolder) {
            return { error: 'Backup folder is not configured.' };
        }

        if (!fs.existsSync(settings.backupFolder)) {
            this._handleMissingBackupFolder();
            return { error: 'Backup folder was deleted or missing. Automatic backup has been turned off.' };
        }

        if (!this.db) {
            return { error: 'Database is not initialized.' };
        }

        const destinationFile = path.join(settings.backupFolder, 'movies-backup.db');

        try {
            if (this.statusCallback) {
                this.statusCallback({ status: 'in-progress', message: 'Writing backup to target folder...' });
            }

            // SQLite native online backup: consistent, non-corrupted, non-blocking
            await this.db.backup(destinationFile);

            this.hasPendingBackup = false;
            const nowIso = new Date().toISOString();
            settings.lastBackupTime = nowIso;
            this.saveBackupSettings(settings);

            if (this.statusCallback) {
                this.statusCallback({
                    status: 'success',
                    message: 'Backup completed successfully!',
                    lastBackupTime: nowIso,
                    destinationFile
                });
            }

            return {
                success: true,
                destinationFile,
                lastBackupTime: nowIso
            };
        } catch (err) {
            console.error('SQLite backup failed:', err);
            if (this.statusCallback) {
                this.statusCallback({
                    status: 'error',
                    message: `Backup failed: ${err.message}`
                });
            }
            return { error: err.message };
        }
    }

    /**
     * Synchronously/blocking flush of any pending backup on application quit.
     * Checkpoints the WAL into the main DB file before copying atomically so
     * recent edits are never missing from `movies-backup.db`.
     */
    flushPendingBackup() {
        if (!this.hasPendingBackup) return;

        const settings = this.getBackupSettings();
        if (!settings.autoBackupEnabled || !settings.backupFolder || !fs.existsSync(settings.backupFolder)) {
            return;
        }

        if (this.debounceTimer) {
            clearTimeout(this.debounceTimer);
            this.debounceTimer = null;
        }

        const destinationFile = path.join(settings.backupFolder, 'movies-backup.db');
        const tempDestinationFile = `${destinationFile}.tmp`;
        try {
            console.log('App quitting: Flushing pending backup to destination...');

            // Merge all pending WAL frames into the main DB file before copying
            if (this.db) {
                this.db.pragma('wal_checkpoint(TRUNCATE)');
            }

            // Copy to a temporary file first, then atomically replace movies-backup.db
            fs.copyFileSync(this.dbPath, tempDestinationFile);
            fs.renameSync(tempDestinationFile, destinationFile);
            this.hasPendingBackup = false;

            settings.lastBackupTime = new Date().toISOString();
            this.saveBackupSettings(settings);
            console.log('App quit backup flush completed successfully.');
        } catch (err) {
            if (fs.existsSync(tempDestinationFile)) {
                try { fs.unlinkSync(tempDestinationFile); } catch (_) { }
            }
            console.error('Failed to flush backup on app quit:', err);
        }
    }

    /**
     * Validates that a candidate SQLite file is readable, passes integrity check,
     * and contains the expected `media_items` table.
     * @param {string} filePath
     * @returns {{ valid: boolean, error?: string }}
     */
    validateBackupFile(filePath) {
        if (!filePath || !fs.existsSync(filePath)) {
            return { valid: false, error: 'Source backup file does not exist.' };
        }

        let testDb = null;
        try {
            testDb = new Database(filePath, { readonly: true, fileMustExist: true });

            const integrity = testDb.pragma('quick_check', { simple: true });
            if (integrity !== 'ok') {
                return { valid: false, error: 'Selected backup file failed SQLite integrity check.' };
            }

            const tableRow = testDb
                .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'media_items'")
                .get();
            if (!tableRow) {
                return { valid: false, error: 'Selected file is not a valid Movie Tracker database (missing media_items table).' };
            }

            return { valid: true };
        } catch (err) {
            return { valid: false, error: `Selected file is not a valid SQLite database: ${err.message}` };
        } finally {
            if (testDb) {
                try { testDb.close(); } catch (_) { }
            }
        }
    }

    /**
     * Restores the database from a given SQLite backup file.
     * Validates the candidate file before touching the active database and
     * saves a `.pre-restore.bak` copy of the current database.
     * @param {string} sourceBackupFile
     */
    restoreDatabase(sourceBackupFile) {
        const validation = this.validateBackupFile(sourceBackupFile);
        if (!validation.valid) {
            return { error: validation.error };
        }

        try {
            // Checkpoint and create a safety copy of the current database before replacing
            if (this.db) {
                try {
                    this.db.pragma('wal_checkpoint(TRUNCATE)');
                } catch (_) { }
                this.db.close();
                this.db = null;
            }

            if (fs.existsSync(this.dbPath)) {
                try {
                    fs.copyFileSync(this.dbPath, `${this.dbPath}.pre-restore.bak`);
                } catch (bakErr) {
                    console.warn('Could not create pre-restore backup copy:', bakErr.message);
                }
            }

            // Remove any dangling -wal or -shm files
            const walPath = `${this.dbPath}-wal`;
            const shmPath = `${this.dbPath}-shm`;
            if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
            if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);

            // Copy validated backup file over active DB
            fs.copyFileSync(sourceBackupFile, this.dbPath);

            // Re-open DB and ensure additive schema migrations apply to older backups
            this.db = new Database(this.dbPath);
            this.db.pragma('journal_mode = WAL');
            this.db.pragma('foreign_keys = ON');
            this._migrateSchema();

            return { success: true };
        } catch (err) {
            console.error('Failed to restore database from backup:', err);
            // Re-open if possible
            try {
                if (!this.db && fs.existsSync(this.dbPath)) {
                    this.db = new Database(this.dbPath);
                }
            } catch (_) { }
            return { error: err.message };
        }
    }

    /**
     * Closes the database connection cleanly.
     */
    close() {
        if (this.debounceTimer) {
            clearTimeout(this.debounceTimer);
            this.debounceTimer = null;
        }
        if (this.db) {
            this.db.close();
            this.db = null;
        }
    }
}

module.exports = new DatabaseService();
