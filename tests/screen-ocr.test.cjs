const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const plain = value => JSON.parse(JSON.stringify(value));

// Fake resident OCR helper: one child process whose stdin writes are parsed as
// JSON requests and answered (or not) from a response queue. Emitting 'spawn'
// on the next tick mirrors real child_process timing.
function makeSpawn({ responses, onSpawnError = false } = {}) {
    const spawns = [];
    const requests = [];
    const queue = responses ? [...responses] : null;
    const spawn = (cmd, args, opts) => {
        const proc = new EventEmitter();
        proc.stdout = new EventEmitter();
        proc.stderr = new EventEmitter();
        proc.stdin = { write: chunk => requests.push(JSON.parse(chunk.toString())) };
        proc.killed = false;
        proc.kill = () => {
            proc.killed = true;
            proc.emit('close', 0);
        };
        proc.cmd = cmd;
        spawns.push(proc);
        setImmediate(() => {
            if (onSpawnError) proc.emit('error', new Error('ENOENT'));
            else proc.emit('spawn');
        });
        // Answer each request on a later tick so the reader observes real async.
        const stdout = proc.stdout;
        const answer = () => {
            if (queue) {
                const next = queue.shift();
                if (next !== undefined) stdout.emit('data', JSON.stringify(next) + '\n');
            } else {
                stdout.emit('data', JSON.stringify({ lines: [{ text: 'nums[i]', box: { x: 0.1, y: 0.2, w: 0.3, h: 0.05 } }] }) + '\n');
            }
        };
        const origWrite = proc.stdin.write;
        proc.stdin.write = chunk => {
            origWrite(chunk);
            setImmediate(answer);
        };
        return proc;
    };
    return { spawns, spawn, requests };
}

const LINE = { text: 'nums[i]', box: { x: 0.1, y: 0.2, w: 0.3, h: 0.05 } };

function load({ platform = 'darwin', permission = 'granted', bitmaps, responses, onSpawnError, timeoutMs } = {}) {
    const fake = makeSpawn({ responses, onSpawnError });
    let captureCount = 0;
    const bitmapAt = () => {
        const bmp = bitmaps ? bitmaps[Math.min(captureCount, bitmaps.length - 1)] : Buffer.from([1, 2, 3]);
        captureCount += 1;
        return bmp;
    };
    const electron = {
        app: { isPackaged: false },
        systemPreferences: { getMediaAccessStatus: () => permission },
        screen: { getPrimaryDisplay: () => ({ id: 42, size: { width: 1440, height: 900 }, scaleFactor: 2 }) },
        desktopCapturer: {
            getSources: async () => [
                {
                    display_id: '42',
                    thumbnail: {
                        isEmpty: () => false,
                        toJPEG: () => Buffer.from([9, 9, 9]),
                        toBitmap: () => bitmapAt(),
                    },
                },
            ],
        },
    };
    const file = path.join(root, 'src/utils/screen-ocr.js');
    const realRequire = createRequire(file);
    const stubs = {
        child_process: { spawn: fake.spawn },
        electron,
    };
    const module = { exports: {} };
    const context = {
        module,
        exports: module.exports,
        require: name => stubs[name] ?? realRequire(name),
        process: { platform, resourcesPath: '/res' },
        console: { log() {}, warn() {}, error() {} },
        Buffer,
        setTimeout,
        clearTimeout,
        setImmediate,
        Promise,
        __dirname: path.dirname(file),
    };
    context.global = context;
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), context);
    return { reader: module.exports.createScreenTextReader({ timeoutMs }), fake, electron };
}

test('sample() returns OCR lines with text and normalized box on a real (stubbed) macOS frame', async () => {
    const f = load();
    const result = await f.reader.sample();
    assert.deepEqual(plain(result), { lines: [LINE], changedBox: null });
    assert.equal(f.fake.spawns.length, 1, 'one resident helper process');
    // warm-up frame first, then the real frame
    assert.equal(f.fake.requests.length, 2);
    assert.ok(f.fake.requests[0].image && f.fake.requests[1].image, 'frames are sent base64-encoded');
});

