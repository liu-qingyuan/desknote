'use strict';

// Focused checks for the selectable speech output device (hover word reading):
// a new `speechOutputDeviceId` preference, a settings-page dropdown + refresh,
// a main-process `synthesize-word` IPC (macOS `say` + WAV data URL + cache), and
// the AssistantView path that plays through the chosen sink via setSinkId.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('storage default includes speechOutputDeviceId as an empty string', () => {
    const source = read('src/storage.js');
    assert.match(source, /speechOutputDeviceId: ''/);
});

test('storage-ipc whitelists speechOutputDeviceId as a text preference', () => {
    const source = read('src/utils/storage-ipc.js');
    assert.match(source, /speechOutputDeviceId/);
});

test('storage-ipc accepts a string speechOutputDeviceId and rejects a non-string', async () => {
    const setupIpc = require('../src/utils/storage-ipc');
    const handlers = new Map();
    const calls = [];
    const frame = {};
    const contents = { mainFrame: frame };
    const storage = {
        getPreferences: () => ({ speechOutputDeviceId: 'dev-1', uiLanguage: 'zh-CN' }),
        updatePreference: (key, value) => (calls.push([key, value]), true),
    };
    setupIpc({ ipcMain: { handle: (name, fn) => handlers.set(name, fn) }, storage, getWindow: () => ({ webContents: contents }) });
    const event = { sender: contents, senderFrame: frame };
    const invoke = (name, ...args) => handlers.get('storage:' + name)(event, ...args);
    assert.deepEqual(invoke('get-preferences'), { success: true, data: { speechOutputDeviceId: 'dev-1', uiLanguage: 'zh-CN' } });
    assert.deepEqual(invoke('update-preference', 'speechOutputDeviceId', 'dev-2'), { success: true });
    assert.equal(invoke('update-preference', 'speechOutputDeviceId', 42).success, false);
    assert.deepEqual(calls, [['speechOutputDeviceId', 'dev-2']]);
});

test('CustomizeView exposes outputDevices and speechOutputDeviceId state', () => {
    const source = read('src/components/views/CustomizeView.js');
    assert.match(source, /outputDevices: \{ state: true \}/);
    assert.match(source, /speechOutputDeviceId: \{ state: true \}/);
});

test('CustomizeView loads the saved speechOutputDeviceId and enumerates output devices', () => {
    const source = read('src/components/views/CustomizeView.js');
    assert.match(source, /this\.speechOutputDeviceId = prefs\.speechOutputDeviceId \|\| '';/);
    assert.match(source, /async refreshOutputDevices\(\) \{[\s\S]*?navigator\.mediaDevices\.enumerateDevices\(\)/);
    assert.match(source, /device\.kind === 'audiooutput'/);
    assert.match(source, /void this\.refreshOutputDevices\(\);/);
});

test('CustomizeView renders the output device select with the default option and refresh button', () => {
    const source = read('src/components/views/CustomizeView.js');
    assert.match(source, /id="speechOutputDevice"/);
    assert.match(source, /<option value="" \.selected=\$\{!this\.speechOutputDeviceId\}>/);
    assert.match(source, /this\.t\('跟随系统默认输出'\)/);
    assert.match(source, /\$\{this\.outputDevices\.map\(device =>/);
    assert.match(source, /@click=\$\{this\.refreshOutputDevices\}/);
    assert.match(source, /this\.t\('刷新输出设备'\)/);
    assert.match(source, /updatePreference\('speechOutputDeviceId', this\.speechOutputDeviceId\)/);
});

test('localized-element provides zh/en copy for the speech output device controls', () => {
    const source = read('src/utils/localized-element.js');
    assert.match(source, /朗读输出设备: 'Speech output device'/);
    assert.match(source, /跟随系统默认输出: 'Follow system default output'/);
    assert.match(source, /刷新输出设备: 'Refresh output devices'/);
    assert.match(source, /保存的输出设备当前不可用，请重新选择': 'Saved output device is unavailable; select another'/);
});

test('preload exposes synthesizeWord through the deskNoteAudio bridge', () => {
    const source = read('src/preload.js');
    assert.match(source, /synthesizeWord: word => ipcRenderer\.invoke\('synthesize-word', word\)/);
});

test('index.js registers synthesize-word and guards it to macOS single words', () => {
    const source = read('src/index.js');
    assert.match(source, /ipcMain\.handle\('synthesize-word'/);
    assert.match(source, /process\.platform !== 'darwin'/);
    assert.match(source, /\/\^\[A-Za-z'-\]\{1,64\}\$/);
    assert.match(source, /\/usr\/bin\/say/);
    assert.match(source, /LEI16@22050/);
    assert.match(source, /const synthesizedWordCache = new Map\(\);/);
    assert.match(source, /synthesizedWordCache\.size >= 300/);
});

test('DesknoteApp tracks and passes speechOutputDeviceId to assistant-view', () => {
    const source = read('src/components/app/DesknoteApp.js');
    assert.match(source, /_speechOutputDeviceId: \{ state: true \}/);
    assert.match(source, /this\._speechOutputDeviceId = prefs\.speechOutputDeviceId \|\| '';/);
    assert.match(source, /\.speechOutputDeviceId=\$\{this\._speechOutputDeviceId\}/);
});

test('AssistantView exposes speechOutputDeviceId and prefers setSinkId playback', () => {
    const source = read('src/components/views/AssistantView.js');
    assert.match(source, /speechOutputDeviceId: \{ type: String \}/);
    assert.match(source, /await audio\.setSinkId\(this\.speechOutputDeviceId\)/);
    assert.match(source, /window\.deskNoteAudio\?\.synthesizeWord\?\.\(word\)/);
});
