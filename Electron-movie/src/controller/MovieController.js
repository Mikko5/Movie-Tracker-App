/**
 * MovieController - Main application logic and coordination
 */

import * as MovieModel from '../model/MovieModel.js';
import * as ApiService from '../model/ApiService.js';
import * as MovieListView from '../view/MovieListView.js';
import * as ModalView from '../view/ModalView.js';
import * as PosterGridView from '../view/PosterGridView.js';
import { showMessage, showDetailsModalMessage, initCustomRatingDropdown } from '../view/UIHelpers.js';
import * as FilterController from './FilterController.js';
import * as SearchController from './SearchController.js';
import * as ModalManager from './ModalManager.js';

// DOM element references
let movieList = null;
let detailsForm = null;
let editBtn = null;
let deleteBtn = null;
let confirmDeleteBtn = null;
let cancelDeleteBtn = null;
let detailsCloseBtn = null;
let cancelBtn = null;
let infoCloseBtn = null;
let settingsBtn = null;
let settingsCloseBtn = null;
let todayBtn = null;
let watchDateInput = null;
let selectSaveLocationBtn = null;
let selectBackupLocationBtn = null;
let openBackupModalBtn = null;
let backupModal = null;
let backupCloseBtn = null;
let backupNowBtn = null;
let removeBackupFolderBtn = null;
let toggleAutoBackupCheckbox = null;
let exportSnapshotBtn = null;
let restoreBackupBtn = null;
let backupFolderDisplay = null;
let backupStatusDisplay = null;
let backupModalStatusDisplay = null;
let searchInput = null;
let searchBtn = null;
let showPostersBtn = null;
let customPosterInput = null;
let uiThemeSelect = null;
let themeStylesheet = null;
let bgColorPicker = null;
let resetBgColorBtn = null;
let appVersionText = null;
let checkUpdateBtn = null;
let downloadUpdateBtn = null;
let installUpdateBtn = null;
let updateStatusText = null;

    // Letterboxd sync elements moved to LetterboxdController

/**
 * Initialize MovieController with DOM elements
 * @param {Object} elements - Object containing DOM element references
 */
export const initMovieController = (elements) => {
    movieList = elements.movieList;
    detailsForm = elements.detailsForm;
    editBtn = elements.editBtn;
    deleteBtn = elements.deleteBtn;
    confirmDeleteBtn = elements.confirmDeleteBtn;
    cancelDeleteBtn = elements.cancelDeleteBtn;
    detailsCloseBtn = elements.detailsCloseBtn;
    cancelBtn = elements.cancelBtn;
    infoCloseBtn = elements.infoCloseBtn;
    settingsBtn = elements.settingsBtn;
    settingsCloseBtn = elements.settingsCloseBtn;
    todayBtn = elements.todayBtn;
    watchDateInput = elements.watchDateInput;
    selectSaveLocationBtn = elements.selectSaveLocationBtn;
    openBackupModalBtn = elements.openBackupModalBtn;
    backupModal = elements.backupModal;
    backupCloseBtn = elements.backupCloseBtn;
    selectBackupLocationBtn = elements.selectBackupLocationBtn;
    backupNowBtn = elements.backupNowBtn;
    removeBackupFolderBtn = elements.removeBackupFolderBtn;
    toggleAutoBackupCheckbox = elements.toggleAutoBackupCheckbox;
    exportSnapshotBtn = elements.exportSnapshotBtn;
    restoreBackupBtn = elements.restoreBackupBtn;
    backupFolderDisplay = elements.backupFolderDisplay;
    backupStatusDisplay = elements.backupStatusDisplay;
    backupModalStatusDisplay = elements.backupModalStatusDisplay;
    searchInput = elements.searchInput;
    searchBtn = elements.searchBtn;
    showPostersBtn = elements.showPostersBtn;
    customPosterInput = elements.customPosterInput;
    uiThemeSelect = elements.uiThemeSelect;
    themeStylesheet = elements.themeStylesheet;
    bgColorPicker = elements.bgColorPicker;
    resetBgColorBtn = elements.resetBgColorBtn;
    appVersionText = elements.appVersionText;
    checkUpdateBtn = elements.checkUpdateBtn;
    downloadUpdateBtn = elements.downloadUpdateBtn;
    installUpdateBtn = elements.installUpdateBtn;
    updateStatusText = elements.updateStatusText;
};

