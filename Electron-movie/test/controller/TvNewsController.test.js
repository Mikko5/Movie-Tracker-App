/**
 * Tests for TvNewsController & TvNewsView - Unread badge on TV tab, header Updates
 * button (only visible on TV tab when count > 0), grouped TV Updates modal with
 * mini show posters, open show, + Want to Watch, and dismiss/auto-close persistence.
 */

jest.mock('../../src/model/TvUpdateService.js', () => ({
    runStartupTvCheck: jest.fn().mockResolvedValue({ ranNetworkSync: false, localNewsCount: 0, networkNewsCount: 0, checkedCount: 0 })
}));

jest.mock('../../src/view/UIHelpers.js', () => ({
    showMessage: jest.fn(),
    createPosterImage: jest.fn((urls, alt) => {
        const img = global.document.createElement('img');
        img.src = Array.isArray(urls) && urls.length > 0 ? urls[0] : '';
        img.alt = alt || '';
        return img;
    }),
    formatDateDMY: jest.fn((dateStr) => {
        if (!dateStr) return 'N/A';
        const [y, m, d] = dateStr.split('T')[0].split('-');
        return `${d}-${m}-${y}`;
    })
}));

import * as TvNewsController from '../../src/controller/TvNewsController.js';
import * as TvNewsView from '../../src/view/TvNewsView.js';
import * as ModalManager from '../../src/controller/ModalManager.js';
import { TvShowModel } from '../../src/model/TvShowModel.js';
import { showMessage } from '../../src/view/UIHelpers.js';

