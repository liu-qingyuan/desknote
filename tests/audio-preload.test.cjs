const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('audio preload forwards existing requests and strips Electron events from subscriptions', async () => {
    const calls = [];
    const result = { success: true };
    const ipcRenderer = new EventEmitter();
    ipcRenderer.invoke = async (...args) => (calls.push(args), result);
    const window = {};
    const contextBridge = { exposeInMainWorld: (name, value) => (window[name] = Object.freeze(value)) };
    const audio = fs.readFileSync(path.join(__dirname, '../src/preload.js'), 'utf8');
    vm.runInNewContext(audio, { window, process: { platform: 'darwin' }, require: () => ({ ipcRenderer, contextBridge }) });

    const bridge = window.deskNoteAudio;
    assert.ok(bridge, 'window must expose the audio interface');
    assert.deepEqual(Object.keys(bridge).sort(), [
        'flushSpeech',
        'onAudioLevel',
        'onLoopbackStop',
        'onTranscript',
        'reportMicrophoneDiagnostics',
        'sendMicrophoneChunk',
        'sendSystemAudioChunk',
        'startSystemAudio',
        'stopSystemAudio',
        'synthesizeWord',
        'transcribeWav',
    ]);
    assert.ok(Object.isFrozen(bridge));
    const chunk = { data: 'pcm', mimeType: 'audio/pcm;rate=24000' };
    const diagnostic = { state: 'running', frames: 12, rms: 0.05 };
    for (const request of [
        bridge.startSystemAudio(),
        bridge.stopSystemAudio(),
        bridge.sendMicrophoneChunk(chunk),
        bridge.sendSystemAudioChunk(chunk),
        bridge.reportMicrophoneDiagnostics(diagnostic),
        bridge.transcribeWav('file'),
        bridge.flushSpeech(),
    ]) {
        assert.equal(await request, result);
    }
    assert.deepEqual(calls, [
        ['start-macos-audio'],
        ['stop-macos-audio'],
        ['send-mic-audio-content', chunk],
        ['send-audio-content', chunk],
        ['microphone-diagnostics', diagnostic],
        ['subscription-transcribe-wav', 'file', true],
        ['subscription-flush-audio'],
    ]);

    for (const [subscribe, channel, expected] of [
        [bridge.onTranscript, 'subscription-transcript', { text: '自动转写', source: 'mic' }],
        [bridge.onAudioLevel, 'subscription-audio-level', { source: 'system', rms: 0.03 }],
        [bridge.onLoopbackStop, 'macos-loopback-stop', undefined],
    ]) {
        const delivered = [];
        let others = 0;
        const unsubscribe = subscribe((...args) => delivered.push(args));
        const unsubscribeOther = subscribe(() => others++);
        ipcRenderer.emit(channel, { sender: ipcRenderer }, expected);
        unsubscribe();
        ipcRenderer.emit(channel, { sender: ipcRenderer }, expected);
        unsubscribeOther();
        assert.deepEqual(delivered, [[expected]]);
        assert.equal(others, 2);
        assert.equal(ipcRenderer.listenerCount(channel), 0);
    }
});
