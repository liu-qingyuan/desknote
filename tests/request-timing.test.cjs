const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { streamAnswer } = require('../src/utils/codex-stream');
const { getPurposePrompt, DEFAULT_PURPOSE_PROMPTS } = require('../src/utils/session-purpose');

test('only the active stage advances; the first text and terminal times are frozen', () => {
    const source = fs.readFileSync(path.join(__dirname, '../src/components/app/DesknoteApp.js'), 'utf8');
    const context = {};
    vm.runInNewContext(
        'this.App = class {' + source.slice(source.indexOf('    getRequestStageTimings('), source.indexOf('    renderLiveBar()')) + '}',
        context
    );
    const app = new context.App();
    const stage = { receivedAt: 1000, timings: { queueMs: 55, prepareMs: 470, firstTextMs: 0 } };
    for (const [phase, expected] of [
        ['queued', [30055, 470, 0]],
        ['preparing', [55, 30470, 0]],
        ['waiting', [55, 470, 30000]],
        ['streaming', [55, 470, 0]],
        ['cancelled', [55, 470, 0]],
    ]) {
        const t = app.getRequestStageTimings({ ...stage, phase }, 31000);
        assert.deepEqual([t.queueMs, t.prepareMs, t.firstTextMs], expected);
    }
});
test('cancel an active stream: one turn starts, it closes promptly, and it is not resubmitted', async () => {
    const calls = [];
    const controller = new AbortController();
    let closed = 0;
    let cancelled = false;
    const client = {
        call: async name => {
            calls.push(name);
        },
        subscribe: () => () => {
            cancelled = true;
        },
        close: () => {
            closed++;
        },
    };
    const run = streamAnswer(client, {
        prepared: { threadId: 'fixture' },
        input: [],
        signal: controller.signal,
        onSubmitted: () => controller.abort(new Error('fixture cancelled')),
    });
    await assert.rejects(run, /fixture cancelled/);
    assert.deepEqual(calls, ['turn/start']);
    assert.equal(closed, 1);
    assert.equal(cancelled, true);
});
test('written default is answer-first: only the final answer for choice questions and only complete code for coding questions', () => {
    const prompt = DEFAULT_PURPOSE_PROMPTS.written;
    for (const expected of ['只输出最终答案', '只输出一份可运行的完整代码', '平台习惯', '只用基础语法', '简短注释'])
        assert.ok(prompt.includes(expected), expected);
    for (const gone of ['先用一两句点明核心思路', '再列 2–4 个短步骤', '最后用一行给出时间与空间复杂度', '选择题说明选项与理由'])
        assert.ok(!prompt.includes(gone), gone);
    const previous = prompt.split('\n')[0];
    assert.equal(getPurposePrompt({ sessionPurpose: 'written', writtenPrompt: previous }), prompt);
    assert.equal(getPurposePrompt({ sessionPurpose: 'written', writtenPrompt: '我的自定义提示词' }), '我的自定义提示词');
});
