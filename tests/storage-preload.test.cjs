const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

test('preload exposes settings and history but no credential or file read capability', async () => {
    const ipcRenderer = new EventEmitter();
    const writes = [];
    ipcRenderer.invoke = async (channel, ...args) => {
        writes.push([channel, ...args]);
        return { success: true, data: { uiLanguage: 'zh-CN' } };
    };
    const window = {};
    const contextBridge = { exposeInMainWorld: (name, value) => (window[name] = Object.freeze(value)) };
    vm.runInNewContext(fs.readFileSync(path.join(root, 'src/preload.js'), 'utf8'), {
        window,
        process: { platform: 'darwin' },
        require: () => ({ ipcRenderer, contextBridge }),
        console,
    });
    assert.ok(window.deskNoteStorage, 'named storage interface missing');
    const bridge = window.deskNoteStorage;
    assert.equal(bridge.getCredentials, undefined);
    assert.equal(bridge.getApiKey, undefined);
    assert.equal(bridge.getPath, undefined);
    assert.equal(bridge.invoke, undefined);
    assert.equal(bridge.saveSession, undefined);
    assert.equal((await bridge.getPreferences()).uiLanguage, 'zh-CN');
    ipcRenderer.emit('save-conversation-turn', {}, { sessionId: '123', fullHistory: [] });
    assert.deepEqual(JSON.parse(JSON.stringify(writes)), [['storage:get-preferences'], ['storage:save-session', '123', { conversationHistory: [] }]]);
});

const setupIpc = require('../src/utils/storage-ipc');

test('storage handlers project old data, reject private fields and nested senders, and preserve the stored session shape', async () => {
    const calls = [];
    const handlers = new Map();
    const frame = {};
    const contents = { mainFrame: frame };
    const storage = {
        getPreferences: () => ({ uiLanguage: 'en', codexExecutable: '/private/runtime', apiKey: 'INTERNAL', unknown: 'HIDDEN' }),
        getConfig: () => ({ layout: 'normal', configPath: '/private/prefs' }),
        getCredentials: () => ({ apiKey: 'INTERNAL', groqApiKey: '', cloudToken: 'INTERNAL' }),
        updatePreference: (key, value) => (calls.push(['pref', key, value]), true),
        setApiKey: value => (calls.push(['key', value]), true),
        getAllSessions: () => [{ sessionId: '123', createdAt: 123, messageCount: 1, customPrompt: '/internal', filePath: '/private/history' }],
        getSession: id => ({
            sessionId: id,
            createdAt: 123,
            filePath: '/private/history',
            conversationHistory: [{ timestamp: 123, transcription: '旧历史', ai_response: '旧答案', osPath: '/private/cache' }],
            screenAnalysisHistory: [],
        }),
        saveSession: (id, data) => (calls.push(['session', id, data]), true),
        setKeybinds: data => (calls.push(['keys', data]), true),
    };
    setupIpc({
        ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
        storage,
        getWindow: () => ({ webContents: contents }),
        getDefaultKeybinds: () => ({ nextStep: 'Cmd+Enter' }),
        applyKeybinds: keys => calls.push(['apply', keys]),
    });
    const event = { sender: contents, senderFrame: frame };
    const invoke = (name, ...args) => handlers.get('storage:' + name)(event, ...args);
    assert.deepEqual(invoke('get-preferences'), { success: true, data: { uiLanguage: 'en' } });
    assert.deepEqual(invoke('get-config'), { success: true, data: { layout: 'normal' } });
    assert.deepEqual(invoke('credential-status'), { success: true, data: { gemini: true, groq: false, answerApi: false, bailian: false, tencentAppId: false, tencentSecretId: false, tencentSecretKey: false } });
    assert.equal(handlers.has('storage:get-api-key'), false);
    assert.equal(handlers.has('storage:get-credentials'), false);
    assert.equal(handlers.get('storage:get-preferences')({ ...event, senderFrame: {} }).success, false);
    assert.equal(handlers.get('storage:get-preferences')({ ...event, sender: {} }).success, false);
    assert.equal(invoke('get-session', 'not-a-session').success, false);
    assert.equal(invoke('update-preference', 'codexExecutable', '/private/runtime').success, false);
    assert.equal(invoke('update-preference', 'uiLanguage', true).success, false);
    assert.equal(invoke('set-credential', 'openai', 'unused').success, false);
    assert.deepEqual(invoke('set-credential', 'gemini', ' NEW '), { success: true, configured: true });
    assert.deepEqual(invoke('get-all-sessions').data, [{ sessionId: '123', createdAt: 123, messageCount: 1 }]);
    assert.deepEqual(invoke('get-session', '123').data, {
        sessionId: '123',
        createdAt: 123,
        conversationHistory: [{ timestamp: 123, transcription: '旧历史', ai_response: '旧答案' }],
        screenAnalysisHistory: [],
    });
    const turn = { timestamp: 456, transcription: '新会话', ai_response: '新答案' };
    assert.equal(invoke('save-session', '456', { conversationHistory: [turn], filePath: '/private/storage' }).success, true);
    assert.equal(invoke('update-preference', 'uiLanguage', 'zh-CN').success, true);
    assert.equal(invoke('set-keybinds', null).success, true);
    assert.deepEqual(calls, [
        ['key', 'NEW'],
        ['session', '456', { conversationHistory: [turn] }],
        ['pref', 'uiLanguage', 'zh-CN'],
        ['keys', null],
        ['apply', { nextStep: 'Cmd+Enter' }],
    ]);
});
