// Answer API providers: 'deepseek' (default, OpenAI-compatible /chat/completions) and 'claude' (`cage claude -p` via Claude-Cage).
// The claude tests run a fake `cage` script, so spawning, stdin and stream-json parsing are all exercised for real.
const { test, afterEach } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    os = require('node:os'),
    path = require('node:path');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const { PROVIDERS, configureAnswerApi, answerWithApi } = require(path.join(root, 'src/utils/answer-api'));
const { findCage, cageArgs } = require(path.join(root, 'src/utils/claude-cage'));

const realFetch = globalThis.fetch;
afterEach(() => {
    globalThis.fetch = realFetch;
});

// A fake cage: records argv and stdin to FAKE_CAGE_LOG, prints FAKE_CAGE_OUT, writes FAKE_CAGE_ERR, exits FAKE_CAGE_CODE.
// FAKE_CAGE_HANG keeps it alive until killed.
function fakeCage({ events = [], stdout = '', stderr = '', code = 0, hang = false } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-cage-'));
    const log = path.join(dir, 'log.json');
    const command = path.join(dir, 'cage');
    const out = stdout + events.map(event => JSON.stringify(event) + '\n').join('');
    fs.writeFileSync(
        command,
        `#!${process.execPath}
let input = '';
process.stdin.on('data', chunk => (input += chunk));
process.stdin.on('end', () => {
    require('fs').writeFileSync(${JSON.stringify(log)}, JSON.stringify({ argv: process.argv.slice(2), input, cwd: process.cwd() }));
    process.stdout.write(${JSON.stringify(out)});
    process.stderr.write(${JSON.stringify(stderr)});
    if (${hang}) setInterval(() => {}, 1000);
    else process.exitCode = ${code};
});
`,
        { mode: 0o755 }
    );
    return { command, run: () => JSON.parse(fs.readFileSync(log, 'utf8')) };
}
const delta = (type, key, value) => ({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type, [key]: value } } });
const text = value => delta('text_delta', 'text', value);
const result = (value, extra = {}) => ({ type: 'result', subtype: 'success', is_error: false, result: value, ...extra });
const claude = (cage, extra = {}) => configureAnswerApi({ provider: 'claude', model: 'sonnet', command: cage.command, ...extra });
const signal = () => new AbortController().signal;
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 3, 4]);

test('provider defaults to deepseek; the claude provider needs no key or address, only a model', () => {
    assert.deepEqual(PROVIDERS, ['deepseek', 'claude']);
    const storage = read('src/storage.js');
    assert.match(storage, /\n {4}answerApiProvider: 'deepseek',/);
    assert.match(storage, /\n {4}answerApiClaudeModel: 'sonnet',/);
    assert.doesNotMatch(storage, /answerApiClaude(Key|BaseUrl)|answerApiMaxTokens/);
    const gemini = read('src/utils/gemini.js');
    assert.match(gemini, /prefs\.answerApiProvider === 'claude'/);
    assert.match(gemini, /provider: 'claude',\s*model: prefs\.answerApiClaudeModel,?\s*\}/);
    assert.match(gemini, /apiKey: credentials\.answerApiKey,\s*model: prefs\.answerApiModel,\s*imageModel: prefs\.answerApiImageModel,/);
    assert.equal(configureAnswerApi({ provider: 'other', baseUrl: 'https://x.test', apiKey: 'k', model: 'm' }).provider, 'deepseek');
});

test('claude config: default model, effort follows the thinking switch, bad model names and a missing cage are refused', () => {
    const cage = fakeCage();
    assert.deepEqual(claude(cage, { model: ' ' }), { provider: 'claude', command: cage.command, model: 'sonnet', effort: undefined });
    assert.equal(claude(cage, { model: 'claude-opus-5-5[1m]' }).model, 'claude-opus-5-5[1m]');
    assert.equal(claude(cage, { thinking: true }).effort, 'high');
    assert.equal(claude(cage, { thinking: false }).effort, 'low');
    for (const model of ['--dangerously-skip-permissions', 'a b', 'x;rm']) assert.throws(() => claude(cage, { model }), /模型名无效/);
    assert.equal(findCage({ PATH: path.dirname(cage.command) }), cage.command);
    // An empty PATH still finds an installed cage in the usual folders, or none at all; never something else.
    const found = findCage({ PATH: '' });
    assert.ok(found === null || path.basename(found) === 'cage');
});

