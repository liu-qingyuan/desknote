const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const plain = value => JSON.parse(JSON.stringify(value));

const PRIMARY = { id: 1, label: 'Built-in Retina Display', bounds: { x: 0, y: 0, width: 1512, height: 982 }, scaleFactor: 2 };
PRIMARY.workArea = { x: 0, y: 38, width: 1512, height: 944 };
const SECOND = { id: 724, label: 'BetterDisplay Virtual', bounds: { x: 1512, y: -200, width: 2560, height: 1440 }, scaleFactor: 1 };
SECOND.workArea = { x: 1512, y: -175, width: 2560, height: 1415 };
const SMALL = { id: 9, label: '', bounds: { x: -1024, y: 0, width: 1024, height: 600 }, scaleFactor: 1 };
SMALL.workArea = { x: -1024, y: 0, width: 1024, height: 600 };

function fixture({ platform = 'darwin', prefs = {}, displays = [PRIMARY, SECOND] } = {}) {
    const preferences = { overlayDisplayId: null, ...prefs };
    const screen = new EventEmitter();
    const state = { displays: [...displays] };
    screen.getAllDisplays = () => state.displays;
    screen.getPrimaryDisplay = () => state.displays.find(d => d.id === PRIMARY.id) || state.displays[0];
    // Display whose work area contains the window's top-left corner (enough for these tests), else primary.
    screen.getDisplayMatching = ({ x, y }) =>
        state.displays.find(
            d => x >= d.workArea.x && x < d.workArea.x + d.workArea.width && y >= d.workArea.y && y < d.workArea.y + d.workArea.height
        ) || screen.getPrimaryDisplay();
    const windows = [];
    class BrowserWindow extends EventEmitter {
        constructor(options) {
            super();
            this.options = options;
            this.bounds = { x: options.x ?? 0, y: options.y ?? 0, width: options.width, height: options.height };
            this.calls = [];
            this.webContents = {
                on() {},
                once() {},
                send() {},
                setWindowOpenHandler() {},
                mainFrame: {},
                session: { setPermissionCheckHandler() {}, setPermissionRequestHandler() {}, setDisplayMediaRequestHandler() {} },
            };
            windows.push(this);
        }
        isDestroyed() {
            return false;
        }
        isVisible() {
            return true;
        }
        isMinimized() {
            return false;
        }
        getSize() {
            return [this.bounds.width, this.bounds.height];
        }
        getBounds() {
            return { ...this.bounds };
        }
        setMinimumSize(width, height) {
            this.calls.push(['setMinimumSize', width, height]);
            this.minimum = { width, height };
        }
        getPosition() {
            return [this.bounds.x, this.bounds.y];
        }
        setPosition(x, y) {
            this.calls.push(['setPosition', x, y]);
            Object.assign(this.bounds, { x, y });
        }
        setBounds(bounds) {
            this.calls.push(['setBounds', bounds]);
            Object.assign(this.bounds, bounds);
        }
        setContentProtection() {}
        setVisibleOnAllWorkspaces() {}
        setAlwaysOnTop() {}
        setSkipTaskbar() {}
        setHiddenInMissionControl() {}
        loadFile() {}
    }
    const handlers = new Map();
    const electron = { BrowserWindow, screen, globalShortcut: {}, ipcMain: {}, desktopCapturer: {} };
    const storage = {
        getPreferences: () => preferences,
        updatePreference: (key, value) => {
            preferences[key] = value;
            return true;
        },
        getKeybinds: () => null,
    };
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(root, 'src/utils/window.js'), 'utf8'), {
        module,
        require: name => (name === 'electron' ? electron : name === '../storage' ? storage : require(name)),
        process: { platform },
        console: { log() {}, warn() {}, error() {} },
        setTimeout,
        __dirname: path.join(root, 'src/utils'),
    });
    const api = module.exports;
    const create = () => api.createWindow(() => {}, {}, { handle: (k, fn) => handlers.set(k, fn), on() {} }, 'file:///index.html');
    return { api, create, screen, state, preferences, windows, handlers };
}

