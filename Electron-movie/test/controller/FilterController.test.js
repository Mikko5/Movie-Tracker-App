/**
 * Tests for FilterController - Media-agnostic sort, filter panel, and TV status pills
 */

jest.mock('../../src/view/MovieListView.js', () => ({
    renderFilters: jest.fn()
}));

import * as FilterController from '../../src/controller/FilterController.js';
import * as MovieListView from '../../src/view/MovieListView.js';
import { MovieModel } from '../../src/model/MovieModel.js';
import { TvShowModel } from '../../src/model/TvShowModel.js';

describe('FilterController', () => {
    let sortSelect;
    let genreSelect;
    let directorSelect;
    let directorGroup;
    let yearSelect;
    let yearLabel;
    let formatSelect;
    let formatGroup;
    let filterToggleBtn;
    let filterPanel;
    let resetBtn;
    let tvStatusPills;
    let mockRefreshCallback;
    let activeController;

    const createSelect = (id, options) => {
        const select = document.createElement('select');
        select.id = id;
        options.forEach(v => {
            const opt = document.createElement('option');
            opt.value = v;
            opt.textContent = v;
            select.appendChild(opt);
        });
        return select;
    };

    beforeEach(() => {
        jest.clearAllMocks();
        document.body.innerHTML = '';

        sortSelect = createSelect('sort-select', []);
        genreSelect = createSelect('filter-genre-select', ['all', 'Action', 'Drama']);
        directorSelect = createSelect('filter-director-select', ['all', 'Christopher Nolan']);
        directorGroup = document.createElement('div');
        directorGroup.appendChild(directorSelect);

        yearLabel = document.createElement('label');
        yearSelect = createSelect('filter-year-select', ['all', '2023', '2022']);

        formatSelect = createSelect('filter-format-select', ['all', 'Blu-ray', '4K']);
        formatGroup = document.createElement('div');
        formatGroup.appendChild(formatSelect);

        filterToggleBtn = document.createElement('button');
        filterPanel = document.createElement('div');
        resetBtn = document.createElement('button');

        tvStatusPills = document.createElement('div');
        tvStatusPills.innerHTML = `
            <button class="status-pill active" data-status="all">All</button>
            <button class="status-pill" data-status="watching">Watching</button>
            <button class="status-pill" data-status="watched">Watched</button>
            <button class="status-pill" data-status="want_to_watch">Want to Watch</button>
        `;

        document.body.append(sortSelect, genreSelect, directorGroup, yearLabel, yearSelect, formatGroup, filterToggleBtn, filterPanel, resetBtn, tvStatusPills);

        const movieModel = new MovieModel();
        activeController = {
            mediaType: 'movie',
            model: movieModel,
            getSortOptions: () => [
                { value: 'date-desc', label: 'Watch Date (Newest First)' },
                { value: 'rating-desc', label: 'Rating (Highest First)' }
            ],
            getFilterConfig: () => ({
                showDirector: true,
                showFormat: true,
                showStatusPills: false,
                yearLabel: 'Release Year:'
            })
        };

        mockRefreshCallback = jest.fn();

        FilterController.initFilterController({
            filterToggleBtn,
            filterPanel,
            sortSelect,
            filterGenreSelect: genreSelect,
            filterDirectorSelect: directorSelect,
            filterDirectorGroup: directorGroup,
            filterYearSelect: yearSelect,
            filterYearLabel: yearLabel,
            filterFormatSelect: formatSelect,
            filterFormatGroup: formatGroup,
            resetFiltersBtn: resetBtn,
            tvStatusPills
        });

        FilterController.setupFilterListeners(() => activeController, mockRefreshCallback);
    });

    test('syncs sort options and filter visibility for Movies vs TV Shows', () => {
        expect(sortSelect.options).toHaveLength(2);
        expect(directorGroup.style.display).toBe('');
        expect(formatGroup.style.display).toBe('');
        expect(tvStatusPills.style.display).toBe('none');
        expect(yearLabel.textContent).toBe('Release Year:');

        const tvModel = new TvShowModel();
        activeController = {
            mediaType: 'tv',
            model: tvModel,
            getSortOptions: () => [
                { value: 'added-desc', label: 'Date Added (Newest First)' },
                { value: 'title-asc', label: 'Title (A-Z)' }
            ],
            getFilterConfig: () => ({
                showDirector: false,
                showFormat: false,
                showStatusPills: true,
                yearLabel: 'First Air Year:'
            })
        };

        FilterController.syncControlsForActiveTab();

        expect(sortSelect.value).toBe('added-desc');
        expect(directorGroup.style.display).toBe('none');
        expect(formatGroup.style.display).toBe('none');
        expect(tvStatusPills.style.display).toBe('flex');
        expect(yearLabel.textContent).toBe('First Air Year:');
    });

    test('toggles filter panel visibility', () => {
        expect(filterPanel.style.display).toBe('none');
        filterToggleBtn.click();
        expect(filterPanel.style.display).toBe('block');
        expect(filterToggleBtn.textContent).toBe('Hide Filters');

        filterToggleBtn.click();
        expect(filterPanel.style.display).toBe('none');
        expect(filterToggleBtn.textContent).toBe('Filter');
    });

    test('updates model sort and dropdown filters and invokes refresh callback', () => {
        sortSelect.value = 'rating-desc';
        sortSelect.dispatchEvent(new Event('change'));
        expect(activeController.model.getCurrentSort()).toBe('rating-desc');

        genreSelect.value = 'Action';
        genreSelect.dispatchEvent(new Event('change'));
        expect(activeController.model.getFilter('genre')).toBe('Action');

        directorSelect.value = 'Christopher Nolan';
        directorSelect.dispatchEvent(new Event('change'));
        expect(activeController.model.getFilter('director')).toBe('Christopher Nolan');

        yearSelect.value = '2023';
        yearSelect.dispatchEvent(new Event('change'));
        expect(activeController.model.getFilter('year')).toBe('2023');

        formatSelect.value = '4K';
        formatSelect.dispatchEvent(new Event('change'));
        expect(activeController.model.getFilter('format')).toBe('4K');

        expect(mockRefreshCallback).toHaveBeenCalledTimes(5);
    });

    test('clicking TV status pill updates status filter and refreshes filters + view', () => {
        const tvModel = new TvShowModel();
        tvModel.setItems([{ entryId: 't1', title: 'Dark', watchStatus: 'watching' }]);
        activeController = {
            mediaType: 'tv',
            model: tvModel,
            getSortOptions: () => [{ value: 'added-desc', label: 'Date Added' }],
            getFilterConfig: () => ({ showDirector: false, showFormat: false, showStatusPills: true, yearLabel: 'First Air Year:' })
        };

        const watchingPill = tvStatusPills.querySelector('[data-status="watching"]');
        watchingPill.click();

        expect(tvModel.getFilter('status')).toBe('watching');
        expect(MovieListView.renderFilters).toHaveBeenCalledWith(
            tvModel.getItems(),
            expect.objectContaining({ status: 'watching' }),
            expect.objectContaining({
                mediaType: 'tv',
                statusCounts: { all: 1, watching: 1, watched: 0, want_to_watch: 0, paused: 0, dropped: 0 }
            })
        );
        expect(mockRefreshCallback).toHaveBeenCalled();
    });

    test('refreshFilters keeps Watching active at 0 shows but falls back hidden status pills to All', () => {
        const tvModel = new TvShowModel();
        tvModel.setItems([{ entryId: 't1', title: 'Dark', watchStatus: 'watched' }]);
        activeController = {
            mediaType: 'tv',
            model: tvModel,
            getSortOptions: () => [{ value: 'added-desc', label: 'Date Added' }],
            getFilterConfig: () => ({ showDirector: false, showFormat: false, showStatusPills: true, yearLabel: 'First Air Year:' })
        };

        tvModel.setFilter('status', 'watching');
        FilterController.refreshFilters();
        expect(tvModel.getFilter('status')).toBe('watching');

        tvModel.setFilter('status', 'paused');
        FilterController.refreshFilters();
        expect(tvModel.getFilter('status')).toBe('all');
    });

    test('reset button resets all active filters and refreshes', () => {
        activeController.model.setFilter('genre', 'Action');
        activeController.model.setFilter('director', 'Christopher Nolan');

        resetBtn.click();

        expect(activeController.model.getFilter('genre')).toBe('all');
        expect(activeController.model.getFilter('director')).toBe('all');
        expect(mockRefreshCallback).toHaveBeenCalled();
    });
});