/**
 * Refreshes the movie list view
 * @param {Object} [options={}] - Render options
 */
export const refreshView = (options = {}) => {
    const movies = MovieModel.getFilteredAndSortedMovies();
    MovieListView.renderMovies(movies, options);
};

/**
 * Refreshes filters and view
 * @param {Object} [options={}] - Render options
 */
export const refreshFiltersAndView = (options = {}) => {
    FilterController.refreshFilters();
    refreshView(options);
};

/**
 * Handles movie selection from search
 * @param {Object} movieData - The movie data from TMDB
 */
const handleMovieSelected = (movieData) => {
    MovieModel.setMovieToAdd(movieData);
    MovieModel.setCurrentEntryId(null);
    ModalManager.push('details', {
        movie: movieData,
        entryId: null,
        watchedMovies: MovieModel.getWatchedMovies()
    });
};

/**
 * Sets up all event listeners
 */
export const setupEventListeners = () => {
    // Register all modals with the ModalManager first
    registerModals();
    // Movie card click (event delegation)
    if (movieList) {
        movieList.addEventListener('click', (event) => {
            const movieCard = event.target.closest('.movie-card');
            if (movieCard) {
                const entryId = movieCard.dataset.entryId;
                const movie = MovieModel.findMovieByEntryId(entryId);
                if (movie) {
                    ModalManager.push('info', movie);
                    MovieModel.setCurrentEntryId(entryId);
                }
            }
        });
    }

    // Edit button in info modal
    if (editBtn) {
        editBtn.addEventListener('click', () => {
            const currentEntryId = MovieModel.getCurrentEntryId();
            const movie = MovieModel.findMovieByEntryId(currentEntryId);
            if (movie) {
                ModalManager.pop(); // Close info modal
                MovieModel.setMovieToAdd(movie);
                ModalManager.push('details', {
                    movie: movie,
                    entryId: currentEntryId,
                    watchedMovies: MovieModel.getWatchedMovies()
                });
            }
        });
    }

    // Delete button in info modal
    if (deleteBtn) {
        deleteBtn.addEventListener('click', () => {
            ModalManager.pop(); // Close info modal
            ModalManager.push('deleteConfirm');
        });
    }

    // Confirm delete
    if (confirmDeleteBtn) {
        confirmDeleteBtn.addEventListener('click', () => {
            handleDelete();
            ModalManager.pop(); // Close delete confirm modal
        });
    }

    // Cancel delete
    if (cancelDeleteBtn) {
        cancelDeleteBtn.addEventListener('click', () => {
            ModalManager.pop(); // Close delete confirm modal
        });
    }

    // Details modal close buttons
    if (detailsCloseBtn) {
        detailsCloseBtn.addEventListener('click', () => ModalManager.pop());
    }
    if (cancelBtn) {
        cancelBtn.addEventListener('click', () => ModalManager.pop());
    }

    // Info modal close button
    if (infoCloseBtn) {
        infoCloseBtn.addEventListener('click', () => ModalManager.pop());
    }

    // Settings modal
    if (settingsBtn) {
        settingsBtn.addEventListener('click', () => ModalManager.push('settings'));
    }
    if (settingsCloseBtn) {
        settingsCloseBtn.addEventListener('click', () => ModalManager.pop());
    }

    // Today button
    if (todayBtn) {
        todayBtn.addEventListener('click', () => {
            watchDateInput.value = new Date().toISOString().split('T')[0];
        });
    }

    // Form submission
    if (detailsForm) {
        detailsForm.addEventListener('submit', handleFormSubmit);
    }

    // Save location button (legacy fallback)
    if (selectSaveLocationBtn) {
        selectSaveLocationBtn.addEventListener('click', handleSelectSaveLocation);
    }

    // Backup, Export & Restore buttons
    if (openBackupModalBtn) {
        openBackupModalBtn.addEventListener('click', () => {
            ModalManager.push('backup');
        });
    }
    if (backupCloseBtn) {
        backupCloseBtn.addEventListener('click', () => {
            ModalManager.pop();
        });
    }
    if (selectBackupLocationBtn) {
        selectBackupLocationBtn.addEventListener('click', handleSelectBackupLocation);
    }
    if (backupNowBtn) {
        backupNowBtn.addEventListener('click', handleBackupNow);
    }
    if (removeBackupFolderBtn) {
        removeBackupFolderBtn.addEventListener('click', handleRemoveBackupFolder);
    }
    if (toggleAutoBackupCheckbox) {
        toggleAutoBackupCheckbox.addEventListener('change', handleToggleAutoBackup);
    }
    if (exportSnapshotBtn) {
        exportSnapshotBtn.addEventListener('click', handleExportSnapshot);
    }
    if (restoreBackupBtn) {
        restoreBackupBtn.addEventListener('click', handleRestoreBackup);
    }

    // Listen to real-time backup status notifications
    if (window.electronAPI.onBackupStatus) {
        window.electronAPI.onBackupStatus((data) => {
            updateBackupUI(data);
        });
    }



    // Show posters button
    if (showPostersBtn) {
        showPostersBtn.addEventListener('click', handleShowPosters);
    }

    // Interface design theme switcher (Modern Obsidian Studio vs Classic)
    if (uiThemeSelect) {
        uiThemeSelect.addEventListener('change', async (event) => {
            const theme = event.target.value === 'classic' ? 'classic' : 'modern';
            applyUiTheme(theme);
            try {
                await window.electronAPI.invoke('set-app-settings', { uiTheme: theme });
            } catch (err) {
                console.error('Failed to save UI theme:', err);
            }
        });
    }

    // Background color picker
    if (bgColorPicker) {
        bgColorPicker.addEventListener('input', async (event) => {
            const color = event.target.value;
            document.body.style.backgroundColor = color;
            try {
                await window.electronAPI.invoke('set-app-settings', { customBgColor: color });
            } catch (err) {
                console.error('Failed to save background color:', err);
            }
        });
    }

    if (resetBgColorBtn) {
        resetBgColorBtn.addEventListener('click', async () => {
            document.body.style.backgroundColor = '';
            try {
                await window.electronAPI.invoke('set-app-settings', { customBgColor: null });
            } catch (err) {
                console.error('Failed to reset background color:', err);
            }
            if (bgColorPicker) {
                bgColorPicker.value = document.body.dataset.theme === 'classic' ? '#14181C' : '#0D0F12';
            }
        });
    }

    // Window click for modal closing
    window.addEventListener('click', handleWindowClick);

    // Escape key handling
    window.addEventListener('keydown', handleEscapeKey);

    // JSON file changes
    window.electronAPI.onJsonUpdated(() => {
        loadApp();
    });

    // --- Letterboxd Integration moved to LetterboxdController.js ---

    // --- Auto Updater Event Listeners ---
    if (checkUpdateBtn) {
        checkUpdateBtn.addEventListener('click', () => {
            updateStatusText.textContent = 'Checking for updates...';
            window.electronAPI.invoke('check-for-updates');
        });
    }

    if (downloadUpdateBtn) {
        downloadUpdateBtn.addEventListener('click', () => {
            updateStatusText.textContent = 'Downloading update...';
            downloadUpdateBtn.style.display = 'none';
            window.electronAPI.invoke('download-update');
        });
    }

    if (installUpdateBtn) {
        installUpdateBtn.addEventListener('click', () => {
            window.electronAPI.invoke('quit-and-install');
        });
    }

    // Listen to updater status from main process
    if (window.electronAPI.onUpdaterStatus) {
        window.electronAPI.onUpdaterStatus((data) => {
            if (!updateStatusText) return;

            switch (data.status) {
                case 'checking':
                    updateStatusText.textContent = 'Checking for updates...';
                    break;
                case 'available':
                    updateStatusText.textContent = `Update available: ${data.info.version}`;
                    checkUpdateBtn.style.display = 'none';
                    downloadUpdateBtn.style.display = 'inline-block';
                    break;
                case 'not-available':
                    updateStatusText.textContent = 'App is up to date.';
                    break;
                case 'progress':
                    const percent = data.progress.percent.toFixed(1);
                    updateStatusText.textContent = `Downloading... ${percent}%`;
                    break;
                case 'downloaded':
                    updateStatusText.textContent = 'Update downloaded and ready to install.';
                    downloadUpdateBtn.style.display = 'none';
                    installUpdateBtn.style.display = 'inline-block';
                    break;
                case 'error':
                    updateStatusText.textContent = `Update error: ${data.error}`;
                    break;
            }
        });
    }

    // Setup search listeners
    SearchController.setupSearchListeners(handleMovieSelected);

    // Setup filter listeners
    FilterController.setupFilterListeners(refreshView);
};

