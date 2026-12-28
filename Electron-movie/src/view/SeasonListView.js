/**
 * SeasonListView - Renders Refined Design 1 inside the TV Show Info modal:
 *   - Show progress bar + X/Y Seasons Watched
 *   - Vertical Season Rows with larger 56x84px posters, 1-click 3-state status pills
 *     (Not Watched / Watching / Watched), and an inline auto-saving editor drawer
 *     (Rating, Start Date, Finish Date, Fetch Poster button + optional Reset Poster).
 */

import { MOVIE_LIST_IMAGE_BASE_URL, PLACEHOLDER_BASE_URL } from '../model/MovieModel.js';
import { SEASON_STATUS_OPTIONS } from '../model/TvShowModel.js';
import { isShowUnreleased, isSeasonUnreleased } from '../model/TmdbAdapter.js';
import { createPosterImage, renderStarsHtml, formatDateDMY } from './UIHelpers.js';

let tvSeasonsSection = null;
let tvSeasonsProgressText = null;
let tvSeasonsProgressFill = null;
let tvSeasonsList = null;
let tvEpisodeGroupSelect = null;

let expandedSeasonEntryId = null;

/**
 * Initialize SeasonListView with DOM elements.
 * @param {Object} elements
 */
export const initSeasonListView = (elements = {}) => {
    tvSeasonsSection = elements.tvSeasonsSection || null;
    tvSeasonsProgressText = elements.tvSeasonsProgressText || null;
    tvSeasonsProgressFill = elements.tvSeasonsProgressFill || null;
    tvSeasonsList = elements.tvSeasonsList || null;
    tvEpisodeGroupSelect = elements.tvEpisodeGroupSelect || null;
};

/**
 * Renders the opt-in TMDB Episode Group selector next to Refresh Seasons.
 * Hidden automatically when TMDB has no alternate episode groups for the show.
 * @param {Array} groups
 * @param {string|null} [activeGroupId=null]
 * @param {string|null} [activeGroupName=null]
 */
export const renderEpisodeGroupSelector = (groups = [], activeGroupId = null, activeGroupName = null) => {
    if (!tvEpisodeGroupSelect) return;

    const list = Array.isArray(groups) ? groups : [];
    if (list.length === 0 && !activeGroupId) {
        tvEpisodeGroupSelect.style.display = 'none';
        tvEpisodeGroupSelect.innerHTML = '';
        return;
    }

    tvEpisodeGroupSelect.innerHTML = '';

    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = 'Grouping: Default';
    tvEpisodeGroupSelect.appendChild(defaultOpt);

    let matchedActive = !activeGroupId;
    list.forEach((group) => {
        const opt = document.createElement('option');
        opt.value = group.id;
        const unit = group.group_count === 1 ? 'season' : 'seasons';
        const epPart = group.episode_count > 0 ? `, ${group.episode_count} eps` : '';
        opt.textContent = `${group.name} (${group.group_count} ${unit}${epPart})`;
        tvEpisodeGroupSelect.appendChild(opt);
        if (activeGroupId && group.id === activeGroupId) {
            matchedActive = true;
        }
    });

    if (activeGroupId && !matchedActive) {
        const fallbackOpt = document.createElement('option');
        fallbackOpt.value = activeGroupId;
        fallbackOpt.textContent = activeGroupName || 'Custom Grouping';
        tvEpisodeGroupSelect.appendChild(fallbackOpt);
    }

    tvEpisodeGroupSelect.value = activeGroupId || '';
    tvEpisodeGroupSelect.style.display = '';
};

/**
 * Enables or disables the episode group dropdown during network switching.
 * @param {boolean} disabled
 */
export const setEpisodeGroupSelectDisabled = (disabled) => {
    if (tvEpisodeGroupSelect) {
        tvEpisodeGroupSelect.disabled = Boolean(disabled);
    }
};

export const resetExpandedSeason = () => {
    expandedSeasonEntryId = null;
};

export const getExpandedSeason = () => expandedSeasonEntryId;

export const toggleExpandedSeason = (seasonEntryId) => {
    expandedSeasonEntryId = expandedSeasonEntryId === seasonEntryId ? null : seasonEntryId;
    return expandedSeasonEntryId;
};

