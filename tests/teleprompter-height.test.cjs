// Phone teleprompter settings: adjustable display height (1/4, 1/3, 1/2, full), lower font floor and
// Cmd/Ctrl+Shift+Arrow shortcuts. The page is served from src/teleprompter to the phone browser.
const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('src/teleprompter/index.html');
const css = read('src/teleprompter/app.css');
const app = read('src/teleprompter/app.js');

test('phone settings exposes a display-height slider with 1/4, 1/3, 1/2 and full presets', () => {
    assert.match(html, /<label for="heightRange" data-i18n="heightLabel"><\/label>/);
    assert.match(html, /id="heightRange"[^>]*type="range"[^>]*min="25"[^>]*max="100"[^>]*step="1"/);
    for (const height of ['25', '33', '50', '100']) {
        assert.match(html, new RegExp(`class="height-preset"[^>]*data-height="${height}"`), `preset ${height}`);
    }
    assert.match(html, /data-i18n="heightFull"/);
    assert.match(html, /data-i18n="heightHint"/);
    assert.match(app, /heightLabel: '显示高度'/);
    assert.match(app, /heightLabel: 'Display height'/);
});

test('the height is clamped, persisted, and applied to the stage root variable', () => {
    assert.match(app, /const HEIGHT_KEY = 'offerHunterTeleprompterHeight'/);
    assert.match(app, /const HEIGHT_MIN = 25/);
    assert.match(app, /const HEIGHT_MAX = 100/);
    assert.match(app, /displayHeight: readDisplayHeight\(\)/);
    assert.match(app, /function clampHeight\(percent\)[\s\S]*?Math\.min\(HEIGHT_MAX, Math\.max\(HEIGHT_MIN/);
    assert.match(app, /function readDisplayHeight\(\)[\s\S]*?localStorage\.getItem\(HEIGHT_KEY\)/);
    assert.match(app, /function setDisplayHeight\(percent\)[\s\S]*?localStorage\.setItem\(HEIGHT_KEY, String\(value\)\)/);
    assert.match(app, /document\.documentElement\.style\.setProperty\('--stage-height', `\$\{value\}%`\)/);
    assert.match(app, /dom\.heightRange\.addEventListener\('input', \(\) => setDisplayHeight\(dom\.heightRange\.value\)\)/);
    assert.match(app, /dom\.heightPresets\.forEach\(button =>[\s\S]*?setDisplayHeight\(button\.dataset\.height\)/);
});

test('Cmd/Ctrl+Shift+ArrowUp/Down adjusts display height by a fixed step', () => {
    assert.match(app, /const HEIGHT_KEY_STEP = 5/);
    assert.match(app, /event\.metaKey \|\| event\.ctrlKey/);
    assert.match(app, /event\.shiftKey/);
    assert.match(app, /event\.key !== 'ArrowUp' && event\.key !== 'ArrowDown'/);
    assert.match(app, /event\.key === 'ArrowUp' \? HEIGHT_KEY_STEP : -HEIGHT_KEY_STEP/);
    assert.match(app, /setDisplayHeight\(state\.displayHeight \+ delta\)/);
});

test('the reduced stage keeps its own scroll area, scrollbar and touch scrolling inside the clipped height', () => {
    assert.match(css, /\.stage \{[^}]*bottom: auto;[^}]*height: var\(--stage-height, 100%\);[^}]*overflow: hidden;/s);
    assert.match(css, /\.feed \{[^}]*min-height: 0;[^}]*overflow-y: auto;[^}]*touch-action: pan-y;/s);
    assert.match(css, /\.feed::-webkit-scrollbar-thumb \{/);
    assert.match(css, /\.stage-body \{[^}]*min-height: 0;/s);
    assert.match(css, /\.controlbar \{[^}]*position: absolute;[^}]*bottom: 0;/s);
    // The floating turn navigation is sized from the actual feed height, not the whole viewport.
    assert.match(app, /const host = navFeed\(\);\s*const span = Math\.round\(\(host\.clientHeight \|\| window\.innerHeight\) \/ 3\)/);
});

test('phone question and answer font floors drop from 12px to 8px and are clamped in JS', () => {
    assert.match(html, /id="questionRange"[^>]*min="8"[^>]*max="32"/);
    assert.match(html, /id="answerRange"[^>]*min="8"[^>]*max="32"/);
    assert.match(app, /const FONT_MIN = 8/);
    assert.match(app, /function clampFont\(px\)[\s\S]*?Math\.min\(FONT_MAX, Math\.max\(FONT_MIN/);
    assert.match(app, /function applyQuestionFont\(px\)[\s\S]*?const value = clampFont\(px\)/);
    assert.match(app, /function applyAnswerFont\(px\)[\s\S]*?const value = clampFont\(px\)/);
});

test('formatHeight labels the common fractions and falls back to a percentage', () => {
    const start = app.indexOf('function formatHeight(percent)');
    const end = app.indexOf('\n}', start) + 2;
    const ctx = { S: { heightFull: '满屏' }, HEIGHT_MAX: 100 };
    vm.runInNewContext(app.slice(start, end), ctx);
    assert.equal(ctx.formatHeight(25), '25% · 1/4');
    assert.equal(ctx.formatHeight(33), '33% · 1/3');
    assert.equal(ctx.formatHeight(50), '50% · 1/2');
    assert.equal(ctx.formatHeight(100), '100% · 满屏');
    assert.equal(ctx.formatHeight(70), '70%');
});
