import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';

// One Markdown look for answers: the live answer view and history both render through here.
export const markdownStyles = css`
    /* 正文里的长串（长 URL、超长标识符、一大行不带空格的文字）在窄窗口下也要挤进容器，不要顶出一条横向滚动条。 */
    .markdown {
        overflow-wrap: anywhere;
    }

    .markdown h1,
    .markdown h2,
    .markdown h3,
    .markdown h4,
    .markdown h5,
    .markdown h6 {
        margin: 1em 0 0.5em 0;
        color: var(--text-primary);
        font-weight: var(--font-weight-semibold);
    }

    .markdown h1 {
        font-size: 1.5em;
    }
    .markdown h2 {
        font-size: 1.3em;
    }
    .markdown h3 {
        font-size: 1.15em;
    }
    .markdown h4 {
        font-size: 1.05em;
    }
    .markdown h5,
    .markdown h6 {
        font-size: 1em;
    }

    .markdown p {
        margin: 0.6em 0;
        color: var(--text-primary);
    }

    .markdown ul,
    .markdown ol {
        margin: 0.6em 0;
        padding-left: 1.5em;
        color: var(--text-primary);
    }

    .markdown li {
        margin: 0.3em 0;
    }

    .markdown blockquote {
        margin: 0.8em 0;
        padding: 0.5em 1em;
        border-left: 2px solid var(--border-strong);
        background: var(--bg-surface);
        border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
    }

    .markdown code {
        background: var(--bg-elevated);
        padding: 0.15em 0.4em;
        border-radius: var(--radius-sm);
        font-family: var(--font-mono);
        font-size: 0.85em;
    }

    .markdown pre {
        background: var(--bg-surface);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        padding: var(--space-md);
        overflow-x: auto;
        margin: 0.8em 0;
        /* 超长代码行在容器边缘软换行，不再横向滚动；行号来自 .line::before（每条逻辑行一个），
           换出来的续行不会多出行号。 */
        white-space: pre-wrap;
        overflow-wrap: anywhere;
    }

    .markdown pre code {
        background: none;
        padding: 0;
    }

    .markdown .code-block {
        position: relative;
    }

    .markdown .copy-code {
        position: absolute;
        top: 6px;
        right: 6px;
        padding: 2px 8px;
        font-size: 12px;
        color: var(--text-secondary, var(--text-muted));
        background: var(--bg-elevated);
        border: 1px solid var(--border);
        border-radius: var(--radius-sm);
        cursor: pointer;
        user-select: none;
        opacity: 0.75;
    }

    .markdown .copy-code:hover {
        opacity: 1;
    }

    .markdown pre.code-lines {
        tab-size: 4;
        line-height: 1.6;
    }

    .markdown pre.code-lines code {
        counter-reset: line;
    }

    .markdown pre.code-lines .line {
        counter-increment: line;
    }

    /* Line numbers are generated content, so selecting and copying code never picks them up. */
    .markdown pre.code-lines .line::before {
        content: counter(line);
        display: inline-block;
        min-width: 2.5ch;
        margin-right: 1.5ch;
        text-align: right;
        color: var(--text-muted);
        opacity: 0.6;
    }

    /* Code input follow (ticket #5): the line the user is typing is highlighted; a line that
       differs from the answer is additionally underlined in the warning colour. */
    .markdown pre.code-lines .line.follow-current {
        background: color-mix(in srgb, var(--accent, #60a5fa) 18%, transparent);
        border-radius: var(--radius-sm);
    }

    .markdown pre.code-lines .line.follow-diff {
        text-decoration: underline wavy var(--warning, #d4a017);
        text-underline-offset: 3px;
        text-decoration-thickness: 1.5px;
    }

    .markdown pre code * {
        font-family: inherit;
    }

    .markdown pre.code-lines .guide {
        display: inline-block;
        height: 1.6em;
        vertical-align: top;
        background: repeating-linear-gradient(to bottom, var(--border-strong) 0 2px, transparent 2px 5px) left top / 1px 100% no-repeat;
    }

    .markdown a {
        color: var(--accent);
        text-decoration: underline;
        text-underline-offset: 2px;
    }

    .markdown strong,
    .markdown b {
        font-weight: var(--font-weight-semibold);
    }

    .markdown hr {
        border: none;
        border-top: 1px solid var(--border);
        margin: 1.5em 0;
    }

    .markdown table {
        border-collapse: collapse;
        width: 100%;
        margin: 0.8em 0;
    }

    .markdown th,
    .markdown td {
        border: 1px solid var(--border);
        padding: var(--space-sm);
        text-align: left;
    }

    .markdown th {
        background: var(--bg-surface);
        font-weight: var(--font-weight-semibold);
    }
`;

