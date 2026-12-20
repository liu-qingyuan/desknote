'use strict';

// Focused checks for the microphone "none" input option and the "hide my own transcript" switch.
// Both are ported from the Offer Hunter implementation: `none` stops real microphone capture in `both`
// mode (but falls back to the default device in `mic_only`), and `hideCandidateTranscript` only hides
// source === 'mic' bubbles while the recognizer keeps running in the background.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// Evaluates the object literal that starts at `marker` in a source file.
function objectLiteral(source, marker, context = {}) {
    const start = source.indexOf(marker);
    assert.ok(start >= 0, marker + ' exists');
    const open = source.indexOf('{', start);
    let depth = 0;
    let end = open;
    for (; end < source.length; end++) {
        if (source[end] === '{') depth++;
        if (source[end] === '}' && --depth === 0) break;
    }
    return vm.runInNewContext('(' + source.slice(open, end + 1) + ')', context);
}

// ---- renderer: startCapture microphone gating ------------------------------------------------

function rendererFixture({ mode = 'both', deviceId = 'none' } = {}) {
    const source = read('src/utils/renderer.js');
    const start = source.indexOf('async function startCapture(');
    const end = source.search(/\n(?:async )?function setupLinuxMicProcessing\(/);
    const calls = { microphone: 0, setup: 0, systemAudio: 0, status: [] };
    const stream = { getAudioTracks: () => [{ label: 'Mic fixture' }], getVideoTracks: () => [], getTracks: () => [] };
    const context = {
        getSessionInputMode: require('../src/utils/session-purpose').getSessionInputMode,
        preferencesCache: {
            providerMode: 'subscription',
            subscriptionAudioMode: mode,
            sessionPurpose: 'interview',
            microphoneDeviceId: deviceId,
        },
        loadPreferencesCache: async () => {},
        currentImageQuality: 'medium',
        isMacOS: true,
        isLinux: false,
        SAMPLE_RATE: 24000,
        mediaStream: null,
        console: { log() {}, warn() {}, error() {} },
        navigator: { mediaDevices: { getDisplayMedia: () => Promise.reject(new Error('not used')) } },
        window: {
            deskNoteAudio: {
                startSystemAudio: async () => {
                    calls.systemAudio++;
                    return { success: true, mode: 'systemAudioDump' };
                },
            },
        },
        requestMicrophone: async () => {
            calls.microphone++;
            return stream;
        },
        setupLinuxMicProcessing: () => {
            calls.setup++;
        },
        stopCapture: () => {},
        desknote: { setStatus: s => calls.status.push(s) },
    };
    vm.createContext(context);
    vm.runInContext(source.slice(start, end) + '\nglobalThis.capture = startCapture;', context);
    return { calls, capture: context.capture };
}

test('renderer: both + none does not capture or set up the microphone', async () => {
    const { calls, capture } = rendererFixture({ mode: 'both', deviceId: 'none' });
    assert.equal(await capture(), true);
    assert.equal(calls.microphone, 0);
    assert.equal(calls.setup, 0);
    assert.equal(calls.systemAudio, 1);
});

test('renderer: both + real device still captures the microphone', async () => {
    const { calls, capture } = rendererFixture({ mode: 'both', deviceId: 'dev-1' });
    assert.equal(await capture(), true);
    assert.equal(calls.microphone, 1);
    assert.equal(calls.setup, 1);
});

test('renderer: mic_only + none falls back to the default device and still captures', async () => {
    const { calls, capture } = rendererFixture({ mode: 'mic_only', deviceId: 'none' });
    assert.equal(await capture(), true);
    assert.equal(calls.microphone, 1);
    assert.equal(calls.setup, 1);
    assert.equal(calls.systemAudio, 0);
});

// ---- renderer: requestMicrophone treats 'none' as no device id --------------------------------

function requestMicrophoneFixture(deviceId) {
    const source = read('src/utils/renderer.js');
    const start = source.indexOf('function requestMicrophone()');
    const end = source.indexOf('function stopMicrophoneCapture()');
    let constraints = null;
    const context = {
        preferencesCache: { microphoneDeviceId: deviceId, providerMode: 'subscription', microphoneProcessing: 'raw' },
        SAMPLE_RATE: 24000,
        isMacOS: false,
        navigator: { mediaDevices: { getUserMedia: c => ((constraints = c), Promise.resolve({})) } },
        console: { log() {}, warn() {}, error() {} },
    };
    vm.createContext(context);
    vm.runInContext(source.slice(start, end) + '\nglobalThis.requestMicrophone = requestMicrophone;', context);
    return { requestMicrophone: context.requestMicrophone, getConstraints: () => constraints };
}

test('renderer: requestMicrophone does not pass deviceId for "none"', async () => {
    const f = requestMicrophoneFixture('none');
    await f.requestMicrophone();
    assert.equal(f.getConstraints().audio.deviceId, undefined);
    assert.equal(f.getConstraints().video, false);
});

test('renderer: requestMicrophone passes a real device id as exact', async () => {
    const f = requestMicrophoneFixture('dev-1');
    await f.requestMicrophone();
    assert.equal(f.getConstraints().audio.deviceId.exact, 'dev-1');
});

// ---- gemini: initialize-subscription flags micDisabled ---------------------------------------

function geminiFixture(deviceId) {
    const handlers = new Map();
    let capturedOptions = null;
    const subscription = {
        closeLocalSession() {},
        initializeLocalSession(options) {
            capturedOptions = options;
            return Promise.resolve(true);
        },
        cancelLocalInitialization() {
            return Promise.resolve(true);
        },
        sendLocalImage() {
            return { success: true };
        },
        flushLocalAudio() {
            return { success: true };
        },
    };
    const module = { exports: {} };
    vm.runInNewContext(read('src/utils/gemini.js'), {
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
                  ? { getPreferences: () => ({ microphoneDeviceId: deviceId }), getCredentials: () => ({}) }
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
                                  return { success: true };
                              },
                          }
                        : {},
    });
    module.exports.setupGeminiIpcHandlers({ current: null });
    return { open: () => handlers.get('initialize-subscription')({}, {}, 'interview', ''), options: () => capturedOptions };
}