test('display list IPC maps screen.getAllDisplays to id/label/bounds/workArea/isPrimary/scaleFactor', async () => {
    const f = fixture({ displays: [PRIMARY, SECOND, SMALL] });
    const win = f.create();
    assert.equal(plain(await f.handlers.get('get-displays')({ sender: {} })).success, false, 'foreign sender rejected');
    const result = plain(await f.handlers.get('get-displays')({ sender: win.webContents }));
    assert.equal(result.success, true);
    assert.deepEqual(result.displays, [
        { id: 1, label: PRIMARY.label, bounds: PRIMARY.bounds, workArea: PRIMARY.workArea, isPrimary: true, scaleFactor: 2 },
        { id: 724, label: SECOND.label, bounds: SECOND.bounds, workArea: SECOND.workArea, isPrimary: false, scaleFactor: 1 },
        { id: 9, label: 'Display 9', bounds: SMALL.bounds, workArea: SMALL.workArea, isPrimary: false, scaleFactor: 1 },
    ]);
});

test('creation with no preference keeps the default placement (no x/y passed)', () => {
    const win = fixture().create();
    assert.equal(win.options.width, 1100);
    assert.equal(win.options.height, 800);
    assert.equal('x' in win.options, false);
    assert.equal('y' in win.options, false);
});

test('creation places the window centered inside the chosen display work area', () => {
    const win = fixture({ prefs: { overlayDisplayId: 724 } }).create();
    assert.deepEqual(
        { x: win.options.x, y: win.options.y, width: win.options.width, height: win.options.height },
        { x: 1512 + (2560 - 1100) / 2, y: -175 + Math.round((1415 - 800) / 2), width: 1100, height: 800 }
    );
    assert.equal(win.options.minWidth, 280, 'existing sizing logic unchanged');
});

test('creation clamps the size to a display smaller than the default window', () => {
    const win = fixture({ prefs: { overlayDisplayId: 9 }, displays: [PRIMARY, SMALL] }).create();
    assert.deepEqual(
        { x: win.options.x, y: win.options.y, width: win.options.width, height: win.options.height },
        { x: -1024, y: 0, width: 1024, height: 600 }
    );
});

test('creation ignores a saved display that no longer exists', () => {
    const win = fixture({ prefs: { overlayDisplayId: 555 } }).create();
    assert.equal('x' in win.options, false);
});

test('preference change repositions the existing window with setBounds, back to primary on null', () => {
    const f = fixture();
    const win = f.create();
    f.preferences.overlayDisplayId = 724;
    assert.equal(f.api.applyOverlayDisplay(win), true);
    assert.equal(f.windows.length, 1, 'no recreation');
    assert.deepEqual(plain(win.calls.at(-1)), ['setBounds', { x: 2242, y: 133, width: 1100, height: 800 }]);
    f.preferences.overlayDisplayId = null;
    f.api.applyOverlayDisplay(win);
    assert.deepEqual(plain(win.calls.at(-1)), ['setBounds', { x: 206, y: 110, width: 1100, height: 800 }]);
});

test('win32 reposition is followed by the hit-test refresh jiggle', () => {
    const f = fixture({ platform: 'win32' });
    const win = f.create();
    f.preferences.overlayDisplayId = 724;
    f.api.applyOverlayDisplay(win);
    assert.deepEqual(
        plain(win.calls.slice(-3)).map(c => c[0]),
        ['setBounds', 'setPosition', 'setPosition']
    );
    assert.deepEqual(plain(win.calls.at(-1)), ['setPosition', 2242, 133]);
});

test('display-removed for the selected display resets the preference to null and lands on primary', () => {
    const f = fixture({ prefs: { overlayDisplayId: 724 } });
    const win = f.create();
    f.state.displays = [PRIMARY];
    f.screen.emit('display-removed', {}, SECOND);
    assert.equal(f.preferences.overlayDisplayId, null);
    assert.deepEqual(plain(win.calls.at(-1)), ['setBounds', { x: 206, y: 110, width: 1100, height: 800 }]);
});

test('display-removed for another display leaves the window and preference alone; listener is removed on close', () => {
    const f = fixture({ prefs: { overlayDisplayId: 724 }, displays: [PRIMARY, SECOND, SMALL] });
    const win = f.create();
    f.screen.emit('display-removed', {}, SMALL);
    assert.equal(f.preferences.overlayDisplayId, 724);
    assert.equal(win.calls.length, 0);
    win.emit('closed');
    assert.equal(f.screen.listenerCount('display-removed'), 0);
});