/**
 * Handles form submission for add/edit movie
 * @param {Event} event - The submit event
 */
const handleFormSubmit = async (event) => {
    event.preventDefault();

    const formData = ModalView.getDetailsFormData();
    const movieToAdd = MovieModel.getMovieToAdd();
    const currentEntryId = MovieModel.getCurrentEntryId();

    if (formData.userRating === 0) {
        showDetailsModalMessage('Please provide a rating.');
        return;
    }
    if (!formData.watchDate) {
        showDetailsModalMessage('Please provide a date watched.');
        return;
    }

    // Update movieToAdd with form data
    movieToAdd.userRating = formData.userRating;
    movieToAdd.watchDate = formData.watchDate;
    movieToAdd.isRewatch = formData.isRewatch;
    movieToAdd.comment = formData.comment;
    movieToAdd.format = formData.format;
    movieToAdd.customPoster = formData.customPoster;

    const isEditing = currentEntryId !== null;
    if (isEditing) { // Edit mode
        if (MovieModel.updateMovie(currentEntryId, movieToAdd)) {
            showMessage(`${movieToAdd.title} updated successfully!`, 'success');
        }
    } else { // Add mode
        MovieModel.addMovie(movieToAdd);
        showMessage(`${movieToAdd.title} added successfully!`, 'success');
    }

    await MovieModel.saveState(showMessage);
    refreshFiltersAndView({ preserveScroll: isEditing });

    ModalManager.pop();
    SearchController.clearSearch();
};