describe('TvNewsController & TvNewsView', () => {
    let tvNewsTabBadge;
    let tvNewsBtn;
    let tvNewsBtnCount;
    let tvNewsModal;
    let tvNewsModalCount;
    let tvNewsDismissAllBtn;
    let tvNewsCloseBtn;
    let tvNewsModalBody;
    let model;
    let isTvActive;
    let onOpenShow;
    let onMoveShowToWantToWatch;

    beforeEach(() => {
        jest.clearAllMocks();
        ModalManager.closeAll();
        document.body.innerHTML = '';

        tvNewsTabBadge = document.createElement('span');
        tvNewsTabBadge.id = 'tv-news-tab-badge';
        tvNewsTabBadge.style.display = 'none';

        tvNewsBtn = document.createElement('button');
        tvNewsBtn.id = 'tv-news-btn';
        tvNewsBtn.style.display = 'none';
        tvNewsBtnCount = document.createElement('span');
        tvNewsBtnCount.id = 'tv-news-btn-count';
        tvNewsBtn.appendChild(tvNewsBtnCount);

        tvNewsModal = document.createElement('div');
        tvNewsModal.id = 'tv-news-modal';
        tvNewsModal.className = 'modal';
        tvNewsModal.style.display = 'none';

        tvNewsModalCount = document.createElement('span');
        tvNewsModalCount.id = 'tv-news-modal-count';

        tvNewsDismissAllBtn = document.createElement('button');
        tvNewsDismissAllBtn.id = 'tv-news-dismiss-all-btn';
        tvNewsDismissAllBtn.className = 'tv-news-dismiss-all-btn';
        tvNewsDismissAllBtn.textContent = 'Dismiss all';

        tvNewsCloseBtn = document.createElement('span');
        tvNewsCloseBtn.className = 'close-btn tv-news-close-btn';
        tvNewsCloseBtn.textContent = '×';

        tvNewsModalBody = document.createElement('div');
        tvNewsModalBody.id = 'tv-news-modal-body';

        tvNewsModal.append(tvNewsModalCount, tvNewsDismissAllBtn, tvNewsCloseBtn, tvNewsModalBody);
        document.body.append(tvNewsTabBadge, tvNewsBtn, tvNewsModal);

        model = new TvShowModel();
        model.setItems([
            { entryId: 'inv', title: 'INVINCIBLE', watchStatus: 'watched', poster_path: '/inv.jpg' },
            { entryId: 'silo', title: 'Silo', watchStatus: 'watching', customPoster: 'https://example.com/silo.jpg' },
            { entryId: 'new-show', title: 'Upcoming Show', watchStatus: 'want_to_watch' }
        ]);

        isTvActive = false;
        onOpenShow = jest.fn();
        onMoveShowToWantToWatch = jest.fn(async (entryId) => {
            const show = model.findByEntryId(entryId);
            const updated = { ...show, watchStatus: 'want_to_watch' };
            model.updateItem(entryId, updated);
            return updated;
        });

        const elements = {
            tvNewsTabBadge,
            tvNewsBtn,
            tvNewsBtnCount,
            tvNewsModal,
            tvNewsModalCount,
            tvNewsDismissAllBtn,
            tvNewsCloseBtn,
            tvNewsModalBody
        };

        TvNewsView.initTvNewsView(elements);
        ModalManager.register('tvNews', {
            open: () => TvNewsView.openNewsModal(),
            close: () => TvNewsView.closeNewsModal(),
            isVisible: () => TvNewsView.isNewsModalVisible()
        });
        TvNewsController.initTvNewsController(elements, {
            getModel: () => model,
            isTvTabActive: () => isTvActive,
            onOpenShow,
            onMoveShowToWantToWatch
        });
        TvNewsController.setupEventListeners();
    });

    test('hides header Updates button when on Movies tab or when 0 updates, and renders grouped modal with mini posters', async () => {
        // 0 updates on TV tab -> header button stays hidden
        isTvActive = true;
        window.electronAPI.invoke.mockResolvedValueOnce([]);
        await TvNewsController.loadUnreadNews();
        expect(tvNewsBtn.style.display).toBe('none');
        expect(tvNewsTabBadge.style.display).toBe('none');

        // 3 updates on Movies tab -> tab badge visible (3), header button hidden
        isTvActive = false;
        window.electronAPI.invoke.mockResolvedValueOnce([
            { newsId: 'inv:s5:season_released', parentEntryId: 'inv', showTitle: 'INVINCIBLE', seasonNumber: 5, seasonName: 'Season 5', type: 'season_released', releaseDate: '2027-02-17' },
            { newsId: 'silo:s5:season_announced', parentEntryId: 'silo', showTitle: 'Silo', seasonNumber: 5, seasonName: 'Season 5', type: 'season_announced', releaseDate: '2028-07-08' },
            { newsId: 'new-show:s1:season_released', parentEntryId: 'new-show', showTitle: 'Upcoming Show', seasonNumber: 1, seasonName: 'Season 1', type: 'season_released', releaseDate: '2027-02-17' }
        ]);
        await TvNewsController.loadUnreadNews();

        expect(tvNewsTabBadge.style.display).toBe('inline-flex');
        expect(tvNewsTabBadge.textContent).toBe('3');
        expect(tvNewsBtn.style.display).toBe('none');

        // Switch to TV tab -> header Updates button becomes visible with count 3
        isTvActive = true;
        TvNewsController.render();
        expect(tvNewsBtn.style.display).toBe('inline-flex');
        expect(tvNewsBtnCount.textContent).toBe('3');

        // Click Updates button -> opens grouped modal with Out Now (2) and Upcoming & Announced (1)
        tvNewsBtn.click();
        expect(TvNewsView.isNewsModalVisible()).toBe(true);
        expect(tvNewsModalCount.textContent).toBe('3');

        const releasedGroup = tvNewsModalBody.querySelector('.tv-news-group--released');
        const upcomingGroup = tvNewsModalBody.querySelector('.tv-news-group--upcoming');
        expect(releasedGroup).not.toBeNull();
        expect(upcomingGroup).not.toBeNull();

        const releasedRows = releasedGroup.querySelectorAll('.tv-news-row');
        expect(releasedRows).toHaveLength(2);
        expect(releasedRows[0].querySelector('.tv-news-open-btn').textContent).toBe('INVINCIBLE');
        expect(releasedRows[0].querySelector('.tv-news-subtitle').textContent).toBe('Season 5 is out now · Released 17-02-2027');
        expect(releasedRows[0].querySelector('.tv-news-poster').src).toContain('/w92/inv.jpg');
        expect(releasedRows[0].querySelector('.tv-news-action-btn').textContent).toBe('+ Want to Watch');
        expect(releasedRows[1].querySelector('.tv-news-action-btn')).toBeNull(); // Already Want to Watch

        const upcomingRows = upcomingGroup.querySelectorAll('.tv-news-row');
        expect(upcomingRows).toHaveLength(1);
        expect(upcomingRows[0].querySelector('.tv-news-open-btn').textContent).toBe('Silo');
        expect(upcomingRows[0].querySelector('.tv-news-subtitle').textContent).toBe('Season 5 · Releases 08-07-2028');
        expect(upcomingRows[0].querySelector('.tv-news-poster').src).toBe('https://example.com/silo.jpg');
        expect(upcomingRows[0].querySelector('.tv-news-tag').textContent).toBe('Announced');
    });

    test('clicking show opens Info without dismissing; + Want to Watch moves & dismisses; Dismiss all closes modal & hides button', async () => {
        window.electronAPI.invoke.mockImplementation(async (channel) => {
            if (channel === 'db:get-tv-news') {
                return [
                    { newsId: 'inv:s5:season_released', parentEntryId: 'inv', showTitle: 'INVINCIBLE', seasonNumber: 5, seasonName: 'Season 5', type: 'season_released', releaseDate: '2027-02-17' },
                    { newsId: 'silo:s4:season_date_announced', parentEntryId: 'silo', showTitle: 'Silo', seasonNumber: 4, seasonName: 'Season 4', type: 'season_date_announced', releaseDate: '2027-07-08' }
                ];
            }
            return true;
        });

        isTvActive = true;
        await TvNewsController.loadUnreadNews();
        tvNewsBtn.click();
        expect(TvNewsView.isNewsModalVisible()).toBe(true);

        // Click show title or poster -> opens show Info modal, does NOT dismiss
        tvNewsModalBody.querySelector('.tv-news-open-btn[data-entry-id="silo"]').click();
        expect(onOpenShow).toHaveBeenCalledWith('silo');
        expect(TvNewsController.getUnreadNews()).toHaveLength(2);

        tvNewsModalBody.querySelector('.tv-news-poster-trigger[data-entry-id="inv"]').click();
        expect(onOpenShow).toHaveBeenCalledWith('inv');

        // Click + Want to Watch on Invincible -> updates status, dismisses item, removes Out Now group
        tvNewsModalBody.querySelector('.tv-news-action-btn[data-entry-id="inv"]').click();
        await Promise.resolve();
        await Promise.resolve();

        expect(onMoveShowToWantToWatch).toHaveBeenCalledWith('inv');
        expect(window.electronAPI.invoke).toHaveBeenCalledWith('db:dismiss-tv-news', 'inv:s5:season_released');
        expect(showMessage).toHaveBeenCalledWith('Moved INVINCIBLE to Want to Watch.', 'success');
        expect(tvNewsTabBadge.textContent).toBe('1');
        expect(tvNewsBtnCount.textContent).toBe('1');
        expect(tvNewsModalBody.querySelector('.tv-news-group--released')).toBeNull();
        expect(tvNewsModalBody.querySelectorAll('.tv-news-row')).toHaveLength(1);
        expect(tvNewsModalBody.querySelector('.tv-news-tag').textContent).toBe('Release Date');

        // Click Dismiss all -> clears remaining items, closes modal, hides header button + tab badge
        tvNewsDismissAllBtn.click();
        await Promise.resolve();
        await Promise.resolve();

        expect(window.electronAPI.invoke).toHaveBeenCalledWith('db:dismiss-all-tv-news');
        expect(TvNewsView.isNewsModalVisible()).toBe(false);
        expect(tvNewsBtn.style.display).toBe('none');
        expect(tvNewsTabBadge.style.display).toBe('none');
    });

    test('dismissing the final individual item auto-closes modal and hides Updates button', async () => {
        window.electronAPI.invoke.mockImplementation(async (channel) => {
            if (channel === 'db:get-tv-news') {
                return [
                    { newsId: 'silo:s5:season_announced', parentEntryId: 'silo', showTitle: 'Silo', seasonNumber: 5, seasonName: 'Season 5', type: 'season_announced', releaseDate: null }
                ];
            }
            return true;
        });

        isTvActive = true;
        await TvNewsController.loadUnreadNews();
        tvNewsBtn.click();
        expect(TvNewsView.isNewsModalVisible()).toBe(true);

        tvNewsModalBody.querySelector('.tv-news-dismiss-btn').click();
        await Promise.resolve();
        await Promise.resolve();

        expect(TvNewsView.isNewsModalVisible()).toBe(false);
        expect(tvNewsBtn.style.display).toBe('none');
        expect(tvNewsTabBadge.style.display).toBe('none');
    });
});
