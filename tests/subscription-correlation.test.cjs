const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
const { randomUUID } = require('node:crypto');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const deferred = () => {
    let release;
    const wait = new Promise(resolve => (release = resolve));
    return { wait, release };
};
function fixture(clock = Date) {
    const started = deferred(),
        finishVoice = deferred(),
        events = [],
        calls = [],
        saves = [],
        engines = [];
    class Engine {
        constructor(options) {
            this.answerMode = options.answerMode;
            this.answerApi = options.answerApi;
            engines.push(this);
        }
        async start() {
            this.ready = true;
        }
        stop() {}
        async transcribe() {
            return 'VOICE_A';
        }
        async answer(text, options) {
            calls.push({ text, pages: options.images?.length ?? 0 });
            options.onPhase('waiting');
            if (text === 'VOICE_A') {
                started.release();
                await finishVoice.wait;
            }
            options.onPhase('streaming');
            options.onUpdate(text === 'VOICE_A' ? 'old voice fragment' : options.images ? 'image fragment' : 'B fragment');
            if (text === 'FAILED_B') throw Error('fixture failed');
            return text === 'VOICE_A' ? 'old voice final' : options.images ? 'image final' : 'B final';
        }
    }
    const context = {
        module: { exports: {} },
        AbortController,
        Buffer,
        Date: clock,
        Map,
        Promise,
        require: n =>
            n === './subscription-core'
                ? { SubscriptionEngine: Engine }
                : n === './gemini'
                  ? {
                        sendToRenderer: (...e) => events.push(e),
                        initializeNewSession: () => [],
                        saveConversationTurn: (...x) => (saves.push(x), { turn: {} }),
                    }
                  : n.startsWith('./')
                    ? require(path.join(root, 'src/utils', n))
                    : require(n),
    };
    vm.runInNewContext(fs.readFileSync(path.join(root, 'src/utils/subscription.js'), 'utf8'), context);
    return { api: context.module.exports, started, finishVoice, events, calls, saves, engines };
}
const pictures = [Buffer.alloc(1200), Buffer.alloc(1200)];
const select = (f, channel, id) =>
    f.events.filter(([name, event]) => name === channel && (id === undefined || event.id === id)).map(([, event]) => event);

test('voice waiting and ordered screenshot batch each have one identity through phase, stream and completion', async () => {
    const f = fixture(),
        imageId = randomUUID();
    await f.api.initializeLocalSession({ sessionRun: 11 });
    const voice = f.api.transcribeWav(Buffer.alloc(44), true, 'mic');
    await f.started.wait;
    const images = f.api.sendLocalImages(pictures, { id: imageId, sessionRun: 11 });
    const queued = select(f, 'subscription-request-phase', imageId)[0];
    f.finishVoice.release();
    const [voiceResult, imageResult] = await Promise.all([voice, images]);
    assert.equal(queued?.phase, 'queued');
    assert.equal(queued?.ahead, 1);
    assert.equal(imageResult.id, imageId);
    assert.notEqual(voiceResult.id, imageResult.id);
    for (const [id, source, final] of [
        [voiceResult.id, 'mic', 'old voice final'],
        [imageId, 'image', 'image final'],
    ]) {
        const stages = select(f, 'subscription-request-phase', id),
            stream = select(f, 'subscription-response-stream', id);
        assert.ok(stages.every(e => e.sessionRun === 11));
        assert.equal(stages.at(-1).phase, 'complete');
        assert.deepEqual(
            stream.map(e => e.phase),
            ['partial', 'complete']
        );
        assert.ok(stream.every(e => e.sessionRun === 11 && e.context.source === source));
        assert.equal(stream.at(-1).text, final);
    }
    assert.deepEqual(
        f.calls.map(c => c.pages),
        [0, 2]
    );
    f.api.closeLocalSession();
});

