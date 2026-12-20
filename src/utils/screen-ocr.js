'use strict';

// Screen text reader for the typing-follow feature (parent spec #1, Module A).
//
// Contract: createScreenTextReader() -> { sample() }. sample() resolves to one
// of:
//   { lines: [{ text, box }] }        — OCR rows from the captured screen frame
//   { unchanged: true }                — pixel fingerprint matches the last frame
//   { unavailable: 'permission' }      — no screen-recording permission / capture failed
//   { unavailable: 'platform' }        — not macOS
//   { unavailable: 'helper' }          — Vision helper missing / crashed / timed out
// It never throws: every failure path collapses into an `unavailable` result so
// the caller can simply stop following and retry later.
//
// `box` is the normalized bounding box (0..1, top-left origin) of a recognized
// text row in the captured frame, as produced by the macOS Vision helper
// (src/native/ocr/ocr.swift, compiled to src/assets/desknote-ocr).

const { spawn } = require('child_process');
const path = require('node:path');
const crypto = require('node:crypto');

// 16x16 white PNG. The first Vision inference on a fresh process is ~20s cold,
// so the reader feeds this blank frame once at startup to load the model and
// keep it resident; subsequent real frames are warm (<200ms).
const WARMUP_IMAGE = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAAXNSR0IArs4c6QAAADhlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAAqACAAQAAAABAAAAEKADAAQAAAABAAAAEAAAAAAXnVPIAAAAIklEQVQ4EWP8DwQMFAAmCvSCtY4awMAwGgajYQDKDAOfDgBrygQcINQZEQAAAABJRU5ErkJggg==',
    'base64'
);

function fingerprint(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

function createScreenTextReader(options = {}) {
    const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 20000;
    const captureTimeoutMs = Number.isFinite(options.captureTimeoutMs) ? options.captureTimeoutMs : 10000;

    const state = {
        proc: null,
        warming: null, // Promise<boolean> | null
        ready: false,
        lastFingerprint: null,
        outstanding: null, // { resolve, timer } | null — one in-flight OCR request
        stdoutBuffer: '',
    };

    function failOutstanding() {
        if (state.outstanding) {
            clearTimeout(state.outstanding.timer);
            state.outstanding.resolve(null);
            state.outstanding = null;
        }
    }

    function helperBinary() {
        const { app } = require('electron');
        return app.isPackaged ? path.join(process.resourcesPath, 'desknote-ocr') : path.join(__dirname, '..', 'assets', 'desknote-ocr');
    }

    function request(image) {
        return new Promise(resolve => {
            if (!state.proc || state.proc.killed) return resolve(null);
            const timer = setTimeout(() => {
                if (state.outstanding?.resolve === resolve) {
                    state.outstanding = null;
                    resolve(null);
                }
            }, timeoutMs);
            state.outstanding = { resolve, timer };
            state.proc.stdin.write(JSON.stringify({ image: image.toString('base64') }) + '\n');
        });
    }

    function onStdout(chunk) {
        state.stdoutBuffer += chunk.toString('utf8');
        let newline;
        while ((newline = state.stdoutBuffer.indexOf('\n')) !== -1) {
            const line = state.stdoutBuffer.slice(0, newline).trim();
            state.stdoutBuffer = state.stdoutBuffer.slice(newline + 1);
            if (!line || !state.outstanding) continue;
            let message = null;
            try {
                message = JSON.parse(line);
            } catch {
                // ignore non-JSON helper output
            }
            clearTimeout(state.outstanding.timer);
            state.outstanding.resolve(message);
            state.outstanding = null;
        }
    }

    function spawnHelper() {
        const proc = spawn(helperBinary(), [], { stdio: ['pipe', 'pipe', 'pipe'] });
        state.proc = proc;
        proc.stdout.on('data', onStdout);
        proc.on('close', () => {
            state.ready = false;
            state.proc = null;
            failOutstanding();
        });
        proc.on('error', () => {
            state.ready = false;
            state.proc = null;
            failOutstanding();
        });
        return proc;
    }

    // Resolve true once the helper has answered a warm-up frame (model loaded).
    function startHelper() {
        return new Promise(resolve => {
            const proc = spawnHelper();
            proc.on('error', () => resolve(false));
            proc.on('spawn', () => {
                request(WARMUP_IMAGE).then(result => {
                    state.ready = !!(result && Array.isArray(result.lines));
                    resolve(state.ready);
                });
            });
        });
    }

    function ensureHelper() {
        if (state.ready) return Promise.resolve(true);
        if (state.warming) return state.warming;
        state.warming = startHelper().then(ok => {
            state.warming = null;
            return ok;
        });
        return state.warming;
    }

    // 助手窗口开了内容保护(setContentProtection(true) → NSWindow.sharingType = .none,CGWindowList 里
    // kCGWindowSharingState=0),抓帧不会把助手窗口拍进去,所以不必像 capture-question-screen 那样隐藏窗口。
    function captureFrame() {
        const { desktopCapturer, screen } = require('electron');
        const display = screen.getPrimaryDisplay();
        const scale = Math.min(display.scaleFactor || 1, 2560 / display.size.width);
        const thumbnailSize = {
            width: Math.round(display.size.width * scale),
            height: Math.round(display.size.height * scale),
        };
        let timer;
        const timeout = new Promise(resolve => {
            timer = setTimeout(() => resolve(null), captureTimeoutMs);
        });
        return Promise.race([
            desktopCapturer.getSources({ types: ['screen'], thumbnailSize }).then(sources => {
                const source = sources.find(item => item.display_id === String(display.id)) || (sources.length === 1 ? sources[0] : null);
                if (!source || source.thumbnail.isEmpty()) return null;
                return {
                    jpeg: source.thumbnail.toJPEG(90),
                    fingerprint: fingerprint(source.thumbnail.toBitmap()),
                };
            }),
            timeout,
        ])
            .catch(() => null)
            .finally(() => clearTimeout(timer));
    }

    async function sample() {
        if (process.platform !== 'darwin') return { unavailable: 'platform' };

        const { systemPreferences } = require('electron');
        if (systemPreferences.getMediaAccessStatus('screen') !== 'granted') return { unavailable: 'permission' };

        if (!(await ensureHelper())) return { unavailable: 'helper' };

        const frame = await captureFrame();
        if (!frame) return { unavailable: 'permission' };

        if (frame.fingerprint === state.lastFingerprint) return { unchanged: true };
        state.lastFingerprint = frame.fingerprint;

        const result = await request(frame.jpeg);
        if (!result || !Array.isArray(result.lines)) return { unavailable: 'helper' };

        return { lines: result.lines };
    }

    return { sample };
}

module.exports = { createScreenTextReader };
