// Desktop global shortcuts drive the phone teleprompter: Cmd+Shift+Up/Down scrolls and Cmd+Shift+Left/Right
// pages through answers. The desktop main process forwards those channels over the teleprompter socket.
const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const windowJs = read('src/utils/window.js');
const customize = read('src/components/views/CustomizeView.js');
const help = read('src/components/views/HelpView.js');
const assistant = read('src/components/views/AssistantView.js');
const gemini = read('src/utils/gemini.js');
const teleprompter = read('src/utils/teleprompter.js');
const phoneApp = read('src/teleprompter/app.js');

test('desktop defaults bind answer paging to Cmd+Shift+Left/Right and scrolling to Cmd+Shift+Up/Down', () => {
    for (const source of [windowJs, customize, help]) {
        assert.match(source, /previousResponse: isMac \? 'Cmd\+Shift\+Left' : 'Ctrl\+Shift\+Left'/);
        assert.match(source, /nextResponse: isMac \? 'Cmd\+Shift\+Right' : 'Ctrl\+Shift\+Right'/);
        assert.match(source, /scrollUp: isMac \? 'Cmd\+Shift\+Up' : 'Ctrl\+Shift\+Up'/);
        assert.match(source, /scrollDown: isMac \? 'Cmd\+Shift\+Down' : 'Ctrl\+Shift\+Down'/);
    }
    assert.match(assistant, /previousResponse: mod \+ '\+Shift\+Left'/);
    assert.match(assistant, /nextResponse: mod \+ '\+Shift\+Right'/);
    assert.match(assistant, /scrollUp: mod \+ '\+Shift\+Up'/);
    assert.match(assistant, /scrollDown: mod \+ '\+Shift\+Down'/);
    assert.doesNotMatch(windowJs, /previousResponse: isMac \? 'Cmd\+\[/);
    assert.doesNotMatch(windowJs, /nextResponse: isMac \? 'Cmd\+\]/);
});

test('desktop shortcut channels are forwarded to the phone socket and are not replayed after reconnect', () => {
    const channels = ['scroll-response-up', 'scroll-response-down', 'navigate-previous-response', 'navigate-next-response'];
    assert.match(
        gemini,
        /if \(\['scroll-response-up', 'scroll-response-down', 'navigate-previous-response', 'navigate-next-response'\]\.includes\(channel\)\)/
    );
    assert.match(gemini, /require\('\.\/teleprompter'\)\.broadcast\(channel, data\)/);
    for (const channel of channels) {
        assert.match(teleprompter, new RegExp(`'${channel}'`), channel + ' is whitelisted');
        assert.match(phoneApp, new RegExp(`case '${channel}':`), channel + ' handled by phone page');
    }
    assert.match(teleprompter, /const TRANSIENT_CHANNELS = new Set/);
    assert.match(teleprompter, /if \(!TRANSIENT_CHANNELS\.has\(channel\)\) \{\s*replay\.push\(event\)/);
});

test('phone page scrolls by a viewport step and jumps to previous/next answer', () => {
    assert.match(
        phoneApp,
        /function scrollResponse\(direction\)[\s\S]*?feed\.scrollTop = Math\.min\(maxTop, Math\.max\(0, feed\.scrollTop \+ delta\)\)/
    );
    assert.match(phoneApp, /const delta = direction \* feed\.clientHeight \* 0\.85/);
    assert.match(phoneApp, /function navigateAnswer\(direction\)[\s\S]*?jumpTo\(list\[next\]\)/);
    assert.match(phoneApp, /case 'scroll-response-up':\s*scrollResponse\(-1\)/);
    assert.match(phoneApp, /case 'scroll-response-down':\s*scrollResponse\(1\)/);
    assert.match(phoneApp, /case 'navigate-previous-response':\s*navigateAnswer\(-1\)/);
    assert.match(phoneApp, /case 'navigate-next-response':\s*navigateAnswer\(1\)/);
    // Height is adjusted from settings only; the old keyboard-height binding must not consume these keys.
    assert.doesNotMatch(phoneApp, /HEIGHT_KEY_STEP/);
    assert.doesNotMatch(phoneApp, /document\.addEventListener\('keydown'/);
    assert.match(phoneApp, /heightHint: '拖动滑块或点击下方比例调整显示高度'/);
});
