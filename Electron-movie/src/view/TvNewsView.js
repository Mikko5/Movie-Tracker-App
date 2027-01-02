/**
 * TvNewsView - Renders the TV Shows tab unread count badge, the header Updates
 * button (visible only on the TV tab when unreadCount > 0), and the grouped
 * TV Updates modal with mini show posters (Design 1).
 */

import { SEARCH_IMAGE_BASE_URL, PLACEHOLDER_BASE_URL } from '../model/MediaModel.js';
import { createPosterImage, formatDateDMY } from './UIHelpers.js';

let tvNewsTabBadge = null;
let tvNewsBtn = null;
let tvNewsBtnCount = null;
let tvNewsModal = null;
let tvNewsModalCount = null;
let tvNewsDismissAllBtn = null;
let tvNewsModalBody = null;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_ONLY_RE = /^\d{4}$/;

/**
 * Initialize TvNewsView with DOM references.
 * @param {Object} elements
 */
export const initTvNewsView = (elements = {}) => {
    tvNewsTabBadge = elements.tvNewsTabBadge || null;
    tvNewsBtn = elements.tvNewsBtn || null;
    tvNewsBtnCount = elements.tvNewsBtnCount || null;
    tvNewsModal = elements.tvNewsModal || null;
    tvNewsModalCount = elements.tvNewsModalCount || null;
    tvNewsDismissAllBtn = elements.tvNewsDismissAllBtn || null;
    tvNewsModalBody = elements.tvNewsModalBody || null;
};

/**
 * Formats a concise full message string for a single TV news notification.
 * @param {Object} item
 * @returns {string}
 */
export const formatNewsMessage = (item) => {
    if (!item) return '';
    const title = item.showTitle || 'TV Show';
    const seasonLabel = item.seasonName || `Season ${item.seasonNumber}`;
    const rawDate = typeof item.releaseDate === 'string' ? item.releaseDate.trim() : '';

    if (item.type === 'season_released') {
        return `${title} — ${seasonLabel} is out now!`;
    }

    if (item.type === 'season_date_announced') {
        if (ISO_DATE_RE.test(rawDate)) {
            return `${title} — ${seasonLabel} releases on ${formatDateDMY(rawDate)}`;
        }
        if (YEAR_ONLY_RE.test(rawDate)) {
            return `${title} — ${seasonLabel} releases in ${rawDate}`;
        }
        return `${title} — ${seasonLabel} release date updated`;
    }

    // Default: 'season_announced'
    if (ISO_DATE_RE.test(rawDate)) {
        return `${title} — ${seasonLabel} announced (releases ${formatDateDMY(rawDate)})`;
    }
    if (YEAR_ONLY_RE.test(rawDate)) {
        return `${title} — ${seasonLabel} announced (releases in ${rawDate})`;
    }
    return `${title} — ${seasonLabel} announced (release date TBA)`;
};

/**
 * Returns structured subtitle segments for a modal row.
 * @param {Object} item
 * @returns {{ primary: string, dateText: string, isUpcoming: boolean }}
 */
export const formatNewsSubtitle = (item) => {
    if (!item) return { primary: '', dateText: '', isUpcoming: false };
    const seasonLabel = item.seasonName || `Season ${item.seasonNumber}`;
    const rawDate = typeof item.releaseDate === 'string' ? item.releaseDate.trim() : '';

    if (item.type === 'season_released') {
        let dateText = '';
        if (ISO_DATE_RE.test(rawDate)) {
            dateText = `Released ${formatDateDMY(rawDate)}`;
        } else if (YEAR_ONLY_RE.test(rawDate)) {
            dateText = `Released ${rawDate}`;
        }
        return {
            primary: dateText ? `${seasonLabel} is out now` : `${seasonLabel} is out now!`,
            dateText,
            isUpcoming: false
        };
    }

    let dateText = 'Release date TBA';
    if (ISO_DATE_RE.test(rawDate)) {
        dateText = `Releases ${formatDateDMY(rawDate)}`;
    } else if (YEAR_ONLY_RE.test(rawDate)) {
        dateText = `Releases in ${rawDate}`;
    } else if (item.type === 'season_date_announced') {
        dateText = 'Release date updated';
    }

    return {
        primary: seasonLabel,
        dateText,
        isUpcoming: true
    };
};

const getTagMeta = (type) => {
    if (type === 'season_released') {
        return { label: 'Out Now', className: 'tv-news-tag tv-news-tag--released' };
    }
    if (type === 'season_date_announced') {
        return { label: 'Release Date', className: 'tv-news-tag tv-news-tag--date' };
    }
    return { label: 'Announced', className: 'tv-news-tag tv-news-tag--announced' };
};

const getShowInitials = (title) => {
    const words = String(title || 'TV').trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return 'TV';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
};

