const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
function fixture() {
    const events = [],
        calls = [];
    let release, entered;
    const firstEntered = new Promise(r => (entered = r)),
        gate = new Promise(r => (release = r));
    class Engine {
        async start() {
            this.ready = true;
        }
        stop() {}
        async transcribe() {
            return 'VOICE';
        }
        async answer(text, options) {
            calls.push({ text, image: !!(options.image || options.images) });
            options.onPhase?.('preparing');
            if (calls.length === 1) {
                entered();
                await gate;
            }
            options.onPhase?.('waiting');
            options.onPhase?.('streaming');
            options.onUpdate?.('ANSWER');
            return 'ANSWER';
        }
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
                  ? { sendToRenderer: (...e) => events.push(e), initializeNewSession: () => [], saveConversationTurn: () => ({ turn: {} }) }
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
    vm.runInNewContext(
        fs.readFileSync(path.join(process.env.CD_TEST_TARGET || path.join(__dirname, '..'), 'src/utils/subscription.js'), 'utf8'),
        ctx
    );
    return { api: ctx.module.exports, events, calls, release, firstEntered };
}
test('a screenshot queues behind three voice jobs instead of failing, stays pending, then completes FIFO', async () => {
    const f = fixture();
    await f.api.initializeLocalSession({}, null, 'interview', '');
    const voices = [0, 1, 2].map(() => f.api.transcribeWav(Buffer.alloc(48000), true, 'mic'));
    await f.firstEntered;
    let settled = false;
    const image = f.api.sendLocalImages([Buffer.alloc(1200)]).then(r => {
        settled = true;
        return r;
    });
    try {
        await new Promise(r => setTimeout(r, 0));
        assert.equal(settled, false, 'screenshot must remain queued, not fail when three voice jobs are pending');
        assert.ok(f.events.some(e => e[0] === 'subscription-request-phase' && e[1].phase === 'queued' && e[1].ahead === 3));
    } finally {
        f.release();
        await Promise.all(voices);
    }
    const result = await image;
    assert.equal(result.success, true);
    assert.deepEqual(
        f.calls.map(c => c.image),
        [false, false, false, true]
    );
    assert.ok(f.events.some(e => e[0] === 'subscription-request-phase' && e[1].phase === 'processing' && e[1].id === result.id));
    const phases = f.events.filter(([event]) => event === 'subscription-request-phase').map(([, record]) => record);
    const imagePhases = phases.filter(record => record.id === result.id);
    assert.deepEqual(
        imagePhases.map(record => record.phase),
        ['queued', 'processing', 'preparing', 'waiting', 'streaming', 'complete']
    );
    for (const [i, record] of imagePhases.entries()) {
        assert.deepEqual(
            Object.keys(record).sort(),
            i ? ['elapsedMs', 'id', 'phase', 'sessionRun', 'timings'] : ['ahead', 'elapsedMs', 'id', 'phase', 'sessionRun', 'timings']
        );
        if (i) assert.ok(record.elapsedMs >= imagePhases[i - 1].elapsedMs);
    }
    f.api.closeLocalSession();
});

test('one reserved image slot is bounded; session close cancels queued image without running it', async () => {
    const f = fixture();
    await f.api.initializeLocalSession({}, null, 'interview', '');
    const voice = f.api.sendLocalText('VOICE');
    await f.firstEntered;
    const image = f.api.sendLocalImage(Buffer.alloc(1200).toString('base64'), 'IMAGE');
    const duplicate = await f.api.sendLocalImages([Buffer.alloc(1200)]);
    assert.equal(duplicate.success, false);
    assert.match(duplicate.error, /已有截图/);
    f.api.closeLocalSession();
    f.release();
    await voice;
    const canceled = await image;
    assert.equal(canceled.success, false);
    assert.match(canceled.error, /会话已关闭/);
    assert.equal(f.calls.length, 1);
});
