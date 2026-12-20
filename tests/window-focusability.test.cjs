// Focusability follows click-through in the live view: glance mode (click-through on) is non-focusable,
// interact mode (click-through off) accepts keyboard so Cmd+C / Cmd+V work. See applyWindowFocusability.
const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');

function fixture({ platform = 'darwin', prefs = {} } = {}) {
    const handlers = new Map(),
        callbacks = new Map(),
        events = [];
    const win = {
        visible: true,
        minimized: false,
        isDestroyed: () => false,
        isVisible: () => win.visible,
        isMinimized: () => win.minimized,
        showInactive: () => events.push(['showInactive']),
        restore: () => {},
        focus: () => events.push(['focus']),
        getPosition: () => [0, 0],
        setPosition: () => {},
        setContentProtection: () => {},
        setFocusable: focusable => events.push(['setFocusable', focusable]),
        setAlwaysOnTop: () => {},
        setVisibleOnAllWorkspaces: () => {},
        setIgnoreMouseEvents: (...x) => events.push(['setIgnoreMouseEvents', ...x]),
        webContents: { send: (...x) => events.push(x) },
    };
    const context = {
        module: { exports: {} },
        console: { log() {}, error() {}, warn() {} },
        process: { platform },
        setTimeout,
        clearTimeout,
        require: name =>
            name === 'electron'
                ? {
                      app: { emit() {} },
                      globalShortcut: {
                          unregisterAll: () => callbacks.clear(),
                          register: (key, fn) => callbacks.set(key, fn) && true,
                          isRegistered: key => callbacks.has(key),
                      },
                      screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1500, height: 1000 } }) },
                      ipcMain: { on: (n, fn) => handlers.set(n, fn), handle: (n, fn) => handlers.set(n, fn) },
                  }
                : name === '../storage'
                  ? { getPreferences: () => prefs }
                  : require(name),
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/utils/window.js'), 'utf8'), context);
    const api = context.module.exports;
    api.setupWindowIpcHandlers(win, () => {}, {});
    const sender = { sender: win.webContents };
    const focusCalls = action => {
        events.length = 0;
        action();
        return events.filter(e => e[0] === 'setFocusable').map(e => e[1]);
    };
    return {
        api,
        win,
        prefs,
        events,
        callbacks,
        view: v => focusCalls(() => handlers.get('view-changed')({}, v)),
        clickThrough: on => focusCalls(() => handlers.get('set-window-click-through')(sender, on)),
        focusCalls,
    };
}

test('live + click-through on + preference default → non-focusable', () => {
    const f = fixture();
    f.view('assistant');
    assert.deepEqual(f.clickThrough(true), [false]);
});

test('live + click-through off → focusable (interact mode)', () => {
    const f = fixture();
    assert.deepEqual(f.view('assistant'), [true], 'entering live with click-through off stays focusable');
    f.clickThrough(true);
    assert.deepEqual(f.clickThrough(false), [true]);
});

test('live + click-through on + preference off → focusable', () => {
    const f = fixture({ prefs: { nonFocusableSession: false } });
    f.view('assistant');
    assert.deepEqual(f.clickThrough(true), [true]);
});

for (const view of ['main', 'customize', 'history']) {
    test(`non-live view "${view}" is focusable regardless of click-through`, () => {
        const f = fixture();
        assert.deepEqual(f.view(view), [true]);
        assert.deepEqual(f.clickThrough(true), [true]);
        assert.deepEqual(f.clickThrough(false), [true]);
    });
}

test('leaving live view while in glance mode forces click-through off and restores focusability', () => {
    const f = fixture();
    f.view('assistant');
    f.clickThrough(true);
    assert.deepEqual(f.view('customize'), [true]);
    assert.ok(f.events.some(e => e[0] === 'click-through-toggled' && e[1] === false));
});

test('re-entering live view with stale click-through on is non-focusable immediately', () => {
    const f = fixture();
    f.view('assistant');
    f.clickThrough(true);
    // A view switch that is not a live→non-live transition keeps click-through (e.g. renderer re-reports assistant).
    assert.deepEqual(f.view('assistant'), [false]);
});

test('Cmd+M shortcut toggles focusability in live view in both directions', () => {
    const f = fixture();
    const keys = f.api.getDefaultKeybinds();
    f.api.updateGlobalShortcuts(keys, f.win, () => {}, {});
    f.view('assistant');
    const toggle = () => f.focusCalls(() => f.callbacks.get(keys.toggleClickThrough)());
    assert.deepEqual(toggle(), [false]);
    assert.deepEqual(toggle(), [true]);
    assert.deepEqual(toggle(), [false]);
});

test('restoreWindow in live glance mode turns click-through off and makes the window focusable', () => {
    const f = fixture();
    f.view('assistant');
    f.clickThrough(true);
    assert.deepEqual(
        f.focusCalls(() => f.api.restoreWindow(f.win)),
        [true]
    );
});

test('quiet show re-asserts mouse mode without touching focusability', () => {
    const f = fixture();
    const keys = f.api.getDefaultKeybinds();
    f.api.updateGlobalShortcuts(keys, f.win, () => {}, {});
    f.view('assistant');
    f.clickThrough(true);
    f.win.visible = false;
    assert.deepEqual(
        f.focusCalls(() => f.callbacks.get(keys.toggleVisibility)()),
        []
    );
    // JSON round-trip: the options object comes from the vm realm.
    assert.deepEqual(JSON.parse(JSON.stringify(f.events.find(e => e[0] === 'setIgnoreMouseEvents').slice(1))), [true, { forward: true }]);
});

test('focusability changes never call focus()', () => {
    const f = fixture();
    f.view('assistant');
    f.clickThrough(true);
    f.clickThrough(false);
    f.view('main');
    f.api.applyWindowFocusability(f.win);
    assert.ok(!f.events.some(e => e[0] === 'focus'));
});

for (const platform of ['win32', 'darwin', 'linux']) {
    test(`platform guard on ${platform}`, () => {
        const f = fixture({ platform });
        const calls = [...f.view('assistant'), ...f.clickThrough(true), ...f.clickThrough(false), ...f.view('main')];
        if (platform === 'linux') assert.deepEqual(calls, []);
        else assert.deepEqual(calls, [true, false, true, true]);
    });
}

test('nonFocusableSession preference update re-applies focusability without re-entering the view', () => {
    const f = fixture();
    f.view('assistant');
    assert.deepEqual(f.clickThrough(true), [false]);

    // Same wiring as index.js: storage-ipc's onPreferenceUpdated → applyWindowFocusability.
    const handlers = new Map();
    const contents = { mainFrame: {} };
    require('../src/utils/storage-ipc')({
        ipcMain: { handle: (k, fn) => handlers.set(k, fn) },
        storage: {
            getPreferences: () => f.prefs,
            updatePreference: (key, value) => {
                f.prefs[key] = value;
                return true;
            },
        },
        getWindow: () => ({ webContents: contents }),
        getDefaultKeybinds: () => ({}),
        applyKeybinds() {},
        onPreferenceUpdated: key => {
            if (key === 'nonFocusableSession') f.api.applyWindowFocusability(f.win);
        },
    });
    const update = value =>
        f.focusCalls(() =>
            handlers.get('storage:update-preference')({ sender: contents, senderFrame: contents.mainFrame }, 'nonFocusableSession', value)
        );
    assert.deepEqual(update(false), [true]);
    assert.deepEqual(update(true), [false]);

    const index = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
    assert.match(index, /key === 'nonFocusableSession'\) applyWindowFocusability\(mainWindow\)/, 'index.js wires the preference callback');
});
