const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const appearance = require(path.join(root, 'src/utils/interface-appearance'));

// Evaluates the object literal that starts at `marker` (e.g. 'const defaults = {') in a source file.
function objectLiteral(source, marker, context = {}) {
    const start = source.indexOf(marker);
    assert.ok(start >= 0, marker + ' exists');
    const open = source.indexOf('{', start);
    let depth = 0,
        end = open;
    for (; end < source.length; end++) {
        if (source[end] === '{') depth++;
        if (source[end] === '}' && --depth === 0) break;
    }
    return vm.runInNewContext('(' + source.slice(open, end + 1) + ')', context);
}

function fakeRoot() {
    const props = {};
    return { props, style: { zoom: '', setProperty: (name, value) => (props[name] = value) } };
}

test('appearance preferences have storage defaults: scale 1, text color follows the theme, opacity 1', () => {
    const defaults = objectLiteral(read('src/storage.js'), 'const DEFAULT_PREFERENCES = {', {
        DEFAULT_PURPOSE_PROMPTS: {},
        path,
        os: { homedir: () => '/fixture/home' },
    });
    assert.equal(defaults.uiScale, 1);
    assert.equal(defaults.uiTextColor, null);
    assert.equal(defaults.uiTextAlpha, 1);
    assert.equal(defaults.fontSize, 'medium', 'response font size preference is untouched');
});

test('"Restore all settings" defaults include the interface scale, text color and text opacity', () => {
    const defaults = objectLiteral(read('src/components/views/CustomizeView.js'), 'const defaults = {');
    assert.equal(defaults.uiScale, appearance.UI_SCALE.default);
    assert.equal(defaults.uiTextColor, appearance.UI_TEXT_COLOR_DEFAULT);
    assert.equal(defaults.uiTextColor, null);
    assert.equal(defaults.uiTextAlpha, appearance.UI_TEXT_ALPHA.default);
    assert.equal(defaults.fontSize, 20);
});

test('applyUiScale sets the root zoom, clamping to 0.8–1.3 and snapping to 0.05 steps', () => {
    const r = fakeRoot();
    assert.equal(appearance.applyUiScale(r, '1.15'), 1.15);
    assert.equal(r.style.zoom, '1.15');
    assert.equal(appearance.applyUiScale(r, 2), 1.3);
    assert.equal(r.style.zoom, '1.3');
    assert.equal(appearance.applyUiScale(r, 0.1), 0.8);
    assert.equal(appearance.applyUiScale(r, 1.02), 1);
    assert.equal(appearance.applyUiScale(r, undefined), 1);
    assert.equal(appearance.applyUiScale(r, 'large'), 1);
    assert.equal(r.style.zoom, '1');
});

test('hexToRgba converts #rrggbb with a clamped alpha and rejects malformed colors', () => {
    assert.equal(appearance.hexToRgba('#ff8000', 0.5), 'rgba(255, 128, 0, 0.5)');
    assert.equal(appearance.hexToRgba('#A0B1C2', 0.25), 'rgba(160, 177, 194, 0.25)');
    assert.equal(appearance.hexToRgba('#000000', 1.7), 'rgba(0, 0, 0, 1)');
    assert.equal(appearance.hexToRgba('#000000', -3), 'rgba(0, 0, 0, 0)');
    assert.equal(appearance.hexToRgba('#102030', 'x'), 'rgba(16, 32, 48, 1)');
    assert.equal(appearance.hexToRgba('#102030', null), 'rgba(16, 32, 48, 1)');
    for (const bad of ['#fff', 'red', '#gggggg', '#1020304', 'rgba(0,0,0,1)', '', null, undefined, 0x102030])
        assert.equal(appearance.hexToRgba(bad, 0.5), null, String(bad));
});