test('switching during voice wait cancels the queued batch and drops late A events; B failure belongs to B', async () => {
    const f = fixture(),
        imageId = randomUUID();
    await f.api.initializeLocalSession({ sessionRun: 4 });
    const voice = f.api.transcribeWav(Buffer.alloc(44), true, 'file');
    await f.started.wait;
    const batch = f.api.sendLocalImages(pictures, { id: imageId, sessionRun: 4 });
    f.api.closeLocalSession();
    await f.api.initializeLocalSession({ sessionRun: 6 });
    const after = f.events.length;
    const b = await f.api.sendLocalText('FAILED_B');
    f.finishVoice.release();
    const [oldVoice, oldBatch] = await Promise.all([voice, batch]);
    assert.equal(oldVoice.success, false);
    assert.equal(oldBatch.success, false);
    assert.equal(oldBatch.id, imageId);
    assert.equal(f.calls.filter(c => c.pages).length, 0);
    assert.equal(f.saves.length, 0);
    assert.deepEqual(
        select(f, 'subscription-response-stream', b.id).map(e => [e.sessionRun, e.phase]),
        [
            [6, 'partial'],
            [6, 'failed'],
        ]
    );
    assert.ok(
        f.events
            .slice(after)
            .every(([kind, e]) => (!kind.startsWith('subscription-request') && !kind.startsWith('subscription-response')) || e.sessionRun === 6)
    );
    assert.equal((await f.api.sendLocalImages(pictures, { id: randomUUID(), sessionRun: 4 })).success, false);
    f.api.closeLocalSession();
});

test('renderer ignores old and unrelated terminal packets and can display a final without partials', () => {
    const code = fs.readFileSync(path.join(root, 'src/components/app/DesknoteApp.js'), 'utf8');
    const ctx = {};
    vm.runInNewContext('this.View=class{' + code.slice(code.indexOf('    addNewResponse('), code.indexOf('    updateCurrentResponse(')) + '}', ctx);
    const view = Object.assign(new ctx.View(), {
        _sessionRun: 8,
        sessionActive: true,
        _subscriptionRequests: [],
        _subscriptionDraft: null,
        _subscriptionDraftIndex: null,
        responses: [],
        _responseContexts: [],
        _followLatest: true,
        requestUpdate() {},
    });
    view.applySubscriptionPhase({ id: 'B', sessionRun: 8, phase: 'queued', elapsedMs: 0 });
    view.applySubscriptionStream({ id: 'B', sessionRun: 8, phase: 'partial', text: 'draft B', context: { source: 'text' } });
    view.applySubscriptionPhase({ id: 'A', sessionRun: 7, phase: 'waiting', elapsedMs: 1 });
    view.applySubscriptionStream({ id: 'A', sessionRun: 7, phase: 'complete', text: 'A final' });
    view.applySubscriptionStream({ id: 'OTHER', sessionRun: 8, phase: 'failed' });
    assert.deepEqual(Array.from(view.responses), ['draft B']);
    assert.deepEqual(
        Array.from(view._subscriptionRequests, e => e.id),
        ['B']
    );
    view.applySubscriptionStream({ id: 'B', sessionRun: 8, phase: 'complete', text: 'B final', context: { source: 'text' } });
    view.applySubscriptionPhase({ id: 'B', sessionRun: 8, phase: 'complete', elapsedMs: 2 });
    view.applySubscriptionPhase({ id: 'FINAL', sessionRun: 8, phase: 'queued', elapsedMs: 0 });
    view.applySubscriptionStream({ id: 'FINAL', sessionRun: 8, phase: 'complete', text: 'final only', context: { source: 'image' } });
    assert.deepEqual(Array.from(view.responses), ['B final', 'final only']);
});

test('cancel releases the named request, never dispatches a cancelled queued job, and leaves the session usable', async () => {
    let now = 1000;
    const f = fixture({ now: () => now });
    await f.api.initializeLocalSession({ sessionRun: 9 });
    const voice = f.api.transcribeWav(Buffer.alloc(44), true, 'mic');
    await f.started.wait;
    const voiceId = select(f, 'subscription-request-phase').find(x => x.phase === 'waiting').id;
    now += 1000;
    const batchId = randomUUID();
    const batch = f.api.sendLocalImages(pictures, { id: batchId, sessionRun: 9 });
    now += 30000;
    assert.equal(f.api.cancelRequest(batchId, 8).success, false);
    assert.equal(f.api.cancelRequest(batchId, 9).success, true);
    assert.equal((await batch).cancelled, true);
    assert.equal(f.api.cancelRequest(voiceId, 9).success, true);
    assert.equal((await voice).cancelled, true);
    const imageClock = select(f, 'subscription-request-phase', batchId).at(-1).timings;
    assert.equal(imageClock.queueMs, 30000);
    assert.equal(imageClock.prepareMs, null);
    assert.equal(imageClock.firstTextMs, null);
    const stopped = select(f, 'subscription-request-phase', voiceId).at(-1);
    assert.equal(stopped.phase, 'cancelled');
    assert.equal(stopped.timings.firstTextMs, 31000);
    assert.equal(stopped.timings.firstTextReceived, false);
    f.finishVoice.release();
    assert.equal((await f.api.sendLocalText('NEXT')).success, true);
    assert.deepEqual(
        f.calls.map(x => x.text),
        ['VOICE_A', 'NEXT']
    );
    assert.deepEqual(
        f.saves.map(x => x[0]),
        ['NEXT']
    );
    f.api.closeLocalSession();
});

