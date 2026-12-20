// Written-mode screenshot list: text chips ('图片一' / 'Image 1') by default, image thumbnails behind the questionThumbnails preference.
const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const assistant = read('src/components/views/AssistantView.js');
const list = assistant.slice(assistant.indexOf('id="questionScreenshotThumbnails"'), assistant.indexOf('id="questionScreenshotStatus"'));

function method(source, name, next) {
    const start = source.indexOf('    ' + name + '(');
    const end = source.indexOf('    ' + next + '(', start);
    assert.ok(start >= 0 && end > start, name + ' exists');
    return source.slice(start, end);
}

test('the list defaults to text mode and the preference is stored, validated and restored as false', () => {
    assert.match(assistant, /this\.showQuestionThumbnails = false;/);
    const storage = read('src/storage.js');
    assert.match(storage, /\n {4}questionThumbnails: false,/);
    const customize = read('src/components/views/CustomizeView.js');
    const defaults = customize.slice(customize.indexOf('const defaults = {'), customize.indexOf('};', customize.indexOf('const defaults = {')));
    assert.match(defaults, /questionThumbnails: false,/);
    assert.match(customize, /this\.applyQuestionThumbnails\(defaults\.questionThumbnails\)/);

    const setupIpc = require(path.join(root, 'src/utils/storage-ipc'));
    const handlers = new Map(),
        frame = {},
        contents = { mainFrame: frame };
    setupIpc({
        ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
        storage: { getPreferences: () => ({ questionThumbnails: true }), updatePreference: () => true },
        getWindow: () => ({ webContents: contents }),
        getDefaultKeybinds: () => ({}),
        applyKeybinds: () => {},
    });
    const invoke = (name, ...args) => handlers.get('storage:' + name)({ sender: contents, senderFrame: frame }, ...args);
    assert.deepEqual(invoke('get-preferences').data, { questionThumbnails: true });
    assert.equal(invoke('update-preference', 'questionThumbnails', true).success, true);
    assert.equal(invoke('update-preference', 'questionThumbnails', 'yes').success, false);
});

test('text mode renders a 图片N chip that opens the same preview, with the delete button beside it', () => {
    const [textBranch, thumbBranch] = list.split(/\n\s*: html`<div style="flex:0 0 130px">/);
    assert.ok(thumbBranch, 'thumbnail branch still exists');
    assert.match(textBranch, /!this\.showQuestionThumbnails\s*\?\s*html`<div class="question-image-chip">/);
    assert.match(
        textBranch,
        /<button\s+data-preview-id=\$\{image\.id\}[\s\S]*?this\.previewScreenshotId = image\.id;[\s\S]*?\$\{this\.questionImageLabel\(index\)\}/
    );
    assert.match(textBranch, /<button data-delete-id=\$\{image\.id\}[^>]*@click=\$\{\(\) => this\.removeQuestionScreenshot\(image\.id\)\}>/);
    assert.doesNotMatch(textBranch, /<img/);
    // Thumbnail mode is the previous markup, unchanged.
    assert.match(
        thumbBranch,
        /this\.previewScreenshotId = image\.id;[\s\S]*?<img\s+src=\$\{image\.previewUrl\}[\s\S]*?style="width:114px; height:65px; object-fit:cover"/
    );
    assert.match(thumbBranch, /\$\{index \+ 1\}\.\s*<button data-delete-id=\$\{image\.id\}/);
    // The preview dialog still resolves the selected screenshot by previewScreenshotId and shows the image.
    assert.match(assistant, /const preview = this\.questionScreenshots\.find\(image => image\.id === this\.previewScreenshotId\);/);
    assert.match(assistant, /<img\s+src=\$\{preview\.previewUrl\}\s+alt=\$\{this\.t\('截图预览'\)\}/);
    assert.match(assistant, /\.question-image-chip \{/);
});

test('chip labels count in Chinese numerals, or "Image N" in English', () => {
    const ctx = {};
    vm.runInNewContext('this.View=class{' + method(assistant, 'questionImageLabel', 'async handleSendText') + '}', ctx);
    const zh = Object.assign(new ctx.View(), { uiLanguage: 'zh-CN', t: s => s });
    assert.deepEqual(
        [0, 1, 2, 7].map(i => zh.questionImageLabel(i)),
        ['图片一', '图片二', '图片三', '图片八']
    );
    assert.equal(zh.questionImageLabel(11), '图片12', 'beyond the numeral table it falls back to digits');
    const en = Object.assign(new ctx.View(), { uiLanguage: 'en', t: s => (s === '图片' ? 'Image' : s) });
    assert.deepEqual(
        [0, 1, 7].map(i => en.questionImageLabel(i)),
        ['Image 1', 'Image 2', 'Image 8']
    );
});

test('the settings checkbox persists the preference and switches an open assistant view immediately', () => {
    const customize = read('src/components/views/CustomizeView.js');
    assert.match(
        customize,
        /id="questionThumbnails"[\s\S]*?type="checkbox"[\s\S]*?\.checked=\$\{this\.questionThumbnails\}[\s\S]*?@change=\$\{this\.handleQuestionThumbnailsChange\}/
    );
    assert.match(customize, /this\.questionThumbnails = prefs\.questionThumbnails === true;/);

    const events = [];
    const ctx = {
        window: { dispatchEvent: e => events.push(e) },
        CustomEvent: class {
            constructor(type, init) {
                Object.assign(this, { type }, init);
            }
        },
    };
    ctx.desknote = { storage: { updatePreference: async (key, value) => (events.push([key, value]), { success: true }) } };
    vm.runInNewContext(
        'this.View=class{' + method(customize, 'async handleQuestionThumbnailsChange', 'async handleNonFocusableSessionChange') + '}',
        ctx
    );
    const view = new ctx.View();
    const target = { checked: true };
    return view.handleQuestionThumbnailsChange({ target }).then(() => {
        assert.equal(view.questionThumbnails, true);
        assert.deepEqual(events[0], ['questionThumbnails', true]);
        assert.equal(events[1].type, 'question-thumbnails-changed');
        assert.equal(events[1].detail, true);

        // AssistantView listens for that event and also reads the saved value when it mounts.
        assert.match(assistant, /window\.addEventListener\('question-thumbnails-changed', this\._questionThumbnailsChanged\)/);
        assert.match(assistant, /window\.removeEventListener\('question-thumbnails-changed', this\._questionThumbnailsChanged\)/);
        assert.match(assistant, /this\.showQuestionThumbnails = prefs\?\.questionThumbnails === true;/);
    });
});

test('labels for the chip and the checkbox are translated', () => {
    const translations = read('src/utils/localized-element.js');
    assert.match(translations, /\n {4}图片: 'Image',/);
    assert.match(translations, /'截图列表显示缩略图（关闭时显示“图片一、图片二”文字）': 'Show screenshot thumbnails in the list/);
    assert.match(read('src/components/views/CustomizeView.js'), /this\.t\('截图列表显示缩略图（关闭时显示“图片一、图片二”文字）'\)/);
});
