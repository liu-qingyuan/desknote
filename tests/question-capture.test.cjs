const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
function fixture({ visible = true, failure = false } = {}) {
    const handlers = new Map(),
        events = [];
    let shown = visible;
    const win = {
        isDestroyed: () => false,
        isVisible: () => shown,
        getBounds: () => ({ x: 0, y: 0, width: 1100, height: 800 }),
        hide: () => {
            shown = false;
            events.push('hide');
        },
        showInactive: () => {
            shown = true;
            events.push('restore');
        },
        webContents: { send() {} },
    };
    const native = {
        getSources: async () => {
            events.push('capture');
            assert.equal(shown, false, 'the assistant must NOT be visible in the captured frame');
            if (failure) throw Error('NATIVE_CAPTURE_FAILURE');
            return [
                {
                    display_id: '42',
                    thumbnail: { isEmpty: () => false, getSize: () => ({ width: 1800, height: 1200 }), toJPEG: () => Buffer.alloc(2000, 255) },
                },
            ];
        },
    };
    const context = {
        module: { exports: {} },
        console,
        process: { platform: 'darwin' },
        setTimeout,
        clearTimeout,
        Buffer,
        require: n =>
            n === 'electron'
                ? {
                      ipcMain: { handle: (k, fn) => handlers.set(k, fn), on() {} },
                      desktopCapturer: native,
                      systemPreferences: { getMediaAccessStatus: () => 'granted' },
                      screen: { getDisplayMatching: () => ({ id: 42, size: { width: 1800, height: 1200 }, scaleFactor: 1 }) },
                  }
                : n === '../storage'
                  ? {}
                  : require(n),
    };
    vm.runInNewContext(fs.readFileSync(path.join(process.env.CD_TEST_TARGET || path.join(__dirname, '..'), 'src/utils/window.js'), 'utf8'), context);
    context.module.exports.setupWindowIpcHandlers(win, () => {}, {});
    return { handlers, events, win, isVisible: () => shown };
}
test('fresh native question capture hides its own assistant then restores it, including failure; never shows an already hidden window', async () => {
    for (const options of [{}, { failure: true }, { visible: false }]) {
        const f = fixture(options),
            handler = f.handlers.get('capture-question-screen');
        assert.equal(typeof handler, 'function', 'native screenshot interface exists');
        const r = await handler({ sender: f.win.webContents }, { quality: 0.6 });
        assert.equal(r.success, !options.failure);
        assert.ok(f.events.includes('capture'));
        assert.equal(f.isVisible(), options.visible !== false);
        if (options.visible !== false) assert.ok(f.events.indexOf('hide') < f.events.indexOf('capture'));
        if (options.failure) assert.match(r.error, /NATIVE_CAPTURE_FAILURE/);
    }
});
