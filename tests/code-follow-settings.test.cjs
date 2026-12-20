'use strict';

// Focused checks for the `codeFollow` preference switch (ticket #7): default on, writable through
// the storage IPC whitelist with a boolean-only validator, and exposed as a settings-page toggle.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// Evaluates the object literal that starts at `marker` (e.g. 'const DEFAULT_PREFERENCES = {') in a source file.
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

test('codeFollow defaults to true in storage preferences', () => {
    const defaults = objectLiteral(read('src/storage.js'), 'const DEFAULT_PREFERENCES = {', {
        DEFAULT_PURPOSE_PROMPTS: {},
        path,
        os: { homedir: () => '/fixture/home' },
    });
    assert.equal(defaults.codeFollow, true);
});

test('storage IPC accepts only boolean codeFollow values', () => {
    const setupIpc = require(path.join(root, 'src/utils/storage-ipc'));
    const handlers = new Map();
    const calls = [];
    const frame = {};
    const contents = { mainFrame: frame };
    setupIpc({
        ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
        storage: {
            getPreferences: () => ({ codeFollow: true }),
            updatePreference: (key, value) => (calls.push([key, value]), true),
        },
        getWindow: () => ({ webContents: contents }),
        getDefaultKeybinds: () => ({}),
        applyKeybinds: () => {},
    });
    const invoke = (name, ...args) => handlers.get('storage:' + name)({ sender: contents, senderFrame: frame }, ...args);
    assert.deepEqual(invoke('get-preferences').data, { codeFollow: true });
    assert.equal(invoke('update-preference', 'codeFollow', true).success, true);
    assert.equal(invoke('update-preference', 'codeFollow', false).success, true);
    for (const bad of ['true', 1, 0, null, undefined, {}, 'false']) {
        assert.equal(invoke('update-preference', 'codeFollow', bad).success, false, String(bad));
    }
    assert.deepEqual(calls, [
        ['codeFollow', true],
        ['codeFollow', false],
    ]);
});

test('CustomizeView exposes a codeFollow toggle with translations and a preference write', () => {
    const source = read('src/components/views/CustomizeView.js');
    const section = source.slice(source.indexOf('    renderAppearanceSection()'));
    assert.match(
        section,
        /id="codeFollow"[\s\S]*?type="checkbox"[\s\S]*?\.checked=\$\{this\.codeFollow\}[\s\S]*?@change=\$\{this\.handleCodeFollowChange\}/
    );
    assert.match(section, /\$\{this\.t\('代码跟随（笔试）'\)\}/, 'toggle label uses the code-follow translation key');
    assert.match(source, /this\.codeFollow = prefs\.codeFollow !== false;/, 'defaults on when the preference is absent or true');
    assert.match(source, /updatePreference\('codeFollow', value\)/);
    const translations = read('src/utils/localized-element.js');
    assert.match(translations, /'代码跟随（笔试）': '代码跟随（笔试）'/);
    assert.match(translations, /'代码跟随（笔试）': 'Code follow \(written test\)'/);
});

test('turning the switch off stops a running follow immediately, turning it back on re-arms the latest answer', () => {
    const gemini = read('src/utils/gemini.js');
    const index = read('src/index.js');
    // 采样在跑时关掉开关：立刻清 target（也就是广播空状态，两端高亮清除）；重新打开时接回最新一轮答案。
    assert.match(
        gemini,
        /function applyCodeFollowPreference\(\) \{[\s\S]*?if \(getPreferences\(\)\.codeFollow === false\) \{[\s\S]*?typingFollow\.setTarget\(null\);[\s\S]*?\}[\s\S]*?if \(lastWrittenAnswer\) setFollowTarget\(lastWrittenAnswer\);/
    );
    assert.match(gemini, /if \(sessionMode === 'written'\) lastWrittenAnswer = data\.text;/);
    assert.match(
        gemini,
        /sessionMode = data\?\.mode === 'written' \? 'written' : null;[\s\S]*?if \(sessionMode !== 'written'\) lastWrittenAnswer = null;/
    );
    assert.match(gemini, /module\.exports = \{[\s\S]*?applyCodeFollowPreference/);
    // 设置保存后主进程收到偏好变更通知 → 立即调用。
    assert.match(index, /if \(key === 'codeFollow'\) require\('\.\/utils\/gemini'\)\.applyCodeFollowPreference\(\);/);
});
