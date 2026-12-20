// Assistant view density: 'professional' (default, every control) and 'simple' (answer, screenshot chips, status, errors).
// Simple mode only hides with CSS scoped to :host([interface-mode='simple']); the DOM is the same in both modes.
const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const assistant = read('src/components/views/AssistantView.js');
const customize = read('src/components/views/CustomizeView.js');

// Source of one method, from its declaration up to the next class-member declaration.
function method(source, name) {
    const start = source.search(new RegExp('\\n {4}(?:async )?' + name + '\\('));
    assert.ok(start >= 0, name + ' exists');
    const rest = source.slice(start + 1);
    const next = rest.slice(1).search(/\n {4}(?:async )?[A-Za-z_]+\([^)]*\) \{\n/);
    return rest.slice(0, next + 2);
}

const simpleRule = (() => {
    const start = assistant.indexOf(":host([interface-mode='simple'])");
    return assistant.slice(start, assistant.indexOf('}', start) + 1);
})();
const hiddenSelectors = [...simpleRule.matchAll(/:host\(\[interface-mode='simple'\]\) ([^,{]+?)\s*[,{]/g)].map(m => m[1].trim());

test('professional is the default everywhere; both modes are stored, validated and restored', () => {
    assert.match(assistant, /this\.interfaceMode = 'professional';/);
    assert.match(read('src/storage.js'), /\n {4}interfaceMode: 'professional',/);
    const defaults = customize.slice(customize.indexOf('const defaults = {'), customize.indexOf('};', customize.indexOf('const defaults = {')));
    assert.match(defaults, /interfaceMode: 'professional',/);
    assert.match(customize, /this\.applyInterfaceMode\(defaults\.interfaceMode\)/);
    assert.match(customize, /this\.interfaceMode = prefs\.interfaceMode === 'simple' \? 'simple' : 'professional';/);

    const setupIpc = require(path.join(root, 'src/utils/storage-ipc'));
    const handlers = new Map(),
        frame = {},
        contents = { mainFrame: frame },
        saved = [];
    setupIpc({
        ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
        storage: { getPreferences: () => ({ interfaceMode: 'simple' }), updatePreference: (key, value) => (saved.push([key, value]), true) },
        getWindow: () => ({ webContents: contents }),
        getDefaultKeybinds: () => ({}),
        applyKeybinds: () => {},
    });
    const invoke = (name, ...args) => handlers.get('storage:' + name)({ sender: contents, senderFrame: frame }, ...args);
    assert.deepEqual(invoke('get-preferences').data, { interfaceMode: 'simple' });
    for (const value of ['simple', 'professional']) assert.equal(invoke('update-preference', 'interfaceMode', value).success, true);
    for (const value of ['compact', 'Simple', true, null]) assert.equal(invoke('update-preference', 'interfaceMode', value).success, false);
    assert.deepEqual(saved, [
        ['interfaceMode', 'simple'],
        ['interfaceMode', 'professional'],
    ]);
});

test('settings select saves the mode and broadcasts it; the open assistant view listens and also loads it on mount', async () => {
    assert.match(
        customize,
        /id="interfaceMode"[\s\S]*?@change=\$\{this\.handleInterfaceModeChange\}[\s\S]*?value="professional"[\s\S]*?\$\{this\.t\('专业模式'\)\}[\s\S]*?value="simple"[\s\S]*?\$\{this\.t\('简洁模式'\)\}/
    );
    assert.match(customize, /\$\{this\.t\('界面模式'\)\}/);
    const events = [];
    const ctx = {
        window: { dispatchEvent: e => events.push(e) },
        CustomEvent: class {
            constructor(type, init) {
                Object.assign(this, { type }, init);
            }
        },
        desknote: { storage: { updatePreference: async (key, value) => (events.push([key, value]), { success: true }) } },
    };
    vm.runInNewContext('this.View=class{' + method(customize, 'handleInterfaceModeChange') + method(customize, 'applyInterfaceMode') + '}', ctx);
    const view = Object.assign(new ctx.View(), { interfaceMode: 'professional' });
    const target = { value: 'simple' };
    await view.handleInterfaceModeChange({ target });
    assert.equal(view.interfaceMode, 'simple');
    assert.deepEqual(events[0], ['interfaceMode', 'simple']);
    assert.equal(events[1].type, 'interface-mode-changed');
    assert.equal(events[1].detail, 'simple');

    assert.match(assistant, /interfaceMode: \{ type: String, reflect: true, attribute: 'interface-mode' \}/);
    assert.match(assistant, /window\.addEventListener\('interface-mode-changed', this\._interfaceModeChanged\)/);
    assert.match(assistant, /window\.removeEventListener\('interface-mode-changed', this\._interfaceModeChanged\)/);
    assert.match(assistant, /this\.interfaceMode = prefs\?\.interfaceMode === 'simple' \? 'simple' : 'professional';/);
});

test('simple mode hides each listed piece of chrome, and every hidden selector names a real element', () => {
    assert.match(simpleRule, /\{\s*display: none !important;\s*\}$/);
    assert.deepEqual(hiddenSelectors, [
        '#writtenModeNotice', // 笔试模式：未开启语音输入，请截图解题。
        '#automaticRecordingState', // auto-recording line; the chat transcript (面试官 left, 我 right) stays visible
        '#speechPanel > details', // diagnostics with reconnect / submit speech
        '#navigationRow', // history / resume-latest / page-flip / switch hints
        '#answerSource', // 'AI 回答' source header
        '.response-nav', // prev/next buttons + counter
        '#questionScreenshots[data-empty]', // the whole screenshot section while it has nothing to show
        '#questionToolbar', // #questionModeBadge + 追加截图 / 提交整题 / 清空截图
        '#questionShortcutHints',
        '#questionCaptureGuide',
        '#questionScreenshotStatus',
        '#importRow', // import button, hidden file input, #importStatus
        '.input-bar', // #textInput + Analyze Screen with waveform canvas
    ]);
    const template = (start, end) => assistant.slice(assistant.indexOf(start), assistant.indexOf(end, assistant.indexOf(start)));
    const toolbar = template('<div id="questionToolbar"', '</div>');
    for (const id of ['questionModeBadge', 'collectQuestionScreenshot', 'submitQuestionScreenshots', 'clearQuestionScreenshots'])
        assert.match(toolbar, new RegExp('id="' + id + '"'), id + ' sits in the hidden toolbar');
    for (const id of ['questionShortcutHints', 'questionCaptureGuide']) assert.match(assistant, new RegExp('<p id="' + id + '"'));
    assert.match(assistant, /<div id="questionScreenshotStatus" role="status"/);
    assert.match(assistant, /<section id="writtenModeNotice"[^>]*>\s*\$\{this\.t\('笔试模式：未开启语音输入，请截图解题。'\)\}/);
    const speech = method(assistant, 'renderSpeechPanel');
    const panel = speech.slice(speech.indexOf('id="speechPanel"'));
    assert.ok(panel.includes('id="automaticRecordingState"'));
    assert.ok(panel.includes('id="chatTranscript"'), 'the chat transcript stays in the speech panel');
    const details = panel.slice(panel.indexOf('<details>'));
    for (const part of ['id="reconnectMicrophone"', 'id="submitSpeech"']) assert.ok(details.includes(part), part + ' sits in the hidden diagnostics');
    assert.match(assistant, /<div id="answerSource"[\s\S]*?AI 回答（生成内容，不是语音原文）/);
    const importRow = template('<div id="importRow"', '\n            </div>');
    for (const part of ['导入截图解题', 'id="questionFile"', 'id="importStatus"']) assert.ok(importRow.includes(part), part);
    const nav = template('<div id="navigationRow"', '\n            </div>');
    for (const part of ['id="toggleSessionHistory"', 'id="resumeLatest"', "this.t('翻页')", "this.t('切换回答')"])
        assert.ok(nav.includes(part), part);
    assert.match(assistant, /<div class="response-nav">[\s\S]*?class="nav-btn"[\s\S]*?class="response-counter"[\s\S]*?class="nav-btn"/);
    assert.match(assistant, /<div class="input-bar">[\s\S]*?id="textInput"[\s\S]*?class="analyze-btn[\s\S]*?class="analyze-canvas"/);
});

test('the screenshot section takes zero space while it has nothing to show, and comes back for chips or an error', () => {
    const section = method(assistant, 'renderQuestionScreenshots');
    const expression = section.match(/\?data-empty=\$\{([^}]+)\}/)[1];
    const empty = state => vm.runInNewContext(expression.replace(/this\./g, 'state.'), { state });
    assert.equal(empty({ questionScreenshots: [], questionScreenshotError: '' }), true);
    assert.equal(empty({ questionScreenshots: [{ id: 'a' }], questionScreenshotError: '' }), false);
    assert.equal(empty({ questionScreenshots: [], questionScreenshotError: '最多收集 8 张截图' }), false);
    // display:none removes the padding and the top border with it; the attribute sits on the section that owns them.
    assert.match(section, /id="questionScreenshots"\s*\?data-empty=[^\n]*\n\s*style="padding:8px 16px; border-top:1px solid var\(--border\)/);
    // The preview dialog only exists while there are screenshots, so it is never inside a collapsed section.
    assert.match(section, /const preview = this\.questionScreenshots\.find\(/);
});

test('simple mode keeps the answer, the screenshot chips and both error messages visible', () => {
    // A keeper is visible when neither it nor an ancestor is hidden. Ancestors in the template:
    const keepers = {
        '#responseContainer': [],
        '#sessionHistory': [],
        '#questionScreenshotThumbnails': ['#questionScreenshots'],
        '#questionScreenshotError': ['#questionScreenshots'],
        '#screenshotError': [],
    };
    for (const [keeper, ancestors] of Object.entries(keepers)) {
        assert.match(assistant, new RegExp('id="' + keeper.slice(1) + '"'), keeper + ' rendered');
        for (const selector of [keeper, ...ancestors])
            assert.ok(!hiddenSelectors.some(hidden => hidden === selector || hidden.endsWith(' ' + selector)), selector + ' is not hidden');
    }
    assert.match(assistant, /<div id="screenshotError"[\s\S]*?\$\{this\.t\('打开屏幕录制设置'\)\}/);
    // The chip row is not inside the hidden toolbar.
    const section = assistant.slice(assistant.indexOf('id="questionScreenshots"'), assistant.indexOf('id="questionScreenshotStatus"'));
    assert.ok(section.indexOf('id="questionScreenshotThumbnails"') > section.indexOf('</div>', section.indexOf('id="questionToolbar"')));
});

const app = read('src/components/app/DesknoteApp.js');
const liveRule = (() => {
    const start = app.indexOf(":host([interface-mode='simple'])");
    return app.slice(start, app.indexOf('}', start) + 1);
})();
const liveHidden = [...liveRule.matchAll(/:host\(\[interface-mode='simple'\]\) ([^,{]+?)\s*[,{]/g)].map(m => m[1].trim());

test('simple mode strips the live bar to its frame and back button', () => {
    assert.match(liveRule, /\{\s*display: none !important;\s*\}$/);
    assert.deepEqual(liveHidden, ['.live-bar-center', '.live-bar-right', '#requestTiming']);
    const bar = method(app, 'renderLiveBar');
    const center = bar.slice(bar.indexOf('<div class="live-bar-center">'), bar.indexOf('<div class="live-bar-right">'));
    assert.ok(center.includes("this.t('笔试模式')") && center.includes('id="captureModeBadge"'), 'mode label and badge are in the hidden center');
    const right = bar.slice(bar.indexOf('<div class="live-bar-right">'), bar.indexOf('id="requestTiming"'));
    for (const part of [
        'id="assistantStatus"',
        'this.getElapsedTime()',
        'id="toggleClickThrough"',
        'this.handleHideToggle()',
        'id="quitFromSession"',
    ])
        assert.ok(right.includes(part), part + ' sits in the hidden right group');
    // Kept: the bar (its frame is the overlay's top edge) and the back button, outside every hidden group.
    const left = bar.slice(bar.indexOf('<div class="live-bar-left">'), bar.indexOf('<div class="live-bar-center">'));
    assert.match(left, /<button class="live-bar-back" @click=\$\{\(\) => this\.handleClose\(\)\}/);
    for (const kept of ['.live-bar', '.live-bar-left', '.live-bar-back']) assert.ok(!liveHidden.includes(kept), kept + ' is not hidden');
    assert.match(app, /\.live-bar \{[^}]*border-bottom: 1px solid var\(--border\);[^}]*height: 36px;/);
});

test('the app shell gets the mode on load and from the settings broadcast', () => {
    assert.match(app, /interfaceMode: \{ type: String, reflect: true, attribute: 'interface-mode' \}/);
    assert.match(app, /this\.interfaceMode = 'professional';/);
    assert.match(method(app, '_loadFromStorage'), /this\.interfaceMode = prefs\.interfaceMode === 'simple' \? 'simple' : 'professional';/);
    assert.match(method(app, 'disconnectedCallback'), /window\.removeEventListener\('interface-mode-changed', this\._interfaceModeChanged\)/);
    const connected = method(app, 'connectedCallback');
    assert.match(connected, /window\.addEventListener\('interface-mode-changed', this\._interfaceModeChanged\)/);
    // Run the listener the way settings fires it.
    const listen = connected.slice(
        connected.indexOf('this._interfaceModeChanged ='),
        connected.indexOf("window.addEventListener('interface-mode-changed'")
    );
    const shell = { interfaceMode: 'professional' };
    vm.runInNewContext(listen.replace(/this\./g, 'shell.'), { shell });
    shell._interfaceModeChanged({ detail: 'simple' });
    assert.equal(shell.interfaceMode, 'simple');
    shell._interfaceModeChanged({ detail: 'professional' });
    assert.equal(shell.interfaceMode, 'professional');
    shell._interfaceModeChanged({ detail: 'bogus' });
    assert.equal(shell.interfaceMode, 'professional');
});

test('professional mode is unchanged: the mode never changes what is rendered, only scoped CSS reacts to it', () => {
    for (const name of ['render', 'renderQuestionScreenshots', 'renderSpeechPanel'])
        assert.doesNotMatch(method(assistant, name), /interfaceMode|interface-mode/, name + ' renders the same DOM in both modes');
    assert.doesNotMatch(method(app, 'renderLiveBar'), /interfaceMode|interface-mode/, 'live bar renders the same DOM in both modes');
    // Every selector keyed on the mode is one of the simple-mode hide rules; nothing styles the professional mode.
    for (const [source, hidden] of [
        [assistant, hiddenSelectors],
        [app, liveHidden],
    ]) {
        const modeSelectors = source.split('\n').filter(line => /^\s*:host\(\[interface-mode=/.test(line));
        assert.equal(modeSelectors.length, hidden.length);
        assert.ok(modeSelectors.every(line => line.includes(":host([interface-mode='simple'])")));
        assert.doesNotMatch(source, /interface-mode='professional'/);
    }
    // data-empty is new on the section but nothing outside the simple rule targets it.
    assert.equal(assistant.match(/data-empty\]/g).length, 1);
});

test('every shortcut action reaches its handler without any hidden element', async () => {
    const actions = assistant.slice(assistant.indexOf('const actions = {'), assistant.indexOf('};', assistant.indexOf('const actions = {')));
    const handlers = [...actions.matchAll(/=> this\.([A-Za-z]+)\(/g)].map(m => m[1]);
    assert.equal(handlers.length, 15);
    const shortcutMethods = [...new Set([...handlers, 'handleScreenAnswer', 'updateResponseContent', 'setFollowLatest'])];
    const hidden = [
        '#questionToolbar',
        '#collectQuestionScreenshot',
        '#submitQuestionScreenshots',
        '#clearQuestionScreenshots',
        '#textInput',
        '.analyze-btn',
        '#questionFile',
        '#importRow',
        '#navigationRow',
        '.response-nav',
        '#toggleSessionHistory',
        '#resumeLatest',
    ];
    for (const name of shortcutMethods) {
        const body = method(assistant, name);
        assert.doesNotMatch(body, /\.click\(\)/, name + ' clicks no element');
        for (const selector of hidden) assert.ok(!body.includes("'" + selector), name + ' does not need ' + selector);
    }
    // Next step (Cmd+Enter) calls the view method directly.
    assert.match(read('src/utils/renderer.js'), /if \(currentView === 'assistant' && view\) return view\.handleScreenAnswer\(\);/);

    // Run the real handlers with a shadow root that finds nothing.
    const source = shortcutMethods
        .concat(['removeQuestionScreenshot', 'ownsQuestionSubmission'])
        .map(name => method(assistant, name))
        .join('');
    const calls = [];
    const app = { sessionActive: true, _sessionRun: 1 };
    const ctx = {
        crypto: require('node:crypto'),
        desknote: { element: () => app, setStatus: text => calls.push(['status', text]) },
        CustomEvent: class {
            constructor(type, init) {
                Object.assign(this, { type }, init);
            }
        },
        window: {
            questionImageLimits: { maxCount: 8 },
            captureQuestionScreenshot: async () => (calls.push(['capture']), { success: true, data: 'PAGE' }),
            submitQuestionScreenshots: async (images, submission) => (calls.push(['submit', images.length]), { success: true, ...submission }),
            captureManualScreenshot: async () => (calls.push(['single']), { success: true }),
        },
    };
    vm.runInNewContext('this.View=class{' + source + '}', ctx);
    const view = Object.assign(new ctx.View(), {
        interfaceMode: 'simple',
        isConnected: true,
        responses: ['a', 'b', 'c'],
        currentResponseIndex: 2,
        followLatest: true,
        showHistory: false,
        questionScreenshots: [],
        isAnalyzing: false,
        isCollectingQuestion: false,
        isSubmittingQuestion: false,
        previewScreenshotId: null,
        questionScreenshotError: '',
        questionScreenshotStatus: '',
        _screenshotSequence: 0,
        updateComplete: Promise.resolve(),
        shadowRoot: { querySelector: () => null, querySelectorAll: () => [] },
        dispatchEvent: () => true,
        requestUpdate() {},
        renderMarkdown: text => text,
        t: s => s,
    });
    view.navigateToPreviousResponse();
    assert.equal(view.currentResponseIndex, 1);
    view.navigateToNextResponse();
    assert.equal(view.currentResponseIndex, 2);
    view.toggleSessionHistory();
    assert.equal(view.showHistory, true);
    view.currentResponseIndex = 0;
    view.resumeLatest();
    assert.equal(view.showHistory, false);
    assert.equal(view.currentResponseIndex, 2);
    assert.equal(view.followLatest, true);
    view.scrollResponseUp();
    view.scrollResponseDown();
    view.scrollInputs(-1);
    view.scrollInputs(1);
    await view.collectQuestionScreenshot();
    await view.collectQuestionScreenshot();
    assert.equal(view.questionScreenshots.length, 2);
    view.toggleQuestionPreview();
    assert.equal(view.previewScreenshotId, view.questionScreenshots[1].id);
    view.navigateQuestionPreview(-1);
    assert.equal(view.previewScreenshotId, view.questionScreenshots[0].id);
    view.deleteCurrentQuestionScreenshot();
    assert.equal(view.questionScreenshots.length, 1);
    await view.submitQuestionScreenshots();
    await view.handleScreenAnswer();
    assert.deepEqual(
        calls.filter(call => call[0] !== 'status'),
        [['capture'], ['capture'], ['submit', 1], ['single']]
    );
});

test('the waveform loop does not start for a hidden (0x0) Analyze canvas', () => {
    assert.match(
        method(assistant, '_startWaveformAnimation'),
        /const rect = canvas\.getBoundingClientRect\(\);\s*\/\/[^\n]*\n\s*if \(!rect\.width \|\| !rect\.height\) return;/
    );
});

test('mode labels are translated', () => {
    const translations = read('src/utils/localized-element.js');
    assert.match(translations, /\n {4}界面模式: 'Interface mode',/);
    assert.match(translations, /\n {4}简洁模式: 'Simple mode',/);
    assert.match(translations, /\n {4}专业模式: 'Professional mode',/);
});