test('uiTextAlpha is clamped to 0.1–1 and snapped to 0.05; malformed values mean opaque', () => {
    assert.equal(appearance.normalizeUiTextAlpha('0.55'), 0.55);
    assert.equal(appearance.normalizeUiTextAlpha(0.02), 0.1);
    assert.equal(appearance.normalizeUiTextAlpha(4), 1);
    assert.equal(appearance.normalizeUiTextAlpha(0.62), 0.6);
    for (const bad of [undefined, null, '', 'half', NaN]) assert.equal(appearance.normalizeUiTextAlpha(bad), 1);
});

test('applyUiTextColor uses the theme color by default and only adds alpha below 1', () => {
    const r = fakeRoot();
    assert.equal(appearance.applyUiTextColor(r, '#e0e0e0', null, 1), '#e0e0e0');
    assert.equal(r.props['--text-primary'], '#e0e0e0');
    assert.equal(appearance.applyUiTextColor(r, '#e0e0e0', '#A0B1C2', 1), '#a0b1c2');
    assert.equal(appearance.applyUiTextColor(r, '#e0e0e0', '#a0b1c2', 0.5), 'rgba(160, 177, 194, 0.5)');
    assert.equal(appearance.applyUiTextColor(r, '#1a1a1a', null, 0.4), 'rgba(26, 26, 26, 0.4)');
    assert.equal(appearance.applyUiTextColor(r, '#1a1a1a', 'red; background: url(x)', undefined), '#1a1a1a');
    assert.equal(r.props['--text-primary'], '#1a1a1a');
});

test('applyResponseFontSize sets pixel sizes and leaves the legacy named default alone', () => {
    const r = fakeRoot();
    assert.equal(appearance.applyResponseFontSize(r, 22), 22);
    assert.equal(r.props['--response-font-size'], '22px');
    assert.equal(appearance.applyResponseFontSize(r, '18'), 18);
    assert.equal(r.props['--response-font-size'], '18px');
    for (const skip of ['medium', null, undefined, '', 0, -4, true]) assert.equal(appearance.applyResponseFontSize(r, skip), null);
    assert.equal(r.props['--response-font-size'], '18px');
});

test('storage IPC accepts only valid uiScale, uiTextColor and uiTextAlpha values', () => {
    const setupIpc = require(path.join(root, 'src/utils/storage-ipc'));
    const handlers = new Map(),
        calls = [],
        frame = {},
        contents = { mainFrame: frame };
    setupIpc({
        ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
        storage: {
            getPreferences: () => ({ uiScale: 1.1, uiTextColor: null, uiTextAlpha: 0.5 }),
            updatePreference: (key, value) => (calls.push([key, value]), true),
        },
        getWindow: () => ({ webContents: contents }),
        getDefaultKeybinds: () => ({}),
        applyKeybinds: () => {},
    });
    const invoke = (name, ...args) => handlers.get('storage:' + name)({ sender: contents, senderFrame: frame }, ...args);
    assert.deepEqual(invoke('get-preferences').data, { uiScale: 1.1, uiTextColor: null, uiTextAlpha: 0.5 });
    assert.equal(invoke('update-preference', 'uiScale', 1.25).success, true);
    assert.equal(invoke('update-preference', 'uiTextColor', '#123abc').success, true);
    assert.equal(invoke('update-preference', 'uiTextColor', null).success, true);
    assert.equal(invoke('update-preference', 'uiTextAlpha', 0.35).success, true);
    assert.equal(invoke('update-preference', 'uiScale', 3).success, false);
    assert.equal(invoke('update-preference', 'uiScale', '1').success, false);
    assert.equal(invoke('update-preference', 'uiTextColor', 'white').success, false);
    assert.equal(invoke('update-preference', 'uiTextAlpha', 0).success, false);
    assert.equal(invoke('update-preference', 'uiTextAlpha', 1.5).success, false);
    assert.deepEqual(calls, [
        ['uiScale', 1.25],
        ['uiTextColor', '#123abc'],
        ['uiTextColor', null],
        ['uiTextAlpha', 0.35],
    ]);
});

