// Phone teleprompter display parity: code blocks match desktop (line numbers + indent guides) and the
// screen stays awake on LAN HTTP via Wake Lock with a looping muted-video fallback.
const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const app = read('src/teleprompter/app.js');
const css = read('src/teleprompter/app.css');
const teleprompter = read('src/utils/teleprompter.js');

function renderCodeBlock(code) {
    const start = app.indexOf('const escapeHtml'),
        end = app.indexOf('function md(', start);
    assert.ok(start >= 0 && end > start, 'phone code-block renderer exists');
    const context = {
        S: { copyCode: '复制' },
        esc: text => String(text ?? '').replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]),
    };
    vm.runInNewContext(app.slice(start, end) + '\nthis.renderCodeBlock = renderCodeBlock;', context);
    return context.renderCodeBlock(code);
}

test('phone code blocks render line numbers and one dashed guide per indent level like desktop', () => {
    const html = renderCodeBlock('def f(a):\n  if a < 1:\n    return 0\n\n  return a\n');
    assert.equal((html.match(/class="line"/g) || []).length, 5);
    assert.match(
        html,
        /<span class="line"><span class="guide">  <\/span><span class="guide">  <\/span>return 0<\/span>\n<span class="line"><span class="guide" style="width: 2ch"><\/span><\/span>\n/
    );
    assert.match(html, /<pre class="code-lines"><code>/);
    assert.match(html, /class="copy-code"/);
    assert.match(html, /a &lt; 1/);
    assert.match(css, /\.answer pre\.code-lines \.line::before \{[\s\S]*?content: counter\(line\)/);
    assert.match(
        css,
        /\.answer pre\.code-lines \.guide \{[\s\S]*?repeating-linear-gradient\(to bottom, var\(--border-strong\) 0 2px, transparent 2px 5px\)/
    );
    assert.match(app, /renderer\.code = code => renderCodeBlock\(code\)/);
    assert.match(
        app,
        /restoreMath\(window\.marked\.parse\(math\.text, \{ breaks: true, gfm: true, sanitize: true, silent: true, renderer \}\), math\.formulas\)/
    );
});

test('phone code text stays identical so copying keeps indentation and tabs', () => {
    const code = 'while s:\n    x = 1\n\n\ty = "<a>"\nprint(x)';
    const html = renderCodeBlock(code);
    const text = html
        .slice(html.indexOf('<code>') + 6, html.indexOf('</code>'))
        .replace(/<[^>]*>/g, '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
    assert.equal(text, code);
});

test('phone answer and code blocks soft-wrap long lines without adding line numbers', () => {
    assert.match(css, /\.answer \{[\s\S]*?overflow-wrap: anywhere;/);
    assert.match(css, /\.answer pre \{[\s\S]*?white-space: pre-wrap;[\s\S]*?overflow-wrap: anywhere;/);
    // 行号仍在每条逻辑行的 ::before 上，软换行的续行不会多出行号
    assert.match(css, /\.answer pre\.code-lines \.line::before \{\s*content: counter\(line\);/);
});

test('phone page keeps the screen awake on load and falls back to a muted looping video', () => {
    assert.match(app, /function showStage\(\) \{[\s\S]*?keepAwake\(\);[\s\S]*?rebuild\(\);/);
    assert.match(app, /navigator\.wakeLock/);
    assert.match(app, /wakeLock = await navigator\.wakeLock\.request\('screen'\)/);
    assert.match(app, /wakeVideo\.src = '\/wake\.mp4'/);
    assert.match(app, /wakeVideo\.muted = true/);
    assert.match(app, /wakeVideo\.playsInline = true/);
    assert.match(app, /wakeVideo\.loop = true/);
    assert.match(app, /if \(!locked\) startWakeVideo\(\)/);
    assert.match(
        app,
        /document\.addEventListener\('visibilitychange', \(\) => \{\s*if \(document\.visibilityState === 'visible'\) void refreshWakeLock\(\);/
    );
    assert.match(app, /document\.addEventListener\('pointerdown', unlock, \{ passive: true \}\)/);
    assert.match(app, /document\.addEventListener\('touchstart', unlock, \{ passive: true \}\)/);
    assert.match(teleprompter, /'\/wake\.mp4': \{ file: '\.\.\/teleprompter\/wake\.mp4', type: 'video\/mp4' \}/);
    const video = fs.readFileSync(path.join(root, 'src/teleprompter/wake.mp4'));
    assert.ok(video.length > 100 && video.subarray(4, 8).toString() === 'ftyp', 'wake.mp4 is a real mp4');
});
