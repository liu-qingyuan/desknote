const { pathToFileURL } = require('node:url');
const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
async function fixture(platform = 'darwin', options = {}) {
    const calls = { dockHidden: 0, trays: [], window: [], phoneStarts: 0, phoneStops: 0 },
        events = new Map(),
        handlers = new Map(),
        prefs = { providerMode: 'subscription', uiLanguage: 'zh-CN', ...options.prefs },
        config = { teleprompterEnabled: true, ...options.config };
    const win = {
        webContents: { send() {} },
        setIgnoreMouseEvents() {},
        isVisible: () => true,
        isDestroyed: () => false,
        show: () => calls.window.push('show'),
        hide: () => calls.window.push('hide'),
        focus: () => calls.window.push('focus'),
    };
    const app = {
        setActivationPolicy: policy => {
            calls.policy = policy;
        },
        whenReady: () => Promise.resolve(),
        on: (n, fn) => events.set(n, fn),
        emit: (n, ...args) => events.get(n)?.(...args),
        dock: { hide: () => calls.dockHidden++ },
        quit: () => {
            calls.quit = true;
        },
    };
    class Tray {
        constructor(icon) {
            this.icon = icon;
            calls.trays.push(this);
        }
        setToolTip(t) {
            this.tooltip = t;
        }
        setContextMenu(m) {
            this.menu = m;
        }
        destroy() {}
    }
    const image = { resize: () => image };
    const storage = {
        initializeStorage() {},
        getPreferences: () => prefs,
        getConfig: () => config,
        updateConfig: (key, value) => {
            config[key] = value;
        },
        getKeybinds: () => null,
        updatePreference: (key, value) => {
            prefs[key] = value;
        },
    };
    const context = {
        require: n =>
            n === 'electron'
                ? {
                      app,
                      globalShortcut: { isRegistered: () => options.registered !== false },
                      BrowserWindow: { getAllWindows: () => [win] },
                      Tray,
                      Menu: { buildFromTemplate: items => items },
                      nativeImage: { createFromPath: () => image },
                      shell: {},
                      ipcMain: { on() {}, handle: (key, fn) => handlers.set(key, fn) },
                  }
                : n === 'electron-squirrel-startup'
                  ? false
                  : n === './utils/window'
                    ? {
                          createWindow: () => win,
                          updateGlobalShortcuts() {},
                          getDefaultKeybinds: () => ({ toggleVisibility: 'Cmd+\\', toggleMenuBarIcon: 'Cmd+Shift+M', quitApplication: 'Cmd+Alt+Q' }),
                          restoreWindow: w => {
                              w.show();
                              w.focus();
                          },
                          hideWindow: w => w.hide(),
                          reassertContentProtection: w => {
                              calls.reasserted = {
                                  win: w === win,
                                  afterMenuBarSetup: platform !== 'darwin' || (calls.policy === 'accessory' && calls.dockHidden === 1),
                              };
                          },
                      }
                    : n === './utils/gemini'
                      ? { setupGeminiIpcHandlers() {}, stopMacOSAudioCapture() {}, sendToRenderer() {} }
                      : n === './storage'
                        ? storage
                        : n === './utils/app-ipc'
                          ? require('../src/utils/app-ipc')
                          : n === './utils/storage-ipc'
                            ? require('../src/utils/storage-ipc')
                            : n === './utils/teleprompter'
                              ? {
                                    setCommandHandler() {},
                                    stopTeleprompter() {
                                        calls.phoneStops++;
                                    },
                                    startTeleprompter() {
                                        calls.phoneStarts++;
                                        return Promise.resolve({ running: true });
                                    },
                                    getStatus: () => ({ running: calls.phoneStarts > calls.phoneStops }),
                                }
                              : n === './utils/media-permissions'
                                ? require('../src/utils/media-permissions')
                                : n === './utils/localai' || n === './utils/subscription'
                                  ? { closeLocalSession() {} }
                                  : require(n),
        process: { platform, getSystemVersion: () => '27.0.1' },
        console,
        __dirname: path.join(process.env.CD_TEST_TARGET || path.join(__dirname, '..'), 'src'),
    };
    win.webContents.mainFrame = { url: pathToFileURL(path.join(context.__dirname, 'index.html')).href };
    vm.runInNewContext(fs.readFileSync(path.join(context.__dirname, 'index.js'), 'utf8'), context);
    await new Promise(r => setTimeout(r, 0));
    return { calls, events, handlers, win, prefs };
}
test('macOS hides its Dock icon but retains native menu-bar Show, Hide and Quit controls', async () => {
    const f = await fixture();
    assert.equal(f.calls.policy, 'accessory');
    assert.equal(f.calls.dockHidden, 1, 'Dock must be hidden');
    assert.equal(f.calls.trays.length, 1);
    assert.deepEqual(f.calls.reasserted, { win: true, afterMenuBarSetup: true }, 'content protection re-asserted after the activation-policy change');
    const tray = f.calls.trays[0];
    assert.equal(tray.tooltip, 'Desknote');
    const show = tray.menu.find(x => x.label === '显示主窗口'),
        hide = tray.menu.find(x => x.label === '隐藏窗口'),
        quit = tray.menu.find(x => x.label === '退出');
    assert.ok(show && hide && quit);
    show.click();
    assert.deepEqual(f.calls.window, ['show', 'focus']);
    hide.click();
    assert.equal(f.calls.window.at(-1), 'hide');
    quit.click();
    assert.equal(f.calls.quit, true);
});