const resolveMiniPosterUrl = (poster) => {
    if (typeof poster !== 'string') return null;
    const trimmed = poster.trim();
    if (!trimmed) return null;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `${SEARCH_IMAGE_BASE_URL}${trimmed}`;
};

const buildShowPosterUrls = (show, fallbackTitle) => {
    const initials = getShowInitials((show && show.title) || fallbackTitle);
    const placeholderUrl = `${PLACEHOLDER_BASE_URL}/64x96/1A1E26/8B94A6?text=${encodeURIComponent(initials)}`;
    return [
        resolveMiniPosterUrl(show && show.customPoster),
        resolveMiniPosterUrl(show && show.poster_path),
        placeholderUrl
    ].filter(Boolean);
};

const formatCountBadge = (count) => {
    const safeCount = Number(count) || 0;
    return safeCount > 99 ? '99+' : String(safeCount);
};

/**
 * Updates the subtle unread badge on the top-bar "TV Shows" tab button.
 * Visible even when the user is on the Movies tab.
 * @param {number} count
 */
export const renderTvTabBadge = (count = 0) => {
    if (!tvNewsTabBadge) return;
    const safeCount = Number(count) || 0;
    if (safeCount > 0) {
        tvNewsTabBadge.textContent = formatCountBadge(safeCount);
        tvNewsTabBadge.style.display = 'inline-flex';
        tvNewsTabBadge.title = `${safeCount} TV show ${safeCount === 1 ? 'update' : 'updates'}`;
    } else {
        tvNewsTabBadge.textContent = '';
        tvNewsTabBadge.style.display = 'none';
        tvNewsTabBadge.title = '';
    }
};

/**
 * Updates both the TV tab unread badge and the top-header Updates button.
 * The header Updates button is ONLY visible on the TV Shows tab when unreadCount > 0.
 * @param {number} unreadCount
 * @param {boolean} [isTvTabActive=false]
 */
export const renderIndicators = (unreadCount = 0, isTvTabActive = false) => {
    const safeCount = Number(unreadCount) || 0;
    renderTvTabBadge(safeCount);

    if (!tvNewsBtn) return;

    if (isTvTabActive && safeCount > 0) {
        if (tvNewsBtnCount) {
            tvNewsBtnCount.textContent = formatCountBadge(safeCount);
        }
        tvNewsBtn.style.display = 'inline-flex';
        tvNewsBtn.title = `${safeCount} TV show ${safeCount === 1 ? 'update' : 'updates'}`;
    } else {
        tvNewsBtn.style.display = 'none';
        if (tvNewsBtnCount) {
            tvNewsBtnCount.textContent = '';
        }
        tvNewsBtn.title = '';
    }
};

const createNewsRow = (item, getShowById) => {
    const li = document.createElement('li');
    li.className = 'tv-news-item tv-news-row';
    li.dataset.newsId = item.newsId;

    const show = typeof getShowById === 'function' ? getShowById(item.parentEntryId) : null;
    const showTitle = item.showTitle || (show && show.title) || 'TV Show';

    // Mini 32x48 show poster button (clicking also opens the show)
    const posterBtn = document.createElement('button');
    posterBtn.type = 'button';
    posterBtn.className = 'tv-news-poster-trigger';
    posterBtn.dataset.entryId = item.parentEntryId;
    posterBtn.setAttribute('aria-label', `Open ${showTitle}`);
    const posterUrls = buildShowPosterUrls(show, showTitle);
    const posterImg = createPosterImage(posterUrls, `Poster for ${showTitle}`);
    posterImg.className = 'tv-news-poster';
    posterImg.width = 32;
    posterImg.height = 48;
    posterBtn.appendChild(posterImg);

    // Center column: Show Title + crisp subtitle
    const mainCol = document.createElement('div');
    mainCol.className = 'tv-news-row-main';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'tv-news-open-btn';
    openBtn.dataset.entryId = item.parentEntryId;
    openBtn.textContent = showTitle;

    const subtitleEl = document.createElement('div');
    subtitleEl.className = 'tv-news-subtitle';
    const sub = formatNewsSubtitle(item);
    const primarySpan = document.createElement('span');
    primarySpan.textContent = sub.dateText ? `${sub.primary} · ` : sub.primary;
    subtitleEl.appendChild(primarySpan);

    if (sub.dateText) {
        const dateSpan = document.createElement('span');
        dateSpan.className = `tv-news-subtitle-date${sub.isUpcoming ? ' tv-news-subtitle-date--upcoming' : ''}`;
        dateSpan.textContent = sub.dateText;
        subtitleEl.appendChild(dateSpan);
    }

    mainCol.append(openBtn, subtitleEl);

    // Right actions
    const actions = document.createElement('div');
    actions.className = 'tv-news-item-actions';

    if (item.type === 'season_released') {
        if (show && show.watchStatus !== 'want_to_watch' && show.watchStatus !== 'watching') {
            const moveBtn = document.createElement('button');
            moveBtn.type = 'button';
            moveBtn.className = 'tv-news-action-btn';
            moveBtn.dataset.newsId = item.newsId;
            moveBtn.dataset.entryId = item.parentEntryId;
            moveBtn.textContent = '+ Want to Watch';
            actions.appendChild(moveBtn);
        }
    } else {
        const tagMeta = getTagMeta(item.type);
        const tag = document.createElement('span');
        tag.className = tagMeta.className;
        tag.textContent = tagMeta.label;
        actions.appendChild(tag);
    }

    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'tv-news-dismiss-btn';
    dismissBtn.dataset.newsId = item.newsId;
    dismissBtn.setAttribute('aria-label', 'Dismiss notification');
    dismissBtn.title = 'Dismiss';
    dismissBtn.textContent = '×';
    actions.appendChild(dismissBtn);

    li.append(posterBtn, mainCol, actions);
    return li;
};

