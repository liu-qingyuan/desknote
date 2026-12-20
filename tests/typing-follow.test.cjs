'use strict';

// Focused unit tests for the typing-follow orchestrator (ticket #5). The reader is injected and
// the auto-loop is driven manually via the exposed tick() seam, so no Electron or real timers are
// involved: every test controls exactly which OCR frames arrive and asserts the emitted states.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createTypingFollow, parseCodeBlocks } = require('../src/utils/typing-follow.js');

const frame = texts => texts.map((text, i) => ({ text, box: { x: 0, y: i * 20, width: 800, height: 18 } }));

// A reader whose sample() returns the next queued result (or `unchanged` once drained).
function makeReader(results = []) {
    const samples = [];
    return {
        samples,
        async sample() {
            samples.push(1);
            return results.length ? results.shift() : { unchanged: true };
        },
    };
}

function makeFollow(reader) {
    const states = [];
    const follow = createTypingFollow({
        reader,
        onState: state => states.push(state),
        intervalMs: 60000, // the auto-loop never fires during a test; ticks are driven manually
    });
    return { follow, states };
}

test('parseCodeBlocks extracts fenced blocks in order with renderer-matching lines', () => {
    const md = 'intro\n```js\nconst a = 1;\nconst b = 2;\n```\ntext\n~~~\ndef f():\n    pass\n~~~\n';
    const blocks = parseCodeBlocks(md);
    assert.equal(blocks.length, 2);
    assert.deepEqual(blocks[0].lines, ['const a = 1;', 'const b = 2;']);
    assert.deepEqual(blocks[1].lines, ['def f():', '    pass']);
});

test('parseCodeBlocks ignores non-fenced code and non-string input', () => {
    assert.deepEqual(parseCodeBlocks('no code here'), []);
    assert.deepEqual(parseCodeBlocks(null), []);
    assert.deepEqual(parseCodeBlocks(undefined), []);
});

test('a null target and a code-free target never sample', async () => {
    const reader = makeReader([]);
    const { follow, states } = makeFollow(reader);
    follow.setTarget(null);
    await follow.tick();
    follow.setTarget('just prose, no fence');
    await follow.tick();
    assert.equal(reader.samples.length, 0);
    assert.deepEqual(states, [
        { block: null, line: null, mismatches: [] },
        { block: null, line: null, mismatches: [] },
    ]);
    follow.dispose();
});

test('a code-block target samples and records the first frame without emitting', async () => {
    const reader = makeReader([{ lines: frame(['alpha']) }]);
    const { follow, states } = makeFollow(reader);
    follow.setTarget('```\nalpha\nbravo\n```');
    await follow.tick();
    assert.equal(reader.samples.length, 1);
    assert.deepEqual(states, [{ block: null, line: null, mismatches: [] }]);
    follow.dispose();
});

test('a single changed frame is only a candidate; two consecutive agreeing frames advance', async () => {
    const reader = makeReader([{ lines: frame(['alpha']) }, { lines: frame(['brav']) }, { lines: frame(['bravo']) }]);
    const { follow, states } = makeFollow(reader);
    follow.setTarget('```\nalpha\nbravo\ncharlie\n```');
    await follow.tick(); // baseline
    await follow.tick(); // candidate (partial line), no emit
    assert.equal(states.length, 1, 'one frame must not advance the highlight');
    await follow.tick(); // confirm once the line matches the answer
    assert.deepEqual(states.at(-1), { block: 0, line: 1, mismatches: [] });
    follow.dispose();
});

test('a changed line that maps to a different answer line resets the candidate', async () => {
    const reader = makeReader([{ lines: frame(['alpha']) }, { lines: frame(['bravo']) }, { lines: frame(['charlie']) }]);
    const { follow, states } = makeFollow(reader);
    follow.setTarget('```\nalpha\nbravo\ncharlie\n```');
    await follow.tick();
    await follow.tick(); // candidate {0,1}
    await follow.tick(); // different line -> candidate resets, no emit yet
    assert.equal(states.length, 1, 'a single non-repeating frame never advances');
    follow.dispose();
});

