// The terminal phase ('subscription-request-phase') and the final text ('subscription-response-stream') arrive on separate IPC
// channels. The live answer must end up as the final text whichever arrives first, and no draft may outlive its request.
const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');

function app() {
    const code = fs.readFileSync(path.join(root, 'src/components/app/DesknoteApp.js'), 'utf8');
    const timers = [];
    const ctx = {
        setTimeout: (fn, ms) => (timers.push({ fn, ms, cleared: false }), timers.length),
        clearTimeout: handle => handle && timers[handle - 1] && (timers[handle - 1].cleared = true),
        Map,
        Set,
        Date,
    };
    vm.runInNewContext('this.View=class{' + code.slice(code.indexOf('    addNewResponse('), code.indexOf('    updateCurrentResponse(')) + '}', ctx);
    const view = Object.assign(new ctx.View(), {
        _sessionRun: 3,
        sessionActive: true,
        _subscriptionRequests: [],
        _subscriptionDraft: null,
        responses: ['earlier answer'],
        _responseContexts: [null],
        currentResponseIndex: 0,
        _followLatest: true,
        _activeInputMode: 'screenshots_only',
        t: text => text,
        requestUpdate() {},
    });
    const phase = (id, p) => view.applySubscriptionPhase({ id, sessionRun: 3, phase: p, elapsedMs: 1 });
    const stream = (id, p, extra = {}) => view.applySubscriptionStream({ id, sessionRun: 3, phase: p, ...extra });
    const runTimers = () => timers.filter(t => !t.cleared).forEach(t => ((t.cleared = true), t.fn()));
    return { view, phase, stream, timers, runTimers, responses: () => Array.from(view.responses) };
}

test('terminal phase before the final frame: the final text still replaces the draft and the draft is released', () => {
    const f = app();
    f.phase('A', 'queued');
    f.stream('A', 'partial', { text: 'trunc' });
    f.stream('A', 'partial', { text: 'truncated ans' });
    f.phase('A', 'complete');
    f.stream('A', 'complete', { text: 'truncated answer, final', context: { source: 'image', images: ['1-1.png'] } });
    assert.deepEqual(f.responses(), ['earlier answer', 'truncated answer, final']);
    assert.equal(f.view._responseContexts[1].images[0], '1-1.png');
    assert.equal(f.view._subscriptionDraft, null);
    assert.equal(f.view.currentResponseIndex, 1);
    // The next request is not blocked by a leftover draft.
    f.phase('B', 'queued');
    f.stream('B', 'partial', { text: 'next' });
    assert.deepEqual(f.responses(), ['earlier answer', 'truncated answer, final', 'next']);
});

test('final frame before the terminal phase (normal order) keeps working', () => {
    const f = app();
    f.phase('A', 'queued');
    f.stream('A', 'partial', { text: 'par' });
    f.stream('A', 'complete', { text: 'final' });
    f.phase('A', 'complete');
    assert.deepEqual(f.responses(), ['earlier answer', 'final']);
    assert.equal(f.view._subscriptionDraft, null);
    assert.equal(f.view._subscriptionRequests.length, 0);
    assert.equal(f.timers.length, 0, 'no grace timer when the final frame already arrived');
});

test('a final-only answer whose terminal phase arrives first is still shown', () => {
    const f = app();
    f.phase('A', 'queued');
    f.phase('A', 'complete');
    f.stream('A', 'complete', { text: 'only frame' });
    assert.deepEqual(f.responses(), ['earlier answer', 'only frame']);
    assert.equal(f.view._subscriptionDraft, null);
});

test('reasoning placeholder, then answer frames, then complete before the final frame', () => {
    const f = app();
    f.phase('A', 'queued');
    f.stream('A', 'reasoning', { reasoning: 'thinking' });
    assert.match(f.responses()[1], /思考中/);
    f.stream('A', 'partial', { text: 'ans' });
    f.stream('A', 'reasoning', { reasoning: 'late reasoning is ignored' });
    assert.equal(f.responses()[1], 'ans');
    f.phase('A', 'complete');
    f.stream('A', 'complete', { text: 'answer' });
    assert.deepEqual(f.responses(), ['earlier answer', 'answer']);
    assert.equal(f.view._subscriptionDraft, null);
});

