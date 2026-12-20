const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { pcm24kToWav, SubscriptionEngine } = require('../src/utils/subscription-core');
const { decodeWav } = require('../src/utils/windows-qwen');
const { configureAnswerApi, answerWithApi } = require('../src/utils/answer-api');

test('Windows WAV parsing checks the header before forwarding PCM to the local engine', () => {
    const wav = pcm24kToWav(Buffer.alloc(48000));
    assert.equal(decodeWav(wav).sampleRate, 16000);
    assert.equal(decodeWav(wav).pcm.length, 32000);
    assert.throws(() => decodeWav(wav.subarray(0, 48)), /不完整/);
    wav.writeUInt16LE(3, 20);
    assert.throws(() => decodeWav(wav), /16 位 PCM/);
});

test('Windows missing engine is reported without switching to another service', async () => {
    const engine = new SubscriptionEngine({
        platform: 'win32',
        modelDirectory: os.tmpdir(),
        asrExecutable: path.join(os.tmpdir(), 'cross-platform-missing-engine.exe'),
        answerMode: 'none',
    });
    await assert.rejects(engine.start(), /找不到轻语运行时/);
    assert.equal(engine.ready, false);
});

test('the selected API independently routes text and images using the configured models', async () => {
    const received = [];
    const server = http.createServer(async (request, response) => {
        let body = '';
        for await (const chunk of request) body += chunk;
        received.push({ pathname: request.url, ...JSON.parse(body) });
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({ choices: [{ message: { content: 'fixture reply' } }] }));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        const config = configureAnswerApi({
            baseUrl: `http://127.0.0.1:${server.address().port}/v1/`,
            model: 'fixture-text',
            imageModel: 'fixture-image',
        });
        const input = () => [{ role: 'user', content: 'fixture question' }];
        const signal = new AbortController().signal;
        assert.equal(await answerWithApi(config, input(), null, signal), 'fixture reply');
        assert.equal(await answerWithApi(config, input(), Buffer.from([0x89, 0x50]), signal), 'fixture reply');
        assert.equal(received[0].pathname, '/v1/chat/completions');
        assert.equal(received[0].model, 'fixture-text');
        assert.equal(received[1].model, 'fixture-image');
        assert.match(received[1].messages.at(-1).content[1].image_url.url, /^data:image\/png;base64,/);
        assert.equal(await answerWithApi({ ...config, imageModel: '' }, input(), Buffer.from([0x89]), signal), 'fixture reply');
        assert.equal(received[2].model, 'fixture-text');
        assert.match(received[2].messages.at(-1).content[1].image_url.url, /^data:image\/png;base64,/);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
});

test('the compatible API sends the thinking switch, streams reasoning apart from the answer, and drops a rejected switch', async () => {
    const received = [];
    const server = http.createServer(async (request, response) => {
        let body = '';
        for await (const chunk of request) body += chunk;
        const parsed = JSON.parse(body);
        received.push(parsed);
        if (parsed.model === 'strict' && parsed.thinking) {
            response.statusCode = 400;
            return response.end('{"error":{"message":"Unrecognized request argument supplied: thinking"}}');
        }
        response.setHeader('Content-Type', 'text/event-stream');
        const chunks = [{ reasoning_content: '先想' }, { reasoning_content: '一下' }, { content: '答' }, { content: '案' }];
        for (const delta of chunks) response.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
        response.end('data: [DONE]\n\n');
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
        const input = () => [{ role: 'user', content: 'fixture question' }];
        const signal = new AbortController().signal;
        const reasoning = [];
        const answers = [];
        const on = configureAnswerApi({ baseUrl, model: 'fixture', thinking: true });
        const result = await answerWithApi(
            on,
            input(),
            null,
            signal,
            text => answers.push(text),
            text => reasoning.push(text)
        );
        assert.equal(result, '答案');
        assert.deepEqual(reasoning, ['先想', '先想一下']);
        assert.deepEqual(answers, ['答', '答案']);
        assert.deepEqual(received[0].thinking, { type: 'enabled' });
        await answerWithApi(configureAnswerApi({ baseUrl, model: 'fixture', thinking: false }), input(), null, signal, () => {});
        assert.deepEqual(received[1].thinking, { type: 'disabled' });
        await answerWithApi(configureAnswerApi({ baseUrl, model: 'fixture' }), input(), null, signal, () => {});
        assert.equal('thinking' in received[2], false);
        assert.equal(await answerWithApi(configureAnswerApi({ baseUrl, model: 'strict', thinking: false }), input(), null, signal, () => {}), '答案');
        assert.deepEqual(received[3].thinking, { type: 'disabled' });
        assert.equal('thinking' in received[4], false);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
});

test('interview and written test keep separate thinking defaults', () => {
    const isolated = fs.mkdtempSync(path.join(os.tmpdir(), 'cross-platform-thinking-'));
    const homeKey = process.platform === 'win32' ? 'USERPROFILE' : 'HOME';
    const previous = process.env[homeKey];
    process.env[homeKey] = isolated;
    try {
        const storage = require('../src/storage');
        const prefs = storage.getPreferences();
        assert.equal(prefs.interviewThinking, false);
        assert.equal(prefs.writtenThinking, true);
    } finally {
        process.env[homeKey] = previous;
        fs.rmSync(isolated, { recursive: true, force: true });
    }
});

test('Windows history is copied without overwriting an existing session of the same date', () => {
    const isolated = fs.mkdtempSync(path.join(os.tmpdir(), 'cross-platform-history-'));
    const homeKey = process.platform === 'win32' ? 'USERPROFILE' : 'HOME';
    const previous = process.env[homeKey];
    process.env[homeKey] = isolated;
    try {
        const storage = require('../src/storage');
        const createdAt = 1790000000000;
        storage.saveSession(String(createdAt), { conversationHistory: [{ transcription: 'existing' }] });
        storage.importSessionDocument({
            createdAt,
            conversationHistory: [{ transcription: 'question', ai_response: 'reply', order: 2 }],
            candidateHistory: [{ text: 'candidate', order: 1 }],
            detailHistory: [{ question: 'question', ai_response: 'detail reply' }],
        });
        assert.equal(storage.getSession(String(createdAt)).conversationHistory[0].transcription, 'existing');
        const imported = storage.getSession(createdAt + '-import-1');
        assert.equal(imported.conversationHistory[0].source, 'mic');
        assert.equal(imported.conversationHistory[1].ai_response, 'reply');
        assert.match(imported.screenAnalysisHistory[0].response, /detail reply/);
        assert.throws(() => storage.importSessionDocument({ sessionId: '../config', conversationHistory: [] }), /日期无效/);
    } finally {
        if (previous === undefined) delete process.env[homeKey];
        else process.env[homeKey] = previous;
    }
});

test(
    'Windows upgrade imports the old service settings and history once without changing the old profile',
    { skip: process.platform !== 'win32' },
    () => {
        const home = fs.mkdtempSync(path.join(os.tmpdir(), 'desknote-upgrade-'));
        const oldHome = process.env.USERPROFILE;
        process.env.USERPROFILE = home;
        const oldProfile = path.join(home, 'AppData', 'Roaming', 'offer-hunter-config');
        const oldHistory = path.join(oldProfile, 'history');
        fs.mkdirSync(oldHistory, { recursive: true });
        const timestamp = 1790000000100;
        fs.writeFileSync(
            path.join(oldProfile, 'config.json'),
            JSON.stringify({ asrProvider: 'tencent', chatProvider: 'api', deepseekModel: 'fixture' })
        );
        fs.writeFileSync(path.join(oldProfile, 'credentials.json'), JSON.stringify({ deepseekApiKey: 'sample-only' }));
        const record = path.join(oldHistory, timestamp + '.json');
        fs.writeFileSync(record, JSON.stringify({ createdAt: timestamp, conversationHistory: [{ transcription: 'test question' }] }));
        try {
            const storage = require('../src/storage');
            storage.initializeStorage();
            assert.equal(storage.getPreferences().speechProvider, 'tencent');
            assert.equal(storage.getPreferences().subscriptionAudioMode, 'speaker_only');
            assert.equal(storage.getPreferences().answerApiModel, 'fixture');
            assert.equal(storage.getCredentials().answerApiKey, 'sample-only');
            assert.equal(storage.getSession(String(timestamp)).conversationHistory[0].transcription, 'test question');
            storage.initializeStorage();
            assert.equal(storage.getAllSessions().length, 1);
            assert.ok(fs.existsSync(record));
            assert.ok(storage.clearAllData());
            storage.initializeStorage();
            assert.deepEqual(storage.getAllSessions(), []);
        } finally {
            if (oldHome === undefined) delete process.env.USERPROFILE;
            else process.env.USERPROFILE = oldHome;
        }
    }
);

test('a written prompt saved from the previous default upgrades to the current default, a custom one is kept', () => {
    const { DEFAULT_PURPOSE_PROMPTS, getPurposePrompt } = require('../src/utils/session-purpose');
    const previous =
        DEFAULT_PURPOSE_PROMPTS.written.split('\n')[0] +
        '\n' +
        '如果是编程题：先用一两句点明核心思路，再列 2–4 个短步骤。给出一份可运行的实现，遵守题目指定语言、接口和输入输出。命名清楚、控制流直白；不要一行塞多个操作，不要为简短使用晦涩技巧或无必要的抽象。非平凡代码必须写 2–4 条简短注释（行内或行前），解释关键不变量、边界或容易写错的操作；不要逐行复述代码。最后用一行给出时间与空间复杂度，再列 1–2 个真正相关的易错点。不要重复整段题干。';
    assert.equal(getPurposePrompt({ sessionPurpose: 'written', writtenPrompt: previous }), DEFAULT_PURPOSE_PROMPTS.written);
    assert.match(DEFAULT_PURPOSE_PROMPTS.written, /平台习惯/);
    assert.equal(getPurposePrompt({ sessionPurpose: 'written', writtenPrompt: '我的提示词' }), '我的提示词');
});
