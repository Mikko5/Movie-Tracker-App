/**
 * SettingsController - Manages Settings modal, Backup & Storage Manager,
 * UI Themes, custom background color, and Auto-Updater logic.
 */

import * as ModalManager from './ModalManager.js';
import { showMessage } from '../view/UIHelpers.js';

let settingsBtn = null;
let settingsCloseBtn = null;
let selectSaveLocationBtn = null;
let openBackupModalBtn = null;
let backupCloseBtn = null;
let selectBackupLocationBtn = null;
let backupNowBtn = null;
let removeBackupFolderBtn = null;
let toggleAutoBackupCheckbox = null;
let exportSnapshotBtn = null;
let restoreBackupBtn = null;
let backupFolderDisplay = null;
let backupStatusDisplay = null;
let backupModalStatusDisplay = null;
let uiThemeSelect = null;
let themeStylesheet = null;
let bgColorPicker = null;
let resetBgColorBtn = null;
let appVersionText = null;
let checkUpdateBtn = null;
let downloadUpdateBtn = null;
let installUpdateBtn = null;
let updateStatusText = null;
let onDataReloadCallback = null;

/**
 * Initializes SettingsController with DOM elements and reload callback.
 * @param {Object} elements
 * @param {Function} [onDataReload] - Callback invoked when database is restored or save location changes
 */