test('failed after frames removes the draft in either order', () => {
    for (const phaseFirst of [false, true]) {
        const f = app();
        f.phase('A', 'queued');
        f.stream('A', 'partial', { text: 'half' });
        if (phaseFirst) f.phase('A', 'failed');
        f.stream('A', 'failed', { error: 'boom' });
        if (!phaseFirst) f.phase('A', 'failed');
        assert.deepEqual(f.responses(), ['earlier answer'], 'phaseFirst=' + phaseFirst);
        assert.equal(f.view._subscriptionDraft, null);
        assert.equal(f.view.currentResponseIndex, 0);
        f.phase('B', 'queued');
        f.stream('B', 'complete', { text: 'B' });
        assert.deepEqual(f.responses(), ['earlier answer', 'B']);
    }
});

test('cancelled removes the draft in either order', () => {
    for (const phaseFirst of [false, true]) {
        const f = app();
        f.phase('A', 'queued');
        f.stream('A', 'reasoning', { reasoning: 'r' });
        if (phaseFirst) f.phase('A', 'cancelled');
        f.stream('A', 'cancelled', { error: 'stop' });
        if (!phaseFirst) f.phase('A', 'cancelled');
        assert.deepEqual(f.responses(), ['earlier answer'], 'phaseFirst=' + phaseFirst);
        assert.equal(f.view._subscriptionDraft, null);
    }
});

test('complete delivered twice neither duplicates the answer nor revives the request', () => {
    for (const order of [
        ['stream', 'phase', 'stream', 'phase'],
        ['phase', 'stream', 'phase', 'stream'],
        ['phase', 'phase', 'stream', 'stream'],
    ]) {
        const f = app();
        f.phase('A', 'queued');
        f.stream('A', 'partial', { text: 'p' });
        for (const kind of order) kind === 'phase' ? f.phase('A', 'complete') : f.stream('A', 'complete', { text: 'done' });
        assert.deepEqual(f.responses(), ['earlier answer', 'done'], order.join(','));
        assert.equal(f.view._subscriptionDraft, null);
        assert.equal(f.view._subscriptionRequests.length, 0);
        f.stream('A', 'partial', { text: 'stray' });
        assert.deepEqual(f.responses(), ['earlier answer', 'done'], 'late frames after the final one are ignored');
    }
});

test('if the final frame never follows a terminal phase, the grace window releases the draft instead of leaving a zombie', () => {
    const complete = app();
    complete.phase('A', 'queued');
    complete.stream('A', 'partial', { text: 'kept' });
    complete.phase('A', 'complete');
    assert.equal(complete.timers.length, 1);
    complete.runTimers();
    assert.equal(complete.view._subscriptionDraft, null);
    assert.deepEqual(complete.responses(), ['earlier answer', 'kept']);
    complete.stream('A', 'complete', { text: 'too late' });
    assert.deepEqual(complete.responses(), ['earlier answer', 'kept'], 'the window is closed');

    const failed = app();
    failed.phase('A', 'queued');
    failed.stream('A', 'partial', { text: 'half' });
    failed.phase('A', 'failed');
    failed.runTimers();
    assert.deepEqual(failed.responses(), ['earlier answer']);
    assert.equal(failed.view._subscriptionDraft, null);

    // A timer from an earlier session run does nothing.
    const old = app();
    old.phase('A', 'queued');
    old.stream('A', 'partial', { text: 'x' });
    old.phase('A', 'complete');
    old.view._sessionRun = 4;
    old.view._subscriptionDraft = { id: 'NEW', index: 1, answering: true };
    old.runTimers();
    assert.equal(old.view._subscriptionDraft.id, 'NEW');
});