const createNewsGroup = (title, items, modifierClass, getShowById) => {
    const group = document.createElement('div');
    group.className = `tv-news-group tv-news-group--${modifierClass}`;

    const heading = document.createElement('div');
    heading.className = `tv-news-group-heading tv-news-group-heading--${modifierClass}`;

    const labelSpan = document.createElement('span');
    labelSpan.textContent = title;

    const countSpan = document.createElement('span');
    countSpan.className = `tv-news-group-count tv-news-group-count--${modifierClass}`;
    countSpan.textContent = String(items.length);

    heading.append(labelSpan, countSpan);

    const ul = document.createElement('ul');
    ul.className = 'tv-news-list';

    const fragment = document.createDocumentFragment();
    for (const item of items) {
        fragment.appendChild(createNewsRow(item, getShowById));
    }
    ul.appendChild(fragment);

    group.append(heading, ul);
    return group;
};

/**
 * Renders the grouped TV Updates modal content (Design 1: Out Now + Upcoming & Announced).
 * @param {Array<Object>} newsItems
 * @param {{ getShowById?: Function }} [options={}]
 */
export const renderNewsModal = (newsItems = [], options = {}) => {
    const list = Array.isArray(newsItems) ? newsItems : [];
    const { getShowById = null } = options;

    if (tvNewsModalCount) {
        if (list.length > 0) {
            tvNewsModalCount.textContent = formatCountBadge(list.length);
            tvNewsModalCount.style.display = 'inline-flex';
        } else {
            tvNewsModalCount.textContent = '';
            tvNewsModalCount.style.display = 'none';
        }
    }

    if (tvNewsDismissAllBtn) {
        tvNewsDismissAllBtn.style.display = list.length > 0 ? 'inline-flex' : 'none';
    }

    if (!tvNewsModalBody) return;
    tvNewsModalBody.innerHTML = '';

    if (list.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'tv-news-empty';

        const emptyTitle = document.createElement('div');
        emptyTitle.className = 'tv-news-empty-title';
        emptyTitle.textContent = "You're all caught up";

        const emptyDesc = document.createElement('p');
        emptyDesc.className = 'tv-news-empty-desc';
        emptyDesc.textContent = 'New season releases and announcements will appear here automatically.';

        empty.append(emptyTitle, emptyDesc);
        tvNewsModalBody.appendChild(empty);
        return;
    }

    const released = list.filter(item => item.type === 'season_released');
    const upcoming = list.filter(item => item.type !== 'season_released');

    if (released.length > 0) {
        tvNewsModalBody.appendChild(createNewsGroup('Out Now', released, 'released', getShowById));
    }
    if (upcoming.length > 0) {
        tvNewsModalBody.appendChild(createNewsGroup('Upcoming & Announced', upcoming, 'upcoming', getShowById));
    }
};

/**
 * Opens the TV Updates modal and resets scroll positions to the top.
 */
export const openNewsModal = () => {
    if (!tvNewsModal) return;
    tvNewsModal.style.display = 'block';
    tvNewsModal.scrollTop = 0;
    if (tvNewsModalBody) {
        tvNewsModalBody.scrollTop = 0;
    }
};

/**
 * Closes the TV Updates modal.
 */
export const closeNewsModal = () => {
    if (!tvNewsModal) return;
    tvNewsModal.scrollTop = 0;
    if (tvNewsModalBody) {
        tvNewsModalBody.scrollTop = 0;
    }
    tvNewsModal.style.display = 'none';
};

/**
 * Checks if the TV Updates modal is currently visible.
 * @returns {boolean}
 */
export const isNewsModalVisible = () => {
    return Boolean(tvNewsModal && tvNewsModal.style.display === 'block');
};