test('cage args: print mode, stream-json both ways, no tools/MCP/settings/session, model, effort and the system prompt', () => {
    const args = cageArgs({ model: 'opus', effort: 'low' }, '你是面试助手');
    assert.deepEqual(args.slice(0, 2), ['claude', '-p']);
    const after = flag => args[args.indexOf(flag) + 1];
    assert.equal(after('--input-format'), 'stream-json');
    assert.equal(after('--output-format'), 'stream-json');
    assert.ok(args.includes('--verbose') && args.includes('--include-partial-messages'));
    assert.equal(after('--tools'), '');
    assert.equal(after('--setting-sources'), '');
    assert.ok(args.includes('--strict-mcp-config') && args.includes('--no-session-persistence'));
    assert.equal(after('--model'), 'opus');
    assert.equal(after('--effort'), 'low');
    assert.equal(after('--system-prompt'), '你是面试助手');
    const plain = cageArgs({ model: 'sonnet' }, '');
    assert.equal(plain.includes('--effort'), false);
    assert.ok(plain[plain.indexOf('--system-prompt') + 1].length > 0);
});

test('claude streams text and reasoning separately, prefers the final result, and sends history and screenshots on stdin', async () => {
    const cage = fakeCage({
        events: [
            { type: 'system', subtype: 'init', model: 'claude-sonnet-5-5' },
            delta('thinking_delta', 'thinking', '先想'),
            delta('thinking_delta', 'thinking', '一下'),
            text('答'),
            text('案'),
            { type: 'assistant', message: { content: [{ type: 'text', text: '答案' }] } },
            result(' 答案 '),
        ],
    });
    const answers = [],
        reasoning = [];
    const messages = [
        { role: 'system', content: '你是面试助手' },
        { role: 'user', content: '上一题' },
        { role: 'assistant', content: '上一答' },
        { role: 'user', content: '看图' },
    ];
    const answer = await answerWithApi(
        claude(cage, { thinking: true }),
        messages,
        [png, jpeg],
        signal(),
        t => answers.push(t),
        t => reasoning.push(t)
    );
    assert.equal(answer, '答案');
    assert.deepEqual(answers, ['答', '答案']);
    assert.deepEqual(reasoning, ['先想', '先想一下']);
    const { argv, input, cwd } = cage.run();
    const systemPrompt = argv[argv.indexOf('--system-prompt') + 1];
    assert.ok(systemPrompt.startsWith('你是面试助手'), 'session instructions keep their place');
    assert.ok(systemPrompt.includes('\n\n# Jax — Operating Specification'), 'the workspace policy joins behind them');
    assert.equal(argv[argv.indexOf('--effort') + 1], 'high');
    assert.equal(path.basename(cwd), 'desknote-claude-cage');
    const lines = input.trim().split('\n');
    assert.equal(lines.length, 1);
    const message = JSON.parse(lines[0]);
    assert.equal(message.type, 'user');
    const [first, second, prompt] = message.message.content;
    assert.deepEqual(first, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } });
    assert.deepEqual(second, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg.toString('base64') } });
    assert.equal(prompt.type, 'text');
    assert.match(prompt.text, /【问】上一题\n\n【答】上一答/);
    assert.match(prompt.text, /当前问题：\n看图$/);
    assert.doesNotMatch(prompt.text, /你是面试助手/);
    // The caller's list is untouched.
    assert.equal(messages.length, 4);
});

test('claude without history sends the bare question; without a result line the streamed text is the answer', async () => {
    const cage = fakeCage({ stdout: 'cage: starting\n', events: [text('ok')] });
    assert.equal(await answerWithApi(claude(cage), [{ role: 'user', content: 'q' }], null, signal()), 'ok');
    const content = JSON.parse(cage.run().input).message.content;
    assert.deepEqual(content, [{ type: 'text', text: 'q' }]);
});

