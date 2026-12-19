# Electron Movie Tracker

This Electron-based application helps you build and maintain a personal "watched movies" list.

## Overview & Purpose  
- High-performance SQLite database with WAL mode and automatic legacy JSON migration  
- Automatic background folder backup with missing-folder protection & manual snapshot exports (.db)  
- Zero-configuration TMDB movie search via private Cloudflare Worker proxy (no API key or `.env` needed)  
- Record details (rating, watch date, format, rewatch status, comments)  
- Filter & sort your collection by year, genre, director, format, rating, or date  
- View full details with external links to IMDb & Letterboxd  
- 1-way synchronization directly from your public Letterboxd diary  
- **Development & Production Modes** for safe isolated testing

## Documentation

The documentation has been split into several specific files for easier reading:

1. **[Architecture & Data Flow](../docs/ARCHITECTURE.md)**
   - MVC Structure
   - Module Responsibilities
   - Data Flow and IPC Interactions

2. **[Setup & Development](../docs/DEVELOPMENT.md)**
   - Installation Instructions
   - Running in Dev & Prod Modes
   - Building Windows Installers
   - Testing with Jest
   - Automated Updates (CI/CD)

3. **[Features & Usage](../docs/FEATURES.md)**
   - Usage Examples (Adding, Editing, Filtering)
   - Error Handling & Edge Cases
   - Future Improvements

4. **[Letterboxd Sync Integration](../docs/LETTERBOXD_SYNC.md)**
   - How the 1-way Letterboxd Sync works
   - Backend Architecture & RSS Parsing
   - Deduplication & RSS Feed Limits (currently last 10 movies via Letterboxd RSS; full history via Bulk ZIP Import)

Enjoy maintaining your personal movie library with this Electron tracker!
