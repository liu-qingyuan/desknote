'use strict';

// Focused checks for the English-interview mode (preference `englishInterview`): a per-sentence
// bilingual answer (each English sentence followed by its Chinese blockquote) produced by a
// two-step translation flow.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// Evaluates the object literal that starts at `marker` in a source file.
function objectLiteral(source, marker, context = {}) {
    const start = source.indexOf(marker);
    assert.ok(start >= 0, marker + ' exists');
    const open = source.indexOf('{', start);
    let depth = 0;
    let end = open;
    for (; end < source.length; end++) {
        if (source[end] === '{') depth++;
        if (source[end] === '}' && --depth === 0) break;
    }
    return vm.runInNewContext('(' + source.slice(open, end + 1) + ')', context);
}

test('englishInterview defaults to false in storage preferences', () => {
    const defaults = objectLiteral(read('src/storage.js'), 'const DEFAULT_PREFERENCES = {', {
        DEFAULT_PURPOSE_PROMPTS: {},
        path,
        os: { homedir: () => '/fixture/home' },
    });
    assert.equal(defaults.englishInterview, false);
});

test('storage IPC accepts only boolean englishInterview values', () => {
    const setupIpc = require(path.join(root, 'src/utils/storage-ipc'));
    const handlers = new Map();
    const calls = [];
    const frame = {};
    const contents = { mainFrame: frame };
    setupIpc({
        ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
        storage: {
            getPreferences: () => ({ englishInterview: false }),
            updatePreference: (key, value) => (calls.push([key, value]), true),
        },
        getWindow: () => ({ webContents: contents }),
        getDefaultKeybinds: () => ({}),
        applyKeybinds: () => {},
    });
    const invoke = (name, ...args) => handlers.get('storage:' + name)({ sender: contents, senderFrame: frame }, ...args);
    assert.deepEqual(invoke('get-preferences').data, { englishInterview: false });
    assert.equal(invoke('update-preference', 'englishInterview', true).success, true);
    assert.equal(invoke('update-preference', 'englishInterview', false).success, true);
    for (const bad of ['true', 1, 0, null, undefined, {}, 'false']) {
        assert.equal(invoke('update-preference', 'englishInterview', bad).success, false, String(bad));
    }
    assert.deepEqual(calls, [
        ['englishInterview', true],
        ['englishInterview', false],
    ]);
});

test('CustomizeView exposes an englishInterview toggle with copy and a preference write', () => {
    const source = read('src/components/views/CustomizeView.js');
    const section = source.slice(source.indexOf('    renderLanguageSection()'));
    assert.match(
        section,
        /id="englishInterview"[\s\S]*?type="checkbox"[\s\S]*?\.checked=\$\{this\.englishInterview\}[\s\S]*?@change=\$\{this\.handleEnglishInterviewChange\}/
    );
    assert.match(section, /\$\{this\.t\('英文面试模式'\)\}/, 'toggle label uses the english-interview translation key');
    assert.match(source, /this\.englishInterview = prefs\.englishInterview === true;/, 'loads the saved boolean');
    assert.match(source, /updatePreference\('englishInterview', value\)/);
    const translations = read('src/utils/localized-element.js');
    assert.match(translations, /英文面试模式: '英文面试模式'/);
    assert.match(translations, /英文面试模式: 'English interview mode'/);
});