/**
 * Handles the deletion of a movie
 */
const handleDelete = async () => {
    const currentEntryId = MovieModel.getCurrentEntryId();
    if (MovieModel.deleteMovie(currentEntryId)) {
        await MovieModel.saveState(showMessage);
        refreshFiltersAndView({ preserveScroll: true });
        showMessage('Movie removed successfully!', 'success');
    }
};

/**
 * Handles window click for modal closing
 * @param {Event} event - The click event
 */
const handleWindowClick = (event) => {
    if (event.target.classList.contains('modal')) {
        if (
            ModalView.isDetailsModalVisible() ||
            ModalView.isInfoModalVisible() ||
            ModalView.isDeleteConfirmModalVisible() ||
            ModalView.isSettingsModalVisible() ||
            (ModalView.isBackupModalVisible() && event.target === backupModal) ||
            (syncConfirmModal && syncConfirmModal.style.display === 'block')
        ) {
            ModalManager.pop();
        }
    }
    if (event.target === document.getElementById('search-overlay')) {
        ModalManager.pop();
    }
};

/**
 * Handles escape key for modal closing - delegates to ModalManager stack
 * @param {Event} event - The keydown event
 */
const handleEscapeKey = (event) => {
    if (event.key === 'Escape') {
        ModalManager.handleEscape();
    }
};

/**
 * Register all modals with the ModalManager
 */
const registerModals = () => {
    ModalManager.register('poster', {
        open: (data) => PosterGridView.openPosterModal(data.posters, data.callback),
        close: () => PosterGridView.closePosterModal(),
        isVisible: () => PosterGridView.isPosterModalVisible()
    });

    ModalManager.register('search', {
        open: () => ModalView.showSearchOverlay(),
        close: () => ModalView.hideSearchOverlay(),
        isVisible: () => ModalView.isSearchOverlayVisible()
    });

    ModalManager.register('deleteConfirm', {
        open: () => ModalView.showDeleteConfirmModal(),
        close: () => ModalView.hideDeleteConfirmModal(),
        isVisible: () => ModalView.isDeleteConfirmModalVisible()
    });

    ModalManager.register('details', {
        open: (data) => ModalView.openDetailsModal(data.movie, data.entryId, data.watchedMovies),
        close: () => ModalView.closeDetailsModal(),
        isVisible: () => ModalView.isDetailsModalVisible()
    });

    ModalManager.register('info', {
        open: (movie) => ModalView.openInfoModal(movie),
        close: () => ModalView.closeInfoModal(),
        isVisible: () => ModalView.isInfoModalVisible()
    });

    ModalManager.register('settings', {
        open: () => ModalView.showSettingsModal(),
        close: () => ModalView.hideSettingsModal(),
        isVisible: () => ModalView.isSettingsModalVisible()
    });

    ModalManager.register('backup', {
        open: () => ModalView.showBackupModal(),
        close: () => ModalView.hideBackupModal(),
        isVisible: () => ModalView.isBackupModalVisible()
    });

    // syncConfirm modal registered in LetterboxdController
};