export const initSettingsController = (elements, onDataReload = null) => {
    settingsBtn = elements.settingsBtn;
    settingsCloseBtn = elements.settingsCloseBtn;
    selectSaveLocationBtn = elements.selectSaveLocationBtn;
    openBackupModalBtn = elements.openBackupModalBtn;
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
    uiThemeSelect = elements.uiThemeSelect;
    themeStylesheet = elements.themeStylesheet;
    bgColorPicker = elements.bgColorPicker;
    resetBgColorBtn = elements.resetBgColorBtn;
    appVersionText = elements.appVersionText;
    checkUpdateBtn = elements.checkUpdateBtn;
    downloadUpdateBtn = elements.downloadUpdateBtn;
    installUpdateBtn = elements.installUpdateBtn;
    updateStatusText = elements.updateStatusText;
    onDataReloadCallback = onDataReload;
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
 * Applies saved theme and custom background color from app settings.
 * @param {Object} appSettings
 */
export const applyAppSettings = (appSettings = {}) => {
    applyUiTheme(appSettings && appSettings.uiTheme ? appSettings.uiTheme : 'modern');

    if (appSettings && appSettings.customBgColor) {
        document.body.style.backgroundColor = appSettings.customBgColor;
        if (bgColorPicker) {
            bgColorPicker.value = appSettings.customBgColor;
        }
    }
};

const showConfirmDialog = async (options) => {
    return Boolean(await window.electronAPI.invoke('show-confirm-dialog', options));
};

/**
 * Updates the Settings & Backup modal UI with current backup information.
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

const handleSelectSaveLocation = async () => {
    const result = await window.electronAPI.invoke('select-save-location');
    if (result && result.success) {
        showMessage('Save location updated successfully!', 'success');
        if (onDataReloadCallback) await onDataReloadCallback();
    }
};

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

const handleExportSnapshot = async () => {
    if (exportSnapshotBtn) exportSnapshotBtn.disabled = true;
    try {
        const result = await window.electronAPI.invoke('export-database');
        if (result && result.success) {
            showMessage('Database snapshot exported successfully!', 'success');
        } else if (result && result.error) {
            showMessage(`Export failed: ${result.error}`, 'error');
        }
    } finally {
        if (exportSnapshotBtn) exportSnapshotBtn.disabled = false;
    }
};

const handleSelectBackupLocation = async () => {
    const result = await window.electronAPI.invoke('select-backup-location');
    if (result && result.success) {
        showMessage('Backup folder set! Initial backup created successfully.', 'success');
        await refreshBackupUI();
    } else if (result && result.error) {
        showMessage(`Failed to set backup folder: ${result.error}`, 'error');
    }
};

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
        if (onDataReloadCallback) await onDataReloadCallback();
    } else if (result && result.error) {
        showMessage(`Restore failed: ${result.error}`, 'error');
    }
};

/**
 * Hydrates non-critical settings UI (dev mode state, version text, backup status).
 */
export const hydrateSettingsUI = async () => {
    const [isDev, version, isPackaged] = await Promise.all([
        window.electronAPI.invoke('is-dev').catch(() => false),
        appVersionText ? window.electronAPI.invoke('get-app-version').catch(() => null) : Promise.resolve(null),
        appVersionText ? window.electronAPI.invoke('is-packaged').catch(() => false) : Promise.resolve(false)
    ]);

    const saveLocBtn = selectSaveLocationBtn || document.getElementById('select-save-location-btn');
    if (isDev && saveLocBtn) {
        saveLocBtn.disabled = true;
        saveLocBtn.textContent = 'Save Location (Fixed in Dev)';
        saveLocBtn.title = 'Save location is hardcoded in development mode.';
        saveLocBtn.style.opacity = '0.5';
        saveLocBtn.style.cursor = 'not-allowed';
    }

    if (appVersionText && version !== null) {
        if (!isPackaged) {
            appVersionText.textContent = 'Version: main';
            if (checkUpdateBtn) checkUpdateBtn.style.display = 'none';
            if (updateStatusText) updateStatusText.textContent = 'Auto-update is disabled in development mode.';
        } else {
            appVersionText.textContent = `Version: ${version}`;
        }
    }

    await refreshBackupUI();
};

/**
 * Sets up all Settings, Backup, Theme, and Auto-Updater event listeners.
 */
export const setupEventListeners = () => {
    if (settingsBtn) {
        settingsBtn.addEventListener('click', () => ModalManager.push('settings'));
    }
    if (settingsCloseBtn) {
        settingsCloseBtn.addEventListener('click', () => ModalManager.pop());
    }

    if (selectSaveLocationBtn) {
        selectSaveLocationBtn.addEventListener('click', handleSelectSaveLocation);
    }

    if (openBackupModalBtn) {
        openBackupModalBtn.addEventListener('click', () => ModalManager.push('backup'));
    }
    if (backupCloseBtn) {
        backupCloseBtn.addEventListener('click', () => ModalManager.pop());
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

    if (window.electronAPI && window.electronAPI.onBackupStatus) {
        window.electronAPI.onBackupStatus((data) => {
            updateBackupUI(data);
        });
    }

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

    if (checkUpdateBtn) {
        checkUpdateBtn.addEventListener('click', () => {
            if (updateStatusText) updateStatusText.textContent = 'Checking for updates...';
            window.electronAPI.invoke('check-for-updates');
        });
    }

    if (downloadUpdateBtn) {
        downloadUpdateBtn.addEventListener('click', () => {
            if (updateStatusText) updateStatusText.textContent = 'Downloading update...';
            downloadUpdateBtn.style.display = 'none';
            window.electronAPI.invoke('download-update');
        });
    }

    if (installUpdateBtn) {
        installUpdateBtn.addEventListener('click', () => {
            window.electronAPI.invoke('quit-and-install');
        });
    }

    if (window.electronAPI && window.electronAPI.onUpdaterStatus) {
        window.electronAPI.onUpdaterStatus((data) => {
            if (!updateStatusText) return;

            switch (data.status) {
                case 'checking':
                    updateStatusText.textContent = 'Checking for updates...';
                    break;
                case 'available':
                    updateStatusText.textContent = `Update available: ${data.info.version}`;
                    if (checkUpdateBtn) checkUpdateBtn.style.display = 'none';
                    if (downloadUpdateBtn) downloadUpdateBtn.style.display = 'inline-block';
                    break;
                case 'not-available':
                    updateStatusText.textContent = 'App is up to date.';
                    break;
                case 'progress': {
                    const percent = data.progress.percent.toFixed(1);
                    updateStatusText.textContent = `Downloading... ${percent}%`;
                    break;
                }
                case 'downloaded':
                    updateStatusText.textContent = 'Update downloaded and ready to install.';
                    if (downloadUpdateBtn) downloadUpdateBtn.style.display = 'none';
                    if (installUpdateBtn) installUpdateBtn.style.display = 'inline-block';
                    break;
                case 'error':
                    updateStatusText.textContent = `Update error: ${data.error}`;
                    break;
            }
        });
    }
};