test('gemini: initialize-subscription flags micDisabled when the device is "none"', async () => {
    const f = geminiFixture('none');
    await f.open();
    assert.equal(f.options().micDisabled, true);
});

test('gemini: initialize-subscription leaves micDisabled false for a real device', async () => {
    const f = geminiFixture('dev-1');
    await f.open();
    assert.equal(f.options().micDisabled, false);
});

// ---- subscription: cloud speech sources honour micDisabled -----------------------------------

function subscriptionFixture() {
    const created = [];
    class Engine {
        constructor(options) {
            this.speechProvider = options.speechProvider || 'tencent';
            this.asrEnabled = options.asrEnabled !== false;
        }
        async start() {
            this.ready = true;
        }
        stop() {}
        addCandidateSpeech() {}
        transcribe() {
            return Promise.resolve('');
        }
    }
    const context = {
        module: { exports: {} },
        AbortController,
        Buffer,
        Date,
        Map,
        Promise,
        require(name) {
            if (name === 'node:crypto') return require(name);
            if (name === './subscription-core') return { SubscriptionEngine: Engine, pcm24kToWav: b => b };
            if (name === './gemini') return { sendToRenderer() {}, initializeNewSession: () => [], saveConversationTurn: () => ({ turn: {} }) };
            if (name === './question-images') return require('../src/utils/question-images');
            if (name === './session-purpose') return require('../src/utils/session-purpose');
            if (name === './transportLogger') return { logTransportEvent() {} };
            if (name === './prompts') return { getSystemPrompt: () => '' };
            if (name === './tencentAsr') return { createTencentAsr: opts => (created.push(opts), { start() {}, close() {}, sendAudio() {} }) };
            if (name === './bailianAsr') return { createBailianAsr: opts => (created.push(opts), { start() {}, close() {}, sendAudio() {} }) };
            throw Error(name);
        },
    };
    vm.runInNewContext(read('src/utils/subscription.js'), context);
    return { api: context.module.exports, created };
}

const cloudOptions = (micDisabled, inputMode = 'both') => ({
    inputMode,
    micDisabled,
    speechProvider: 'tencent',
    asrEnabled: true,
    speechSettings: { tencentCredentials: { appId: 'a', secretId: 'b', secretKey: 'c' } },
});

test('subscription: both + micDisabled enables only the system cloud ASR client', async () => {
    const f = subscriptionFixture();
    await f.api.initializeLocalSession(cloudOptions(true), null, 'interview', '');
    // maxSentenceSilenceMs distinguishes the two sources: mic=1200, system=800.
    assert.deepEqual(
        f.created.map(config => config.maxSentenceSilenceMs),
        [800]
    );
    f.api.closeLocalSession();
});

test('subscription: both without micDisabled enables both cloud ASR clients', async () => {
    const f = subscriptionFixture();
    await f.api.initializeLocalSession(cloudOptions(false), null, 'interview', '');
    assert.deepEqual(
        f.created.map(config => config.maxSentenceSilenceMs).sort((a, b) => a - b),
        [800, 1200]
    );
    f.api.closeLocalSession();
});

// ---- settings page and storage plumbing ------------------------------------------------------

test('CustomizeView exposes the "none" microphone option and hideCandidateTranscript toggle', () => {
    const source = read('src/components/views/CustomizeView.js');
    const audio = source.slice(source.indexOf('    renderAudioSection()'));
    assert.match(audio, /<option value="none"/);
    assert.match(audio, /\$\{this\.t\('不用麦克风'\)\}/);
    assert.match(audio, /this\.microphoneDeviceId !== 'none'/);
    assert.match(audio, /id="hideCandidateTranscript"/);
    assert.match(audio, /\$\{this\.t\('隐藏我自己的转写'\)\}/);
    assert.match(audio, /@change=\$\{this\.handleHideCandidateTranscriptChange\}/);
    assert.match(source, /this\.hideCandidateTranscript = prefs\.hideCandidateTranscript === true;/);
    assert.match(source, /updatePreference\('hideCandidateTranscript', value\)/);
});

