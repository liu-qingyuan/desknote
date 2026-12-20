const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
function fixture({
    platform = 'darwin',
    prefs = {},
    visible = true,
    minimized = false,
    argv = ['/Applications/Desknote.app/Contents/MacOS/Desknote'],
} = {}) {
    const callbacks = new Map(),
        handlers = new Map(),
        events = [],
        mouse = [];
    const win = {
        visible,
        minimized,
        position: [100, 200],
        show: () => {
            win.visible = true;
            events.push(['show']);
        },
        showInactive: () => {
            win.visible = true;
            events.push(['showInactive']);
        },
        hide: () => {
            win.visible = false;
            events.push(['hide']);
        },
        restore: () => {
            win.minimized = false;
            events.push(['restore']);
        },
        focus: () => events.push(['focus']),
        isDestroyed: () => false,
        isVisible: () => win.visible,
        isMinimized: () => win.minimized,
        getPosition: () => [...win.position],
        getBounds: () => ({ x: win.position[0], y: win.position[1], width: 1100, height: 800 }),
        setPosition: (x, y) => {
            win.position = [x, y];
            events.push(['setPosition', x, y]);
        },
        setContentProtection: enabled => events.push(['setContentProtection', enabled]),
        setFocusable: focusable => events.push(['setFocusable', focusable]),
        setAlwaysOnTop: () => {},
        setVisibleOnAllWorkspaces: () => {},
        webContents: { send: (...x) => events.push(x), executeJavaScript: async () => {} },
        setIgnoreMouseEvents: (...x) => mouse.push(x),
    };
    const context = {
        module: { exports: {} },
        console: { log() {}, error() {}, warn() {} },
        process: { platform, argv },
        setTimeout,
        clearTimeout,
        require: name =>
            name === 'electron'
                ? {
                      app: { emit: (...args) => events.push(args), quit: () => events.push(['quit']) },
                      globalShortcut: {
                          unregisterAll: () => callbacks.clear(),
                          register: (key, fn) => {
                              callbacks.set(key, fn);
                              return true;
                          },
                          isRegistered: key => callbacks.has(key),
                      },
                      screen: {
                          getPrimaryDisplay: () => ({ workAreaSize: { width: 1500, height: 1000 } }),
                          getDisplayMatching: () => ({ id: 1, scaleFactor: 1, size: { width: 1500, height: 1000 } }),
                      },
                      desktopCapturer: { getSources: async () => [] },
                      systemPreferences: { getMediaAccessStatus: () => 'granted' },
                      ipcMain: { on: (n, fn) => handlers.set(n, fn), handle: (n, fn) => handlers.set(n, fn) },
                  }
                : name === '../storage'
                  ? { getPreferences: () => prefs }
                  : require(name),
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/utils/window.js'), 'utf8'), context);
    return { api: context.module.exports, win, callbacks, handlers, events, mouse };
}
const names = events => events.map(e => e[0]);
const noFocusOrBareShow = events => assert.ok(!events.some(e => e[0] === 'focus' || e[0] === 'show'), JSON.stringify(events));
test('global long-problem keys retain Cmd+Enter and dispatch while real click-through state is on', async () => {
    const f = fixture(),
        keys = f.api.getDefaultKeybinds();
    assert.equal(keys.nextStep, 'Cmd+Enter');
    assert.equal(keys.collectQuestionScreenshot, 'Cmd+Shift+Enter');
    assert.equal(keys.cancelAnswer, 'Cmd+Shift+X');
    f.api.setupWindowIpcHandlers(f.win, (...x) => f.events.push(x), {});
    f.api.updateGlobalShortcuts(keys, f.win, (...x) => f.events.push(x), {});
    assert.equal((await f.handlers.get('set-window-click-through')({ sender: f.win.webContents }, true)).success, true);
    assert.equal(f.mouse.at(-1)[0], true);
    const expected = {
        nextStep: 'session-next-step',
        collectQuestionScreenshot: 'question-capture-add',
        toggleQuestionPreview: 'question-preview-toggle',
        previousQuestionScreenshot: 'question-preview-previous',
        nextQuestionScreenshot: 'question-preview-next',
        deleteQuestionScreenshot: 'question-capture-delete',
        submitQuestionScreenshots: 'question-capture-submit',
    };
    for (const [action, channel] of Object.entries(expected)) {
        assert.equal(typeof f.callbacks.get(keys[action]), 'function');
        f.callbacks.get(keys[action])();
        assert.ok(f.events.some(e => e[0] === channel));
    }
    assert.equal(typeof f.callbacks.get(keys.cancelAnswer), 'function');
    const status = await f.handlers.get('get-question-shortcuts')({ sender: f.win.webContents });
    assert.equal(status.clickThrough, true);
    assert.equal(Object.keys(status.actions).length, 7);
    assert.ok(Object.values(status.actions).every(x => x.registered));
});

for (const clickThrough of [false, true]) {
    test(`toggleVisibility hides and re-shows without focus or click-through change (click-through ${clickThrough ? 'on' : 'off'})`, async () => {
        const f = fixture(),
            keys = f.api.getDefaultKeybinds();
        f.api.setupWindowIpcHandlers(f.win, (...e) => f.events.push(e), {});
        f.api.updateGlobalShortcuts(keys, f.win, (...e) => f.events.push(e), {});
        await f.handlers.get('set-window-click-through')({ sender: f.win.webContents }, clickThrough);
        const toggles = () => f.events.filter(e => e[0] === 'click-through-toggled').length;
        const togglesBefore = toggles();
        f.events.length = 0;
        f.callbacks.get(keys.toggleVisibility)();
        assert.equal(f.win.visible, false);
        assert.deepEqual(f.events, [['hide']]);
        f.callbacks.get(keys.toggleVisibility)();
        assert.equal(f.win.visible, true);
        assert.ok(f.events.some(e => e[0] === 'showInactive'));
        assert.ok(!f.events.some(e => e[0] === 'focus' || e[0] === 'show'));
        assert.equal(toggles(), 0, 'no click-through-toggled event sent');
        assert.equal(togglesBefore, 1);
        assert.equal(f.mouse.at(-1)[0], clickThrough);
        const status = await f.handlers.get('get-question-shortcuts')({ sender: f.win.webContents });
        assert.equal(status.clickThrough, clickThrough);
    });
}

test('restoreWindow exits click-through and focuses only a window that is already visible', () => {
    const shown = fixture({ visible: true });
    shown.api.restoreWindow(shown.win);
    assert.equal(shown.mouse.at(-1)[0], false);
    assert.ok(shown.events.some(e => e[0] === 'focus'));
    assert.ok(!shown.events.some(e => e[0] === 'show'));

    for (const state of [{ visible: false }, { visible: true, minimized: true }]) {
        const f = fixture(state);
        f.api.restoreWindow(f.win);
        assert.equal(f.mouse.at(-1)[0], false);
        assert.equal(f.win.visible, true);
        assert.ok(f.events.some(e => e[0] === 'showInactive'));
        noFocusOrBareShow(f.events);
    }
});

for (const platform of ['win32', 'darwin']) {
    test(`hide/show pairs content protection on ${platform} and never focuses`, async () => {
        const f = fixture({ platform }),
            keys = f.api.getDefaultKeybinds();
        f.api.setupWindowIpcHandlers(f.win, (...e) => f.events.push(e), {});
        f.api.updateGlobalShortcuts(keys, f.win, (...e) => f.events.push(e), {});
        for (const toggle of [() => f.callbacks.get(keys.toggleVisibility)(), () => f.handlers.get('toggle-window-visibility')({})]) {
            f.events.length = 0;
            await toggle();
            await toggle();
            if (platform === 'win32') {
                assert.deepEqual(names(f.events), [
                    'setContentProtection',
                    'hide',
                    'showInactive',
                    'setContentProtection',
                    'setPosition',
                    'setPosition',
                ]);
                assert.deepEqual(
                    f.events.filter(e => e[0] === 'setContentProtection').map(e => e[1]),
                    [false, true]
                );
                assert.deepEqual(f.win.position, [100, 200], '1px jiggle returns to the original position');
            } else {
                assert.deepEqual(names(f.events), ['hide', 'showInactive']);
            }
            noFocusOrBareShow(f.events);
        }
    });
}

test('content protection skips no-op repeats; reassert pushes the current state unconditionally', () => {
    const f = fixture({ platform: 'win32' });
    f.api.hideWindow(f.win);
    f.api.hideWindow(f.win);
    assert.equal(f.events.filter(e => e[0] === 'setContentProtection').length, 1);
    f.api.showWindow(f.win);
    f.api.showWindow(f.win);
    assert.deepEqual(
        f.events.filter(e => e[0] === 'setContentProtection').map(e => e[1]),
        [false, true]
    );
    f.events.length = 0;
    f.api.reassertContentProtection(f.win);
    f.api.reassertContentProtection(f.win);
    assert.deepEqual(f.events, [
        ['setContentProtection', true],
        ['setContentProtection', true],
    ]);
    const fresh = fixture();
    fresh.api.reassertContentProtection(fresh.win);
    assert.deepEqual(fresh.events, [['setContentProtection', true]], 'defaults to protected');
});

test('Windows question capture hides unprotected and restores quietly with protection', async () => {
    const f = fixture({ platform: 'win32' });
    f.api.setupWindowIpcHandlers(f.win, () => {}, {});
    const result = await f.handlers.get('capture-question-screen')({ sender: f.win.webContents });
    assert.equal(result.success, false);
    assert.deepEqual(
        names(f.events).filter(n => n !== 'setPosition'),
        ['setContentProtection', 'hide', 'showInactive', 'setContentProtection']
    );
    assert.equal(f.win.visible, true);
    noFocusOrBareShow(f.events);
});

test('emergency erase hides through the protection-paired path', () => {
    const f = fixture({ platform: 'win32' }),
        keys = f.api.getDefaultKeybinds();
    f.api.updateGlobalShortcuts(keys, f.win, (...e) => f.events.push(e), { current: null });
    f.events.length = 0;
    f.callbacks.get(keys.emergencyErase)();
    assert.deepEqual(names(f.events).slice(0, 2), ['setContentProtection', 'hide']);
});

test('plain quit and menu toggle have distinct global keys; quit does not clear history', async () => {
    const f = fixture(),
        keys = f.api.getDefaultKeybinds();
    f.api.setupWindowIpcHandlers(f.win, (...e) => f.events.push(e), {});
    f.api.updateGlobalShortcuts(keys, f.win, (...e) => f.events.push(e), {});
    assert.equal(keys.quitApplication, 'Cmd+Alt+Q');
    assert.equal(keys.toggleMenuBarIcon, 'Cmd+Shift+M');
    f.callbacks.get(keys.toggleMenuBarIcon)();
    assert.ok(f.events.some(e => e[0] === 'toggle-menu-bar-icon'));
    f.callbacks.get(keys.quitApplication)();
    assert.ok(f.events.some(e => e[0] === 'quit'));
    assert.ok(!f.events.some(e => e[0] === 'clear-sensitive-data'));
});

test('restart relaunches into the same session with click-through, and the new process restores both exactly once', async () => {
    const f = fixture();
    const keys = f.api.getDefaultKeybinds();
    assert.equal(keys.restartApplication, 'Cmd+Alt+R');
    assert.equal(keys.switchAnswerProvider, 'Cmd+Shift+D');
    f.api.setupWindowIpcHandlers(f.win, (...e) => f.events.push(e), {});
    f.api.updateGlobalShortcuts(keys, f.win, (...e) => f.events.push(e), {});
    assert.equal(typeof f.callbacks.get(keys.restartApplication), 'function');
    assert.equal(typeof f.callbacks.get(keys.switchAnswerProvider), 'function');
    const sender = { sender: f.win.webContents };
    const relaunches = [];
    const app = { relaunch: options => relaunches.push(options.args), quit: () => relaunches.push('quit') };

    f.handlers.get('view-changed')(sender, 'main');
    f.api.restartApplication(app, '1700000000000');
    assert.deepEqual(relaunches.splice(0), [[], 'quit'], 'outside a session nothing is carried over');

    f.handlers.get('view-changed')(sender, 'assistant');
    await f.handlers.get('set-window-click-through')(sender, true);
    f.api.restartApplication(app, '1700000000000');
    const args = relaunches[0];
    assert.deepEqual(Array.from(args), ['--desknote-resume-session=1700000000000', '--desknote-click-through']);

    const next = fixture({ argv: ['/Applications/Desknote.app/Contents/MacOS/Desknote', ...args] });
    next.api.setupWindowIpcHandlers(next.win, () => {}, {});
    const nextSender = { sender: next.win.webContents };
    assert.deepEqual({ ...(await next.handlers.get('take-restart-state')(nextSender)) }, { resume: true, sessionId: '1700000000000' });
    assert.equal(await next.handlers.get('take-restart-state')(nextSender), null);
    next.handlers.get('view-changed')(nextSender, 'main');
    assert.equal(next.mouse.at(-1)?.[0] ?? false, false, 'main view stays clickable');
    next.handlers.get('view-changed')(nextSender, 'assistant');
    assert.equal(next.mouse.at(-1)[0], true, 'click-through is back once the session view opens');
    next.handlers.get('view-changed')(nextSender, 'main');
    next.handlers.get('view-changed')(nextSender, 'assistant');
    assert.equal(next.mouse.at(-1)[0], false, 'restored only once');

    f.handlers.get('view-changed')(sender, 'assistant');
    await f.handlers.get('set-window-click-through')(sender, false);
    f.api.restartApplication(app, 'not-a-session');
    assert.deepEqual(Array.from(relaunches.at(-2)), ['--desknote-resume-session=new']);
    assert.equal(f.api.readRestartState(['x', '--desknote-resume-session=../evil']).sessionId, null);
});