test('claude errors: an error result, a failing cage with its output, no text, a missing executable', async () => {
    const q = [{ role: 'user', content: 'q' }];
    let cage = fakeCage({ events: [result('Not logged in · Please run /login', { is_error: true })], code: 1 });
    await assert.rejects(answerWithApi(claude(cage), q, null, signal()), /Claude（Cage）出错：Not logged in/);
    cage = fakeCage({ stderr: 'cage: environment is not running\n', code: 2 });
    await assert.rejects(answerWithApi(claude(cage), q, null, signal()), /出错：cage: environment is not running/);
    cage = fakeCage({ events: [result('')] });
    await assert.rejects(answerWithApi(claude(cage), q, null, signal()), /没有返回文字/);
    await assert.rejects(
        answerWithApi({ provider: 'claude', command: path.join(os.tmpdir(), 'no-such-cage'), model: 'sonnet' }, q, null, signal()),
        /无法启动 cage/
    );
});

test('claude abort stops the cage process', async () => {
    const cage = fakeCage({ events: [text('半')], hang: true });
    const controller = new AbortController();
    const updates = [];
    const pending = answerWithApi(claude(cage), [{ role: 'user', content: 'q' }], null, controller.signal, t => {
        updates.push(t);
        controller.abort(new Error('stopped'));
    });
    await assert.rejects(pending, /stopped/);
    assert.deepEqual(updates, ['半']);
});

test('deepseek path is unchanged and never spawns cage', async () => {
    const requests = [];
    globalThis.fetch = async (url, init) => {
        requests.push({ url, ...init, body: JSON.parse(init.body) });
        return new Response(JSON.stringify({ choices: [{ message: { content: ' 答 ' } }] }), { headers: { 'Content-Type': 'application/json' } });
    };
    const config = configureAnswerApi({
        baseUrl: 'https://api.deepseek.com/',
        apiKey: 'sk-ds',
        model: 'deepseek-flash',
        imageModel: 'vision',
        thinking: true,
    });
    assert.equal(config.provider, 'deepseek');
    assert.equal(await answerWithApi(config, [{ role: 'user', content: 'q' }], [png], signal()), '答');
    assert.equal(requests[0].url, 'https://api.deepseek.com/chat/completions');
    assert.equal(requests[0].headers.Authorization, 'Bearer sk-ds');
    assert.equal(requests[0].body.model, 'vision');
    assert.deepEqual(requests[0].body.thinking, { type: 'enabled' });
});

test('picture validation is shared by both providers', async () => {
    const cage = fakeCage({ events: [result('x')] });
    globalThis.fetch = async () => assert.fail('no request expected');
    const deepseek = configureAnswerApi({ baseUrl: 'https://api.deepseek.com', apiKey: 'k', model: 'm' });
    for (const config of [claude(cage), deepseek]) {
        const q = [{ role: 'user', content: 'q' }];
        await assert.rejects(answerWithApi(config, q, Array(9).fill(png), signal()), /图片过大或格式无效/);
        await assert.rejects(answerWithApi(config, q, [Buffer.alloc(0)], signal()), /图片过大或格式无效/);
        await assert.rejects(answerWithApi(config, q, [Buffer.alloc(16 * 1024 * 1024, 1)], signal()), /图片过大或格式无效/);
    }
    assert.equal(fs.existsSync(path.join(path.dirname(cage.command), 'log.json')), false);
});