test('an unchanged frame returns { unchanged: true } and does not re-run OCR', async () => {
    const f = load({ bitmaps: [Buffer.from([7, 7, 7])] });
    const first = await f.reader.sample();
    assert.deepEqual(plain(first), { lines: [LINE], changedBox: null });
    const second = await f.reader.sample();
    assert.deepEqual(plain(second), { unchanged: true });
    assert.equal(f.fake.requests.length, 2, 'warm-up + one real frame only; no second OCR request');
});

test('a changed frame re-runs OCR while keeping the single resident helper', async () => {
    const f = load({ bitmaps: [Buffer.from([1]), Buffer.from([2])] });
    assert.deepEqual(plain(await f.reader.sample()), { lines: [LINE], changedBox: null });
    assert.deepEqual(plain(await f.reader.sample()), { lines: [LINE], changedBox: null });
    assert.equal(f.fake.spawns.length, 1, 'helper is spawned exactly once across frames');
});

test('non-macOS returns { unavailable: "platform" } without touching the helper', async () => {
    const f = load({ platform: 'linux' });
    assert.deepEqual(plain(await f.reader.sample()), { unavailable: 'platform' });
    assert.equal(f.fake.spawns.length, 0);
});

test('missing screen-recording permission returns { unavailable: "permission" }', async () => {
    const f = load({ permission: 'denied' });
    assert.deepEqual(plain(await f.reader.sample()), { unavailable: 'permission' });
    assert.equal(f.fake.spawns.length, 0);
});

test('helper that fails to warm up returns { unavailable: "helper" }', async () => {
    const f = load({ responses: [{ error: 'vision' }] });
    assert.deepEqual(plain(await f.reader.sample()), { unavailable: 'helper' });
});

test('helper binary missing (spawn error) returns { unavailable: "helper" }', async () => {
    const f = load({ onSpawnError: true });
    assert.deepEqual(plain(await f.reader.sample()), { unavailable: 'helper' });
});

test('helper warmed but a later OCR request errors returns { unavailable: "helper" }', async () => {
    const f = load({ responses: [{ lines: [] }, { error: 'vision' }] });
    assert.deepEqual(plain(await f.reader.sample()), { unavailable: 'helper' });
});

test('helper that never answers times out into { unavailable: "helper" }', async () => {
    const f = load({ responses: [], timeoutMs: 40 });
    assert.deepEqual(plain(await f.reader.sample()), { unavailable: 'helper' });
});

test('capture returning no frame returns { unavailable: "permission" }', async () => {
    const f = load({});
    f.electron.desktopCapturer.getSources = async () => [];
    assert.deepEqual(plain(await f.reader.sample()), { unavailable: 'permission' });
});

// diffBoundingBox is a pure seam, unit-tested directly with small same-size RGBA buffers.
const { diffBoundingBox } = require('../src/utils/screen-ocr.js');

function bitmap(width, height, paint) {
    const buf = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            if (paint(x, y)) {
                buf[i] = 255;
                buf[i + 1] = 255;
                buf[i + 2] = 255;
            }
        }
    }
    return buf;
}

test('diffBoundingBox reports the normalized bounding box of changed pixels', () => {
    const width = 10;
    const height = 10;
    const before = bitmap(width, height, () => false);
    const after = bitmap(width, height, (x, y) => x >= 4 && x <= 6 && y >= 4 && y <= 6);
    assert.deepEqual(diffBoundingBox(before, after, width, height), { x: 0.4, y: 0.4, w: 0.4, h: 0.4 });
});

test('diffBoundingBox returns null when nothing changed or buffers are incomparable', () => {
    const width = 4;
    const height = 4;
    const a = bitmap(width, height, () => false);
    assert.equal(diffBoundingBox(a, Buffer.from(a), width, height), null);
    assert.equal(diffBoundingBox(a, Buffer.from([1, 2, 3]), width, height), null);
    assert.equal(diffBoundingBox(null, a, width, height), null);
});