test('session-purpose exports ENGLISH_INTERVIEW_PROMPT that only asks for the English section', () => {
    const sp = require(path.join(root, 'src/utils/session-purpose'));
    assert.equal(typeof sp.ENGLISH_INTERVIEW_PROMPT, 'string');
    assert.match(sp.ENGLISH_INTERVIEW_PROMPT, /## English/);
    assert.doesNotMatch(sp.ENGLISH_INTERVIEW_PROMPT, /## 中文/);
    assert.match(sp.ENGLISH_INTERVIEW_PROMPT, /简单/);
    assert.match(sp.ENGLISH_INTERVIEW_PROMPT, /不编造/);
    assert.match(sp.ENGLISH_INTERVIEW_PROMPT, /只写英文回答本身/);
    assert.doesNotMatch(sp.ENGLISH_INTERVIEW_PROMPT, /大意/);
    assert.doesNotMatch(sp.ENGLISH_INTERVIEW_PROMPT, /逐句或逐字翻译/);
});

test('subscription.js switches to the interview prompt and drops echoed transcripts', () => {
    const source = read('src/utils/subscription.js');
    assert.match(source, /englishInterview = options\?\.englishInterview === true && options\?\.sessionPurpose !== 'written'/);
    assert.match(source, /ENGLISH_INTERVIEW_PROMPT/);
    assert.match(source, /Write only the English section\./);
    // 回声丢弃的转录没有答案：不发 complete 帧，避免桌面/手机多出一条空回答并切过去。
    assert.match(source, /if \(!reply\.echo\) \{[\s\S]*?publish\('complete', \{ text: reply\.text, context \}\)[\s\S]*?\}/);
});

test('english interview mode forces English ASR in the subscription engine and cloud speech settings', () => {
    const subscription = read('src/utils/subscription.js');
    const geminiSource = read('src/utils/gemini.js');
    assert.match(subscription, /englishInterview\s*\n?\s*\? 'English'/);
    assert.match(geminiSource, /const asrLanguage = prefs\.englishInterview === true \? 'English' : prefs\.asrLanguage;/);
    assert.match(geminiSource, /bailianLanguage: \{ Chinese: 'zh', English: 'en' \}\[asrLanguage\]/);
    assert.match(geminiSource, /tencentEngineModel: prefs\.englishInterview === true \? '16k_en' : prefs\.tencentEngineModel/);
});

// ── 两步翻译（英语回答 + 独立翻译请求） ──

function loadEnglishTranslate({ configure, answer } = {}) {
    const file = path.join(root, 'src/utils/english-translate.js');
    const module = { exports: {} };
    const calls = [];
    const context = {
        module,
        exports: module.exports,
        require(name) {
            if (name === './answer-api')
                return {
                    configureAnswerApi: (...args) => {
                        calls.push(['configure', ...args]);
                        return configure ? configure(...args) : { provider: 'deepseek', model: 'm' };
                    },
                    answerWithApi: async (...args) => {
                        calls.push(['answer', ...args]);
                        return answer(...args);
                    },
                };
            throw new Error(name);
        },
    };
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), context);
    return { translateAnswer: module.exports.translateAnswer, calls };
}

test('translateAnswer asks for per-sentence bilingual output, passes question + english, and streams updates', async () => {
    const updates = [];
    const signal = {};
    const answerApi = { provider: 'deepseek', baseUrl: 'https://x.example', apiKey: 'k', model: 'm' };
    const { translateAnswer, calls } = loadEnglishTranslate({
        answer: async (config, messages, image, sig, onUpdate) => {
            onUpdate?.('**问题翻译**：请介绍自己。');
            onUpdate?.('I am an engineer.');
            return '**问题翻译**：请介绍自己。\n\nI am an engineer.\n\n> 我是一名工程师。';
        },
    });
    const result = await translateAnswer({
        question: 'Tell me about yourself.',
        english: 'I am an engineer.',
        answerApi,
        signal,
        onUpdate: partial => updates.push(partial),
    });
    assert.equal(result, '**问题翻译**：请介绍自己。\n\nI am an engineer.\n\n> 我是一名工程师。');
    assert.deepEqual(updates, ['**问题翻译**：请介绍自己。', 'I am an engineer.']);

    const configureArgs = calls.find(([kind]) => kind === 'configure').slice(1);
    assert.equal(configureArgs.length, 1);
    const configArg = configureArgs[0];
    assert.equal(configArg.provider, 'deepseek');
    assert.equal(configArg.baseUrl, 'https://x.example');
    assert.equal(configArg.apiKey, 'k');
    assert.equal(configArg.model, 'm');
    assert.equal(configArg.thinking, false);

    const answerArgs = calls.find(([kind]) => kind === 'answer').slice(1);
    const [config, messages, image, sig, onUpdate] = answerArgs;
    assert.equal(config.provider, 'deepseek');
    assert.equal(image, undefined);
    assert.equal(sig, signal);
    assert.equal(typeof onUpdate, 'function');
    assert.equal(messages.length, 2);
    assert.equal(messages[0].role, 'system');
    assert.match(messages[0].content, /\*\*问题翻译\*\*/);
    assert.match(messages[0].content, /> /);
    assert.match(messages[0].content, /逐句/);
    assert.match(messages[0].content, /原样保留/);
    assert.match(messages[0].content, /忠实/);
    assert.doesNotMatch(messages[0].content, /\*\*回答翻译\*\*/);
    assert.equal(messages[1].role, 'user');
    assert.match(messages[1].content, /Tell me about yourself\./);
    assert.match(messages[1].content, /I am an engineer\./);
});

