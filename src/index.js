if (require('electron-squirrel-startup')) {
    process.exit(0);
}

const fs = require('node:fs/promises');
const { app, BrowserWindow, shell, dialog, ipcMain: electronIpcMain, Tray, Menu, nativeImage, globalShortcut, clipboard } = require('electron');
const {
    createWindow,
    updateGlobalShortcuts,
    getDefaultKeybinds,
    restoreWindow,
    hideWindow,
    reassertContentProtection,
    applyOverlayDisplay,
    applyMinimumWindowSize,
    applyWindowFocusability,
} = require('./utils/window');
const { setupGeminiIpcHandlers, stopMacOSAudioCapture, sendToRenderer } = require('./utils/gemini');
const storage = require('./storage');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const execFileAsync = promisify(execFile);
const { pathToFileURL } = require('node:url');
const { createAppIpc } = require('./utils/app-ipc');
const entryUrl = pathToFileURL(path.join(__dirname, 'index.html')).href;
const externalLinks = new Set(['https://github.com/liu-qingyuan/desknote', 'https://aistudio.google.com/apikey', 'https://console.groq.com/keys']);

const geminiSessionRef = { current: null };
let mainWindow = null;
let statusTray = null;
let activeView = 'main';
const ipcMain = createAppIpc(electronIpcMain, () => mainWindow, entryUrl);

function createMainWindow() {
    mainWindow = createWindow(sendToRenderer, geminiSessionRef, ipcMain, entryUrl);
    return mainWindow;
}

function getAppControls() {
    const keys = { ...getDefaultKeybinds(), ...storage.getKeybinds() };
    const shortcut = action => ({ key: keys[action] || '', registered: !!keys[action] && globalShortcut.isRegistered(keys[action]) });
    return {
        menuBarVisible: !!statusTray,
        // toggleVisibility is a quiet show/hide toggle (no focus, no click-through change), not a "restore" that brings the
        // window forward. It is still the only way back once the menu-bar icon is hidden, so the icon cannot be hidden unless it
        // is registered. The `restore` field name is kept for the renderer's appControlKey('restore').
        restore: shortcut('toggleVisibility'),
        toggleMenuBar: shortcut('toggleMenuBarIcon'),
        quit: shortcut('quitApplication'),
        warning:
            storage.getPreferences().showMenuBarIcon === false && !shortcut('toggleVisibility').registered
                ? '恢复快捷键未注册，暂时保留菜单栏图标。'
                : '',
    };
}

function publishAppControls() {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('app-controls-changed', getAppControls());
}

function restoreMainWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
    restoreWindow(mainWindow);
}

function setMenuBarVisible(visible, persist = false) {
    if (process.platform !== 'darwin') return { success: false, error: '仅 macOS 支持菜单栏图标。' };
    if (!visible && !getAppControls().restore.registered)
        return { success: false, error: '恢复窗口的快捷键未注册，已保留菜单栏图标；请先在设置修改快捷键。' };
    if (visible && !statusTray) {
        const icon = nativeImage.createFromPath(require('node:path').join(__dirname, 'assets/desk-note.png')).resize({ width: 18, height: 18 });
        statusTray = new Tray(icon);
        statusTray.setToolTip('Desknote');
        const english = storage.getPreferences().uiLanguage === 'en';
        statusTray.setContextMenu(
            Menu.buildFromTemplate([
                { label: english ? 'Show window' : '显示主窗口', click: restoreMainWindow },
                {
                    label: english ? 'Hide window' : '隐藏窗口',
                    click: () => {
                        if (mainWindow && !mainWindow.isDestroyed()) hideWindow(mainWindow);
                    },
                },
                { label: english ? 'Hide menu-bar icon' : '隐藏菜单栏图标', click: () => setMenuBarVisible(false, true) },
                { type: 'separator' },
                { label: english ? 'Quit' : '退出', click: () => app.quit() },
            ])
        );
    } else if (!visible && statusTray) {
        statusTray.destroy();
        statusTray = null;
    }
    if (persist) storage.updatePreference('showMenuBarIcon', visible);
    publishAppControls();
    return { success: true, ...getAppControls() };
}

