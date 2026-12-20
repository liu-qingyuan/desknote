// Resuming a saved session from history keeps the phone teleprompter in sync: the main process pushes the
// restored conversation in one event, and the phone rebuilds its lists from it.
const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const phoneApp = read('src/teleprompter/app.js');
const teleprompter = read('src/utils/teleprompter.js');
const subscription = read('src/utils/subscription.js');

function subscriptionFixture(turns) {
    const events = [],
        broadcasts = [];
    class Engine {
        constructor() {
            this.ready = false;
        }
        async start() {
            this.ready = true;
        }
        stop() {}
        addHistory() {}
    }
    const ctx = {
        module: { exports: {} },
        AbortController,
        Buffer,
        Date,
        Map,
        Promise,
        require: n =>
            n === './subscription-core'
                ? { SubscriptionEngine: Engine, pcm24kToWav: b => b }
                : n === './gemini'
                  ? { sendToRenderer: (...e) => events.push(e), initializeNewSession: () => turns, saveConversationTurn: () => ({ turn: {} }) }
                  : n === './teleprompter'
                    ? { broadcast: (channel, data) => broadcasts.push([channel, data]) }
                    : n === './session-purpose'
                      ? require('../src/utils/session-purpose')
                      : n === './prompts'
                        ? { getSystemPrompt: () => '' }
                        : n === './question-images'
                          ? require('../src/utils/question-images')
                          : n === './transportLogger'
                            ? { logTransportEvent() {} }
                            : require(n),
    };
    vm.runInNewContext(subscription, ctx);
    return { api: ctx.module.exports, events, broadcasts };
}

test('resuming a history session pushes the restored conversation to the phone in one event', async () => {
    const turns = [
        { transcription: '旧题一', ai_response: '旧答案一' },
        { transcription: '没有回答的轮次', ai_response: '' },
        { transcription: '截图里的题', ai_response: '截图答案', source: 'image' },
    ];
    const f = subscriptionFixture(turns);
    await f.api.initializeLocalSession({ sessionPurpose: 'written', resumeSessionId: '1700000000000' }, null, 'exam', '');
    const restore = f.broadcasts.find(([channel]) => channel === 'conversation-restored');
    assert.ok(restore, 'restored turns are broadcast to the phone');
    assert.deepEqual(
        restore[1].turns.map(turn => turn.text),
        ['旧答案一', '截图答案']
    );
    assert.deepEqual(
        restore[1].turns.map(turn => turn.screenshot),
        [false, true]
    );
    assert.equal(restore[1].turns[0].question, '旧题一');
    // 每条恢复轮次都有稳定 id
    assert.deepEqual(
        restore[1].turns.map(turn => turn.id),
        ['restore-1', 'restore-2']
    );
});

test('a brand new session does not broadcast a restored conversation', async () => {
    const f = subscriptionFixture([{ transcription: 'x', ai_response: 'y' }]);
    await f.api.initializeLocalSession({ sessionPurpose: 'written' }, null, 'exam', '');
    assert.equal(f.broadcasts.length, 0);
});

test('conversation-restored is forwarded to the phone and replayed after reconnect', () => {
    assert.match(teleprompter, /'conversation-restored'/);
    assert.doesNotMatch(teleprompter, /TRANSIENT_CHANNELS = new Set\(\[[^\]]*'conversation-restored'/);
    assert.match(phoneApp, /case 'conversation-restored': \{[\s\S]*?restoredEntries\(data && data\.turns\)[\s\S]*?rebuild\(\);/);
});

test('restoredEntries fills both lists in interview mode and only the written list in written mode', () => {
    const start = phoneApp.indexOf('function restoredEntries(turns)');
    const end = phoneApp.indexOf('\n}\n', start) + 2;
    assert.ok(start >= 0 && end > start, 'restoredEntries exists');
    const run = written => {
        const context = {
            S: { shotQuestion: '截图' },
            isWritten: () => written,
        };
        vm.runInNewContext(phoneApp.slice(start, end) + '\nthis.restoredEntries = restoredEntries;', context);
        return context.restoredEntries([
            { id: 'restore-1', text: '答案一', question: '问题一', screenshot: false },
            { id: 'restore-2', text: '答案二', question: '截图题', screenshot: true },
        ]);
    };
    const written = run(true);
    assert.equal(written.briefs.length, 0);
    assert.equal(written.details.length, 2);
    assert.equal(written.details[0].final, true);

    const interview = run(false);
    assert.equal(interview.briefs.length, 2);
    assert.equal(interview.details.length, 2);
    assert.equal(interview.briefs[0].question, '问题一');
    assert.equal(interview.briefs[1].question, '截图', 'screenshot turns use the fixed shot label in the brief list');
});