test('cancel shortcut stops the in-flight request first, leaves the queued one running, and is a no-op when idle', async () => {
    const f = fixture();
    await f.api.initializeLocalSession({ sessionRun: 9 });
    const voice = f.api.transcribeWav(Buffer.alloc(44), true, 'mic');
    await f.started.wait;
    const voiceId = select(f, 'subscription-request-phase').find(x => x.phase === 'waiting').id;
    const batchId = randomUUID();
    const batch = f.api.sendLocalImages(pictures, { id: batchId, sessionRun: 9 });
    assert.equal(f.api.cancelActiveRequest().success, true);
    assert.equal((await voice).cancelled, true);
    assert.equal(select(f, 'subscription-request-phase', voiceId).at(-1).phase, 'cancelled');
    assert.ok(!select(f, 'subscription-request-phase', batchId).some(x => x.phase === 'cancelled'));
    f.finishVoice.release();
    assert.equal((await batch).success, true);
    assert.equal(f.api.cancelActiveRequest().success, false);
    f.api.closeLocalSession();
});

test('switching the answer provider swaps the running API session, keeps its thinking switch, and skips other answer modes', async () => {
    const f = fixture();
    await f.api.initializeLocalSession({
        sessionRun: 3,
        answerMode: 'api',
        answerApi: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com', apiKey: 'k', model: 'deepseek-flash', thinking: true },
    });
    const engine = f.engines.at(-1);
    assert.equal(f.api.setAnswerProvider({ provider: 'claude', model: 'opus', command: '/fake/cage' }), true);
    assert.equal(engine.answerApi.provider, 'claude');
    assert.equal(engine.answerApi.model, 'opus');
    assert.equal(engine.answerApi.thinking, true);
    assert.equal(engine.apiConfig.provider, 'claude');
    assert.equal(f.api.setAnswerProvider({ provider: 'deepseek', baseUrl: 'https://api.deepseek.com', apiKey: 'k', model: 'deepseek-flash' }), true);
    assert.equal(engine.apiConfig.model, 'deepseek-flash');
    assert.equal(engine.apiConfig.thinking, true);
    await f.api.initializeLocalSession({ sessionRun: 4, answerMode: 'codex' });
    assert.equal(f.api.setAnswerProvider({ provider: 'claude', model: 'opus', command: '/fake/cage' }), false);
    f.api.closeLocalSession();
});

test('a new answer always comes into view even after the reader scrolled away from the latest one', () => {
    const code = fs.readFileSync(path.join(root, 'src/components/app/DesknoteApp.js'), 'utf8');
    const ctx = { setTimeout, clearTimeout, Map, Set };
    vm.runInNewContext('this.View=class{' + code.slice(code.indexOf('    addNewResponse('), code.indexOf('    updateCurrentResponse(')) + '}', ctx);
    const view = Object.assign(new ctx.View(), {
        _sessionRun: 8,
        sessionActive: true,
        _subscriptionRequests: [],
        _subscriptionDraft: null,
        responses: ['previous answer'],
        _responseContexts: [null],
        currentResponseIndex: 0,
        // Scrolling up to read the previous long answer turned following off.
        _followLatest: false,
        t: text => text,
        requestUpdate() {},
    });
    view.applySubscriptionPhase({ id: 'NEXT', sessionRun: 8, phase: 'waiting', elapsedMs: 0 });
    view.applySubscriptionStream({ id: 'NEXT', sessionRun: 8, phase: 'reasoning', reasoning: 'thinking', context: { source: 'image' } });
    assert.equal(view.currentResponseIndex, 1);
    assert.equal(view._followLatest, true);
    view.applySubscriptionStream({ id: 'NEXT', sessionRun: 8, phase: 'partial', text: 'answer', context: { source: 'image' } });
    assert.deepEqual(Array.from(view.responses), ['previous answer', 'answer']);
    assert.equal(view.currentResponseIndex, 1);
});
