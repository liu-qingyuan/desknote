'use strict';

// KaTeX support in the answer renderer: math is protected from marked, rendered by KaTeX,
// and hover-word wrapping skips KaTeX output. The interview prompt asks for direct answers
// (no commentary) and LaTeX formulas.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const markdownBlock = read('src/components/views/MarkdownBlock.js');
const assistantView = read('src/components/views/AssistantView.js');
const indexHtml = read('src/index.html');

test('index.html loads the bundled KaTeX script and stylesheet', () => {
    assert.match(indexHtml, /<link rel="stylesheet" href="assets\/katex\/katex\.min\.css" \/>/);
    assert.match(indexHtml, /<script src="assets\/katex\/katex\.min\.js"><\/script>/);
    assert.ok(fs.existsSync(path.join(root, 'src/assets/katex/katex.min.js')));
    assert.ok(fs.existsSync(path.join(root, 'src/assets/katex/katex.min.css')));
    assert.ok(fs.existsSync(path.join(root, 'src/assets/katex/fonts')));
});

test('renderMarkdown protects LaTeX math and renders it with KaTeX', () => {
    const start = markdownBlock.indexOf('export function extractMath');
    const end = markdownBlock.indexOf('export function renderMarkdown', start);
    assert.ok(start >= 0 && end > start, 'extractMath/restoreMath exist');
    const context = {
        window: {
            katex: {
                renderToString(tex, options) {
                    return '<span class="katex" data-display="' + options.displayMode + '">' + tex + '</span>';
                },
            },
        },
        console,
    };
    vm.runInNewContext(
        markdownBlock.slice(start, end).replace(/export function/g, 'function') + '\nthis.extractMath = extractMath; this.restoreMath = restoreMath;',
        context
    );
    const { text, formulas } = context.extractMath('inline $a^2+b^2=c^2$ and block\n\n$$\\frac{1}{2}$$\n\n`$not math$`\n\n```\n$x$ code\n```');
    assert.equal(formulas.length, 2);
    assert.deepEqual(JSON.parse(JSON.stringify(formulas)), [
        { tex: '\\frac{1}{2}', display: true },
        { tex: 'a^2+b^2=c^2', display: false },
    ]);
    assert.doesNotMatch(text, /\$a\^2/);
    assert.match(text, /`\$not math\$`/);
    assert.match(text, /\$x\$ code/);
    const html = context.restoreMath('<p>' + text + '</p>', formulas);
    assert.match(html, /<span class="katex" data-display="false">a\^2\+b\^2=c\^2<\/span>/);
    assert.match(html, /<span class="katex" data-display="true">\\frac\{1\}\{2\}<\/span>/);
    assert.doesNotMatch(html, /ZZQMATH/);
});

test('dollar amounts are not mistaken for inline math', () => {
    const start = markdownBlock.indexOf('export function extractMath');
    const end = markdownBlock.indexOf('export function restoreMath', start);
    const context = {};
    vm.runInNewContext(markdownBlock.slice(start, end).replace(/export function/g, 'function') + '\nthis.extractMath = extractMath;', context);
    const { formulas } = context.extractMath('It costs $5 to $10 per seat.');
    assert.equal(formulas.length, 0);
});

test('hover-word wrapping skips KaTeX output and the answer view uses restoreMath', () => {
    assert.match(assistantView, /node\.classList\?\.contains\('katex'\)/);
    assert.match(markdownBlock, /window\.katex\.renderToString\(formula\.tex/);
    assert.match(markdownBlock, /extractMath\(content\)/);
    assert.match(markdownBlock, /restoreMath\(html, formulas\)/);
});

test('interview default prompt asks for direct answers and LaTeX formulas, no commentary', () => {
    const { DEFAULT_PURPOSE_PROMPTS } = require(path.join(root, 'src/utils/session-purpose.js'));
    const prompt = DEFAULT_PURPOSE_PROMPTS.interview;
    assert.match(prompt, /不要点评/);
    assert.match(prompt, /不要解释你的回答/);
    assert.match(prompt, /LaTeX/);
    assert.match(prompt, /\$\.\.\.\$/);
    assert.doesNotMatch(prompt, /需要时再补充解释/);
});

test('phone page loads KaTeX and renders math in its markdown renderer', () => {
    const phoneHtml = read('src/teleprompter/index.html');
    const phoneApp = read('src/teleprompter/app.js');
    const teleprompter = read('src/utils/teleprompter.js');
    assert.match(phoneHtml, /<link rel="stylesheet" href="\/katex\/katex\.min\.css" \/>/);
    assert.match(phoneHtml, /<script src="\/katex\/katex\.min\.js"><\/script>/);
    assert.match(teleprompter, /'\/katex\/katex\.min\.js': \{ file: '\.\.\/assets\/katex\/katex\.min\.js'/);
    assert.match(teleprompter, /'\/katex\/katex\.min\.css': \{ file: '\.\.\/assets\/katex\/katex\.min\.css'/);
    assert.match(teleprompter, /fs\.readdirSync\(path\.join\(KATEX_DIR, 'fonts'\)\)/);
    assert.match(phoneApp, /function extractMath\(text\)/);
    assert.match(phoneApp, /function restoreMath\(html, formulas\)/);
    assert.match(phoneApp, /window\.katex\.renderToString\(formula\.tex/);
    assert.match(phoneApp, /const math = extractMath\(text\);/);
    assert.match(phoneApp, /restoreMath\(window\.marked\.parse\(math\.text/);
});
