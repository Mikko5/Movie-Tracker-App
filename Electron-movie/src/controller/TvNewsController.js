/**
 * TvNewsController - Coordinates loading persisted TV news, running the startup
 * background season refresh, rendering the TV tab badge + "What's New" banner,
 * and handling user interactions (open show, Move to Want to Watch, dismiss).
 */

import * as TvUpdateService from '../model/TvUpdateService.js';
import * as TvNewsView from '../view/TvNewsView.js';
import { showMessage } from '../view/UIHelpers.js';

let tvNewsBanner = null;
let getModel = () => null;
let isTvTabActive = () => false;
let onOpenShow = null;
let onMoveShowToWantToWatch = null;
let onShowsRefreshed = null;

let unreadNews = [];
let isChecking = false;

/**
 * Initialize TvNewsController with DOM elements and coordinator hooks.
 * @param {Object} elements
 * @param {Object} [hooks={}]
 */
export const initTvNewsController = (elements = {}, hooks = {}) => {
    tvNewsBanner = elements.tvNewsBanner || null;
    getModel = hooks.getModel || (() => null);
    isTvTabActive = hooks.isTvTabActive || (() => false);
    onOpenShow = hooks.onOpenShow || null;
    onMoveShowToWantToWatch = hooks.onMoveShowToWantToWatch || null;
    onShowsRefreshed = hooks.onShowsRefreshed || null;
    unreadNews = [];
    isChecking = false;
};

/**
 * Returns the current in-memory list of unread TV news items.
 * @returns {Array<Object>}
 */
export const getUnreadNews = () => unreadNews;

/**
 * Re-renders the TV tab unread badge and (when on the TV tab) the "What's New" banner.
 */
export const render = () => {
    const model = getModel();
    TvNewsView.renderNewsBanner(unreadNews, {
        isTvTabActive: Boolean(isTvTabActive()),
        getShowById: (id) => (model ? model.findByEntryId(id) : null)
    });
};

/**
 * Loads all persisted unread TV news items from SQLite and updates the UI.
 * @returns {Promise<Array<Object>>}
 */
export const loadUnreadNews = async () => {
    try {
        if (!window.electronAPI || typeof window.electronAPI.invoke !== 'function') {
            unreadNews = [];
            render();
            return unreadNews;
        }
        const rows = await window.electronAPI.invoke('db:get-tv-news');
        unreadNews = Array.isArray(rows) ? rows : [];
    } catch (err) {
        console.warn('Failed to load TV news:', err);
        unreadNews = [];
    }
    render();
    return unreadNews;
};

/**
 * Dismisses a single news item in SQLite and updates the UI.
 * @param {string} newsId
 */
export const dismissOne = async (newsId) => {
    if (!newsId) return;
    try {
        if (window.electronAPI && typeof window.electronAPI.invoke === 'function') {
            await window.electronAPI.invoke('db:dismiss-tv-news', newsId);
        }
    } catch (err) {
        console.warn('Failed to dismiss TV news item:', err);
    }
    unreadNews = unreadNews.filter(item => item.newsId !== newsId);
    render();
};

/**
 * Dismisses all unread TV news items in SQLite and hides the banner + badge.
 */
export const dismissAll = async () => {
    try {
        if (window.electronAPI && typeof window.electronAPI.invoke === 'function') {
            await window.electronAPI.invoke('db:dismiss-all-tv-news');
        }
    } catch (err) {
        console.warn('Failed to dismiss all TV news:', err);
    }
    unreadNews = [];
    render();
};

/**
 * Moves a show to 'want_to_watch' directly from a "Season Released" news row and dismisses that item.
 * @param {string} entryId
 * @param {string} newsId
 */
export const handleMoveToWantToWatch = async (entryId, newsId) => {
    if (!entryId) return;
    if (typeof onMoveShowToWantToWatch === 'function') {
        const movedShow = await onMoveShowToWantToWatch(entryId);
        if (movedShow && movedShow.title) {
            showMessage(`Moved ${movedShow.title} to Want to Watch.`, 'success');
        }
    }
    if (newsId) {
        await dismissOne(newsId);
    } else {
        render();
    }
};

/**
 * Runs the non-blocking startup check (local release detection + 12h-throttled TMDB sync).
 * Safe to invoke on every app startup; skips if a check is already running.
 * @param {Object} [options={}]
 */
export const startBackgroundCheck = async (options = {}) => {
    if (isChecking) return null;
    const model = getModel();
    if (!model) return null;

    isChecking = true;
    try {
        const result = await TvUpdateService.runStartupTvCheck({
            model,
            onProgress: () => {
                loadUnreadNews();
            },
            ...options
        });

        await loadUnreadNews();

        if (
            result &&
            (result.localNewsCount > 0 || result.networkNewsCount > 0 || result.checkedCount > 0) &&
            typeof onShowsRefreshed === 'function'
        ) {
            onShowsRefreshed();
        }
        return result;
    } catch (err) {
        console.warn('Background TV startup check failed:', err);
        return null;
    } finally {
        isChecking = false;
    }
};

/**
 * Wires delegated click listeners on the "What's New" banner.
 */
export const setupEventListeners = () => {
    if (!tvNewsBanner) return;

    tvNewsBanner.addEventListener('click', async (event) => {
        const dismissAllBtn = event.target.closest('.tv-news-dismiss-all-btn');
        if (dismissAllBtn) {
            event.stopPropagation();
            await dismissAll();
            return;
        }

        const dismissBtn = event.target.closest('.tv-news-dismiss-btn');
        if (dismissBtn) {
            event.stopPropagation();
            await dismissOne(dismissBtn.dataset.newsId);
            return;
        }

        const actionBtn = event.target.closest('.tv-news-action-btn');
        if (actionBtn) {
            event.stopPropagation();
            await handleMoveToWantToWatch(actionBtn.dataset.entryId, actionBtn.dataset.newsId);
            return;
        }

        const openBtn = event.target.closest('.tv-news-open-btn');
        if (openBtn && typeof onOpenShow === 'function') {
            onOpenShow(openBtn.dataset.entryId);
        }
    });
};