// Runs the renderer's real theme object against a fake document and storage.
function rendererTheme(prefs) {
    const r = fakeRoot(),
        writes = [];
    const storage = {
        getPreferences: async () => prefs,
        updatePreference: async (key, value) => (writes.push([key, value]), { success: true }),
    };
    const theme = objectLiteral(read('src/utils/renderer.js'), 'const theme = {', {
        appearance,
        storage,
        document: { documentElement: r },
        parseInt,
        Math,
        Object,
    });
    return { theme, r, writes };
}

test('renderer startup applies scale, text color + opacity and the response font size', async () => {
    const { theme, r } = rendererTheme({ theme: 'dark', uiScale: 1.2, uiTextColor: '#336699', uiTextAlpha: 0.5, fontSize: 24 });
    assert.equal(await theme.load(), 'dark');
    assert.equal(r.style.zoom, '1.2');
    assert.equal(r.props['--text-primary'], 'rgba(51, 102, 153, 0.5)');
    assert.equal(r.props['--response-font-size'], '24px');

    const plain = rendererTheme({ theme: 'light', uiTextColor: null, uiTextAlpha: 1, fontSize: 'medium' });
    await plain.theme.load();
    assert.equal(plain.r.props['--text-primary'], '#1a1a1a', 'default follows the light theme');
    assert.equal(plain.r.props['--response-font-size'], undefined);
    assert.equal(plain.theme.effectiveTextColor(), '#1a1a1a');
});

test('a picked text color survives re-applying the theme but a theme switch drops back to the theme color', async () => {
    const { theme, r, writes } = rendererTheme({ theme: 'dark', uiTextColor: null, uiTextAlpha: 1 });
    await theme.load();
    assert.equal(r.props['--text-primary'], '#e0e0e0');
    assert.equal(theme.applyTextColor('#ff0000', 0.5), 'rgba(255, 0, 0, 0.5)');
    assert.equal(theme.effectiveTextColor(), '#ff0000');
    theme.apply('dark');
    assert.equal(r.props['--text-primary'], 'rgba(255, 0, 0, 0.5)');
    await theme.save('light');
    assert.deepEqual(writes, [
        ['theme', 'light'],
        ['uiTextColor', null],
    ]);
    assert.equal(r.props['--text-primary'], 'rgba(26, 26, 26, 0.5)', 'theme color, opacity kept');
    assert.equal(theme.effectiveTextColor(), '#1a1a1a');
    theme.applyTextColor(null, 1);
    assert.equal(r.props['--text-primary'], '#1a1a1a');
    const html = read('src/index.html');
    assert.ok(
        html.indexOf('utils/interface-appearance.js') >= 0 && html.indexOf('utils/interface-appearance.js') < html.indexOf('utils/renderer.js')
    );
});

test('CustomizeView Appearance has live interface scale, text color and opacity controls with translations', () => {
    const source = read('src/components/views/CustomizeView.js');
    const section = source.slice(source.indexOf('    renderAppearanceSection()'));
    assert.match(section, /id="uiScale"[\s\S]*?min="0\.8"[\s\S]*?max="1\.3"[\s\S]*?step="0\.05"[\s\S]*?@input=\$\{this\.handleUiScaleInput\}/);
    assert.match(section, /id="uiTextColor"[\s\S]*?type="color"[\s\S]*?@input=\$\{this\.handleUiTextColorInput\}/);
    assert.match(section, /id="uiTextColor"[\s\S]*?\.value=\$\{desknote\.theme\.effectiveTextColor\(\)\}/, 'picker shows the effective color');
    assert.match(section, /id="uiTextAlpha"[\s\S]*?min="0\.1"[\s\S]*?max="1"[\s\S]*?step="0\.05"[\s\S]*?@input=\$\{this\.handleUiTextAlphaInput\}/);
    assert.match(section, /Math\.round\(this\.uiTextAlpha \* 100\)\}%/);
    assert.match(section, /\$\{this\.t\('Response Font Size'\)\}/, 'response font size slider still present');
    assert.match(source, /updatePreference\('uiScale', this\.uiScale\)/);
    assert.match(source, /updatePreference\('uiTextColor', this\.uiTextColor\)/);
    assert.match(source, /updatePreference\('uiTextAlpha', this\.uiTextAlpha\)/);
    const translations = read('src/utils/localized-element.js');
    assert.match(translations, /'Interface Scale': '界面缩放'/);
    assert.match(translations, /'Interface Text Color': '界面文字颜色'/);
    assert.match(translations, /'Interface Text Opacity': '文字不透明度'/);
});