/**
 * Handles save location button click (legacy)
 */
const handleSelectSaveLocation = async () => {
    const result = await window.electronAPI.invoke('select-save-location');
    if (result.success) {
        showMessage('Save location updated successfully!', 'success');
        loadApp();
    }
};

/**
 * Updates the Settings modal UI with current backup information
 */
export const refreshBackupUI = async () => {
    try {
        const settings = await window.electronAPI.invoke('get-backup-settings');
        const hasFolder = Boolean(settings && settings.backupFolder);
        const isAutoEnabled = Boolean(settings && settings.autoBackupEnabled);

        if (toggleAutoBackupCheckbox) {
            toggleAutoBackupCheckbox.checked = isAutoEnabled;
            toggleAutoBackupCheckbox.disabled = !hasFolder;
        }

        if (removeBackupFolderBtn) {
            removeBackupFolderBtn.style.display = hasFolder ? 'inline-block' : 'none';
        }

        if (selectBackupLocationBtn) {
            selectBackupLocationBtn.textContent = hasFolder ? 'Change Backup Folder' : 'Select Backup Folder';
        }

        if (backupFolderDisplay) {
            backupFolderDisplay.textContent = hasFolder
                ? `Backup folder: ${settings.backupFolder}`
                : 'Backup folder: Not configured (Safe AppData active)';
        }

        if (backupStatusDisplay || backupModalStatusDisplay) {
            let statusText = '';
            let statusColor = '#888';

            if (!hasFolder) {
                statusText = 'Safe AppData database active.';
                statusColor = '#888';
            } else if (!isAutoEnabled) {
                statusText = 'Automatic backup is paused / disabled.';
                statusColor = '#e0a000';
            } else if (settings.lastBackupTime) {
                const dateStr = new Date(settings.lastBackupTime).toLocaleString();
                statusText = `Last backup: ${dateStr}`;
                statusColor = '#00e054';
            } else {
                statusText = 'Automatic backup active (30s cooldown).';
                statusColor = '#888';
            }

            if (backupStatusDisplay) {
                backupStatusDisplay.textContent = statusText;
                backupStatusDisplay.style.color = statusColor;
            }
            if (backupModalStatusDisplay) {
                backupModalStatusDisplay.textContent = statusText;
                backupModalStatusDisplay.style.color = statusColor;
            }
        }
    } catch (_) { }
};

/**
 * Updates the backup status text in the Settings modal when events fire
 */
const updateBackupUI = (data) => {
    let statusText = '';
    let statusColor = '#888';

    if (data.status === 'pending') {
        statusText = 'Automatic backup pending (30s cooldown)...';
        statusColor = '#e0a000';
    } else if (data.status === 'in-progress') {
        statusText = 'Saving backup to folder...';
        statusColor = '#00a0e0';
    } else if (data.status === 'success') {
        const dateStr = data.lastBackupTime ? new Date(data.lastBackupTime).toLocaleString() : 'Just now';
        statusText = `Last backup: ${dateStr}`;
        statusColor = '#00e054';
    } else if (data.status === 'disabled' || data.status === 'removed') {
        statusText = data.message || 'Automatic backup turned off.';
        statusColor = '#e0a000';
        refreshBackupUI();
    } else if (data.status === 'error') {
        statusText = `Backup failed: ${data.message || 'Error'}`;
        statusColor = '#e04040';
    }

    if (backupStatusDisplay) {
        backupStatusDisplay.textContent = statusText;
        backupStatusDisplay.style.color = statusColor;
    }
    if (backupModalStatusDisplay) {
        backupModalStatusDisplay.textContent = statusText;
        backupModalStatusDisplay.style.color = statusColor;
    }
};

/**
 * Shows a non-blocking native confirmation dialog via Electron IPC.
 * @param {Object} options
 * @returns {Promise<boolean>}
 */
const showConfirmDialog = async (options) => {
    return Boolean(await window.electronAPI.invoke('show-confirm-dialog', options));
};

/**
 * Handles toggling automatic backup on or off
 */