function setupMacMenuBar() {
    if (process.platform !== 'darwin') return;
    app.setActivationPolicy('accessory');
    app.dock.hide();
    if (storage.getPreferences().showMenuBarIcon !== false) setMenuBarVisible(true);
}

app.on('toggle-menu-bar-icon', () => setMenuBarVisible(!statusTray, true));
app.on('application-shortcuts-updated', () => {
    if (process.platform !== 'darwin') return;
    const wanted = storage.getPreferences().showMenuBarIcon !== false;
    if (!setMenuBarVisible(wanted).success) setMenuBarVisible(true);
});

app.whenReady().then(async () => {
    // Initialize storage (checks version, resets if needed)
    storage.initializeStorage();

    // Trigger screen recording permission prompt on macOS if not already granted
    if (process.platform === 'darwin' && storage.getPreferences().providerMode !== 'subscription') {
        const { desktopCapturer } = require('electron');
        desktopCapturer.getSources({ types: ['screen'] }).catch(() => {});
    }

    createMainWindow();
    setupMacMenuBar();
    // Content protection was set when the window was created, but setupMacMenuBar() then switches the activation policy
    // (setActivationPolicy('accessory') + app.dock.hide()), which can make WindowServer reset the window's sharingType on
    // macOS. Push the protection state again now that the policy change is done.
    reassertContentProtection(mainWindow);
    setupGeminiIpcHandlers(geminiSessionRef, ipcMain);
    require('./utils/storage-ipc')({
        ipcMain,
        storage,
        getWindow: () => mainWindow,
        getDefaultKeybinds,
        applyKeybinds: keybinds => updateGlobalShortcuts(keybinds, mainWindow, sendToRenderer, geminiSessionRef),
        onPreferenceUpdated: key => {
            if (key === 'overlayDisplayId') applyOverlayDisplay(mainWindow);
            if (key === 'nonFocusableSession') applyWindowFocusability(mainWindow);
            if (key === 'uiScale') applyMinimumWindowSize(mainWindow);
            // 代码输入跟随开关：关掉后立即停掉当前跟随并清两端高亮，重开时重新接上最新一轮答案。
            if (key === 'codeFollow') require('./utils/gemini').applyCodeFollowPreference();
        },
    });
    setupGeneralIpcHandlers();
    // 手机提词服务默认开启：重启（Cmd+Shift+R 或重开 app）后服务自动就在，手机提词页用同一个长效令牌
    // 自己重连，不用先回主页点一次按钮。用户手动点过「停止」则记在 config 里，下次启动不自动起。
    if (storage.getConfig().teleprompterEnabled !== false) {
        require('./utils/teleprompter')
            .startTeleprompter()
            .catch(error => console.warn('[Teleprompter] auto start failed:', error));
    }
});