const resolvePosterUrl = (poster) => {
    if (!poster) return null;
    if (/^https?:\/\//i.test(poster)) return poster;
    return `${MOVIE_LIST_IMAGE_BASE_URL}${poster}`;
};

/**
 * Builds the inline auto-saving editor drawer for an expanded season row.
 */
const buildSeasonEditorDrawer = (season) => {
    const drawer = document.createElement('div');
    drawer.className = 'season-editor-drawer';

    const grid = document.createElement('div');
    grid.className = 'season-editor-grid';

    // Rating selector (0 - 5 in 0.5 steps)
    const ratingGroup = document.createElement('div');
    ratingGroup.className = 'season-field-group';
    const ratingLabel = document.createElement('label');
    ratingLabel.textContent = 'Rating';
    const ratingSelect = document.createElement('select');
    ratingSelect.className = 'season-rating-select';
    ratingSelect.dataset.seasonEntryId = season.seasonEntryId;

    const noneOpt = document.createElement('option');
    noneOpt.value = '0';
    noneOpt.textContent = 'No rating';
    ratingSelect.appendChild(noneOpt);
    for (let r = 0.5; r <= 5; r += 0.5) {
        const opt = document.createElement('option');
        opt.value = String(r);
        opt.textContent = `${r.toFixed(1)} ★`;
        ratingSelect.appendChild(opt);
    }
    ratingSelect.value = String(Number(season.userRating) || 0);
    ratingGroup.append(ratingLabel, ratingSelect);

    // Start Date + Today button
    const startGroup = document.createElement('div');
    startGroup.className = 'season-field-group';
    const startLabel = document.createElement('label');
    startLabel.textContent = 'Start Date';
    const startRow = document.createElement('div');
    startRow.className = 'season-date-row';
    const startInput = document.createElement('input');
    startInput.type = 'date';
    startInput.className = 'season-start-date';
    startInput.dataset.seasonEntryId = season.seasonEntryId;
    startInput.value = season.startDate || '';
    const startTodayBtn = document.createElement('button');
    startTodayBtn.type = 'button';
    startTodayBtn.className = 'season-today-btn';
    startTodayBtn.dataset.seasonEntryId = season.seasonEntryId;
    startTodayBtn.dataset.field = 'startDate';
    startTodayBtn.textContent = 'Today';
    startRow.append(startInput, startTodayBtn);
    startGroup.append(startLabel, startRow);

    // Finish Date + Today button
    const finishGroup = document.createElement('div');
    finishGroup.className = 'season-field-group';
    const finishLabel = document.createElement('label');
    finishLabel.textContent = 'Finish Date';
    const finishRow = document.createElement('div');
    finishRow.className = 'season-date-row';
    const finishInput = document.createElement('input');
    finishInput.type = 'date';
    finishInput.className = 'season-finish-date';
    finishInput.dataset.seasonEntryId = season.seasonEntryId;
    finishInput.value = season.finishDate || '';
    const finishTodayBtn = document.createElement('button');
    finishTodayBtn.type = 'button';
    finishTodayBtn.className = 'season-today-btn';
    finishTodayBtn.dataset.seasonEntryId = season.seasonEntryId;
    finishTodayBtn.dataset.field = 'finishDate';
    finishTodayBtn.textContent = 'Today';
    finishRow.append(finishInput, finishTodayBtn);
    finishGroup.append(finishLabel, finishRow);

    grid.append(ratingGroup, startGroup, finishGroup);
    drawer.appendChild(grid);

    // Poster customization row (Fetch Poster button ONLY — no raw URL text input)
    const actionsRow = document.createElement('div');
    actionsRow.className = 'season-editor-actions';

    const posterActions = document.createElement('div');
    posterActions.className = 'season-poster-actions';

    const fetchPosterBtn = document.createElement('button');
    fetchPosterBtn.type = 'button';
    fetchPosterBtn.className = 'season-fetch-poster-btn';
    fetchPosterBtn.dataset.seasonEntryId = season.seasonEntryId;
    fetchPosterBtn.textContent = 'Fetch Poster';
    posterActions.appendChild(fetchPosterBtn);

    if (season.customPoster) {
        const resetPosterBtn = document.createElement('button');
        resetPosterBtn.type = 'button';
        resetPosterBtn.className = 'season-reset-poster-btn';
        resetPosterBtn.dataset.seasonEntryId = season.seasonEntryId;
        resetPosterBtn.textContent = 'Reset Poster';
        posterActions.appendChild(resetPosterBtn);
    }

    const autoSaveHint = document.createElement('span');
    autoSaveHint.className = 'season-autosave-hint';
    autoSaveHint.textContent = 'Changes save automatically';

    actionsRow.append(posterActions, autoSaveHint);
    drawer.appendChild(actionsRow);

    return drawer;
};

/**
 * Formats the release message for an upcoming/unreleased season row:
 * - Full date (YYYY-MM-DD) -> "This season will release on DD-MM-YYYY"
 * - Year only (YYYY)       -> "This season will release in YYYY"
 * - TBA / missing date     -> "Release date not announced yet"
 * @param {Object} season
 * @returns {string}
 */
export const formatUpcomingSeasonReleaseText = (season) => {
    const raw = season && typeof season.air_date === 'string' ? season.air_date.trim() : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        return `This season will release on ${formatDateDMY(raw)}`;
    }
    if (/^\d{4}$/.test(raw)) {
        return `This season will release in ${raw}`;
    }
    return 'Release date not announced yet';
};

