'use strict';

// Focused checks for the English-interview mode (preference `englishInterview`): a two-section
// answer format (English + Chinese), macOS TTS of the English section only, an echo filter so the
// loopback capture of our own TTS is not re-treated as the interviewer, and a replay shortcut.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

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

// Fresh speech.js instance with a stubbed /usr/bin/say and a controllable clock.
function loadSpeech({ platform = 'darwin' } = {}) {
    const file = path.join(root, 'src/utils/speech.js');
    const realRequire = createRequire(file);
    const spawns = [];
    const clock = { now: 0 };
    const spawn = (cmd, args) => {
        const proc = new EventEmitter();
        proc.cmd = cmd;
        proc.args = args;
        proc.killed = false;
        proc.kill = () => {
            proc.killed = true;
            proc.emit('exit', 0);
        };
        spawns.push(proc);
        return proc;
    };
    const module = { exports: {} };
    const context = {
        module,
        exports: module.exports,
        require: name => (name === 'child_process' ? { spawn } : realRequire(name)),
        process: { platform },
        Date: { now: () => clock.now },
        console: { log() {}, warn() {}, error() {} },
        Buffer,
    };
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), context);
    return { speech: module.exports, spawns, clock };
}

const { extractEnglish } = require('../src/utils/speech.js');

test('extractEnglish returns only the English section, stripped of headings and markdown', () => {
    const answer = 'I would focus on solving problems and learning quickly.';
    const markdown = '## English\n\n**' + answer + '**\n\n## 中文\n\n问题翻译：请介绍一下你自己。\n回答对照：我会专注解决问题，学得很快。';
    const english = extractEnglish(markdown);
    assert.equal(english, answer);
    assert.doesNotMatch(english, /##|中文|问题翻译|回答对照|\*\*/);
});

test('extractEnglish accepts ### and **English** heading variants', () => {
    assert.equal(extractEnglish('### English\n\nMy name is John.\n\n## 中文\n\n问题：自我介绍。'), 'My name is John.');
    assert.equal(extractEnglish('**English**\n\nI like coding.\n\n## 中文\n\n对照：我喜欢编程。'), 'I like coding.');
});

test('extractEnglish falls back to non-Chinese lines when no English heading is present', () => {
    assert.equal(extractEnglish('这里没有英文标题\nI am good at coding.'), 'I am good at coding.');
    assert.equal(extractEnglish('## 中文\n\n只有中文，没有英文段。'), '');
});

test('extractEnglish never throws on empty or non-string input', () => {
    assert.equal(extractEnglish(''), '');
    assert.equal(extractEnglish(null), '');
    assert.equal(extractEnglish(undefined), '');
    assert.equal(extractEnglish(123), '');
});

test('speakAnswer spawns /usr/bin/say with the English text and isOwnVoice filters its echo', () => {
    const { speech, spawns, clock } = loadSpeech();
    const answer = 'I would focus on solving problems and learning quickly.';
    speech.speakAnswer('## English\n\n' + answer + '\n\n## 中文\n\n问题翻译：请介绍你自己。\n回答对照：我会专注解决问题。');

    assert.equal(spawns.length, 1);
    assert.equal(spawns[0].cmd, '/usr/bin/say');
    assert.deepEqual(plain(spawns[0].args), ['-v', 'Samantha', '-r', '175', answer]);

    clock.now = 0;
    // 播报中：系统声音里出现同一句话 → 是自己的回声。
    assert.equal(speech.isOwnVoice(answer, 'system', 0), true);
    assert.equal(speech.isOwnVoice('My favorite color is blue', 'system', 0), false);
    assert.equal(speech.isOwnVoice(answer, 'mic', 0), false);
    assert.equal(speech.isOwnVoice(answer, 'text', 0), false);

    // 结束：8 秒窗口内相似 → 回声；超时 → 不是（whisper 转写常晚于 say 退出几秒）。
    spawns[0].emit('exit', 0);
    clock.now = 2000;
    assert.equal(speech.isOwnVoice(answer, 'system', 2000), true);
    clock.now = 9000;
    assert.equal(speech.isOwnVoice(answer, 'system', 9000), false);
});

test('replay re-launches the last English text and stop interrupts the current say', () => {
    const { speech, spawns } = loadSpeech();
    speech.speakAnswer('## English\n\nHello, nice to meet you.\n\n## 中文\n\n你好，很高兴认识你。');
    assert.equal(spawns.length, 1);
    speech.replay();
    assert.equal(spawns.length, 2);
    assert.equal(spawns[1].args[4], 'Hello, nice to meet you.');
    assert.equal(spawns[0].killed, true, 'replay interrupts the previous say');
    speech.stop();
    assert.equal(spawns[1].killed, true, 'stop kills the current say');
});

test('non-darwin speakAnswer is a silent no-op that still records the text for replay', () => {
    const { speech, spawns } = loadSpeech({ platform: 'linux' });
    speech.speakAnswer('## English\n\nHello there.\n\n## 中文\n\n你好。');
    assert.equal(spawns.length, 0);
    speech.replay();
    assert.equal(spawns.length, 0);
});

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
    assert.match(translations, /重播英文回答: 'Replay English answer'/);
});