app.on('window-all-closed', () => {
    stopMacOSAudioCapture();
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('before-quit', () => {
    require('./utils/teleprompter').stopTeleprompter();
    statusTray?.destroy();
    statusTray = null;
    stopMacOSAudioCapture();
    require('./utils/localai').closeLocalSession();
    require('./utils/subscription').closeLocalSession();
});

app.on('activate', () => restoreMainWindow());

function setupGeneralIpcHandlers() {
    const phone = require('./utils/teleprompter');
    // 悬停读词缓存：同一单词只合成一次 WAV，避免反复调用 macOS `say`。
    const synthesizedWordCache = new Map();
    ipcMain.on('view-changed', (_event, view) => {
        activeView = view;
    });
    phone.setCommandHandler(action => {
        if (activeView !== 'assistant') return;
        const channel = { screenshot: 'session-next-step', 'screenshot-to-cache': 'question-capture-add', 'end-session': 'phone-end-session' }[
            action
        ];
        if (channel) sendToRenderer(channel);
    });
    ipcMain.handle('clipboard-write-text', (_event, text) => {
        if (typeof text !== 'string' || text.length > 1000000) return false;
        clipboard.writeText(text);
        return true;
    });
    // 悬停读词：用 macOS `say` 合成一个单词的 WAV，返回 data URL 供渲染层 setSinkId 到指定输出设备。
    ipcMain.handle('synthesize-word', async (_event, word) => {
        try {
            if (process.platform !== 'darwin') return null;
            if (typeof word !== 'string' || !/^[A-Za-z'-]{1,64}$/.test(word)) return null;
            const cached = synthesizedWordCache.get(word);
            if (cached) return cached;
            const tmp = path.join(os.tmpdir(), `desknote-word-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.wav`);
            await execFileAsync('/usr/bin/say', ['-v', 'Samantha', '--file-format=WAVE', '--data-format=LEI16@22050', '-o', tmp, word]);
            const buffer = await fs.readFile(tmp);
            await fs.unlink(tmp).catch(() => {});
            const dataUrl = `data:audio/wav;base64,${buffer.toString('base64')}`;
            if (synthesizedWordCache.size >= 300) {
                const oldest = synthesizedWordCache.keys().next().value;
                synthesizedWordCache.delete(oldest);
            }
            synthesizedWordCache.set(word, dataUrl);
            return dataUrl;
        } catch {
            return null;
        }
    });
    ipcMain.handle('phone:status', () => phone.getStatus());
    ipcMain.handle('phone:start', () => {
        storage.updateConfig('teleprompterEnabled', true);
        return phone.startTeleprompter();
    });
    ipcMain.handle('phone:stop', async () => {
        storage.updateConfig('teleprompterEnabled', false);
        phone.stopTeleprompter();
        return phone.getStatus();
    });
    ipcMain.handle('phone:renew-code', () => phone.regenerateCode());
    ipcMain.handle('knowledge:get-directory', () => storage.getPreferences().knowledgeDir || '');
    ipcMain.handle('knowledge:choose-directory', async () => {
        const result = await dialog.showOpenDialog(mainWindow, { title: '选择 Markdown 知识库', properties: ['openDirectory'] });
        if (result.canceled || !result.filePaths[0]) return null;
        const directory = result.filePaths[0];
        if (!storage.updatePreference('knowledgeDir', directory)) throw new Error('无法保存知识库目录。');
        return directory;
    });
    ipcMain.handle('knowledge:clear-directory', () => storage.updatePreference('knowledgeDir', ''));

    ipcMain.handle('storage:import-history', async event => {
        if (event.sender !== mainWindow?.webContents) return { imported: 0, failed: 0 };
        const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
            title: '导入会话历史',
            properties: ['openFile', 'multiSelections'],
            filters: [{ name: '会话 JSON', extensions: ['json'] }],
        });
        let imported = 0;
        let failed = 0;
        for (const file of canceled ? [] : filePaths.slice(0, 100)) {
            try {
                const stats = await fs.stat(file);
                if (!stats.isFile() || stats.size > 10 * 1024 * 1024) throw new Error('会话文件过大。');
                const data = await fs.readFile(file, 'utf8');
                storage.importSessionDocument(JSON.parse(data.replace(/^\uFEFF/, '')));
                imported++;
            } catch {
                failed++;
            }
        }
        return { imported, failed: failed + (canceled ? 0 : Math.max(0, filePaths.length - 100)) };
    });

    ipcMain.handle('subscription-model-list', async event => {
        if (event.sender !== mainWindow?.webContents) return { error: '无权读取订阅模型。' };
        try {
            const { getSubscriptionModels } = require('./utils/subscription-core');
            const models = await getSubscriptionModels(storage.getPreferences().codexExecutable || undefined);
            return { models };
        } catch (error) {
            return { error: error.message };
        }
    });
    ipcMain.handle('get-app-controls', event => (event.sender === mainWindow?.webContents ? getAppControls() : { error: '无权读取应用控制状态。' }));
    ipcMain.handle('set-menu-bar-visible', (event, visible) => {
        if (event.sender !== mainWindow?.webContents || typeof visible !== 'boolean') return { success: false, error: '无效的菜单栏设置请求。' };
        return setMenuBarVisible(visible, true);
    });
    require('./utils/media-permissions')({
        ipcMain,
        mainWindow,
        storage,
        shell,
        systemPreferences: require('electron').systemPreferences,
        platform: process.platform,
        systemVersion: process.platform === 'darwin' ? process.getSystemVersion() : '',
    });
    ipcMain.handle('media-access-status', async (event, type, request = false) => {
        if (event.sender !== mainWindow?.webContents || !['microphone', 'screen'].includes(type)) return { status: 'restricted' };
        const { systemPreferences } = require('electron');
        let status = process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus(type) : 'granted';
        if (type === 'microphone' && request === true && status === 'not-determined') {
            await systemPreferences.askForMediaAccess('microphone');
            status = systemPreferences.getMediaAccessStatus('microphone');
        }
        const state = { timestamp: Date.now(), type, status, processId: process.pid, executable: process.execPath };
        await require('node:fs').promises.writeFile(
            require('node:path').join(storage.getConfigDir(), 'media-access.json'),
            JSON.stringify(state, null, 2)
        );
        return { status };
    });

    // One overwritten numeric snapshot: no audio, transcripts, keys or arbitrary destination paths.
    let lastCaptureDiagnostic = {};
    let diagnosticWrite = Promise.resolve();
    ipcMain.handle('microphone-diagnostics', (event, data) => {
        if (event.sender !== mainWindow?.webContents || !data || typeof data !== 'object') return { success: false };
        const snapshot = { ...lastCaptureDiagnostic, timestamp: Date.now(), processId: process.pid };
        if (process.platform === 'darwin') {
            const { systemPreferences } = require('electron');
            snapshot.microphonePermission = systemPreferences.getMediaAccessStatus('microphone');
            snapshot.screenPermission = systemPreferences.getMediaAccessStatus('screen');
        }
        for (const key of ['rms', 'peakRms', 'frames', 'samples']) {
            if (Number.isFinite(data[key]) && data[key] >= 0)
                snapshot[key] = Math.min(data[key], key === 'rms' || key === 'peakRms' ? 1 : Number.MAX_SAFE_INTEGER);
        }
        for (const key of ['deviceLabel', 'state', 'contextState', 'processing']) {
            if (typeof data[key] === 'string') snapshot[key] = data[key].slice(0, 256);
        }
        if (typeof data.muted === 'boolean') snapshot.muted = data.muted;
        lastCaptureDiagnostic = snapshot;
        const contents = JSON.stringify(snapshot, null, 2);
        const destination = require('node:path').join(storage.getConfigDir(), 'microphone-capture.json');
        diagnosticWrite = diagnosticWrite.catch(() => {}).then(() => require('node:fs').promises.writeFile(destination, contents));
        return diagnosticWrite.then(() => ({ success: true }));
    });

    ipcMain.handle('get-app-version', async () => {
        return app.getVersion();
    });

    ipcMain.handle('quit-application', async event => {
        try {
            stopMacOSAudioCapture();
            app.quit();
            return { success: true };
        } catch (error) {
            console.error('Error quitting application:', error);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('open-external', async (_event, url) => {
        if (!externalLinks.has(url)) return { success: false, error: '此应用不支持打开该链接。' };
        try {
            await shell.openExternal(url);
            return { success: true };
        } catch (error) {
            console.error('Error opening external URL:', error);
            return { success: false, error: error.message };
        }
    });
}