test('translations cover the mic-none option and hideCandidateTranscript switch', () => {
    const translations = read('src/utils/localized-element.js');
    assert.match(translations, /不用麦克风: '不用麦克风'/);
    assert.match(translations, /不用麦克风: 'Do not use microphone'/);
    assert.match(translations, /隐藏我自己的转写: '隐藏我自己的转写'/);
    assert.match(translations, /隐藏我自己的转写: 'Hide my own transcript'/);
});

test('hideCandidateTranscript defaults to false in storage preferences', () => {
    const defaults = objectLiteral(read('src/storage.js'), 'const DEFAULT_PREFERENCES = {', {
        DEFAULT_PURPOSE_PROMPTS: {},
        path,
        os: { homedir: () => '/fixture/home' },
    });
    assert.equal(defaults.hideCandidateTranscript, false);
});

test('storage IPC accepts only boolean hideCandidateTranscript values', () => {
    const setupIpc = require(path.join(root, 'src/utils/storage-ipc'));
    const handlers = new Map();
    const calls = [];
    const frame = {};
    const contents = { mainFrame: frame };
    setupIpc({
        ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
        storage: {
            getPreferences: () => ({ hideCandidateTranscript: true }),
            updatePreference: (key, value) => (calls.push([key, value]), true),
        },
        getWindow: () => ({ webContents: contents }),
        getDefaultKeybinds: () => ({}),
        applyKeybinds: () => {},
    });
    const invoke = (name, ...args) => handlers.get('storage:' + name)({ sender: contents, senderFrame: frame }, ...args);
    assert.deepEqual(invoke('get-preferences').data, { hideCandidateTranscript: true });
    assert.equal(invoke('update-preference', 'hideCandidateTranscript', true).success, true);
    assert.equal(invoke('update-preference', 'hideCandidateTranscript', false).success, true);
    for (const bad of ['true', 1, 0, null, undefined, {}, 'false']) {
        assert.equal(invoke('update-preference', 'hideCandidateTranscript', bad).success, false, String(bad));
    }
    assert.deepEqual(calls, [
        ['hideCandidateTranscript', true],
        ['hideCandidateTranscript', false],
    ]);
});

test('AssistantView filters source === "mic" transcripts when hideCandidateTranscript is set', () => {
    const source = read('src/components/views/AssistantView.js');
    assert.match(source, /hideCandidateTranscript: \{ type: Boolean \}/);
    assert.match(source, /this\.hideCandidateTranscript = false;/);
    assert.match(
        source,
        /visibleTranscripts = this\.hideCandidateTranscript \? this\.transcripts\.filter\(item => item\.source !== 'mic'\) : this\.transcripts/
    );
    assert.match(source, /visibleTranscripts\.length/);
});

test('DesknoteApp loads hideCandidateTranscript and passes it to the assistant view', () => {
    const source = read('src/components/app/DesknoteApp.js');
    assert.match(source, /_hideCandidateTranscript: \{ state: true \}/);
    assert.match(source, /this\._hideCandidateTranscript = prefs\.hideCandidateTranscript === true;/);
    assert.match(source, /\.hideCandidateTranscript=\$\{this\._hideCandidateTranscript\}/);
});

// ---- permission preflight: microphone "none" relaxes the microphone requirement ---------------

function preflightFixture({ mode, microphoneDeviceId } = {}) {
    const setup = require('../src/utils/media-permissions');
    const handlers = new Map();
    const webContents = {};
    const statuses = { microphone: 'denied', screen: 'denied' };
    setup({
        ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
        mainWindow: { webContents },
        storage: {
            getPreferences: () => ({ providerMode: 'subscription', subscriptionAudioMode: mode, microphoneDeviceId }),
        },
        systemPreferences: { getMediaAccessStatus: type => statuses[type] },
        shell: { openExternal: async () => {} },
        platform: 'darwin',
        systemVersion: '27.0.1',
    });
    return {
        get: () => handlers.get('media-permissions')({ sender: webContents }),
        grant: type => {
            statuses[type] = 'granted';
        },
    };
}

test("preflight: both + microphoneDeviceId 'none' needs no microphone and is ready with screen alone", () => {
    const f = preflightFixture({ mode: 'both', microphoneDeviceId: 'none' });
    f.grant('screen');
    const state = f.get();
    assert.equal(state.microphoneRequired, false);
    assert.equal(state.screenRequired, true);
    assert.equal(state.readyToStart, true);
});

test('preflight: both + default device still requires the microphone', () => {
    const f = preflightFixture({ mode: 'both' });
    f.grant('screen');
    const state = f.get();
    assert.equal(state.microphoneRequired, true);
    assert.equal(state.readyToStart, false);
});

test("preflight: mic_only + microphoneDeviceId 'none' still requires the microphone", () => {
    const f = preflightFixture({ mode: 'mic_only', microphoneDeviceId: 'none' });
    const state = f.get();
    assert.equal(state.microphoneRequired, true);
    assert.equal(state.screenRequired, false);
    assert.equal(state.readyToStart, false);
});