test('session-purpose exports ENGLISH_INTERVIEW_PROMPT with the fixed two-section format', () => {
    const sp = require(path.join(root, 'src/utils/session-purpose'));
    assert.equal(typeof sp.ENGLISH_INTERVIEW_PROMPT, 'string');
    assert.match(sp.ENGLISH_INTERVIEW_PROMPT, /## English/);
    assert.match(sp.ENGLISH_INTERVIEW_PROMPT, /## 中文/);
    assert.match(sp.ENGLISH_INTERVIEW_PROMPT, /简单/);
    assert.match(sp.ENGLISH_INTERVIEW_PROMPT, /翻译/);
    assert.match(sp.ENGLISH_INTERVIEW_PROMPT, /不编造/);
    assert.match(sp.ENGLISH_INTERVIEW_PROMPT, /大意/);
    assert.match(sp.ENGLISH_INTERVIEW_PROMPT, /不要逐句或逐字翻译/);
});

test('subscription.js switches to the interview prompt and drops own-voice system transcripts', () => {
    const source = read('src/utils/subscription.js');
    assert.match(source, /englishInterview = options\?\.englishInterview === true && options\?\.sessionPurpose !== 'written'/);
    assert.match(source, /ENGLISH_INTERVIEW_PROMPT/);
    assert.match(source, /englishInterview && source === 'system' && require\('\.\/speech'\)\.isOwnVoice/);
    assert.match(source, /The English section must use simple, spoken English/);
    // 回声丢弃的转录没有答案：不发 complete 帧，避免桌面/手机多出一条空回答并切过去。
    assert.match(source, /if \(!reply\.echo\) \{[\s\S]*?publish\('complete', \{ text: reply\.text, context \}\)[\s\S]*?\}/);
});

test('gemini.js speaks the English answer on completion and stops on mode switch or close', () => {
    const source = read('src/utils/gemini.js');
    assert.match(
        source,
        /getPreferences\(\)\.englishInterview === true && sessionMode !== 'written'\) require\('\.\/speech'\)\.speakAnswer\(data\.text\)/
    );
    assert.match(source, /require\('\.\/speech'\)\.stop\?\.\(\)/);
    assert.match(source, /function clearFollowTarget\(\) \{[\s\S]*?require\('\.\/speech'\)\.stop\?\.\(\)/);
});

test('all three keybind surfaces default speakAnswer to Cmd+Shift+S on macOS', () => {
    const windowJs = read('src/utils/window.js');
    const customize = read('src/components/views/CustomizeView.js');
    const help = read('src/components/views/HelpView.js');
    for (const source of [windowJs, customize, help]) {
        assert.match(source, /speakAnswer: isMac \? 'Cmd\+Shift\+S' : 'Ctrl\+Shift\+S'/);
    }
    assert.match(windowJs, /speakAnswer: \(\) => require\('\.\/speech'\)\.replay\(\)/);
    assert.match(customize, /\{ key: 'speakAnswer', name: this\.t\('重播英文回答'\), description: '' \}/);
    assert.match(help, /\[this\.t\('重播英文回答'\), this\.keybinds\.speakAnswer\]/);
});

test('english interview mode forces English ASR in the subscription engine and cloud speech settings', () => {
    const subscription = read('src/utils/subscription.js');
    const geminiSource = read('src/utils/gemini.js');
    assert.match(subscription, /englishInterview\s*\n?\s*\? 'English'/);
    assert.match(geminiSource, /const asrLanguage = prefs\.englishInterview === true \? 'English' : prefs\.asrLanguage;/);
    assert.match(geminiSource, /bailianLanguage: \{ Chinese: 'zh', English: 'en' \}\[asrLanguage\]/);
    assert.match(geminiSource, /tencentEngineModel: prefs\.englishInterview === true \? '16k_en' : prefs\.tencentEngineModel/);
});
