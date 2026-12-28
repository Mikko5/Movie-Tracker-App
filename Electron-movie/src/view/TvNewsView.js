/**
 * TvNewsView - Renders the TV Shows tab unread count badge and the compact
 * dismissible "What's New" banner at the top of the TV Shows tab.
 */

import { formatDateDMY } from './UIHelpers.js';

let tvNewsBanner = null;
let tvNewsTabBadge = null;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_ONLY_RE = /^\d{4}$/;

/**
 * Initialize TvNewsView with DOM references.
 * @param {Object} elements
 */
export const initTvNewsView = (elements = {}) => {
    tvNewsBanner = elements.tvNewsBanner || null;
    tvNewsTabBadge = elements.tvNewsTabBadge || null;
};

/**
 * Formats the display text for a single TV news notification.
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

const getTagMeta = (type) => {
    if (type === 'season_released') {
        return { label: 'Out Now', className: 'tv-news-tag tv-news-tag--released' };
    }
    if (type === 'season_date_announced') {
        return { label: 'Release Date', className: 'tv-news-tag tv-news-tag--date' };
    }
    return { label: 'Announced', className: 'tv-news-tag tv-news-tag--announced' };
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
        tvNewsTabBadge.textContent = safeCount > 99 ? '99+' : String(safeCount);
        tvNewsTabBadge.style.display = 'inline-flex';
        tvNewsTabBadge.title = `${safeCount} TV show ${safeCount === 1 ? 'update' : 'updates'}`;
    } else {
        tvNewsTabBadge.textContent = '';
        tvNewsTabBadge.style.display = 'none';
        tvNewsTabBadge.title = '';
    }
};

/**
 * Renders (or hides) the compact "What's New" banner inside the TV Shows tab.
 * @param {Array<Object>} newsItems
 * @param {{ isTvTabActive?: boolean, getShowById?: Function }} [options={}]
 */
export const renderNewsBanner = (newsItems = [], options = {}) => {
    const list = Array.isArray(newsItems) ? newsItems : [];
    const { isTvTabActive = false, getShowById = null } = options;

    renderTvTabBadge(list.length);

    if (!tvNewsBanner) return;

    if (!isTvTabActive || list.length === 0) {
        tvNewsBanner.style.display = 'none';
        tvNewsBanner.innerHTML = '';
        return;
    }

    tvNewsBanner.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'tv-news-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'tv-news-title-wrap';

    const titleEl = document.createElement('strong');
    titleEl.className = 'tv-news-heading';
    titleEl.textContent = "What's New";

    const countBadge = document.createElement('span');
    countBadge.className = 'tv-news-count';
    countBadge.textContent = String(list.length);

    titleWrap.append(titleEl, countBadge);

    const dismissAllBtn = document.createElement('button');
    dismissAllBtn.type = 'button';
    dismissAllBtn.className = 'tv-news-dismiss-all-btn';
    dismissAllBtn.textContent = 'Dismiss all';

    header.append(titleWrap, dismissAllBtn);

    const ul = document.createElement('ul');
    ul.className = 'tv-news-list';

    for (const item of list) {
        const li = document.createElement('li');
        li.className = 'tv-news-item';
        li.dataset.newsId = item.newsId;

        const tagMeta = getTagMeta(item.type);
        const tag = document.createElement('span');
        tag.className = tagMeta.className;
        tag.textContent = tagMeta.label;

        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'tv-news-open-btn';
        openBtn.dataset.entryId = item.parentEntryId;
        openBtn.textContent = formatNewsMessage(item);

        const actions = document.createElement('div');
        actions.className = 'tv-news-item-actions';

        if (item.type === 'season_released') {
            const show = typeof getShowById === 'function' ? getShowById(item.parentEntryId) : null;
            if (show && show.watchStatus !== 'want_to_watch' && show.watchStatus !== 'watching') {
                const moveBtn = document.createElement('button');
                moveBtn.type = 'button';
                moveBtn.className = 'tv-news-action-btn';
                moveBtn.dataset.newsId = item.newsId;
                moveBtn.dataset.entryId = item.parentEntryId;
                moveBtn.textContent = 'Move to Want to Watch';
                actions.appendChild(moveBtn);
            }
        }

        const dismissBtn = document.createElement('button');
        dismissBtn.type = 'button';
        dismissBtn.className = 'tv-news-dismiss-btn';
        dismissBtn.dataset.newsId = item.newsId;
        dismissBtn.setAttribute('aria-label', 'Dismiss notification');
        dismissBtn.title = 'Dismiss';
        dismissBtn.textContent = '×';
        actions.appendChild(dismissBtn);

        li.append(tag, openBtn, actions);
        ul.appendChild(li);
    }

    tvNewsBanner.append(header, ul);
    tvNewsBanner.style.display = 'block';
};
