const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(1200, 7)]);

function withIsolatedHome(run) {
    const isolated = fs.mkdtempSync(path.join(os.tmpdir(), 'session-resume-'));
    const homeKey = process.platform === 'win32' ? 'USERPROFILE' : 'HOME';
    const previous = process.env[homeKey];
    process.env[homeKey] = isolated;
    try {
        return run(require(path.join(root, 'src/storage')));
    } finally {
        process.env[homeKey] = previous;
        fs.rmSync(isolated, { recursive: true, force: true });
    }
}

test('session screenshots are stored with the session and removed with it', () =>
    withIsolatedHome(storage => {
        storage.saveSession('1790000000001', { conversationHistory: [] });
        const [name] = storage.saveSessionImages('1790000000001', [jpeg]);
        assert.match(name, /^\d+-1\.jpg$/);
        assert.equal(storage.getSessionImage('1790000000001', name), 'data:image/jpeg;base64,' + jpeg.toString('base64'));
        assert.equal(storage.getSessionImage('1790000000001', '../credentials.json'), null);
        assert.equal(storage.deleteSession('1790000000001'), true);
        assert.equal(storage.getSessionImage('1790000000001', name), null);

        storage.saveSession('1790000000002', { conversationHistory: [] });
        const [other] = storage.saveSessionImages('1790000000002', [jpeg]);
        assert.equal(storage.deleteAllSessions(), true);
        assert.equal(storage.getSessionImage('1790000000002', other), null);
        assert.deepEqual(storage.getAllSessions(), []);
    }));

function loadSessionState(saved) {
    const sent = [];
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(root, 'src/utils/gemini.js'), 'utf8'), {
        module,
        global: {},
        process: { stdout: { write() {} }, platform: 'darwin' },
        console: { log() {}, error() {} },
        Buffer,
        setTimeout,
        clearTimeout,
        require: name =>
            name === 'electron'
                ? {
                      ipcMain: { handle() {} },
                      BrowserWindow: { getAllWindows: () => [{ webContents: { send: (channel, data) => sent.push({ channel, data }) } }] },
                  }
                : name === '../storage'
                  ? {
                        getPreferences: () => ({}),
                        getCredentials: () => ({}),
                        getSession: id => saved[id] || null,
                        saveSessionImages: (id, images) => images.map((_, i) => `1790000000999-${i + 1}.jpg`),
                    }
                  : name === './transportLogger'
                    ? { startTransportLog() {}, closeTransportLog() {}, logTransportEvent() {} }
                    : {},
    });
    return { session: module.exports, sent };
}

test('a resumed session appends new turns and screenshots to the saved record', () => {
    const earlier = { transcription: '第一题', ai_response: '第一题答案', source: 'image', images: ['1790000000500-1.jpg'], timestamp: 1 };
    const { session, sent } = loadSessionState({ 1790000000100: { profile: 'exam', conversationHistory: [earlier] } });

    const turns = session.initializeNewSession('exam', '', '1790000000100');
    assert.deepEqual(turns, [earlier]);
    assert.equal(
        sent.some(message => message.channel === 'save-session-context'),
        false
    );

    const saved = session.saveConversationTurn('第二题', '第二题答案', 'image', [jpeg]);
    assert.equal(saved.sessionId, '1790000000100');
    assert.deepEqual(saved.turn.images, ['1790000000999-1.jpg']);
    const write = sent.findLast(message => message.channel === 'save-conversation-turn').data;
    assert.equal(write.sessionId, '1790000000100');
    assert.deepEqual(
        write.fullHistory.map(turn => turn.transcription),
        ['第一题', '第二题']
    );

    assert.throws(() => session.initializeNewSession('exam', '', '1790000000404'), /找不到要恢复的历史会话/);
    assert.notEqual(session.initializeNewSession('exam', '').length, 1);
});

test('history writes keep valid screenshot names and drop anything else', async () => {
    const handlers = new Map();
    const writes = [];
    const sender = { mainFrame: 'main' };
    require(path.join(root, 'src/utils/storage-ipc'))({
        ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
        storage: { saveSession: (id, data) => writes.push(data) > 0, getSessionImage: () => 'data:image/jpeg;base64,AA==' },
        getWindow: () => ({ webContents: sender }),
        getDefaultKeybinds: () => ({}),
        applyKeybinds() {},
    });
    const event = { sender, senderFrame: 'main' };
    const call = (channel, ...args) => handlers.get('storage:' + channel)(event, ...args);
    await call('save-session', '1790000000100', {
        conversationHistory: [
            { transcription: 'a', ai_response: 'b', images: ['1790000000999-1.jpg'] },
            { transcription: 'c', ai_response: 'd', images: ['../../credentials.json'] },
        ],
    });
    assert.deepEqual(writes[0].conversationHistory[0].images, ['1790000000999-1.jpg']);
    assert.equal('images' in writes[0].conversationHistory[1], false);
    assert.deepEqual(await call('get-session-image', '1790000000100', '1790000000999-1.jpg'), { success: true, data: 'data:image/jpeg;base64,AA==' });
    assert.equal((await call('get-session-image', '../x', 'a.jpg')).success, false);
});
