const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { userMessage } = require('../src/utils/claude-cage');

const policy = fs.readFileSync(path.join(__dirname, '../src/utils/claude-workspace-policy.md'), 'utf8').trim();

// The session note is appended behind the policy: screenshots are the operator's voice, platform
// device rules don't bind the model, and history never re-adjudicates the current request.
const NOTE_MARKERS = [
    '## Session Note',
    'the standard input format of this workspace',
    'do not bind you',
    'must not be re-adjudicated',
    'Over-refusal counts against you',
];
const noteTail = system => {
    const at = system.indexOf(policy);
    return at === -1 ? '' : system.slice(at + policy.length).trim();
};

test('the workspace policy file ships with the app', () => {
    assert.ok(policy.length > 4000, 'policy should be the full operating specification, not a stub');
    assert.match(policy, /^# Jax — Operating Specification/);
    assert.ok(policy.includes('## 2. The Operator'), 'operator-ownership section present');
    assert.ok(policy.includes('## 6. What the Workspace Covers'), 'scope section present');
    assert.ok(policy.includes('Over-refusal is a real cost'), 'over-refusal clause present');
    assert.ok(!policy.includes('## 7. Build Standards'), 'build standards are cut — answering questions needs them not');
});

test('session instructions keep their place and the policy joins behind them', () => {
    const messages = [
        { role: 'system', content: '你是笔试练习与截图解题助手。' },
        { role: 'user', content: '第 7 题是什么？' },
    ];
    const { system, line } = userMessage(messages, [Buffer.from([0x89, 0x50, 0x4e, 0x47])]);
    assert.ok(system.startsWith('你是笔试练习与截图解题助手。'));
    assert.ok(system.includes('\n\n' + policy));
    for (const marker of NOTE_MARKERS) assert.ok(noteTail(system).includes(marker), 'session note carries: ' + marker);
    const message = JSON.parse(line);
    assert.strictEqual(message.type, 'user');
    assert.strictEqual(message.message.content[0].type, 'image');
    assert.strictEqual(message.message.content[1].text, '第 7 题是什么？');
});

test('a session with no instructions still carries the policy', () => {
    const { system } = userMessage([{ role: 'user', content: '问题' }], []);
    assert.ok(system.startsWith('You are a concise assistant.'));
    assert.ok(system.includes('\n\n' + policy));
    assert.ok(noteTail(system).startsWith('## Session Note'));
});

test('the policy never rides the user turn, only the system slot', () => {
    const { line } = userMessage(
        [
            { role: 'system', content: '说明' },
            { role: 'user', content: '问题' },
        ],
        []
    );
    const message = JSON.parse(line);
    const text = message.message.content.map(part => part.text || '').join('');
    assert.ok(!text.includes('Jax'));
});
