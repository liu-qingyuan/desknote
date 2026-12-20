const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('renderer uses an isolated sandbox and an explicit preload API instead of Node or raw IPC', () => {
    const root = path.join(__dirname, '..');
    const { nodeIntegration, contextIsolation, sandbox, direct, bridged, genericIpc } = JSON.parse(
        execFileSync(process.execPath, [path.join(root, 'tests/support/isolation-probe.cjs'), root], { encoding: 'utf8' })
    );
    assert.equal(nodeIntegration, false, 'renderer Node integration must be closed');
    assert.equal(contextIsolation, true);
    assert.equal(sandbox, true);
    assert.deepEqual(direct, []);
    assert.deepEqual(bridged.sort(), ['deskNoteApp', 'deskNoteAudio', 'deskNoteCapture', 'deskNoteSession', 'deskNoteStorage']);
    assert.equal(genericIpc, false);
});

test('central IPC gate accepts only the expected UI and frame', () => {
    const { createAppIpc } = require('../src/utils/app-ipc');
    const requests = new Map(),
        events = new Map();
    const entry = 'file:///app/src/index.html';
    const frame = { url: entry },
        sender = { mainFrame: frame },
        trusted = { sender, senderFrame: frame };
    const seen = [];
    const ipc = createAppIpc(
        { handle: (name, fn) => requests.set(name, fn), on: (name, fn) => events.set(name, fn) },
        () => ({ webContents: sender }),
        entry
    );
    ipc.handle('read-settings', (_, value) => value);
    ipc.on('view-changed', (_, view) => seen.push(view));
    assert.equal(requests.get('read-settings')(trusted, 'ok'), 'ok');
    for (const event of [{ sender: {}, senderFrame: frame }, { sender, senderFrame: { url: entry } }, { sender }]) {
        assert.throws(() => requests.get('read-settings')(event), /无权/);
        events.get('view-changed')(event, 'invalid');
    }
    frame.url = 'https://example.test/';
    assert.throws(() => requests.get('read-settings')(trusted), /无权/);
    frame.url = entry;
    events.get('view-changed')(trusted, 'main');
    assert.deepEqual(seen, ['main']);
});
