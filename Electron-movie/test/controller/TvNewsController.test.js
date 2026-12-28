/**
 * Tests for TvNewsController & TvNewsView - Unread badge on TV tab, What's New banner,
 * open show, 1-click Move to Want to Watch, and single/all dismiss persistence.
 */

jest.mock('../../src/model/TvUpdateService.js', () => ({
    runStartupTvCheck: jest.fn().mockResolvedValue({ ranNetworkSync: false, localNewsCount: 0, networkNewsCount: 0, checkedCount: 0 })
}));

jest.mock('../../src/view/UIHelpers.js', () => ({
    showMessage: jest.fn(),
    formatDateDMY: jest.fn((dateStr) => {
        if (!dateStr) return 'N/A';
        const [y, m, d] = dateStr.split('T')[0].split('-');
        return `${d}-${m}-${y}`;
    })
}));

import * as TvNewsController from '../../src/controller/TvNewsController.js';
import * as TvNewsView from '../../src/view/TvNewsView.js';
import { TvShowModel } from '../../src/model/TvShowModel.js';
import { showMessage } from '../../src/view/UIHelpers.js';

describe('TvNewsController & TvNewsView', () => {
    let tvNewsBanner;
    let tvNewsTabBadge;
    let model;
    let isTvActive;
    let onOpenShow;
    let onMoveShowToWantToWatch;

    beforeEach(() => {
        jest.clearAllMocks();
        document.body.innerHTML = '';

        tvNewsTabBadge = document.createElement('span');
        tvNewsTabBadge.id = 'tv-news-tab-badge';
        tvNewsTabBadge.style.display = 'none';

        tvNewsBanner = document.createElement('section');
        tvNewsBanner.id = 'tv-news-banner';
        tvNewsBanner.style.display = 'none';

        document.body.append(tvNewsTabBadge, tvNewsBanner);

        model = new TvShowModel();
        model.setItems([
            { entryId: 'inv', title: 'INVINCIBLE', watchStatus: 'watched' },
            { entryId: 'silo', title: 'Silo', watchStatus: 'watching' },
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

        TvNewsView.initTvNewsView({ tvNewsBanner, tvNewsTabBadge });
        TvNewsController.initTvNewsController(
            { tvNewsBanner, tvNewsTabBadge },
            {
                getModel: () => model,
                isTvTabActive: () => isTvActive,
                onOpenShow,
                onMoveShowToWantToWatch
            }
        );
        TvNewsController.setupEventListeners();
    });

    test('shows TV tab badge on Movies tab while keeping banner hidden until switching to TV Shows tab', async () => {
        window.electronAPI.invoke.mockResolvedValueOnce([
            { newsId: 'inv:s5:season_released', parentEntryId: 'inv', showTitle: 'INVINCIBLE', seasonNumber: 5, seasonName: 'Season 5', type: 'season_released', releaseDate: '2027-02-17' },
            { newsId: 'silo:s5:season_announced', parentEntryId: 'silo', showTitle: 'Silo', seasonNumber: 5, seasonName: 'Season 5', type: 'season_announced', releaseDate: '2028-07-08' },
            { newsId: 'new-show:s1:season_released', parentEntryId: 'new-show', showTitle: 'Upcoming Show', seasonNumber: 1, seasonName: 'Season 1', type: 'season_released', releaseDate: '2027-02-17' }
        ]);

        await TvNewsController.loadUnreadNews();

        // On Movies tab -> badge visible (3), banner hidden
        expect(tvNewsTabBadge.style.display).toBe('inline-flex');
        expect(tvNewsTabBadge.textContent).toBe('3');
        expect(tvNewsBanner.style.display).toBe('none');

        // Switch to TV tab -> banner renders all 3 items with proper copy and selective Move to Want to Watch button
        isTvActive = true;
        TvNewsController.render();

        expect(tvNewsBanner.style.display).toBe('block');
        const items = tvNewsBanner.querySelectorAll('.tv-news-item');
        expect(items).toHaveLength(3);
        expect(items[0].querySelector('.tv-news-open-btn').textContent).toBe('INVINCIBLE — Season 5 is out now!');
        expect(items[0].querySelector('.tv-news-action-btn')).not.toBeNull(); // Watched show gets Move to Want to Watch!
        expect(items[1].querySelector('.tv-news-open-btn').textContent).toBe('Silo — Season 5 announced (releases 08-07-2028)');
        expect(items[1].querySelector('.tv-news-action-btn')).toBeNull(); // Announced does not get Move button
        expect(items[2].querySelector('.tv-news-action-btn')).toBeNull(); // Already Want to Watch -> no redundant button
    });

    test('clicking item opens show without dismissing; Move to Want to Watch updates status & dismisses; Dismiss all clears all', async () => {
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

        // Click text -> opens show Info modal, does NOT dismiss
        tvNewsBanner.querySelector('.tv-news-open-btn[data-entry-id="silo"]').click();
        expect(onOpenShow).toHaveBeenCalledWith('silo');
        expect(TvNewsController.getUnreadNews()).toHaveLength(2);

        // Click Move to Want to Watch on Invincible -> updates status + dismisses that item
        tvNewsBanner.querySelector('.tv-news-action-btn[data-entry-id="inv"]').click();
        await Promise.resolve();
        await Promise.resolve();

        expect(onMoveShowToWantToWatch).toHaveBeenCalledWith('inv');
        expect(window.electronAPI.invoke).toHaveBeenCalledWith('db:dismiss-tv-news', 'inv:s5:season_released');
        expect(showMessage).toHaveBeenCalledWith('Moved INVINCIBLE to Want to Watch.', 'success');
        expect(tvNewsTabBadge.textContent).toBe('1');
        expect(tvNewsBanner.querySelectorAll('.tv-news-item')).toHaveLength(1);

        // Click Dismiss all -> clears remaining items and hides banner + badge
        tvNewsBanner.querySelector('.tv-news-dismiss-all-btn').click();
        await Promise.resolve();
        await Promise.resolve();

        expect(window.electronAPI.invoke).toHaveBeenCalledWith('db:dismiss-all-tv-news');
        expect(tvNewsBanner.style.display).toBe('none');
        expect(tvNewsTabBadge.style.display).toBe('none');
    });
});
