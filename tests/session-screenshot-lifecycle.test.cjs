const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
function fixture() {
    let finish, timeout;
    const routes = [],
        statuses = [];
    const context = {
        window: {
            deskNoteCapture: {
                captureQuestion(quality) {
                    routes.push(quality);
                    return new Promise(r => {
                        finish = r;
                    });
                },
            },
        },
        desknote: { setStatus: s => statuses.push(s) },
        setTimeout: fn => {
            timeout = fn;
            return 1;
        },
        clearTimeout() {},
        currentImageQuality: 'medium',
        Promise,
    };
    const text = fs.readFileSync(path.join(root, 'src/utils/renderer.js'), 'utf8');
    const start = text.indexOf('const MANUAL_SCREENSHOT_PROMPT'),
        end = text.indexOf('window.submitQuestionScreenshots', start);
    vm.runInNewContext(text.slice(start, end) + ';this.capture=captureManualScreenshot;', context);
    return {
        capture: context.capture,
        routes,
        statuses,
        expire: () => timeout?.(),
        hasDeadline: () => typeof timeout === 'function',
        resolve: () => finish({ success: true, data: 'fixture' }),
    };
}

test('single screenshot capture has a bounded wait and does not submit a late frame', async () => {
    const f = fixture(),
        request = f.capture();
    assert.equal(f.hasDeadline(), true, 'screenshot invocation must have a renderer deadline');
    f.expire();
    assert.match((await request).error, /截图超时/);
    f.resolve();
    assert.deepEqual(f.routes, [0.6]);
    assert.ok(f.statuses.some(s => s.includes('截图超时')));
});
test('a capture finishing after session close is not sent into a newer session', async () => {
    const f = fixture();
    let active = true;
    const pending = f.capture(null, () => active);
    active = false;
    f.resolve();
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(f.routes, [0.6]);
    const result = await pending;
    assert.equal(result.success, false);
    assert.equal(result.cancelled, true);
});
