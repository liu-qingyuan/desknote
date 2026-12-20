// uiScale zooms the whole page (documentElement.style.zoom). Chromium multiplies viewport units by that zoom while percentages
// still resolve against the window, so any vh/vw size inside the zoomed tree becomes `scale` windows big; with overflow
// hidden up the tree the excess is clipped and unreachable. These tests pin the layout rules that keep everything reachable.
const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const appearance = require(path.join(root, 'src/utils/interface-appearance'));

function zoomedSources() {
    const files = ['src/index.html'];
    for (const dir of ['src/components/app', 'src/components/views'])
        for (const name of fs.readdirSync(path.join(root, dir))) if (name.endsWith('.js')) files.push(dir + '/' + name);
    return files.map(file => [file, read(file)]);
}

test('the app shell is sized in % of the window, not vh', () => {
    const app = read('src/components/app/DesknoteApp.js');
    const host = app.slice(app.indexOf('        :host {'), app.indexOf('}', app.indexOf('        :host {')));
    assert.match(host, /height: 100%;/);
    const shell = app.slice(app.indexOf('        .app-shell {'), app.indexOf('}', app.indexOf('        .app-shell {')));
    assert.match(shell, /height: calc\(100% - 2px\);/);
    // The chain above the shell is % all the way up.
    const html = read('src/index.html');
    for (const selector of ['html {', 'body {', 'desknote-app {']) {
        const block = html.slice(html.indexOf(selector), html.indexOf('}', html.indexOf(selector)));
        assert.match(block, /height: 100%;/, selector);
    }
});

test('every remaining viewport unit in the zoomed tree divides the zoom back out', () => {
    let checked = 0;
    for (const [file, source] of zoomedSources()) {
        source.split('\n').forEach((line, index) => {
            const units = line.match(/\b\d+(?:\.\d+)?d?v(?:h|w|min|max)\b/g) || [];
            for (const unit of units) {
                checked++;
                assert.ok(
                    line.includes(unit + ' / var(--ui-zoom, 1)'),
                    `${file}:${index + 1} uses ${unit} without "/ var(--ui-zoom, 1)": ${line.trim()}`
                );
            }
        });
    }
    assert.ok(checked >= 6, 'the known vh/vw rules were found (' + checked + ')');
    const main = read('src/components/views/MainView.js');
    assert.match(main, /max-height: calc\(100vh \/ var\(--ui-zoom, 1\) - 48px\);/, 'help dialog stays inside the window');
    const assistant = read('src/components/views/AssistantView.js');
    assert.match(assistant, /max-height:calc\(40vh \/ var\(--ui-zoom, 1\)\)/, 'speech panel keeps 40% of the window');
    assert.match(assistant, /max-height:calc\(85vh \/ var\(--ui-zoom, 1\)\)/, 'preview dialog');
});

test('applyUiScale sets --ui-zoom with the zoom; at scale 1 both are "1", so every rule computes exactly as before', () => {
    const props = {};
    const rootEl = { style: { zoom: '', setProperty: (k, v) => (props[k] = v) } };
    appearance.applyUiScale(rootEl, 1.3);
    assert.equal(rootEl.style.zoom, '1.3');
    assert.equal(props['--ui-zoom'], '1.3');
    appearance.applyUiScale(rootEl, 'bad');
    assert.equal(rootEl.style.zoom, '1');
    assert.equal(props['--ui-zoom'], '1');
});

test('minimumWindowSize scales the DIP minimum above 1x only, rounds, and clamps to the work area', () => {
    const base = { width: 700, height: 320 };
    assert.deepEqual(appearance.minimumWindowSize(base, 1), base);
    assert.deepEqual(appearance.minimumWindowSize(base, 0.8), base);
    assert.deepEqual(appearance.minimumWindowSize(base, undefined), base);
    assert.deepEqual(appearance.minimumWindowSize(base, 1.15), { width: 805, height: 368 });
    assert.deepEqual(appearance.minimumWindowSize(base, 1.3), { width: 910, height: 416 });
    assert.deepEqual(appearance.minimumWindowSize(base, 9), { width: 910, height: 416 }, 'scale is clamped to 1.3 first');
    assert.deepEqual(appearance.minimumWindowSize(base, 1.3, { width: 800, height: 380 }), { width: 800, height: 380 });
});

test('the scale slider saves each new step so the main process can resize the window minimum live', async () => {
    const customize = read('src/components/views/CustomizeView.js');
    const start = customize.indexOf('    async handleUiScaleInput(');
    const end = customize.indexOf('    handleUiTextColorInput(', start);
    assert.ok(start >= 0 && end > start);
    const saved = [];
    const ctx = {
        desknote: {
            theme: { applyScale: value => appearance.normalizeUiScale(value) },
            storage: { updatePreference: async (key, value) => saved.push([key, value]) },
        },
    };
    vm.runInNewContext('this.View=class{' + customize.slice(start, end) + '}', ctx);
    const view = Object.assign(new ctx.View(), { uiScale: 1 });
    for (const value of ['1.05', '1.05', '1.1', '1.3']) await view.handleUiScaleInput({ target: { value } });
    assert.deepEqual(
        saved.map(entry => entry[1]),
        [1.05, 1.1, 1.3],
        'one write per new step, none for repeats'
    );
    await view.handleUiScaleChange({ target: { value: '1.3' } });
    assert.deepEqual(saved.at(-1), ['uiScale', 1.3]);
});
