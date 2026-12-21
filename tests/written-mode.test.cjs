require('./support/windows-codex-fixture.cjs');
const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    os = require('node:os'),
    path = require('node:path');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
test('written mode authenticates GPT but starts no ASR, needs no VOXT model, and refuses audio', async () => {
    const { SubscriptionEngine } = require(path.join(root, 'src/utils/subscription-core'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-written-test-')),
        exe = path.join(dir, 'codex');
    fs.writeFileSync(exe, '#\x21' + process.execPath + '\nif (process.argv.includes("login")) console.log("Logged in using ChatGPT");\n', { mode: 0o755 });
    const e = new SubscriptionEngine({
        asrEnabled: false,
        modelDirectory: '/missing/voxt-model',
        asrExecutable: '/missing/asr',
        codexExecutable: exe,
    });
    try {
        await e.start();
        assert.equal(e.ready, true);
        assert.equal(e.asr, null);
        assert.equal(e.children.size, 0);
        await assert.rejects(e.transcribe(Buffer.alloc(44)), /笔试模式/);
    } finally {
        e.stop();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('mode policy retains interview input; default and custom prompts stay independent', () => {
    const p = require(path.join(root, 'src/utils/session-purpose'));
    assert.equal(p.getSessionInputMode({ providerMode: 'subscription', subscriptionAudioMode: 'mic_only' }), 'mic_only');
    assert.equal(
        p.getSessionInputMode({ providerMode: 'subscription', subscriptionAudioMode: 'mic_only', sessionPurpose: 'written' }),
        'screenshots_only'
    );
    assert.notEqual(p.getPurposePrompt({ sessionPurpose: 'written' }), p.getPurposePrompt({ sessionPurpose: 'interview' }));
    assert.match(p.getPurposePrompt({ sessionPurpose: 'written' }), /多张截图/);
    assert.match(p.getPurposePrompt({ sessionPurpose: 'interview' }), /简洁口语化/);
    const options = { interviewPrompt: 'INTERVIEW_CUSTOM', writtenPrompt: 'WRITTEN_CUSTOM' };
    assert.equal(p.getPurposePrompt({ ...options, sessionPurpose: 'written' }), 'WRITTEN_CUSTOM');
    assert.equal(p.getPurposePrompt({ ...options, sessionPurpose: 'interview' }), 'INTERVIEW_CUSTOM');
});
test('written permission preflight ignores denied microphone but requires screen', () => {
    const setup = require(path.join(root, 'src/utils/media-permissions')),
        handlers = new Map(),
        sender = {};
    let screen = 'granted';
    setup({
        ipcMain: { handle: (k, v) => handlers.set(k, v) },
        mainWindow: { webContents: sender },
        storage: { getPreferences: () => ({ providerMode: 'subscription', subscriptionAudioMode: 'mic_only', sessionPurpose: 'written' }) },
        systemPreferences: { getMediaAccessStatus: t => (t === 'screen' ? screen : 'denied') },
        platform: 'darwin',
    });
    const get = () => handlers.get('media-permissions')({ sender });
    assert.equal(get().readyToStart, true);
    assert.equal(get().microphoneRequired, false);
    assert.equal(get().screenRequired, true);
    screen = 'denied';
    assert.equal(get().readyToStart, false);
});