test('non-macOS leaves Dock/tray startup untouched', async () => {
    const f = await fixture('linux');
    assert.equal(f.calls.dockHidden, 0);
    assert.equal(f.calls.trays.length, 0);
});
test('the installed Mac bundle is declared an agent app from launch', () => {
    const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
    const config = require(path.join(root, 'forge.config.js'));
    assert.equal(config.packagerConfig.extendInfo.LSUIElement, true);
});

test('switching Mac pages preserves agent activation policy while keeping live-window workspace behavior', () => {
    const handlers = new Map(),
        calls = [];
    const win = {
        isDestroyed: () => false,
        setAlwaysOnTop: v => calls.push(['top', v]),
        setVisibleOnAllWorkspaces: (...args) => calls.push(['spaces', ...args]),
        setIgnoreMouseEvents() {},
        setFocusable: v => calls.push(['focusable', v]),
        webContents: { send() {} },
    };
    const ctx = {
        module: { exports: {} },
        process: { platform: 'darwin' },
        console,
        require: n =>
            n === 'electron'
                ? { ipcMain: { handle() {}, on: (k, fn) => handlers.set(k, fn) } }
                : n === '../storage'
                  ? { getPreferences: () => ({}) }
                  : require(n),
    };
    vm.runInNewContext(fs.readFileSync(path.join(process.env.CD_TEST_TARGET || path.join(__dirname, '..'), 'src/utils/window.js'), 'utf8'), ctx);
    ctx.module.exports.setupWindowIpcHandlers(win, () => {}, {});
    for (const view of ['main', 'assistant', 'main']) handlers.get('view-changed')({}, view);
    const spaces = calls.filter(c => c[0] === 'spaces');
    assert.deepEqual(
        spaces.map(c => c[1]),
        [false, true, false]
    );
    assert.ok(
        spaces.every(c => c[2].skipTransformProcessType === true),
        'macOS must not transform the app back to a Dock application'
    );
});

test('menu-bar visibility can be saved and restored without lockout; normal reopen shows/focuses window', async () => {
    const f = await fixture(),
        e = { sender: f.win.webContents, senderFrame: f.win.webContents.mainFrame },
        set = f.handlers.get('set-menu-bar-visible');
    assert.equal(typeof set, 'function');
    assert.equal((await set(e, false)).success, true);
    assert.equal(f.prefs.showMenuBarIcon, false);
    assert.equal((await f.handlers.get('get-app-controls')(e)).menuBarVisible, false);
    f.events.get('toggle-menu-bar-icon')();
    assert.equal(f.prefs.showMenuBarIcon, true);
    assert.equal((await f.handlers.get('get-app-controls')(e)).menuBarVisible, true);
    f.events.get('activate')();
    assert.deepEqual(f.calls.window.slice(-2), ['show', 'focus']);
    const conflict = await fixture('darwin', { registered: false }),
        deny = await conflict.handlers.get('set-menu-bar-visible')(
            { sender: conflict.win.webContents, senderFrame: conflict.win.webContents.mainFrame },
            false
        );
    assert.equal(deny.success, false);
    assert.match(deny.error, /快捷键/);
    assert.notEqual(conflict.prefs.showMenuBarIcon, false);
});

test('hidden startup falls back to a visible icon if recovery registration fails, and rejects foreign/invalid setting requests', async () => {
    const f = await fixture('darwin', { registered: false, prefs: { showMenuBarIcon: false } });
    assert.equal(f.calls.trays.length, 0);
    f.events.get('application-shortcuts-updated')();
    const state = await f.handlers.get('get-app-controls')({ sender: f.win.webContents, senderFrame: f.win.webContents.mainFrame });
    assert.equal(state.menuBarVisible, true);
    assert.match(state.warning, /快捷键/);
    assert.throws(() => f.handlers.get('set-menu-bar-visible')({ sender: {} }, false), /无权/);
    assert.equal(
        (await f.handlers.get('set-menu-bar-visible')({ sender: f.win.webContents, senderFrame: f.win.webContents.mainFrame }, 'false')).success,
        false
    );
});

test('phone teleprompter starts automatically on launch so a restarted app reconnects phones', async () => {
    const f = await fixture();
    assert.equal(f.calls.phoneStarts, 1, 'teleprompter server auto-starts by default');
});

test('teleprompter stays stopped after the user stops it, and start/stop persist the choice', async () => {
    const fromUi = f => ({ sender: f.win.webContents, senderFrame: f.win.webContents.mainFrame });
    const f = await fixture('darwin', { config: { teleprompterEnabled: true } });
    assert.equal(f.calls.phoneStarts, 1);
    await f.handlers.get('phone:stop')(fromUi(f));
    assert.equal(f.calls.phoneStops, 1);
    // 新一次启动不再自动起
    const stopped = await fixture('darwin', { config: { teleprompterEnabled: false } });
    assert.equal(stopped.calls.phoneStarts, 0);
    // 手动点启动后又会自动起
    await stopped.handlers.get('phone:start')(fromUi(stopped));
    assert.equal(stopped.calls.phoneStarts, 1);
});
