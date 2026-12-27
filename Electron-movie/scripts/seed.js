/**
 * Database Seeder Script
 * Resets the development SQLite database and legacy JSON snapshot
 * to a clean test baseline with 4 representative movies and 2 TV shows.
 */

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const { createSeedZip } = require('./create-seed-zip');

const projectRoot = path.resolve(__dirname, '..');
const dataDir = path.join(projectRoot, 'data');
const dbPath = path.join(dataDir, 'movies.dev.db');
const jsonPath = path.join(dataDir, 'movie-data.dev.json');

const SEED_MOVIES = [
    {
        entryId: "seed-prestige-2006",
        id: 1124,
        media_type: "movie",
        title: "The Prestige",
        poster_path: "/Ag2B2KHKQPukjH7WutmgnnSNurZ.jpg",
        customPoster: null,
        release_date: "2006-10-19",
        first_air_date: null,
        runtime: 130,
        number_of_seasons: null,
        number_of_episodes: null,
        genres: ["Drama", "Mystery", "Sci-Fi"],
        imdb_id: "tt0482571",
        director: "Christopher Nolan",
        score: 82,
        userRating: 4.5,
        watchDate: "2024-01-01",
        watchStatus: null,
        format: "Cinema",
        comment: "Hans Klok is er niks bij",
        isRewatch: 0,
        letterboxdSyncId: "letterboxd-review-500716365",
        letterboxdUrl: "https://boxd.it/5sRy03"
    },
    {
        entryId: "seed-inception-2010",
        id: 27205,
        media_type: "movie",
        title: "Inception",
        poster_path: "/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg",
        customPoster: null,
        release_date: "2010-07-15",
        first_air_date: null,
        runtime: 148,
        number_of_seasons: null,
        number_of_episodes: null,
        genres: ["Action", "Science Fiction", "Adventure"],
        imdb_id: "tt1375666",
        director: "Christopher Nolan",
        score: 83,
        userRating: 4,
        watchDate: "2021-01-25",
        watchStatus: null,
        format: "Blu-ray",
        comment: "Your mind is the scene of the crime.",
        isRewatch: 0,
        letterboxdSyncId: "letterboxd-diary-1104148130",
        letterboxdUrl: "https://boxd.it/5c0sR1"
    },
    {
        entryId: "seed-the-guilty-2021",
        id: 567748,
        media_type: "movie",
        title: "The Guilty",
        poster_path: "/m8aR1k35oZMOzZ1kYWUyt401mwq.jpg",
        customPoster: null,
        release_date: "2021-09-24",
        first_air_date: null,
        runtime: 91,
        number_of_seasons: null,
        number_of_episodes: null,
        genres: ["Drama", "Thriller"],
        imdb_id: "tt9421570",
        director: "Antoine Fuqua",
        score: 64,
        userRating: 3.5,
        watchDate: "2023-01-01",
        watchStatus: null,
        format: "Netflix",
        comment: "Film speelt zich af in een kamer; spannend tot het einde",
        isRewatch: 0,
        letterboxdSyncId: null,
        letterboxdUrl: null
    },
    {
        entryId: "seed-godzilla-vs-kong-2021",
        id: 399566,
        media_type: "movie",
        title: "Godzilla vs. Kong",
        poster_path: "/pgqgaUx1cJb5oZQQ5v0tNARCeBp.jpg",
        customPoster: "/mO4OYC3SDN8rXzp0J3PyhaUz7tQ.jpg",
        release_date: "2021-03-24",
        first_air_date: null,
        runtime: 114,
        number_of_seasons: null,
        number_of_episodes: null,
        genres: ["Action", "Science Fiction", "Adventure"],
        imdb_id: "tt5034838",
        director: "Adam Wingard",
        score: 66,
        userRating: 3,
        watchDate: "2023-01-07",
        watchStatus: null,
        format: "HBO",
        comment: "Goede actie maar verhaal is minder",
        isRewatch: 0,
        letterboxdSyncId: null,
        letterboxdUrl: null
    }
];

const SEED_TV_SHOWS = [
    {
        entryId: "seed-better-call-saul-2015",
        id: 60059,
        media_type: "tv",
        title: "Better Call Saul",
        poster_path: "/fC2HDm5t0kHl7mTm7jxMR31b7by.jpg",
        customPoster: null,
        release_date: null,
        first_air_date: "2015-02-08",
        runtime: null,
        number_of_seasons: 6,
        number_of_episodes: 63,
        genres: ["Crime", "Drama"],
        imdb_id: "tt3032476",
        director: null,
        score: null,
        userRating: 4.5,
        watchDate: "",
        watchStatus: "watching",
        format: "",
        comment: "",
        isRewatch: 0,
        letterboxdSyncId: null,
        letterboxdUrl: null
    },
    {
        entryId: "seed-game-of-thrones-2011",
        id: 1399,
        media_type: "tv",
        title: "Game of Thrones",
        poster_path: "/1XS1oqL89opfnbLl8WnZY1O1uJx.jpg",
        customPoster: null,
        release_date: null,
        first_air_date: "2011-04-17",
        runtime: null,
        number_of_seasons: 8,
        number_of_episodes: 73,
        genres: ["Sci-Fi & Fantasy", "Drama", "Action & Adventure"],
        imdb_id: "tt0944947",
        director: null,
        score: null,
        userRating: 4,
        watchDate: "",
        watchStatus: "watched",
        format: "",
        comment: "",
        isRewatch: 0,
        letterboxdSyncId: null,
        letterboxdUrl: null
    }
];