test('storage IPC validates overlayDisplayId/macOSAudioCapture and reports successful preference updates', async () => {
    const handlers = new Map();
    const updates = [];
    const contents = { mainFrame: {} };
    require('../src/utils/storage-ipc')({
        ipcMain: { handle: (k, fn) => handlers.set(k, fn) },
        storage: { getPreferences: () => ({ overlayDisplayId: 724, macOSAudioCapture: 'loopback' }), updatePreference: () => true },
        getWindow: () => ({ webContents: contents }),
        getDefaultKeybinds: () => ({}),
        applyKeybinds() {},
        onPreferenceUpdated: (key, value) => updates.push([key, value]),
    });
    const event = { sender: contents, senderFrame: contents.mainFrame };
    const update = (k, v) => handlers.get('storage:update-preference')(event, k, v);
    assert.equal(update('overlayDisplayId', 724).success, true);
    assert.equal(update('overlayDisplayId', null).success, true);
    assert.equal(update('overlayDisplayId', '724').success, false);
    assert.equal(update('overlayDisplayId', 1.5).success, false);
    assert.equal(update('macOSAudioCapture', 'systemAudioDump').success, true);
    assert.equal(update('macOSAudioCapture', 'other').success, false);
    assert.deepEqual(updates, [
        ['overlayDisplayId', 724],
        ['overlayDisplayId', null],
        ['macOSAudioCapture', 'systemAudioDump'],
    ]);
    const prefs = handlers.get('storage:get-preferences')(event).data;
    assert.deepEqual(prefs, { overlayDisplayId: 724, macOSAudioCapture: 'loopback' });
});

// uiScale zooms the page, but the window minimum is in DIPs; it scales with uiScale so the zoomed UI keeps at least its 1x room.
test('window minimum: 280x320 at scale 1 and below, scaled up above 1 at creation', () => {
    for (const [uiScale, width, height] of [
        [undefined, 280, 320],
        [1, 280, 320],
        [0.8, 280, 320],
        [1.25, 350, 400],
        [1.3, 364, 416],
    ]) {
        const win = fixture({ prefs: { uiScale } }).create();
        assert.deepEqual([win.options.minWidth, win.options.minHeight], [width, height], 'uiScale=' + uiScale);
    }
    // Never larger than the target display's work area.
    const small = fixture({ prefs: { uiScale: 1.3, overlayDisplayId: SMALL.id }, displays: [PRIMARY, SMALL] }).create();
    assert.deepEqual([small.options.minWidth, small.options.minHeight], [364, 416]);
    const tiny = { ...SMALL, id: 10, workArea: { x: -800, y: 0, width: 800, height: 400 } };
    const clamped = fixture({ prefs: { uiScale: 1.3, overlayDisplayId: tiny.id }, displays: [PRIMARY, tiny] }).create();
    assert.deepEqual([clamped.options.minWidth, clamped.options.minHeight], [364, 400]);
});

test('changing uiScale live raises the minimum and grows a too-small window inside its work area; scale 1 restores 280x320', () => {
    const f = fixture();
    const win = f.create();
    Object.assign(win.bounds, { x: 1512 - 300, y: 982 - 330, width: 300, height: 330 });
    win.calls.length = 0;
    f.preferences.uiScale = 1.3;
    assert.deepEqual(plain(f.api.applyMinimumWindowSize(win)), { width: 364, height: 416 });
    assert.deepEqual(win.minimum, { width: 364, height: 416 });
    const grown = win.calls.find(call => call[0] === 'setBounds')[1];
    assert.equal(grown.width, 364);
    assert.equal(grown.height, 416);
    assert.ok(grown.x + grown.width <= PRIMARY.workArea.x + PRIMARY.workArea.width, 'kept inside the work area horizontally');
    assert.ok(grown.y + grown.height <= PRIMARY.workArea.y + PRIMARY.workArea.height, 'kept inside the work area vertically');

    win.calls.length = 0;
    assert.deepEqual(plain(f.api.applyMinimumWindowSize(win, 1)), { width: 280, height: 320 });
    assert.deepEqual(
        win.calls.map(call => call[0]),
        ['setMinimumSize'],
        'lowering the scale only relaxes the minimum, the window keeps its size'
    );
});

test('a uiScale preference update reaches the window minimum through onPreferenceUpdated', () => {
    const main = fs.readFileSync(path.join(root, 'src/index.js'), 'utf8');
    assert.match(main, /if \(key === 'uiScale'\) applyMinimumWindowSize\(mainWindow\);/);
    assert.match(main, /applyMinimumWindowSize,\n\s*applyWindowFocusability,\n\} = require\('\.\/utils\/window'\)/);
});
