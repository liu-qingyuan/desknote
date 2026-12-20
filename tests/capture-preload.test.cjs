const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('preload offers only the capture and permission actions and keeps existing IPC contracts', async () => {
    const calls = [];
    const reply = { success: true };
    const window = {};
    const contextBridge = { exposeInMainWorld: (name, value) => (window[name] = Object.freeze(value)) };
    const requireElectron = name => {
        assert.equal(name, 'electron');
        return { contextBridge, ipcRenderer: { on() {}, invoke: async (...args) => (calls.push(args), reply) } };
    };
    const preload = fs.readFileSync(path.join(__dirname, '../src/preload.js'), 'utf8');
    vm.runInNewContext(preload, { window, process: { platform: 'darwin' }, require: requireElectron });
    const bridge = window.deskNoteCapture;
    assert.ok(bridge, 'window must offer the screenshot and permission interface');
    assert.deepEqual(Object.keys(bridge).sort(), [
        'captureQuestion',
        'checkPermissions',
        'copyText',
        'openPermissionSettings',
        'requestMicrophonePermission',
        'submitImage',
        'submitImages',
    ]);
    assert.equal(Object.isFrozen(bridge), true);
    assert.equal(await bridge.captureQuestion(0.85), reply);
    assert.equal(await bridge.copyText('x = 1'), reply);
    assert.equal(await bridge.checkPermissions(), reply);
    assert.equal(await bridge.openPermissionSettings('screen'), reply);
    assert.equal(await bridge.requestMicrophonePermission(), reply);
    assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
        ['capture-question-screen', { quality: 0.85 }],
        ['clipboard-write-text', 'x = 1'],
        ['media-permissions'],
        ['open-media-settings', 'screen'],
        ['media-access-status', 'microphone', true],
    ]);
});
