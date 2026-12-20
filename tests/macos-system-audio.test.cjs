const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const systemAudio = require('../src/utils/system-audio');

const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const plain = value => JSON.parse(JSON.stringify(value));

test('macOS capture mode defaults to loopback and only an explicit systemAudioDump selects the legacy binary', () => {
    const { getMacOSAudioCaptureMode } = systemAudio;
    assert.equal(getMacOSAudioCaptureMode(undefined), 'loopback');
    assert.equal(getMacOSAudioCaptureMode({}), 'loopback');
    assert.equal(getMacOSAudioCaptureMode({ macOSAudioCapture: 'loopback' }), 'loopback');
    assert.equal(getMacOSAudioCaptureMode({ macOSAudioCapture: 'bogus' }), 'loopback');
    assert.equal(getMacOSAudioCaptureMode({ macOSAudioCapture: 'systemAudioDump' }), 'systemAudioDump');
});

test('PCM chunker emits 100 ms mono 16-bit chunks at 24 kHz across uneven worklet/processor frames', () => {
    const chunks = [];
    const chunker = systemAudio.createPcmChunker(chunk => chunks.push(chunk));
    assert.equal(chunker.size, 2400);
    let value = 0;
    const frame = n => Float32Array.from({ length: n }, () => (value++ % 100) / 200);
    chunker.push(frame(4096));
    assert.equal(chunks.length, 1, '4096 samples yield one full chunk, remainder carried');
    chunker.push(frame(4096));
    assert.equal(chunks.length, 3);
    for (const chunk of chunks) {
        assert.ok(chunk instanceof Int16Array);
        assert.equal(chunk.length, 2400);
        assert.equal(chunk.buffer.byteLength, 4800, 'same byte size as a SystemAudioDump chunk after stereo→mono');
    }
    // Continuity: sample i of the stream lands at chunk[i / 2400][i % 2400].
    const expected = systemAudio.floatToInt16(Float32Array.from({ length: 7200 }, (_, i) => (i % 100) / 200));
    assert.deepEqual(Array.from(chunks.flatMap(c => Array.from(c))), Array.from(expected));
});

test('float→int16 conversion clamps and scales like the existing renderer conversion', () => {
    assert.deepEqual(Array.from(systemAudio.floatToInt16(Float32Array.from([0, 1, -1, 2, -2, 0.5]))), [0, 32767, -32768, 32767, -32768, 16383]);
});

function loadGemini(preferences) {
    const spawns = [];
    const sent = [];
    const handlers = new Map();
    const win = { webContents: { send: (channel, data) => sent.push([channel, data]) } };
    const spawn = (command, args) => {
        const proc = new EventEmitter();
        proc.stdout = new EventEmitter();
        proc.stderr = new EventEmitter();
        proc.kills = [];
        proc.kill = signal => proc.kills.push(signal);
        if (command === 'pkill') setImmediate(() => proc.emit('close', 1));
        else proc.pid = 4242;
        spawns.push({ command, args, proc });
        return proc;
    };
    const file = path.join(root, 'src/utils/gemini.js');
    const realRequire = createRequire(file);
    const stubs = {
        electron: { BrowserWindow: { getAllWindows: () => [win] }, ipcMain: {}, app: { isPackaged: false } },
        child_process: { spawn },
        '../storage': new Proxy({ getPreferences: () => preferences }, { get: (t, k) => t[k] ?? (() => ({})) }),
        '../audioUtils': { saveDebugAudio() {} },
    };
    const module = { exports: {} };
    const context = {
        module,
        exports: module.exports,
        require: name => stubs[name] ?? realRequire(name),
        process: { platform: 'darwin', env: {}, stdout: { write() {} }, resourcesPath: '/res' },
        console: { log() {}, warn() {}, error() {} },
        Buffer,
        setTimeout,
        clearTimeout,
        setImmediate,
        __dirname: path.dirname(file),
    };
    context.global = context;
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), context);
    const geminiSessionRef = { current: null };
    module.exports.setupGeminiIpcHandlers(geminiSessionRef, { handle: (k, fn) => handlers.set(k, fn), on() {} });
    return { gemini: module.exports, handlers, spawns, sent, geminiSessionRef };
}

test("'loopback' start never spawns SystemAudioDump, cleans up leftovers, and stop tells the renderer to release the stream", async () => {
    const f = loadGemini({ macOSAudioCapture: 'loopback' });
    assert.deepEqual(plain(await f.handlers.get('start-macos-audio')({})), { success: true, mode: 'loopback' });
    assert.deepEqual(
        f.spawns.map(s => s.command),
        ['pkill'],
        'only the cleanup pkill runs'
    );
    assert.deepEqual(plain(f.spawns[0].args), ['-f', 'SystemAudioDump']);
    assert.deepEqual(plain(await f.handlers.get('stop-macos-audio')({})), { success: true });
    assert.deepEqual(f.sent, [['macos-loopback-stop', undefined]]);
    f.gemini.stopMacOSAudioCapture();
    assert.equal(f.sent.length, 1, 'a second stop is a no-op');
});

test("'systemAudioDump' behaves as before: spawns the binary, chunks 100 ms stereo to mono, and is killed on stop", async () => {
    const f = loadGemini({ macOSAudioCapture: 'systemAudioDump' });
    const realtime = [];
    f.geminiSessionRef.current = { sendRealtimeInput: async input => realtime.push(input) };
    assert.deepEqual(plain(await f.handlers.get('start-macos-audio')({})), { success: true, mode: 'systemAudioDump' });
    assert.deepEqual(
        f.spawns.map(s => path.basename(s.command)),
        ['pkill', 'SystemAudioDump']
    );
    const dump = f.spawns[1].proc;
    const stereo = Buffer.alloc(9600 + 100);
    for (let i = 0; i < 2400; i++) {
        stereo.writeInt16LE(i, i * 4);
        stereo.writeInt16LE(-1, i * 4 + 2);
    }
    dump.stdout.emit('data', stereo);
    assert.equal(realtime.length, 1, 'one full 100 ms chunk dispatched, partial remainder held');
    assert.equal(realtime[0].audio.mimeType, 'audio/pcm;rate=24000');
    const mono = Buffer.from(realtime[0].audio.data, 'base64');
    assert.equal(mono.length, 4800);
    assert.equal(mono.readInt16LE(2 * 2399), 2399, 'left channel kept');
    await f.handlers.get('stop-macos-audio')({});
    assert.deepEqual(dump.kills, ['SIGTERM']);
    assert.deepEqual(f.sent, [], 'no loopback event for the legacy path');
});

test('switching from loopback to systemAudioDump between sessions releases the loopback stream first', async () => {
    const prefs = { macOSAudioCapture: 'loopback' };
    const f = loadGemini(prefs);
    await f.handlers.get('start-macos-audio')({});
    prefs.macOSAudioCapture = 'systemAudioDump';
    const result = await f.handlers.get('start-macos-audio')({});
    assert.equal(result.mode, 'systemAudioDump');
    assert.deepEqual(f.sent, [['macos-loopback-stop', undefined]]);
});
