const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    vm = require('node:vm'),
    path = require('node:path');

function renderCodeBlock(code) {
    const source = fs.readFileSync(path.join(__dirname, '../src/components/views/MarkdownBlock.js'), 'utf8');
    const start = source.indexOf('const escapeHtml'),
        end = source.indexOf('export function renderMarkdown', start);
    const context = {};
    vm.runInNewContext(
        source.slice(start, end).replace(/export (async )?function/g, '$1function') + '\nthis.renderCodeBlock = renderCodeBlock;',
        context
    );
    return context.renderCodeBlock(code);
}

test('code blocks get line numbers and one guide per indent level', () => {
    const html = renderCodeBlock('def f(a):\n  if a < 1:\n    return 0\n\n  return a\n');
    assert.equal((html.match(/class="line"/g) || []).length, 5);
    assert.match(
        html,
        /<span class="line"><span class="guide">  <\/span><span class="guide">  <\/span>return 0<\/span>\n<span class="line"><span class="guide" style="width: 2ch"><\/span><\/span>\n/
    );
    assert.match(html, /class="copy-code"/);
    assert.match(html, /a &lt; 1/);
});

test('four-space code gets one guide per four spaces, not two', () => {
    const html = renderCodeBlock('while s:\n    x = 1\n    if x:\n        y = 2');
    assert.match(html, /<span class="line"><span class="guide">    <\/span><span class="guide">    <\/span>y = 2<\/span>/);
});

test('tabs keep their characters and count as one level each', () => {
    const html = renderCodeBlock('int main() {\n\treturn 0;\n}');
    assert.match(html, /<span class="guide">\t<\/span>return 0;/);
});

test('blank lines at the edges of a block get no guide', () => {
    const html = renderCodeBlock('\nx = 1\n\n');
    assert.match(html, /<code><span class="line"><\/span>\n<span class="line">x = 1<\/span>/);
});

test('long code lines and long text soft-wrap inside the panel, keeping one line number per logical line', () => {
    const source = fs.readFileSync(path.join(__dirname, '../src/components/views/MarkdownBlock.js'), 'utf8');
    // 正文里的长串要在容器内折行
    assert.match(source, /\.markdown \{\s*overflow-wrap: anywhere;/);
    // 代码块：pre 软换行，不再只靠横向滚动
    assert.match(source, /\.markdown pre \{[\s\S]*?white-space: pre-wrap;[\s\S]*?overflow-wrap: anywhere;[\s\S]*?\}/);
    // 行号仍然挂在每条逻辑行的 ::before 上，软换出来的续行不会多出行号
    assert.match(source, /\.markdown pre\.code-lines \.line::before \{\s*content: counter\(line\);/);
});

test('the code text inside a block is exactly the original code, so copying keeps its format', () => {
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
