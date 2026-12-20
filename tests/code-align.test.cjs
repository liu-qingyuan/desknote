const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    { alignFrame, normalize, similarity, findChangedLines, matchLine, advanceOnGeometry } = require('../src/utils/code-align.js');

const frame = texts => texts.map((text, i) => ({ text, box: { x: 0, y: i * 20, width: 800, height: 18 } }));

const twoSum = {
    lines: [
        'def twoSum(nums, target):',
        '    seen = {}',
        '    for i in range(len(nums)):',
        '        seen[nums[i]] = i',
        '        if target - nums[i] in seen:',
        '            return [seen[target - nums[i]], i]',
    ],
};

test('a single changed line maps to the right block and line', () => {
    const prev = frame(['def twoSum(nums, target):', '    seen = {}', '    for i in range(len(nums)):', '        seen[nums[i]]']);
    const curr = frame(['def twoSum(nums, target):', '    seen = {}', '    for i in range(len(nums)):', '        seen[nums[i]] = i']);
    assert.deepEqual(alignFrame({ prev, curr, blocks: [twoSum] }), { block: 0, line: 3, mismatches: [] });
});

test('the changed line is mapped against the correct block when several blocks exist', () => {
    const blockA = { lines: ['def a():', '    return 1'] };
    const blockB = { lines: ['def b():', '    return 2'] };
    const prev = frame(['def b():', '    retu']);
    const curr = frame(['def b():', '    return 2']);
    assert.deepEqual(alignFrame({ prev, curr, blocks: [blockA, blockB] }), { block: 1, line: 1, mismatches: [] });
});

test('OCR whitespace / index jitter still hits the same line and is not a mismatch', () => {
    const prev = frame(['    seen[nums[i]]']);
    const curr = frame(['    seen[nums [i]] = i']); // space inserted before `[`
    assert.deepEqual(alignFrame({ prev, curr, blocks: [twoSum] }), { block: 0, line: 3, mismatches: [] });
});

test('punctuation jitter still maps to the same line', () => {
    const prev = frame(['        seen[nums[i]]']);
    const curr = frame(['        seen[nums[i]] = i;']); // trailing semicolon noise
    const result = alignFrame({ prev, curr, blocks: [twoSum] });
    assert.equal(result.block, 0);
    assert.equal(result.line, 3);
});

test('a genuinely different typed line reports a whole-line mismatch', () => {
    const prev = frame(['    seen[nums[i]]']);
    const curr = frame(['    seen[nums[j]] = i']); // wrong index
    assert.deepEqual(alignFrame({ prev, curr, blocks: [twoSum] }), { block: 0, line: 3, mismatches: [{ block: 0, line: 3 }] });
});

test('an unmatched changed line returns block=null', () => {
    const prev = frame(['    seen[nums[i]]']);
    const curr = frame(['        print("hello")']); // not in the answer block
    assert.deepEqual(alignFrame({ prev, curr, blocks: [twoSum] }), { block: null, line: null, mismatches: [] });
});

test('search prefers the previous hit window when lines are duplicated', () => {
    const dup = { lines: ['def f():', '    return 0', '    return 0', '    return 1'] };
    const prev = frame(['    retu']);
    const curr = frame(['    return 0']);
    // Without a previous hit the first duplicate wins.
    assert.deepEqual(alignFrame({ prev, curr, blocks: [dup] }), { block: 0, line: 1, mismatches: [] });
    // With a previous hit on line 2 the nearer duplicate wins.
    assert.deepEqual(alignFrame({ prev, curr, blocks: [dup], prevState: { block: 0, line: 2 } }), { block: 0, line: 2, mismatches: [] });
});

test('normalize, similarity, findChangedLines and matchLine are directly testable seams', () => {
    assert.equal(normalize('nums [i]'), 'nums[i]');
    assert.equal(similarity('seen[nums[i]] = i', 'seen[nums [i]] = i'), 1);
    assert.ok(similarity('seen.set(nums[i], i)', 'seen.set (numslil, i)') > 0.6);
    assert.deepEqual(findChangedLines(frame(['a', 'b']), frame(['a', 'b'])), []);
    assert.deepEqual(findChangedLines(frame(['a', 'b']), frame(['a', 'bb'])), [1]);
    assert.deepEqual(matchLine('    return 2', [{ lines: ['def a():', '    return 1'] }, { lines: ['def b():', '    return 2'] }], null), {
        block: 1,
        line: 1,
        similarity: 1,
    });
});

test('alignFrame is pure: repeated calls agree and inputs are not mutated', () => {
    const prev = frame(['    seen[nums[i]]']);
    const curr = frame(['    seen[nums[i]] = i']);
    const before = JSON.stringify({ prev, curr, blocks: [twoSum] });
    const first = alignFrame({ prev, curr, blocks: [twoSum] });
    const second = alignFrame({ prev, curr, blocks: [twoSum] });
    assert.deepEqual(first, second);
    assert.equal(JSON.stringify({ prev, curr, blocks: [twoSum] }), before);
});

test('a weak in-window hit does not block a clearly stronger global match', () => {
    const block = {
        lines: [
            'def f():',
            '    a = 1',
            '    abcdef',
            '    b = 2',
            '    c = 3',
            '    d = 4',
            '    e = 5',
            '    f = 6',
            '    g = 7',
            '    h = 8',
            '    abcdefghij',
        ],
    };
    // prevState is near the 0.6 candidate `abcdef`; the exact match lives outside the old window.
    assert.deepEqual(matchLine('    abcdefghij', [block], { block: 0, line: 2 }), { block: 0, line: 10, similarity: 1 });
});

test('a repeated short closing line is disambiguated by surrounding context order', () => {
    const block = { lines: ['def f():', '    return a', '}', '', 'def g():', '    return b', '}'] };
    const prev = frame(['def g():', '    return b']);
    const curr = frame(['def g():', '    return b', '}']);
    assert.deepEqual(alignFrame({ prev, curr, blocks: [block] }), { block: 0, line: 6, mismatches: [] });
});

test('a new line whose text equals an existing previous line still counts as changed', () => {
    assert.deepEqual(findChangedLines(frame(['a', '}']), frame(['a', '}', '}'])), [2]);
});

test('advanceOnGeometry maps a changed box below the last line to the next answer line', () => {
    const blocks = [{ lines: ['const a = 1;', 'const b = 2;', ''] }];
    const curr = [{ text: 'const a = 1;', box: { x: 0, y: 0.1, w: 0.5, h: 0.05 } }];
    const changedBox = { x: 0.2, y: 0.18, w: 0.02, h: 0.02 };
    assert.deepEqual(advanceOnGeometry({ curr, changedBox, blocks, prevState: { block: 0, line: 0 } }), { block: 0, line: 1, mismatches: [] });
});

test('advanceOnGeometry ignores a same-line change and a caret blink on the advanced line', () => {
    const blocks = [{ lines: ['const a = 1;', 'const b = 2;'] }];
    const curr = [{ text: 'const a = 1;', box: { x: 0, y: 0.1, w: 0.5, h: 0.05 } }];
    // Inside the last line (tab/space on the same line): no advance.
    assert.equal(advanceOnGeometry({ curr, changedBox: { x: 0.1, y: 0.12, w: 0.02, h: 0.02 }, blocks, prevState: { block: 0, line: 0 } }), null);
    // Below the line but under the minY guard (blink on the already-advanced line): no advance.
    assert.equal(
        advanceOnGeometry({ curr, changedBox: { x: 0.2, y: 0.18, w: 0.02, h: 0.02 }, blocks, prevState: { block: 0, line: 0 }, minY: 0.2 }),
        null
    );
});