// Each <button> in a view must either carry a class that has a rule in that view (or the shared page styles), be inline-styled,
// or be a bare button in a view that includes the shared themed button rule.
test('no view button falls back to UA default styling', () => {
    const shared = read('src/components/views/sharedPageStyles.js');
    const rule = shared.slice(shared.indexOf('export const themedButtonStyles'), shared.indexOf('export const unifiedPageStyles'));
    assert.match(rule, /button:not\(\[class\]\):not\(\[style\]\) \{[^}]*background: var\(--button-background/);
    assert.match(rule, /border: 1px solid var\(--button-border/);
    assert.match(rule, /color: var\(--text-primary\)/);
    assert.match(rule, /:hover:not\(:disabled\) \{\s*background: var\(--bg-hover\)/);
    assert.match(rule, /:disabled \{\s*opacity/);
    assert.match(shared.slice(shared.indexOf('export const unifiedPageStyles')), /^export const unifiedPageStyles = css`\s*\$\{themedButtonStyles\}/);

    const dir = path.join(root, 'src/components/views');
    const views = fs.readdirSync(dir).filter(name => name.endsWith('.js') && name !== 'sharedPageStyles.js');
    let bareCount = 0;
    for (const name of views) {
        const source = fs.readFileSync(path.join(dir, name), 'utf8');
        const styles = source.replace(/<button\b[^>]*>/g, '');
        const themed = /static styles = (\[[^\]]*?\b|css`\s*\$\{)(themedButtonStyles|unifiedPageStyles)\b/.test(source);
        for (const [tag, attrs] of source.matchAll(/<button\b([^>]*)>/g)) {
            const cls = attrs.match(/\bclass="([^"]*)"/);
            if (/\bstyle=/.test(attrs)) continue;
            if (!cls) {
                bareCount++;
                assert.ok(themed, `${name}: bare ${tag.slice(0, 60)} needs themedButtonStyles`);
                continue;
            }
            const classes = cls[1]
                .replace(/\$\{[^}]*\}/g, ' ')
                .split(/\s+/)
                .filter(Boolean);
            assert.ok(
                classes.some(c => new RegExp('\\.' + c + '\\b').test(styles) || new RegExp('\\.' + c + '\\b').test(shared)),
                `${name}: ${tag.slice(0, 60)} has no style rule`
            );
        }
    }
    assert.ok(bareCount > 0, 'audit found the bare buttons');

    // The question screenshot toolbar, thumbnails and preview dialog specifically.
    const assistant = read('src/components/views/AssistantView.js');
    const toolbar = assistant.slice(assistant.indexOf('    renderQuestionScreenshots()'), assistant.indexOf('</dialog>'));
    const ids = ['collectQuestionScreenshot', 'submitQuestionScreenshots', 'clearQuestionScreenshots', 'closeQuestionScreenshotPreview'];
    for (const id of ids) assert.match(toolbar, new RegExp('<button\\s+id="' + id + '"'), id + ' present');
    assert.match(toolbar, /<button\s+data-preview-id/);
    assert.match(toolbar, /<button data-delete-id/);
    assert.match(assistant, /static styles = \[\s*markdownStyles,\s*themedButtonStyles,/);
});
