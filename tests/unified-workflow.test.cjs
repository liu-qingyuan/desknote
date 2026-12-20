const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const defaults = require('../src/offer/defaults');
const { toPrompt } = require('../src/offer/utils/codex-chat');

function fixture(captureAudioMode) {
    const calls = [];
    const events = [];
    const clients = [];
    const records = [];
    const source = path.join(__dirname, '../src/offer/utils/pipeline.js');
    const dependencies = {
        '../defaults': defaults,
        '../storage': {
            getConfig: () => ({ asrProvider: 'local' }),
            getPreferences: () => ({ ...defaults.DEFAULT_PREFERENCES, captureAudioMode, detailMode: false, screenshotSummary: false }),
            getMaxSentenceSilenceMs: () => 800, getMicMaxSentenceSilenceMs: () => 1200,
            getPhoneMaxSentenceSilenceMs: () => 1000, getMicGateDb: () => -30, getMicGateDwellMs: () => 100,
            getChatContextTurns: () => 12,
        },
        './session': {
            initializeNewSession: (prompt, profile) => (records.push({ prompt, profile }), []),
            saveConversationTurn: () => ({ turn: {} }), saveDetailTurn() {}, saveCandidateSpeech() {},
            sendToRenderer: (name, data) => events.push({ name, data }),
        },
        './chat': {
            getChatModel: () => 'test',
            requestChat: async (messages, onText) => {
                calls.push(messages);
                onText('测试回答');
                return { text: '测试回答', finishReason: 'stop', rounds: 0 };
            },
        },
        './asr': {
            createRealtimeAsr: options => {
                const client = { ...options, frames: 0, start() {}, close() {}, sendAudio() { this.frames++; } };
                clients.push(client);
                return client;
            },
        },
        './codex-chat': { stopCodex() {} },
        './transportLogger': { logTransportEvent() {} },
        './knowledge': require('../src/offer/utils/knowledge'),
        './prompts': require('../src/offer/utils/prompts'),
    };
    const context = {
        module: { exports: {} }, require: name => {
            assert.ok(name in dependencies, name);
            return dependencies[name];
        }, console, Buffer, setTimeout, clearTimeout, setInterval, clearInterval,
    };
    vm.runInNewContext(fs.readFileSync(source, 'utf8'), context, { filename: source });
    return { pipeline: context.module.exports, calls, events, clients, records };
}

test('written mode sends cached screenshots together to the detailed answer and opens no ASR', async () => {
    const { pipeline, calls, clients, records, events } = fixture('both');
    assert.ok(pipeline.initializeChatSession('Test context', 'written'));
    pipeline.processLocalAudio(Buffer.alloc(4800), 'system');
    assert.equal(clients.length, 0);
    assert.equal((await pipeline.sendLocalImage(['YWJj', 'ZGVm'])).success, true);
    assert.equal(records[0].profile, 'exam');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].at(-1).content.filter(item => item.type === 'image_url').length, 2);
    assert.ok(events.some(event => event.name === 'detail-response-complete' && event.data.ok));
    pipeline.closeLocalSession();
});

test('interview retains distinct microphone and system inputs, previous turns and custom prompts', () => {
    const { pipeline, clients, calls } = fixture('both');
    pipeline.initializeChatSession('Special context marker', 'interview');
    assert.equal(clients.length, 2);
    clients[1].onSentence('Here is my earlier experience.', true);
    clients[0].onSentence('Can you explain a hash table?', true);
    clients[0].onSentence('What happens on collision?', true);
    assert.equal(calls.length, 2);
    assert.match(calls[1][0].content, /Special context marker/);
    assert.match(JSON.stringify(calls[1]), /earlier experience.*hash table/s);
    pipeline.closeLocalSession();
});

test('mic-only mode routes the selected input to the question stream', () => {
    const { pipeline, clients } = fixture('mic_only');
    pipeline.initializeChatSession('', 'interview');
    assert.equal(clients.length, 1);
    pipeline.processLocalAudio(Buffer.alloc(4800), 'system');
    pipeline.processLocalAudio(Buffer.alloc(4800), 'mic');
    assert.equal(clients[0].frames, 1);
    pipeline.closeLocalSession();
});

test('Codex adapter keeps the role-ordered context and separates multiple image attachments from plain text', () => {
    const { text, images } = toPrompt([
        { role: 'system', content: 'Vocabulary rules' },
        { role: 'user', content: 'Previous turn' },
        { role: 'user', content: [{ type: 'text', text: 'Latest question' }, ...['YWJj','ZGVm'].map(data => ({
            type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + data },
        }))] },
    ]);
    assert.match(text, /system: Vocabulary rules.*user: Previous turn.*user: Latest question/s);
    assert.deepEqual(images.map(image => image.toString()), ['abc', 'def']);
    assert.ok(!text.includes('YWJj'));
});