test('translateAnswer returns null when configure fails or no API is configured or the call throws', async () => {
    const throwing = loadEnglishTranslate({
        configure: () => {
            throw new Error('请填写有效的回答 API Base URL。');
        },
        answer: async () => '不会到达',
    });
    assert.equal(await throwing.translateAnswer({ question: 'q', english: 'e', answerApi: {} }), null);
    assert.equal(await throwing.translateAnswer({ question: 'q', english: 'e' }), null);

    const failing = loadEnglishTranslate({
        answer: async () => {
            throw new Error('回答 API 返回 HTTP 500');
        },
    });
    assert.equal(
        await failing.translateAnswer({
            question: 'q',
            english: 'e',
            answerApi: { provider: 'deepseek', baseUrl: 'https://x', apiKey: 'k', model: 'm' },
        }),
        null
    );
});

// ── subscription.answer 英文面试分支 ──

function loadSubscriptionAnswer({ translation = '**问题翻译**：请介绍自己。\n\nI am an engineer.\n\n> 我是一名工程师。', fail = false } = {}) {
    const events = [];
    const translateCalls = [];
    const answerApi = { provider: 'deepseek', baseUrl: 'https://x.example', apiKey: 'k', model: 'm' };
    class Engine {
        constructor() {
            this.answerApi = answerApi;
            this.answerMode = 'api';
        }
        async start() {
            this.ready = true;
        }
        stop() {}
        async answer(text, options) {
            options.onUpdate?.('## English\nI am an engineer.');
            return '## English\nI am an engineer.';
        }
    }
    const context = {
        module: { exports: {} },
        AbortController,
        Buffer,
        Date,
        Map,
        Promise,
        require(name) {
            if (name === 'node:crypto') return require(name);
            if (name === './subscription-core') return { SubscriptionEngine: Engine, pcm24kToWav: b => b };
            if (name === './gemini')
                return {
                    sendToRenderer: (...e) => events.push(e),
                    initializeNewSession: () => [],
                    saveConversationTurn: (t, r) => ({ sessionId: 's', turn: { text: r } }),
                };
            if (name === './question-images') return require('../src/utils/question-images');
            if (name === './session-purpose') return require('../src/utils/session-purpose');
            if (name === './transportLogger') return { logTransportEvent() {} };
            if (name === './english-translate')
                return {
                    translateAnswer: ({ question, english, answerApi: api, signal, onUpdate }) => {
                        translateCalls.push({ question, english, answerApi: api, signal });
                        onUpdate?.('**问题翻译**：请介绍自己。');
                        return fail ? Promise.resolve(null) : Promise.resolve(translation);
                    },
                };
            throw Error(name);
        },
    };
    vm.runInNewContext(fs.readFileSync(path.join(root, 'src/utils/subscription.js'), 'utf8'), context);
    return { api: context.module.exports, events, translateCalls, answerApi };
}

test('subscription.answer replaces the English section with the per-sentence bilingual text in the complete frame', async () => {
    const f = loadSubscriptionAnswer();
    await f.api.initializeLocalSession({ englishInterview: true, asrLanguage: 'auto' }, null, 'interview', '');
    const result = await f.api.sendLocalText('Tell me about yourself.');
    assert.equal(result.success, true);
    assert.equal(f.translateCalls.length, 1);
    assert.equal(f.translateCalls[0].question, 'Tell me about yourself.');
    assert.equal(f.translateCalls[0].english, '## English\nI am an engineer.');
    assert.deepEqual(f.translateCalls[0].answerApi, f.answerApi);

    const complete = f.events.find(([event, payload]) => event === 'subscription-response-stream' && payload.phase === 'complete');
    assert.equal(complete[1].text, '**问题翻译**：请介绍自己。\n\nI am an engineer.\n\n> 我是一名工程师。');
    // 英文段先行，随后逐句对照译文流式替换为最终回答。
    assert.ok(
        f.events.some(
            ([event, payload]) =>
                event === 'subscription-response-stream' && payload.phase === 'partial' && payload.text === '## English\nI am an engineer.'
        )
    );
    assert.ok(
        f.events.some(
            ([event, payload]) =>
                event === 'subscription-response-stream' && payload.phase === 'partial' && payload.text === '**问题翻译**：请介绍自己。'
        )
    );
    f.api.closeLocalSession();
});

test('subscription.answer keeps the English answer alone when the translation request fails', async () => {
    const f = loadSubscriptionAnswer({ fail: true });
    await f.api.initializeLocalSession({ englishInterview: true }, null, 'interview', '');
    const result = await f.api.sendLocalText('Tell me about yourself.');
    assert.equal(result.success, true);
    const complete = f.events.find(([event, payload]) => event === 'subscription-response-stream' && payload.phase === 'complete');
    assert.equal(complete[1].text, '## English\nI am an engineer.');
    f.api.closeLocalSession();
});
