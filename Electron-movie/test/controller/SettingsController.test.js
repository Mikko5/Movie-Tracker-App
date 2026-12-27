/**
 * Tests for SettingsController - Themes, background color, backups, and auto-updater
 */

jest.mock('../../src/controller/ModalManager.js', () => ({
    push: jest.fn(),
    pop: jest.fn()
}));

jest.mock('../../src/view/UIHelpers.js', () => ({
    showMessage: jest.fn()
}));

import * as SettingsController from '../../src/controller/SettingsController.js';
import * as ModalManager from '../../src/controller/ModalManager.js';
import { showMessage } from '../../src/view/UIHelpers.js';

describe('SettingsController', () => {
    let uiThemeSelect;
    let themeStylesheet;
    let bgColorPicker;
    let resetBgColorBtn;
    let settingsBtn;
    let openBackupModalBtn;
    let restoreBackupBtn;
    let onReload;

    beforeEach(() => {
        jest.clearAllMocks();
        document.body.innerHTML = '';
        document.body.style.backgroundColor = '';
        delete document.body.dataset.theme;

        themeStylesheet = document.createElement('link');
        themeStylesheet.id = 'theme-stylesheet';
        themeStylesheet.setAttribute('href', '../styles/style.css');
        document.head.appendChild(themeStylesheet);

        uiThemeSelect = document.createElement('select');
        uiThemeSelect.innerHTML = '<option value="modern">Modern</option><option value="classic">Classic</option>';

        bgColorPicker = document.createElement('input');
        bgColorPicker.type = 'color';
        bgColorPicker.value = '#0D0F12';

        resetBgColorBtn = document.createElement('button');
        settingsBtn = document.createElement('button');
        openBackupModalBtn = document.createElement('button');
        restoreBackupBtn = document.createElement('button');

        onReload = jest.fn().mockResolvedValue(undefined);

        SettingsController.initSettingsController({
            settingsBtn,
            openBackupModalBtn,
            restoreBackupBtn,
            uiThemeSelect,
            themeStylesheet,
            bgColorPicker,
            resetBgColorBtn
        }, onReload);

        SettingsController.setupEventListeners();
    });

    test('opens settings and backup modals through ModalManager', () => {
        settingsBtn.click();
        expect(ModalManager.push).toHaveBeenCalledWith('settings');

        openBackupModalBtn.click();
        expect(ModalManager.push).toHaveBeenCalledWith('backup');
    });

    test('applies UI theme and persists selection', async () => {
        window.electronAPI.invoke.mockResolvedValue({ success: true });

        uiThemeSelect.value = 'classic';
        uiThemeSelect.dispatchEvent(new Event('change'));
        await Promise.resolve();

        expect(document.body.dataset.theme).toBe('classic');
        expect(themeStylesheet.getAttribute('href')).toBe('../styles/style.classic.css');
        expect(window.electronAPI.invoke).toHaveBeenCalledWith('set-app-settings', { uiTheme: 'classic' });
    });

    test('applies custom background color and resets cleanly', async () => {
        window.electronAPI.invoke.mockResolvedValue({ success: true });

        SettingsController.applyAppSettings({ uiTheme: 'modern', customBgColor: '#112233' });
        expect(document.body.style.backgroundColor).toBe('rgb(17, 34, 51)');

        resetBgColorBtn.click();
        await Promise.resolve();

        expect(document.body.style.backgroundColor).toBe('');
        expect(window.electronAPI.invoke).toHaveBeenCalledWith('set-app-settings', { customBgColor: null });
    });

    test('triggers data reload callback after successful database restore', async () => {
        window.electronAPI.invoke.mockImplementation((channel) => {
            if (channel === 'show-confirm-dialog') return Promise.resolve(true);
            if (channel === 'restore-from-backup') return Promise.resolve({ success: true });
            return Promise.resolve(null);
        });

        restoreBackupBtn.click();
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(showMessage).toHaveBeenCalledWith('Database restored successfully from backup!', 'success');
        expect(onReload).toHaveBeenCalled();
    });
});