/**
 * Renders the TV show's seasons list and progress bar inside the Info modal.
 * @param {Object} show
 * @param {Array} seasons
 * @param {import('../model/MediaComposite.js').TvShowComposite} composite
 * @param {Object} [options={}]
 */
export const renderSeasons = (show, seasons = [], composite = null, options = {}) => {
    const { loading = false } = options;
    if (!tvSeasonsList) return;

    const seasonList = Array.isArray(seasons) ? seasons : [];
    const releasedCount = seasonList.filter(s => !isSeasonUnreleased(s)).length;
    const progress = composite ? composite.getProgress() : { completed: 0, total: releasedCount, percentage: 0 };
    const isWholeShowUnreleased = progress.total === 0 && isShowUnreleased(show);

    if (tvSeasonsProgressText) {
        if (progress.total > 0) {
            tvSeasonsProgressText.textContent = `${progress.completed}/${progress.total} Seasons Watched (${progress.percentage}%)`;
        } else if (loading) {
            tvSeasonsProgressText.textContent = 'Loading seasons...';
        } else if (isWholeShowUnreleased) {
            tvSeasonsProgressText.textContent = 'Not released yet';
        } else {
            tvSeasonsProgressText.textContent = 'No seasons loaded yet';
        }
    }

    if (tvSeasonsProgressFill) {
        tvSeasonsProgressFill.style.width = `${progress.percentage}%`;
    }

    tvSeasonsList.innerHTML = '';

    if (loading) {
        const loadingEl = document.createElement('p');
        loadingEl.className = 'seasons-empty-msg';
        loadingEl.textContent = 'Loading seasons from TMDB...';
        tvSeasonsList.appendChild(loadingEl);
        return;
    }

    if (seasonList.length === 0 || isWholeShowUnreleased) {
        const emptyEl = document.createElement('p');
        emptyEl.className = 'seasons-empty-msg';
        if (isWholeShowUnreleased) {
            const hasKnownDate = Boolean(show && typeof show.first_air_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(show.first_air_date.trim()));
            emptyEl.textContent = hasKnownDate
                ? `This show will be released on ${formatDateDMY(show.first_air_date)}. Seasons will appear here once it premieres.`
                : 'This show has not been released yet. Release date TBA.';
        } else {
            emptyEl.textContent = 'No seasons available yet. Click "Refresh Seasons" to fetch from TMDB.';
        }
        tvSeasonsList.appendChild(emptyEl);
        return;
    }

    const fragment = document.createDocumentFragment();

    seasonList.forEach((season) => {
        const isUpcoming = isSeasonUnreleased(season);
        const isExpanded = !isUpcoming && expandedSeasonEntryId === season.seasonEntryId;
        const row = document.createElement('li');
        row.className = `season-row${isUpcoming ? ' season-row--upcoming' : ''}${isExpanded ? ' expanded' : ''}`;
        row.dataset.seasonEntryId = season.seasonEntryId;

        const header = document.createElement('div');
        header.className = `season-row-header${isUpcoming ? ' season-row-header--upcoming' : ''}`;
        header.dataset.seasonEntryId = season.seasonEntryId;

        // Large 56x84 season poster with fallback chain
        const placeholderUrl = `${PLACEHOLDER_BASE_URL}/112x168/303030/dcdcdc?text=${encodeURIComponent(`S${season.season_number}`)}`;
        const posterUrls = [
            resolvePosterUrl(season.customPoster),
            resolvePosterUrl(season.poster_path),
            resolvePosterUrl(show.customPoster),
            resolvePosterUrl(show.poster_path),
            placeholderUrl
        ].filter(Boolean);

        const posterImg = createPosterImage(posterUrls, `Poster for ${season.name}`);
        posterImg.className = 'season-poster';

        const mainInfo = document.createElement('div');
        mainInfo.className = 'season-main-info';

        const titleRow = document.createElement('div');
        titleRow.className = 'season-title-row';

        const titleEl = document.createElement('h4');
        titleEl.className = 'season-name';
        titleEl.textContent = season.name || `Season ${season.season_number}`;

        if (isUpcoming) {
            titleRow.append(titleEl);
            mainInfo.appendChild(titleRow);

            const releaseEl = document.createElement('p');
            releaseEl.className = 'season-release-text';
            releaseEl.textContent = formatUpcomingSeasonReleaseText(season);
            mainInfo.appendChild(releaseEl);

            const upcomingBadge = document.createElement('span');
            upcomingBadge.className = 'season-upcoming-badge';
            upcomingBadge.textContent = 'Upcoming';

            header.append(posterImg, mainInfo, upcomingBadge);
            row.appendChild(header);
            fragment.appendChild(row);
            return;
        }

        const metaSpan = document.createElement('span');
        metaSpan.className = 'season-meta';
        const airYear = season.air_date ? season.air_date.substring(0, 4) : '';
        const epText = season.episode_count ? `${season.episode_count} eps` : '';
        metaSpan.textContent = [airYear, epText].filter(Boolean).join(' · ');

        titleRow.append(titleEl, metaSpan);
        mainInfo.appendChild(titleRow);

        const subRow = document.createElement('div');
        subRow.className = 'season-sub-info';

        if (season.userRating && season.userRating > 0) {
            const starsDiv = document.createElement('div');
            starsDiv.className = 'rating-stars-card season-stars';
            starsDiv.innerHTML = renderStarsHtml(season.userRating, true);
            const ratingNum = document.createElement('span');
            ratingNum.className = 'season-rating-num';
            ratingNum.textContent = `(${season.userRating})`;
            subRow.append(starsDiv, ratingNum);
        }

        if (season.startDate || season.finishDate) {
            const datesSpan = document.createElement('span');
            datesSpan.className = 'season-dates-summary';
            const startText = season.startDate ? formatDateDMY(season.startDate) : '?';
            const finishText = season.finishDate
                ? formatDateDMY(season.finishDate)
                : (season.watchStatus === 'watching' ? 'Ongoing' : '?');
            datesSpan.textContent = `${startText} → ${finishText}`;
            subRow.appendChild(datesSpan);
        }

        if (subRow.childNodes.length > 0) {
            mainInfo.appendChild(subRow);
        }

        // Compact 1-click 3-state status pill directly on the season row
        const statusGroup = document.createElement('div');
        statusGroup.className = 'season-status-group';
        statusGroup.setAttribute('role', 'group');
        statusGroup.setAttribute('aria-label', `${season.name} watch status`);

        const activeStatus = season.watchStatus || 'not_watched';
        SEASON_STATUS_OPTIONS.forEach((opt) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `season-status-btn season-status-btn--${opt.value}${activeStatus === opt.value ? ' active' : ''}`;
            btn.dataset.seasonEntryId = season.seasonEntryId;
            btn.dataset.status = opt.value;
            btn.setAttribute('aria-pressed', activeStatus === opt.value ? 'true' : 'false');
            btn.textContent = opt.label;
            statusGroup.appendChild(btn);
        });

        const chevron = document.createElement('span');
        chevron.className = 'season-chevron';
        chevron.setAttribute('aria-hidden', 'true');
        chevron.textContent = isExpanded ? '▲' : '▼';

        header.append(posterImg, mainInfo, statusGroup, chevron);
        row.appendChild(header);

        if (isExpanded) {
            row.appendChild(buildSeasonEditorDrawer(season));
        }

        fragment.appendChild(row);
    });

    tvSeasonsList.appendChild(fragment);
};