test('validators accept only the two providers and the Claude model; there is no Claude credential', () => {
    const setupIpc = require(path.join(root, 'src/utils/storage-ipc'));
    const handlers = new Map(),
        frame = {},
        contents = { mainFrame: frame };
    setupIpc({
        ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
        storage: {
            getPreferences: () => ({ answerApiProvider: 'claude', answerApiClaudeModel: 'sonnet' }),
            updatePreference: () => true,
            getCredentials: () => ({}),
            setCredentials: () => true,
        },
        getWindow: () => ({ webContents: contents }),
        getDefaultKeybinds: () => ({}),
        applyKeybinds: () => {},
    });
    const invoke = (name, ...args) => handlers.get('storage:' + name)({ sender: contents, senderFrame: frame }, ...args);
    assert.deepEqual(invoke('get-preferences').data, { answerApiProvider: 'claude', answerApiClaudeModel: 'sonnet' });
    for (const value of ['deepseek', 'claude']) assert.equal(invoke('update-preference', 'answerApiProvider', value).success, true);
    for (const value of ['openai', 'Claude', '', null, true]) assert.equal(invoke('update-preference', 'answerApiProvider', value).success, false);
    assert.equal(invoke('update-preference', 'answerApiClaudeModel', 'opus').success, true);
    for (const key of ['answerApiClaudeBaseUrl', 'answerApiMaxTokens']) assert.equal(invoke('update-preference', key, 'x').success, false);
    assert.equal('answerApiClaude' in invoke('credential-status').data, false);

    const customize = read('src/components/views/CustomizeView.js');
    const defaults = customize.slice(customize.indexOf('const defaults = {'), customize.indexOf('};', customize.indexOf('const defaults = {')));
    assert.match(defaults, /answerApiProvider: 'deepseek',/);
});

test('settings: 服务商 dropdown; claude shows only the Cage hint and the model field', () => {
    const main = read('src/components/views/MainView.js');
    const start = main.indexOf('    _renderServices() {');
    const services = main.slice(start, main.indexOf('\n    }\n', start));
    assert.match(
        services,
        /<select\s+id="answerApiProvider"[^>]*@change=\$\{event => this\._saveService\('answerApiProvider', event\.currentTarget\.value\)\}/
    );
    assert.match(services, /<option value="deepseek"[^>]*>DeepSeek<\/option>/);
    assert.match(services, /<option value="claude"[^>]*>Claude<\/option>/);
    const branch = services.slice(services.indexOf("provider === 'claude'\n"));
    const claudeBranch = branch.slice(0, branch.indexOf(': html`'));
    const deepseekBranch = branch.slice(branch.indexOf(': html`'), branch.indexOf('this._renderThinkingSwitch()'));
    assert.match(claudeBranch, /cage claude/);
    assert.match(claudeBranch, /field\('answerApiClaudeModel', '回答模型', 'sonnet', 'claudeModelPresets'\)/);
    assert.match(claudeBranch, /<datalist id="claudeModelPresets">/);
    assert.doesNotMatch(claudeBranch, /credential\(|Base URL|MaxTokens/);
    assert.match(deepseekBranch, /field\('answerApiBaseUrl', '回答 API Base URL'\)\} \$\{credential\('answerApi', '回答 API Key'\)\}/);
    assert.doesNotMatch(deepseekBranch, /answerApiClaude/);
    // Presets are aliases, which follow the newest model of each family.
    const presets = main.slice(main.indexOf('const CLAUDE_MODEL_PRESETS = ['), main.indexOf('];', main.indexOf('const CLAUDE_MODEL_PRESETS = [')));
    assert.deepEqual(
        [...presets.matchAll(/value: '([^']+)'/g)].map(match => match[1]),
        ['fable', 'opus', 'sonnet', 'haiku']
    );
    assert.match(presets, /Fable 5\.2/);
    assert.match(presets, /Opus 5\.5/);
});

test('translations exist for every new label', () => {
    const translations = read('src/utils/localized-element.js');
    for (const key of [
        '服务商',
        '回答模型',
        '回答 API（DeepSeek / Claude）',
        '通过本机 Claude-Cage 的 cage claude 回答，使用 Cage 里登录的 Claude 账号，不需要 API Key；Claude 直接识图。',
        '难题更准，但第一个字可能要等十几到几十秒；思考过程会实时显示。只对回答 API 生效（Claude 对应高/低思考强度），面试和笔试分别设置。',
    ])
        assert.ok(translations.includes(`'${key}':`) || translations.includes(`\n    ${key}:`), key);
});
