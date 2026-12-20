const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const deferred = () => {
    let finish;
    const pending = new Promise(r => {
        finish = r;
    });
    return { pending, finish };
};
const png = Buffer.alloc(1200, 255).toString('base64');
function fixture() {
    const handlers = new Map(),
        old = deferred(),
        cancel = deferred(),
        seen = [];
    const subscription = {
        closeLocalSession() {},
        initializeLocalSession(options) {
            return options.which === 'A' ? old.pending : Promise.resolve(true);
        },
        cancelLocalInitialization() {
            return cancel.pending;
        },
        sendLocalImage() {
            seen.push('subscription');
            return { success: true, model: 'B' };
        },
        flushLocalAudio() {
            return { success: true };
        },
    };
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(root, 'src/utils/gemini.js'), 'utf8'), {
        module,
        global: {},
        process: { stdout: { write() {} }, platform: 'darwin' },
        console: { log() {}, error() {} },
        Buffer,
        setTimeout,
        clearTimeout,
        require: n =>
            n === 'electron'
                ? { ipcMain: { handle: (name, fn) => handlers.set(name, fn) }, BrowserWindow: { getAllWindows: () => [] } }
                : n === '../storage'
                  ? { getPreferences: () => ({}), getCredentials: () => ({}) }
                  : n === './transportLogger'
                    ? { closeTransportLog() {} }
                    : n === './subscription'
                      ? subscription
                      : n === './localai'
                        ? {
                              closeLocalSession() {},
                              initializeLocalSession() {
                                  return Promise.resolve(true);
                              },
                              sendLocalImage() {
                                  seen.push('local');
                                  return { success: true, model: 'B-local' };
                              },
                          }
                        : {},
    });
    module.exports.setupGeminiIpcHandlers({ current: null });
    return {
        old,
        cancel,
        seen,
        open: which => handlers.get('initialize-subscription')({}, { which }, 'interview', ''),
        cancelA: () => handlers.get('cancel-local-initialization')({}),
        close: () => handlers.get('close-session')({}),
        local: () => handlers.get('initialize-local')({}, 'fixture-model', 'fixture-asr'),
        image: () => handlers.get('send-image-content')({}, { data: png, prompt: 'practice' }),
        flush: () => handlers.get('subscription-flush-audio')({}),
    };
}

test('A late failure cannot take away the newer B subscription route after cancel', async () => {
    const f = fixture(),
        a = f.open('A'),
        cancel = f.cancelA();
    assert.equal(await f.open('B'), true);
    assert.equal((await f.image()).model, 'B');
    f.old.finish(false);
    f.cancel.finish(true);
    assert.equal(await a, false);
    await cancel;
    assert.equal((await f.flush()).success, true);
    assert.equal((await f.image()).model, 'B');
    assert.deepEqual(f.seen, ['subscription', 'subscription']);
});
test('a late failure after replacing or closing A cannot take the B route', async () => {
    for (const next of ['B', 'local']) {
        const f = fixture(),
            a = f.open('A');
        if (next === 'B') assert.equal((await f.close()).success, true);
        assert.equal(await (next === 'B' ? f.open('B') : f.local()), true);
        f.old.finish(false);
        assert.equal(await a, false);
        assert.equal((await f.image()).model, next === 'B' ? 'B' : 'B-local');
    }
});

test('cancel and restart keeps B initializing when A returns and only B captures', async () => {
    const a = deferred(),
        b = deferred();
    const enteredA = deferred(),
        enteredB = deferred();
    const calls = [
        [a, enteredA],
        [b, enteredB],
    ];
    let captures = 0,
        staleErrors = 0;
    const pending = () => Promise.resolve();
    const text = fs.readFileSync(path.join(root, 'src/components/app/DesknoteApp.js'), 'utf8');
    const methods = text.slice(text.indexOf('    async handleStart('), text.indexOf('    async handleAPIKeyHelp()'));
    const f = {
        window: { deskNoteSessionDefaults: { getSessionInputMode: () => 'screenshots_only' } },
        __dirname: '/',
        desknote: {
            isMacOS: false,
            storage: { getPreferences: async () => ({ providerMode: 'subscription', sessionPurpose: 'written' }) },
            initializeLocal: () => {
                const [run, entered] = calls.shift();
                entered.finish();
                return run.pending;
            },
            cancelLocalInitialization: pending,
            startCapture: async () => {
                captures++;
                return true;
            },
        },
    };
    vm.runInNewContext('this.View = class {\n' + methods + '\n};', f);
    const view = Object.assign(new f.View(), {
        _sessionRun: 0,
        _sessionInitializing: false,
        _startTimer() {},
        _resetSubscriptionStreams() {},
        shadowRoot: {
            querySelector: () => ({
                triggerApiKeyError() {
                    staleErrors++;
                },
            }),
        },
    });
    const old = view.handleStart();
    await enteredA.pending;
    await view.handleCancelLocalDownload();
    const current = view.handleStart();
    await enteredB.pending;
    a.finish(false);
    await old;
    assert.equal(view._sessionInitializing, true);
    assert.equal(staleErrors, 0);
    b.finish(true);
    await current;
    assert.equal(captures, 1);
    assert.equal(view.currentView, 'assistant');
    assert.equal(view.sessionActive, true);
});
