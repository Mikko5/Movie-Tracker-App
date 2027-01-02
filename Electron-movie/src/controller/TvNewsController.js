/**
 * TvNewsController - Coordinates loading persisted TV news, running the startup
 * background season refresh, rendering the TV tab badge + header Updates button,
 * and handling TV Updates modal interactions (open show, + Want to Watch, dismiss).
 */

import * as TvUpdateService from '../model/TvUpdateService.js';
import * as TvNewsView from '../view/TvNewsView.js';
import * as ModalManager from './ModalManager.js';
import { showMessage } from '../view/UIHelpers.js';

let tvNewsBtn = null;
let tvNewsModal = null;
let tvNewsCloseBtn = null;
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
    tvNewsBtn = elements.tvNewsBtn || null;
    tvNewsModal = elements.tvNewsModal || null;
    tvNewsCloseBtn = elements.tvNewsCloseBtn || null;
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

const getShowLookup = () => {
    const model = getModel();
    return (id) => (model ? model.findByEntryId(id) : null);
};

/**
 * Re-renders the TV tab badge, header Updates button visibility, and (if open)
 * the TV Updates modal contents.
 */
export const render = () => {
    TvNewsView.renderIndicators(unreadNews.length, Boolean(isTvTabActive()));
    if (TvNewsView.isNewsModalVisible()) {
        TvNewsView.renderNewsModal(unreadNews, { getShowById: getShowLookup() });
    }
};

/**
 * Opens the TV Updates modal via ModalManager with the current unread list.
 */
export const openModal = () => {
    if (TvNewsView.isNewsModalVisible()) return;
    TvNewsView.renderNewsModal(unreadNews, { getShowById: getShowLookup() });
    ModalManager.push('tvNews');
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
 * Auto-closes the TV Updates modal when the last item is dismissed.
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
    if (unreadNews.length === 0 && ModalManager.getActiveModal() === 'tvNews') {
        ModalManager.pop();
    }
    render();
};

/**
 * Dismisses all unread TV news items in SQLite, closes the modal, and hides indicators.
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
    if (ModalManager.getActiveModal() === 'tvNews') {
        ModalManager.pop();
    }
    render();
};

/**
 * Moves a show to 'want_to_watch' directly from an "Out Now" row and dismisses that item.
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
 * Wires click listeners for the header Updates button and TV Updates modal.
 */
export const setupEventListeners = () => {
    if (tvNewsBtn) {
        tvNewsBtn.addEventListener('click', () => {
            openModal();
        });
    }

    if (tvNewsCloseBtn) {
        const closeIfActive = () => {
            if (ModalManager.getActiveModal() === 'tvNews') {
                ModalManager.pop();
            }
        };
        tvNewsCloseBtn.addEventListener('click', closeIfActive);
        tvNewsCloseBtn.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                closeIfActive();
            }
        });
    }

    if (!tvNewsModal) return;

    tvNewsModal.addEventListener('click', async (event) => {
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

        const openTrigger = event.target.closest('.tv-news-open-btn, .tv-news-poster-trigger');
        if (openTrigger && typeof onOpenShow === 'function') {
            onOpenShow(openTrigger.dataset.entryId);
        }
    });
};