const escapeHtml = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// A code block with a copy button, line numbers and one guide line per indent level, drawn at the start of each level.
// Blank lines keep the guides of the shallower neighbour so a guide does not break at an empty line.
export function renderCodeBlock(code) {
    const lines = String(code).replace(/\n$/, '').split('\n');
    const indentOf = line => line.match(/^[ \t]*/)[0];
    const columns = text => [...text].reduce((col, ch) => (ch === '\t' ? col + 4 - (col % 4) : col + 1), 0);
    const depth = lines.map(line => (line.trim() ? columns(indentOf(line)) : -1));
    const sizes = depth.filter(size => size > 0);
    const unit = sizes.length && sizes.every(size => size % 4 === 0) ? 4 : sizes.length ? Math.min(8, Math.max(2, Math.min(...sizes))) : 4;
    // Leading whitespace split into one guide span per indent level; the whitespace itself is kept for copying.
    const guides = indent => {
        let out = '';
        let chunk = '';
        let col = 0;
        for (const ch of indent) {
            chunk += ch;
            col = ch === '\t' ? col + 4 - (col % 4) : col + 1;
            if (col % unit === 0) {
                out += '<span class="guide">' + chunk + '</span>';
                chunk = '';
            }
        }
        return out + chunk;
    };
    const body = lines
        .map((line, index) => {
            let content;
            if (depth[index] >= 0) {
                const indent = indentOf(line);
                content = guides(indent) + escapeHtml(line.slice(indent.length));
            } else {
                let before = index - 1;
                while (before >= 0 && depth[before] < 0) before--;
                let after = index + 1;
                while (after < lines.length && depth[after] < 0) after++;
                const width = before >= 0 && after < lines.length ? Math.min(depth[before], depth[after]) : 0;
                content = ('<span class="guide" style="width: ' + unit + 'ch"></span>').repeat(Math.floor(width / unit));
            }
            return '<span class="line">' + content + '</span>';
        })
        .join('\n');
    return (
        '<div class="code-block"><button type="button" class="copy-code">复制</button><pre class="code-lines"><code>' + body + '</code></pre></div>\n'
    );
}

// Click handler for rendered Markdown: the copy button copies its block's code exactly as written.
export async function copyCodeFromClick(event) {
    const button = event.composedPath().find(node => node.classList?.contains('copy-code'));
    const code = button?.closest('.code-block')?.querySelector('pre code');
    if (!code) return;
    const ok = await window.deskNoteCapture?.copyText(code.textContent).catch(() => false);
    button.textContent = ok ? '已复制' : '复制失败';
    setTimeout(() => (button.textContent = '复制'), 1500);
}

// 把 markdown 里的 LaTeX 公式（$...$ / $$...$$ / \(...\) / \[...\]）先换成占位符，避免 marked 破坏公式；
// 代码块与行内代码里的 $ 不动。HTML 生成后再用 KaTeX 渲染回占位符的位置。
export function extractMath(markdown) {
    const formulas = [];
    const store = (tex, display) => {
        formulas.push({ tex: tex.trim(), display });
        return `ZZQMATH${formulas.length - 1}ENDZZQ`;
    };
    const segments = String(markdown ?? '').split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`)/);
    const text = segments
        .map((segment, index) => {
            if (index % 2 === 1) return segment;
            return segment
                .replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => store(tex, true))
                .replace(/\\\[([\s\S]+?)\\\]/g, (_, tex) => store(tex, true))
                .replace(/\\\(([\s\S]+?)\\\)/g, (_, tex) => store(tex, false))
                .replace(/\$([^\s$](?:[^\n$]*?[^\s$])?)\$/g, (_, tex) => store(tex, false));
        })
        .join('');
    return { text, formulas };
}

export function restoreMath(html, formulas) {
    return html.replace(/ZZQMATH(\d+)ENDZZQ/g, (match, index) => {
        const formula = formulas[Number(index)];
        if (!formula) return '';
        if (typeof window !== 'undefined' && window.katex) {
            try {
                return window.katex.renderToString(formula.tex, { displayMode: formula.display, throwOnError: false });
            } catch {
                // fall through to the raw formula text
            }
        }
        return escapeHtml(formula.display ? '$$' + formula.tex + '$$' : '$' + formula.tex + '$');
    });
}

export function renderMarkdown(content) {
    if (typeof window !== 'undefined' && window.marked) {
        try {
            const renderer = new window.marked.Renderer();
            renderer.image = (_href, _title, alt) => escapeHtml(String(alt || ''));
            renderer.code = code => renderCodeBlock(code);
            const { text, formulas } = extractMath(content);
            const html = window.marked.parse(text, { breaks: true, gfm: true, sanitize: true, silent: true, renderer });
            return restoreMath(html, formulas);
        } catch (error) {
            console.warn('Error parsing markdown:', error);
        }
    }
    return escapeHtml(String(content || ''));
}

class MarkdownBlock extends LitElement {
    static properties = { content: { type: String } };

    static styles = [
        markdownStyles,
        css`
            :host {
                display: block;
                white-space: normal;
            }
        `,
    ];

    render() {
        return html`<div class="markdown" @click=${copyCodeFromClick}></div>`;
    }

    updated() {
        this.renderRoot.querySelector('.markdown').innerHTML = renderMarkdown(this.content);
    }
}

if (!customElements.get('markdown-block')) customElements.define('markdown-block', MarkdownBlock);