const handleToggleAutoBackup = async (event) => {
    const isChecked = event.target.checked;
    if (!isChecked) {
        const deleteFile = await showConfirmDialog({
            title: 'Disable Automatic Backup',
            message: 'Automatic backup disabled.',
            detail: 'Would you also like to delete the existing backup file (movies-backup.db) from your backup folder?',
            confirmLabel: 'Delete File',
            cancelLabel: 'Keep Archive'
        });
        await window.electronAPI.invoke('toggle-auto-backup', false, deleteFile);
        showMessage(deleteFile ? 'Auto-backup disabled and backup file deleted.' : 'Auto-backup disabled (backup file preserved).', 'info');
    } else {
        await window.electronAPI.invoke('toggle-auto-backup', true, false);
        showMessage('Automatic backup enabled.', 'success');
    }
    await refreshBackupUI();
};

/**
 * Handles removing the configured backup folder
 */
const handleRemoveBackupFolder = async () => {
    const deleteFile = await showConfirmDialog({
        title: 'Disconnect Backup Folder',
        message: 'Disconnect backup folder?',
        detail: 'Would you also like to delete the existing backup file (movies-backup.db) from that folder?',
        confirmLabel: 'Delete File',
        cancelLabel: 'Keep Archive'
    });
    const result = await window.electronAPI.invoke('remove-backup-folder', deleteFile);
    if (result && result.success) {
        showMessage(deleteFile ? 'Backup folder removed and backup file deleted.' : 'Backup folder disconnected (backup file preserved).', 'info');
        await refreshBackupUI();
    }
};

/**
 * Handles exporting a one-time database snapshot
 */
const handleExportSnapshot = async () => {
    if (exportSnapshotBtn) {
        exportSnapshotBtn.disabled = true;
    }
    try {
        const result = await window.electronAPI.invoke('export-database');
        if (result && result.success) {
            showMessage('Database snapshot exported successfully!', 'success');
        } else if (result && result.error) {
            showMessage(`Export failed: ${result.error}`, 'error');
        }
    } finally {
        if (exportSnapshotBtn) {
            exportSnapshotBtn.disabled = false;
        }
    }
};

/**
 * Handles selecting a backup folder
 */
const handleSelectBackupLocation = async () => {
    const result = await window.electronAPI.invoke('select-backup-location');
    if (result && result.success) {
        showMessage('Backup folder set! Initial backup created successfully.', 'success');
        await refreshBackupUI();
    } else if (result && result.error) {
        showMessage(`Failed to set backup folder: ${result.error}`, 'error');
    }
};

/**
 * Handles manual backup trigger
 */
const handleBackupNow = async () => {
    if (backupNowBtn) {
        backupNowBtn.disabled = true;
        backupNowBtn.textContent = 'Backing up...';
    }
    const result = await window.electronAPI.invoke('trigger-backup-now');
    if (backupNowBtn) {
        backupNowBtn.disabled = false;
        backupNowBtn.textContent = 'Backup Now';
    }
    if (result && result.success) {
        showMessage('Backup completed successfully!', 'success');
        await refreshBackupUI();
    } else {
        showMessage(`Backup failed: ${(result && result.error) || 'No backup folder configured'}`, 'error');
    }
};

/**
 * Handles restoring the database from a backup file
 */
const handleRestoreBackup = async () => {
    const confirmed = await showConfirmDialog({
        title: 'Restore Database Backup',
        message: 'Restore from backup?',
        detail: 'Restoring a backup will replace your current database with the selected backup file. Continue?',
        confirmLabel: 'Restore',
        cancelLabel: 'Cancel',
        type: 'warning'
    });
    if (!confirmed) return;

    const result = await window.electronAPI.invoke('restore-from-backup');
    if (result && result.success) {
        showMessage('Database restored successfully from backup!', 'success');
        await loadApp();
    } else if (result && result.error) {
        showMessage(`Restore failed: ${result.error}`, 'error');
    }
};

/**
 * Handles show posters button click - opens poster grid
 */