const SEED_MEDIA = [...SEED_MOVIES, ...SEED_TV_SHOWS];

function ensureTvColumns(db) {
    const columns = db.prepare('PRAGMA table_info(media_items)').all();
    const existingNames = new Set(columns.map(col => col.name));
    const migrations = [
        { name: 'first_air_date', sql: 'ALTER TABLE media_items ADD COLUMN first_air_date TEXT' },
        { name: 'number_of_seasons', sql: 'ALTER TABLE media_items ADD COLUMN number_of_seasons INTEGER' },
        { name: 'number_of_episodes', sql: 'ALTER TABLE media_items ADD COLUMN number_of_episodes INTEGER' },
        { name: 'watchStatus', sql: 'ALTER TABLE media_items ADD COLUMN watchStatus TEXT' }
    ];
    for (const migration of migrations) {
        if (!existingNames.has(migration.name)) {
            db.exec(migration.sql);
        }
    }
    db.exec('CREATE INDEX IF NOT EXISTS idx_watch_status ON media_items(watchStatus);');
}

function seed() {
    console.log('🌱 Seeding development database...');

    if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
    }

    // Connect to SQLite database
    const db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

    // Ensure schema exists
    db.exec(`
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

    ensureTvColumns(db);
    db.exec('DELETE FROM media_items;');

    const insertStmt = db.prepare(`
        INSERT INTO media_items (
            entryId, id, media_type, title, poster_path, customPoster,
            release_date, first_air_date, runtime, number_of_seasons, number_of_episodes,
            genres, imdb_id, director, score, userRating, watchDate, watchStatus, format, comment,
            isRewatch, letterboxdSyncId, letterboxdUrl, createdAt, updatedAt
        ) VALUES (
            @entryId, @id, @media_type, @title, @poster_path, @customPoster,
            @release_date, @first_air_date, @runtime, @number_of_seasons, @number_of_episodes,
            @genres, @imdb_id, @director, @score, @userRating, @watchDate, @watchStatus, @format, @comment,
            @isRewatch, @letterboxdSyncId, @letterboxdUrl, datetime('now'), datetime('now')
        )
    `);

    const insertMany = db.transaction((items) => {
        for (const item of items) {
            insertStmt.run({
                ...item,
                genres: JSON.stringify(item.genres)
            });
        }
    });

    insertMany(SEED_MEDIA);
    db.close();

    // Also update dev JSON file snapshot
    fs.writeFileSync(jsonPath, JSON.stringify(SEED_MEDIA, null, 2), 'utf8');

    // Reset lastSyncId in letterboxdSettings.json if present
    const appData = process.env.APPDATA;
    if (appData) {
        const letterboxdSettingsPath = path.join(appData, 'electron-movie-json-demo-dev', 'letterboxdSettings.json');
        if (fs.existsSync(letterboxdSettingsPath)) {
            try {
                const settings = JSON.parse(fs.readFileSync(letterboxdSettingsPath, 'utf8'));
                settings.lastSyncId = '';
                fs.writeFileSync(letterboxdSettingsPath, JSON.stringify(settings, null, 2), 'utf8');
                console.log('🔄 Reset Letterboxd sync cursor (lastSyncId: "") in dev settings.');
            } catch (_) {}
        }
    }

    console.log(`\n✅ Database successfully seeded with ${SEED_MOVIES.length} movies and ${SEED_TV_SHOWS.length} TV shows:`);
    console.log('\n🎬 Movies:');
    SEED_MOVIES.forEach((m, idx) => {
        console.log(`   ${idx + 1}. ${m.title} (${m.release_date.slice(0, 4)}) - Rating: ${m.userRating}★ [${m.format || 'Unspecified'}]`);
    });
    console.log('\n📺 TV Shows:');
    SEED_TV_SHOWS.forEach((tv, idx) => {
        console.log(`   ${idx + 1}. ${tv.title} (${tv.first_air_date.slice(0, 4)}) - ${tv.number_of_seasons} seasons, ${tv.number_of_episodes} episodes - Rating: ${tv.userRating}★ [${tv.watchStatus}]`);
    });
    console.log(`\n📁 Seeded DB: ${dbPath}`);

    // Generate seed ZIP for testing Letterboxd bulk import
    createSeedZip();
}

seed();
