/**
 * Tests for SearchController - Media-agnostic search overlay, normalization, and Add vs Edit dispatch
 */

jest.mock('../../src/view/MovieListView.js', () => ({
    renderSearchResults: jest.fn()
}));

jest.mock('../../src/controller/ModalManager.js', () => ({
    push: jest.fn(),
    pop: jest.fn()
}));

jest.mock('../../src/view/UIHelpers.js', () => ({
    showMessage: jest.fn(),
    debounce: (fn) => fn
}));

import * as SearchController from '../../src/controller/SearchController.js';
import * as MovieListView from '../../src/view/MovieListView.js';
import * as ModalManager from '../../src/controller/ModalManager.js';

describe('SearchController', () => {
    let searchInput;
    let searchBtn;
    let searchResultsContainer;
    let openSearchBtn;
    let closeSearchBtn;
    let mockController;

    beforeEach(() => {
        jest.clearAllMocks();
        document.body.innerHTML = '';

        searchInput = document.createElement('input');
        searchInput.id = 'search-input';

        searchBtn = document.createElement('button');
        searchBtn.id = 'search-btn';

        searchResultsContainer = document.createElement('ul');
        searchResultsContainer.id = 'search-results';

        openSearchBtn = document.createElement('button');
        openSearchBtn.id = 'open-search-btn';

        closeSearchBtn = document.createElement('button');
        closeSearchBtn.id = 'close-search-btn';

        document.body.appendChild(searchInput);
        document.body.appendChild(searchBtn);
        document.body.appendChild(searchResultsContainer);
        document.body.appendChild(openSearchBtn);
        document.body.appendChild(closeSearchBtn);

        mockController = {
            getSearchPlaceholder: jest.fn(() => 'Search for a TV show title...'),
            searchItems: jest.fn(),
            normalizeSearchResult: jest.fn((raw) => ({
                id: raw.id,
                title: raw.name || raw.title,
                date: raw.first_air_date || raw.release_date || '',
                poster_path: raw.poster_path || null,
                media_type: 'tv'
            })),
            findExistingEntryForSearch: jest.fn(() => null),
            fetchItemDetails: jest.fn(),
            onItemSelected: jest.fn(),
            openEditByEntryId: jest.fn()
        };

        SearchController.initSearchController({
            searchInput,
            searchBtn,
            searchResultsContainer,
            searchOverlay: document.createElement('div'),
            openSearchBtn,
            closeSearchBtn
        });

        SearchController.setupSearchListeners(() => mockController);
    });

    test('sets placeholder from active controller and opens search modal', () => {
        expect(searchInput.placeholder).toBe('Search for a TV show title...');
        openSearchBtn.click();
        expect(ModalManager.push).toHaveBeenCalledWith('search');
    });

    test('search input calls activeController.searchItems and adapts results with existingEntryId', async () => {
        mockController.searchItems.mockResolvedValue([
            { id: 1396, name: 'Breaking Bad', first_air_date: '2008-01-20', poster_path: '/bb.jpg' },
            { id: 60059, name: 'Better Call Saul', first_air_date: '2015-02-08', poster_path: '/bcs.jpg' }
        ]);
        mockController.findExistingEntryForSearch.mockImplementation((id) =>
            id === 1396 ? { entryId: 'existing-tv-1' } : null
        );

        searchInput.value = 'Break';
        searchInput.dispatchEvent(new Event('input'));
        await Promise.resolve();

        expect(mockController.searchItems).toHaveBeenCalledWith('Break');
        expect(MovieListView.renderSearchResults).toHaveBeenCalledWith([
            { id: 1396, title: 'Breaking Bad', date: '2008-01-20', poster_path: '/bb.jpg', media_type: 'tv', existingEntryId: 'existing-tv-1' },
            { id: 60059, title: 'Better Call Saul', date: '2015-02-08', poster_path: '/bcs.jpg', media_type: 'tv', existingEntryId: null }
        ], 'Break');
    });

    test('clears search results when query <= 2 chars', () => {
        searchInput.value = 'ab';
        searchInput.dispatchEvent(new Event('input'));
        expect(mockController.searchItems).not.toHaveBeenCalled();
        expect(MovieListView.renderSearchResults).toHaveBeenCalledWith([], '');
    });

    test('clear button and close button reset search state', () => {
        searchInput.value = 'Matrix';
        searchBtn.click();
        expect(searchInput.value).toBe('');
        expect(MovieListView.renderSearchResults).toHaveBeenCalledWith([], '');

        searchInput.value = 'Matrix';
        closeSearchBtn.click();
        expect(ModalManager.pop).toHaveBeenCalled();
        expect(searchInput.value).toBe('');
    });

    test('clicking Add button fetches details and calls onItemSelected', async () => {
        const details = { id: 1396, title: 'Breaking Bad', media_type: 'tv' };
        mockController.fetchItemDetails.mockResolvedValue(details);

        const addBtn = document.createElement('button');
        addBtn.className = 'add-btn';
        addBtn.dataset.tmdbId = '1396';
        addBtn.textContent = 'Add';
        searchResultsContainer.appendChild(addBtn);

        addBtn.click();
        await Promise.resolve();

        expect(mockController.fetchItemDetails).toHaveBeenCalledWith(1396);
        expect(ModalManager.pop).toHaveBeenCalled();
        expect(mockController.onItemSelected).toHaveBeenCalledWith(details);
    });

    test('re-enables Add button when fetchItemDetails returns null', async () => {
        mockController.fetchItemDetails.mockResolvedValue(null);

        const addBtn = document.createElement('button');
        addBtn.className = 'add-btn';
        addBtn.dataset.tmdbId = '999';
        addBtn.textContent = 'Add';
        searchResultsContainer.appendChild(addBtn);

        addBtn.click();
        await Promise.resolve();

        expect(addBtn.disabled).toBe(false);
        expect(addBtn.textContent).toBe('Add');
        expect(mockController.onItemSelected).not.toHaveBeenCalled();
    });

    test('clicking Edit button opens existing entry directly without fetching details', async () => {
        const editBtn = document.createElement('button');
        editBtn.className = 'edit-existing-btn';
        editBtn.dataset.tmdbId = '1396';
        editBtn.dataset.existingEntryId = 'existing-tv-1';
        editBtn.textContent = 'Edit';
        searchResultsContainer.appendChild(editBtn);

        editBtn.click();
        await Promise.resolve();

        expect(mockController.fetchItemDetails).not.toHaveBeenCalled();
        expect(ModalManager.pop).toHaveBeenCalled();
        expect(mockController.openEditByEntryId).toHaveBeenCalledWith('existing-tv-1');
    });
});