const handleShowPosters = async () => {
    const movieToAdd = MovieModel.getMovieToAdd();
    if (!movieToAdd || !movieToAdd.id) {
        showMessage('No movie selected or TMDB ID missing.', 'error');
        return;
    }

    // Reuse posters if already fetched for this movie during this session
    if (movieToAdd._availablePosters && movieToAdd._availablePosters.length > 0) {
        ModalManager.push('poster', {
            posters: movieToAdd._availablePosters,
            callback: (selectedPath) => {
                movieToAdd.customPoster = selectedPath;
                ModalView.setCustomPosterInput(selectedPath);
            }
        });
        return;
    }

    if (showPostersBtn) {
        showPostersBtn.disabled = true;
        showPostersBtn.textContent = 'Fetching...';
    }

    try {
        const posters = await ApiService.getAllPosters(movieToAdd.id, showMessage);
        if (posters && posters.length > 0) {
            movieToAdd._availablePosters = posters;
            ModalManager.push('poster', {
                posters: posters,
                callback: (selectedPath) => {
                    movieToAdd.customPoster = selectedPath;
                    ModalView.setCustomPosterInput(selectedPath);
                }
            });
        }
    } finally {
        if (showPostersBtn) {
            showPostersBtn.disabled = false;
            showPostersBtn.textContent = 'Fetch Poster';
        }
    }
};

/**
 * Applies the selected UI theme stylesheet ('modern' Obsidian Studio or 'classic').
 * @param {'modern'|'classic'} theme
 */
export const applyUiTheme = (theme) => {
    const normalized = theme === 'classic' ? 'classic' : 'modern';
    document.body.dataset.theme = normalized;
    const linkEl = themeStylesheet || document.getElementById('theme-stylesheet');
    if (linkEl) {
        linkEl.setAttribute('href', normalized === 'classic' ? '../styles/style.classic.css' : '../styles/style.css');
    }
    if (uiThemeSelect) {
        uiThemeSelect.value = normalized;
    }
    if (bgColorPicker && !document.body.style.backgroundColor) {
        bgColorPicker.value = normalized === 'classic' ? '#14181C' : '#0D0F12';
    }
};

/**
 * Loads the application state and initializes the view
 */
export const loadApp = async () => {
    const elements = {
        searchInput: document.getElementById('search-input'),
        searchBtn: document.getElementById('search-btn')
    };

    // Critical path: load movie library and custom background color in parallel
    const [apiKey, appSettings] = await Promise.all([
        MovieModel.loadState(showMessage, elements),
        window.electronAPI.invoke('get-app-settings').catch(() => ({}))
    ]);

    if (apiKey) {
        ApiService.setApiKey(apiKey);
    }

    applyUiTheme(appSettings && appSettings.uiTheme ? appSettings.uiTheme : 'modern');

    if (appSettings && appSettings.customBgColor) {
        document.body.style.backgroundColor = appSettings.customBgColor;
        if (bgColorPicker) {
            bgColorPicker.value = appSettings.customBgColor;
        }
    }

    // Paint visible movie cards immediately; populate hidden filter dropdowns & settings after first paint
    refreshView();

    // Defer non-critical hidden filter dropdowns, settings, updater, rating dropdown, and backup UI hydration
    const hydrateNonCriticalUI = async () => {
        FilterController.refreshFilters();
        initCustomRatingDropdown();

        const [isDev, version, isPackaged] = await Promise.all([
            window.electronAPI.invoke('is-dev').catch(() => false),
            appVersionText ? window.electronAPI.invoke('get-app-version').catch(() => null) : Promise.resolve(null),
            appVersionText ? window.electronAPI.invoke('is-packaged').catch(() => false) : Promise.resolve(false)
        ]);

        const saveLocBtn = document.getElementById('select-save-location-btn');
        if (isDev && saveLocBtn) {
            saveLocBtn.disabled = true;
            saveLocBtn.textContent = 'Save Location (Fixed in Dev)';
            saveLocBtn.title = 'Save location is hardcoded in development mode.';
            saveLocBtn.style.opacity = '0.5';
            saveLocBtn.style.cursor = 'not-allowed';
        }

        if (appVersionText && version !== null) {
            if (!isPackaged) {
                appVersionText.textContent = `Version: main`;
                if (checkUpdateBtn) checkUpdateBtn.style.display = 'none';
                if (updateStatusText) updateStatusText.textContent = 'Auto-update is disabled in development mode.';
            } else {
                appVersionText.textContent = `Version: ${version}`;
            }
        }

        await refreshBackupUI();
    };

    if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => { hydrateNonCriticalUI(); });
    } else {
        hydrateNonCriticalUI();
    }
};