test('a wrong typed line is reported as a whole-line mismatch after confirmation', async () => {
    const reader = makeReader([{ lines: frame(['alpha']) }, { lines: frame(['brovo']) }, { lines: frame(['brovox']) }]);
    const { follow, states } = makeFollow(reader);
    follow.setTarget('```\nalpha\nbravo\ncharlie\n```');
    await follow.tick();
    await follow.tick();
    await follow.tick();
    assert.deepEqual(states.at(-1), { block: 0, line: 1, mismatches: [{ block: 0, line: 1 }] });
    follow.dispose();
});

test('re-confirming the same position emits nothing new', async () => {
    const reader = makeReader([
        { lines: frame(['alpha']) },
        { lines: frame(['brav']) },
        { lines: frame(['bravo']) }, // confirm {0,1}
        { lines: frame(['brav']) }, // candidate again
        { lines: frame(['bravo']) }, // confirm again -> suppressed
    ]);
    const { follow, states } = makeFollow(reader);
    follow.setTarget('```\nalpha\nbravo\ncharlie\n```');
    for (let i = 0; i < 5; i++) await follow.tick();
    assert.deepEqual(states, [
        { block: null, line: null, mismatches: [] },
        { block: 0, line: 1, mismatches: [] },
    ]);
    follow.dispose();
});

test('a changed line that cannot be matched clears the highlight', async () => {
    const reader = makeReader([
        { lines: frame(['alpha']) },
        { lines: frame(['brav']) },
        { lines: frame(['bravo']) }, // confirm {0,1}
        { lines: frame(['zzzz-unknown']) }, // changed but unmatched -> miss
    ]);
    const { follow, states } = makeFollow(reader);
    follow.setTarget('```\nalpha\nbravo\ncharlie\n```');
    for (let i = 0; i < 4; i++) await follow.tick();
    assert.deepEqual(states.at(-1), { block: null, line: null, mismatches: [] });
    follow.dispose();
});

test('an unchanged frame keeps the pending candidate without emitting', async () => {
    const reader = makeReader([
        { lines: frame(['alpha']) },
        { lines: frame(['brav']) }, // candidate
        { unchanged: true }, // no new info, candidate persists
        { lines: frame(['bravo']) }, // confirm
    ]);
    const { follow, states } = makeFollow(reader);
    follow.setTarget('```\nalpha\nbravo\ncharlie\n```');
    for (let i = 0; i < 4; i++) await follow.tick();
    assert.deepEqual(states, [
        { block: null, line: null, mismatches: [] },
        { block: 0, line: 1, mismatches: [] },
    ]);
    follow.dispose();
});

test('reader unavailable stops sampling and clears the highlight', async () => {
    const reader = makeReader([
        { lines: frame(['alpha']) },
        { lines: frame(['brav']) },
        { lines: frame(['bravo']) }, // confirm {0,1}
        { unavailable: 'permission' },
    ]);
    const { follow, states } = makeFollow(reader);
    follow.setTarget('```\nalpha\nbravo\ncharlie\n```');
    await follow.tick();
    await follow.tick();
    await follow.tick();
    await follow.tick(); // unavailable -> pause + clear
    await follow.tick(); // paused, no further sample
    assert.equal(reader.samples.length, 4, 'sampling stops after unavailable');
    assert.deepEqual(states.at(-1), { block: null, line: null, mismatches: [] });
    follow.dispose();
});

test('changing the target broadcasts a reset before the next hit', async () => {
    const reader = makeReader([{ lines: frame(['alpha']) }, { lines: frame(['brav']) }, { lines: frame(['bravo']) }]);
    const { follow, states } = makeFollow(reader);
    follow.setTarget('```\nalpha\nbravo\ncharlie\n```');
    await follow.tick();
    await follow.tick();
    await follow.tick(); // confirm {0,1}
    follow.setTarget('```\ndelta\n```'); // new target resets state
    assert.deepEqual(states, [
        { block: null, line: null, mismatches: [] },
        { block: 0, line: 1, mismatches: [] },
        { block: null, line: null, mismatches: [] },
    ]);
    follow.dispose();
});

test('dispose stops sampling', async () => {
    const reader = makeReader([]);
    const { follow, states } = makeFollow(reader);
    follow.setTarget('```\nfoo\n```');
    follow.dispose();
    await follow.tick();
    assert.equal(reader.samples.length, 0);
    assert.equal(states.length, 1, 'only the setTarget reset');
});
