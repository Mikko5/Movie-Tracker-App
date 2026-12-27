/**
 * Database Seeder Script
 * Resets the development SQLite database and legacy JSON snapshot
 * to a clean test baseline with 4 representative movies and 2 TV shows with seasons.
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
        userRating: 0, // Lets Composite average of rated seasons shine on card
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

const SEED_TV_SEASONS = [
    // Better Call Saul (S1-S5 watched, S6 watching)
    { parentEntryId: "seed-better-call-saul-2015", tmdbSeasonId: 60223, season_number: 1, name: "Season 1", air_date: "2015-02-08", episode_count: 10, poster_path: "/bAbZBZmz25Lqk8A8mwMWzAkvlAj.jpg", watchStatus: "watched", userRating: 4.0, startDate: "2026-08-11", finishDate: "2026-09-06" },
    { parentEntryId: "seed-better-call-saul-2015", tmdbSeasonId: 72040, season_number: 2, name: "Season 2", air_date: "2016-02-15", episode_count: 10, poster_path: "/4NDwAQjFD8bTOsMKxYdl8IK10R9.jpg", watchStatus: "watched", userRating: 4.0, startDate: "2026-09-13", finishDate: "2026-10-03" },
    { parentEntryId: "seed-better-call-saul-2015", tmdbSeasonId: 83956, season_number: 3, name: "Season 3", air_date: "2017-04-10", episode_count: 10, poster_path: "/dHIMW3CkL21jYWtsHiAdwkCjAej.jpg", watchStatus: "watched", userRating: 4.5, startDate: "2026-10-03", finishDate: "2026-10-20" },
    { parentEntryId: "seed-better-call-saul-2015", tmdbSeasonId: 104603, season_number: 4, name: "Season 4", air_date: "2018-08-06", episode_count: 10, poster_path: "/8zvIqLFOrBymKKI3L2W1AH8YZQI.jpg", watchStatus: "watched", userRating: 4.5, startDate: "2026-10-21", finishDate: "2026-11-07" },
    { parentEntryId: "seed-better-call-saul-2015", tmdbSeasonId: 136162, season_number: 5, name: "Season 5", air_date: "2020-02-23", episode_count: 10, poster_path: "/dZHa2vUtYNQ81KV38eHGjn0P4JE.jpg", watchStatus: "watched", userRating: 4.5, startDate: "2026-11-08", finishDate: "2026-11-18" },
    { parentEntryId: "seed-better-call-saul-2015", tmdbSeasonId: 243392, season_number: 6, name: "Season 6", air_date: "2022-04-18", episode_count: 13, poster_path: "/wKTzWgDaHxjdMhZ3zsVEF5eXVvX.jpg", watchStatus: "watching", userRating: 0, startDate: "2026-11-28", finishDate: "" },

    // Game of Thrones (S1-S8 watched)
    { parentEntryId: "seed-game-of-thrones-2011", tmdbSeasonId: 3624, season_number: 1, name: "Season 1", air_date: "2011-04-17", episode_count: 10, poster_path: "/wgfKiqzuMrFIkU1M68DDDY8kGC1.jpg", watchStatus: "watched", userRating: 4.5, startDate: "", finishDate: "" },
    { parentEntryId: "seed-game-of-thrones-2011", tmdbSeasonId: 3625, season_number: 2, name: "Season 2", air_date: "2012-04-01", episode_count: 10, poster_path: "/9xfNkPwDOqyeUvfNhs1XlWA0esP.jpg", watchStatus: "watched", userRating: 4.5, startDate: "", finishDate: "" },
    { parentEntryId: "seed-game-of-thrones-2011", tmdbSeasonId: 3626, season_number: 3, name: "Season 3", air_date: "2013-03-31", episode_count: 10, poster_path: "/5MkZjRnCKiIGn3bkXrXfndEzqOU.jpg", watchStatus: "watched", userRating: 5.0, startDate: "", finishDate: "" },
    { parentEntryId: "seed-game-of-thrones-2011", tmdbSeasonId: 3628, season_number: 4, name: "Season 4", air_date: "2014-04-06", episode_count: 10, poster_path: "/jXIMScXE4J4EVHUba1JgxZnWbo4.jpg", watchStatus: "watched", userRating: 5.0, startDate: "", finishDate: "" },
    { parentEntryId: "seed-game-of-thrones-2011", tmdbSeasonId: 62090, season_number: 5, name: "Season 5", air_date: "2015-04-12", episode_count: 10, poster_path: "/7Q1Hy1AHxAzA2lsmzEMBvuWTX0x.jpg", watchStatus: "watched", userRating: 4.5, startDate: "2023-01-13", finishDate: "2023-01-22" },
    { parentEntryId: "seed-game-of-thrones-2011", tmdbSeasonId: 71881, season_number: 6, name: "Season 6", air_date: "2016-04-24", episode_count: 10, poster_path: "/p1udLh0gfqyZFmXBGa393gk8go5.jpg", watchStatus: "watched", userRating: 4.5, startDate: "2023-01-23", finishDate: "2023-11-14" },
    { parentEntryId: "seed-game-of-thrones-2011", tmdbSeasonId: 81266, season_number: 7, name: "Season 7", air_date: "2017-07-16", episode_count: 7, poster_path: "/oX51n32QyHeFP5kErksemJsJljL.jpg", watchStatus: "watched", userRating: 3.5, startDate: "", finishDate: "" },
    { parentEntryId: "seed-game-of-thrones-2011", tmdbSeasonId: 107971, season_number: 8, name: "Season 8", air_date: "2019-04-14", episode_count: 6, poster_path: "/yToCshWmirenreC6mrHwFAScFNJ.jpg", watchStatus: "watched", userRating: 2.5, startDate: "", finishDate: "" }
];

const SEED_MEDIA = [...SEED_MOVIES, ...SEED_TV_SHOWS];

function ensureSchema(db) {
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

    db.exec(`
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
            createdAt TEXT DEFAULT (datetime('now')),
            updatedAt TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (parentEntryId) REFERENCES media_items(entryId) ON DELETE CASCADE
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_tv_seasons_parent_num ON tv_seasons(parentEntryId, season_number);
        CREATE INDEX IF NOT EXISTS idx_tv_seasons_parent ON tv_seasons(parentEntryId);
    `);
}

function seed() {
    console.log('🌱 Seeding development database...');

    if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
    }

    const db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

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

    ensureSchema(db);
    db.exec('DELETE FROM tv_seasons; DELETE FROM media_items;');

    const insertMediaStmt = db.prepare(`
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

    const insertSeasonStmt = db.prepare(`
        INSERT INTO tv_seasons (
            seasonEntryId, parentEntryId, tmdbSeasonId, season_number, name,
            air_date, episode_count, poster_path, customPoster,
            watchStatus, userRating, startDate, finishDate,
            format, isRewatch, comment, createdAt, updatedAt
        ) VALUES (
            @seasonEntryId, @parentEntryId, @tmdbSeasonId, @season_number, @name,
            @air_date, @episode_count, @poster_path, NULL,
            @watchStatus, @userRating, @startDate, @finishDate,
            '', 0, '', datetime('now'), datetime('now')
        )
    `);

    const seedTx = db.transaction(() => {
        for (const item of SEED_MEDIA) {
            insertMediaStmt.run({
                ...item,
                genres: JSON.stringify(item.genres)
            });
        }
        for (const season of SEED_TV_SEASONS) {
            insertSeasonStmt.run({
                ...season,
                seasonEntryId: `${season.parentEntryId}:s${season.season_number}`
            });
        }
    });

    seedTx();
    db.close();

    // Update dev JSON snapshot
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

    console.log(`\n✅ Database successfully seeded with ${SEED_MOVIES.length} movies, ${SEED_TV_SHOWS.length} TV shows, and ${SEED_TV_SEASONS.length} seasons:`);
    console.log('\n🎬 Movies:');
    SEED_MOVIES.forEach((m, idx) => {
        console.log(`   ${idx + 1}. ${m.title} (${m.release_date.slice(0, 4)}) - Rating: ${m.userRating}★ [${m.format || 'Unspecified'}]`);
    });
    console.log('\n📺 TV Shows:');
    SEED_TV_SHOWS.forEach((tv, idx) => {
        const seasonsForShow = SEED_TV_SEASONS.filter(s => s.parentEntryId === tv.entryId);
        const watchedCount = seasonsForShow.filter(s => s.watchStatus === 'watched').length;
        console.log(`   ${idx + 1}. ${tv.title} (${tv.first_air_date.slice(0, 4)}) - ${watchedCount}/${seasonsForShow.length} seasons watched [${tv.watchStatus}]`);
    });
    console.log(`\n📁 Seeded DB: ${dbPath}`);

    createSeedZip();
}

seed();
