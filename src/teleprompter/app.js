// 手机提词页。独立浏览器上下文,拿不到 Electron 的 window.require,所以一切自包含:本地文案表、
// 自己的 markdown 调用(靠 /marked.min.js 挂在 window.marked 上)、自己的重连与跟随逻辑。
'use strict';

const TOKEN_KEY = 'offerHunterTeleprompterToken';
// 问题与回答各存一个字号。旧版只有一个 offerHunterTeleprompterFontSize,读到时当两边的初始值,升级不丢。
const QUESTION_FONT_KEY = 'offerHunterTeleprompterQuestionFont';
const ANSWER_FONT_KEY = 'offerHunterTeleprompterAnswerFont';
const LEGACY_FONT_KEY = 'offerHunterTeleprompterFontSize';
// 默认取滑块最小档:提词时字号小一点,一屏能多放几轮,需要更大再自己调。
const DEFAULT_FONT = 12;
const FONT_MIN = 8;
const FONT_MAX = 32;
// 显示区域高度（视口百分比）。下限 25% 对应四分之一屏，默认铺满整屏。
const HEIGHT_KEY = 'offerHunterTeleprompterHeight';
const HEIGHT_MIN = 25;
const HEIGHT_MAX = 100;
const HEIGHT_DEFAULT = 100;
// 「兼有」档(左右两栏同时铺开)的记忆,以及右栏占整宽的比例(对齐电脑端 detailPaneWidth 的做法)。
const SPLIT_KEY = 'offerHunterTeleprompterSplit';
const SPLIT_FRACTION_KEY = 'offerHunterTeleprompterSplitFraction';
// 只带问题、还没被回答收养的占位块用这个 id。收养那一刻它会被换成答案真正的 id。
const OPEN_ID = '__open_question__';

const STRINGS = {
    zh: {
        pairTitle: '连接桌面端',
        pairHint: '在桌面端「设置 → 手机提词」查看地址与 6 位配对码',
        pairBtn: '配对',
        badCode: '配对码不正确',
        locked: '尝试次数过多，请等待 30 秒后重试',
        networkError: '连接失败，请确认手机与电脑在同一网络',
        modeBrief: '精要',
        modeDetail: '详细',
        modeBoth: '兼有',
        online: '已连接',
        offline: '重连中',
        waiting: '等待面试开始…',
        waitingWritten: '等待笔试题目…',
        detailError: '（详细回答生成失败）',
        qLabel: '问',
        settingsTitle: '设置',
        heightLabel: '显示高度',
        heightFull: '满屏',
        heightHint: '拖动滑块或点击下方比例调整显示高度',
        questionFontLabel: '问题字体大小',
        answerFontLabel: '回答字体大小',
        fontSampleQuestion: '这是问题示例',
        fontSampleAnswer: '这是回答示例',
        shotBtn: '截图',
        shotSendBtn: '截图并发送',
        cacheBtn: '截图进入缓存',
        shotQuestion: '截图',
        copyCode: '复制',
        copied: '已复制',
        copyFailed: '复制失败',
        fullscreen: '全屏',
        exitFullscreen: '退出全屏',
        installHint: 'iPad 上可通过 分享 → 添加到主屏幕 获得全屏',
    },
    en: {
        pairTitle: 'Connect to desktop',
        pairHint: 'Find the address and 6-digit code under Settings → Phone teleprompter on the desktop app',
        pairBtn: 'Pair',
        badCode: 'Wrong code',
        locked: 'Too many attempts. Try again in 30 seconds.',
        networkError: 'Could not reach the desktop. Make sure both devices share the same network.',
        modeBrief: 'Brief',
        modeDetail: 'Detailed',
        modeBoth: 'Both',
        online: 'Connected',
        offline: 'Disconnected, reconnecting…',
        waiting: 'Waiting for the session to start…',
        waitingWritten: 'Waiting for the written question…',
        detailError: '(detailed answer failed)',
        qLabel: 'Q',
        settingsTitle: 'Settings',
        heightLabel: 'Display height',
        heightFull: 'Full',
        heightHint: 'Drag the slider or tap a preset below to adjust display height',
        questionFontLabel: 'Question font size',
        answerFontLabel: 'Answer font size',
        fontSampleQuestion: 'This is a question',
        fontSampleAnswer: 'This is an answer',
        shotBtn: 'Screenshot',
        shotSendBtn: 'Screenshot & send',
        cacheBtn: 'Screenshot to cache',
        shotQuestion: 'Screenshot',
        copyCode: 'Copy',
        copied: 'Copied',
        copyFailed: 'Copy failed',
        fullscreen: 'Fullscreen',
        exitFullscreen: 'Exit fullscreen',
        installHint: 'On iPad, use Share → Add to Home Screen for fullscreen',
    },
};

const langFromLocale = code =>
    String(code || '')
        .toLowerCase()
        .startsWith('zh')
        ? 'zh'
        : 'en';
let lang = langFromLocale(navigator.language);
let S = STRINGS[lang];

const state = {
    screen: 'pair',
    // 桌面端当前会话的类型。笔试页没有精要/详细之分:一列回答、不显示问题、暂停键管的是自动截图。
    sessionMode: 'interview',
    answerMode: 'brief',
    // 是否贴在最新底端。用户滚上去就翻成 false,新内容便不再把他拽回去;滚回/点箭头到底端又翻回 true。
    following: true,
    // 桌面音源是否暂停。桌面每换一次状态都会用 update-status 播报,这里跟着它走,不自己当权威。
    paused: false,
    // 是否「兼有」:左右两栏同时铺开。由顶栏三档滑块的第三档控制;单栏时看精要还是详细由 answerMode 决定。
    split: readSplit(),
    displayHeight: readDisplayHeight(),
    authed: false,
    token: readToken(),
    briefs: [],
    details: [],
    pendingQuestion: '',
    // 当前这个问题是否已经收到 transcription-final。定稿之后再来新文本,就说明是下一轮提问了。
    pendingQuestionFinal: false,
    // 是否正在重放最近事件(auth-ok 之后的一组)。重放不重建占位块,只补已有块。
    replaying: false,
    // 最近一条 code-follow(笔试输入跟随)。答案正文 innerHTML 被替换后据此重新高亮。
    codeFollow: null,
    // 用户手动滑动/点导航/用桌面快捷键后让位(false),新一轮回答或点回底部箭头时恢复(true)。
    codeFollowYields: true,
};

const dom = {
    pairing: document.getElementById('pairing'),
    stage: document.getElementById('stage'),
    settings: document.getElementById('settings'),
    code: document.getElementById('code'),
    pairBtn: document.getElementById('pairBtn'),
    pairError: document.getElementById('pairError'),
    feed: document.getElementById('feed'),
    conn: document.getElementById('conn'),
    refreshBtn: document.getElementById('refreshBtn'),
    pauseBtn: document.getElementById('pauseBtn'),
    endBtn: document.getElementById('endBtn'),
    fullscreenBtn: document.getElementById('fullscreenBtn'),
    installHint: document.getElementById('installHint'),
    splitView: document.getElementById('splitView'),
    feedBrief: document.getElementById('feedBrief'),
    feedDetail: document.getElementById('feedDetail'),
    splitHandle: document.getElementById('splitHandle'),
    nav: document.getElementById('nav'),
    modeBrief: document.getElementById('modeBrief'),
    modeDetail: document.getElementById('modeDetail'),
    modeBoth: document.getElementById('modeBoth'),
    settingsBtn: document.getElementById('settingsBtn'),
    settingsBack: document.getElementById('settingsBack'),
    heightRange: document.getElementById('heightRange'),
    heightValue: document.getElementById('heightValue'),
    heightPresets: [...document.querySelectorAll('.height-preset')],
    questionRange: document.getElementById('questionRange'),
    questionValue: document.getElementById('questionValue'),
    answerRange: document.getElementById('answerRange'),
    answerValue: document.getElementById('answerValue'),
    shotBtn: document.getElementById('shotBtn'),
    shotLabel: document.getElementById('shotLabel'),
    shotSendLabel: document.getElementById('shotSendLabel'),
    cacheBtn: document.getElementById('cacheBtn'),
    scrollBtn: document.getElementById('scrollBtn'),
};

const isWritten = () => state.sessionMode === 'written';

const esc = value => String(value ?? '').replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);

function readToken() {
    try {
        return localStorage.getItem(TOKEN_KEY) || '';
    } catch {
        return '';
    }
}

function saveToken(token) {
    state.token = token;
    try {
        localStorage.setItem(TOKEN_KEY, token);
    } catch {
        // 隐私模式下写不进去:本次仍可用,刷新后需重新配对。
    }
}

function clearToken() {
    state.token = '';
    try {
        localStorage.removeItem(TOKEN_KEY);
    } catch {
        // 同上。
    }
}

// 与桌面端 MarkdownBlock 同一套代码块渲染：行号、每个缩进层级一条虚线导引、行首空白原样保留。
const escapeHtml = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function renderCodeBlock(code) {
    const lines = String(code).replace(/\n$/, '').split('\n');
    const indentOf = line => line.match(/^[ \t]*/)[0];
    const columns = text => [...text].reduce((col, ch) => (ch === '\t' ? col + 4 - (col % 4) : col + 1), 0);
    const depth = lines.map(line => (line.trim() ? columns(indentOf(line)) : -1));
    const sizes = depth.filter(size => size > 0);
    const unit = sizes.length && sizes.every(size => size % 4 === 0) ? 4 : sizes.length ? Math.min(8, Math.max(2, Math.min(...sizes))) : 4;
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
        '<div class="code-block"><button type="button" class="copy-code" data-i18n="copyCode">' +
        esc(S.copyCode) +
        '</button><pre class="code-lines"><code>' +
        body +
        '</code></pre></div>\n'
    );
}

// LaTeX 公式先换成占位符再交给 marked(和桌面 MarkdownBlock 同一套规则);代码块/行内代码里的 $ 不动。
function extractMath(text) {
    const formulas = [];
    const store = (tex, display) => {
        formulas.push({ tex: tex.trim(), display });
        return 'ZZQMATH' + (formulas.length - 1) + 'ENDZZQ';
    };
    const segments = String(text == null ? '' : text).split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`)/);
    const out = segments
        .map((segment, index) => {
            if (index % 2 === 1) return segment;
            return segment
                .replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => store(tex, true))
                .replace(/\\\[([\s\S]+?)\\\]/g, (_, tex) => store(tex, true))
                .replace(/\\\(([\s\S]+?)\\\)/g, (_, tex) => store(tex, false))
                .replace(/\$([^\s$](?:[^\n$]*?[^\s$])?)\$/g, (_, tex) => store(tex, false));
        })
        .join('');
    return { text: out, formulas };
}

function restoreMath(html, formulas) {
    return html.replace(/ZZQMATH(\d+)ENDZZQ/g, (match, index) => {
        const formula = formulas[Number(index)];
        if (!formula) return '';
        if (window.katex) {
            try {
                return window.katex.renderToString(formula.tex, { displayMode: formula.display, throwOnError: false });
            } catch {
                // fall through to raw text
            }
        }
        return esc(formula.display ? '$$' + formula.tex + '$$' : '$' + formula.tex + '$');
    });
}

function md(text) {
    if (window.marked) {
        try {
            const renderer = new window.marked.Renderer();
            renderer.code = code => renderCodeBlock(code);
            // sanitize:true 把裸 HTML 转义、清掉 javascript: 类 URL：回答是模型输出，这里又直接 innerHTML，
            // 不消毒就是一条现成的 XSS 通道；手机页虽无 node 权限，但能窃取配对令牌。silent 抑制废弃警告。
            const math = extractMath(text);
            return restoreMath(window.marked.parse(math.text, { breaks: true, gfm: true, sanitize: true, silent: true, renderer }), math.formulas);
        } catch {
            return esc(text);
        }
    }
    return esc(text);
}

async function handleCopyCode(event) {
    const button = event.target.closest?.('.copy-code');
    if (!button) return;
    const code = button.closest('.code-block')?.querySelector('pre code');
    if (!code) return;
    let ok = false;
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(code.textContent);
            ok = true;
        }
    } catch {
        ok = false;
    }
    if (!ok) {
        try {
            const area = document.createElement('textarea');
            area.value = code.textContent;
            area.setAttribute('readonly', '');
            area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
            document.body.appendChild(area);
            area.select();
            ok = document.execCommand('copy');
            area.remove();
        } catch {
            ok = false;
        }
    }
    button.textContent = ok ? S.copied : S.copyFailed;
    setTimeout(() => {
        button.textContent = S.copyCode;
    }, 1500);
}

// ---------- 配对 ----------

function localize() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.dataset.i18n;
        if (S[key]) el.textContent = S[key];
    });
    setConn('offline');
}

// 语言以桌面端设置为准:那是用户在应用里明确选过的,比手机系统语言更能代表他想读什么。配对响应带回
// uiLanguage,取到就切过去;取不到仍用 navigator.language(启动时已按它渲染过一遍)。
function applyLang(code) {
    const next = langFromLocale(code);
    if (next === lang) return;
    lang = next;
    S = STRINGS[lang];
    localize();
}

function showPairing() {
    state.screen = 'pair';
    dom.pairing.hidden = false;
    dom.stage.hidden = true;
}

function showStage() {
    state.screen = 'stage';
    dom.pairing.hidden = true;
    dom.stage.hidden = false;
    keepAwake();
    rebuild();
}

function showPairError(message) {
    dom.pairError.textContent = message;
    dom.pairError.hidden = false;
}

async function tryPair(code) {
    dom.pairBtn.disabled = true;
    dom.pairError.hidden = true;
    try {
        const response = await fetch('/api/pair', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ code }),
        });

        if (response.ok) {
            const { token, lang: serverLang } = await response.json();
            saveToken(token);
            applyLang(serverLang);
            showStage();
            connect();
            return;
        }

        const body = await response.json().catch(() => ({}));
        showPairError(response.status === 429 || body.error === 'locked' ? S.locked : S.badCode);
    } catch {
        showPairError(S.networkError);
    } finally {
        dom.pairBtn.disabled = false;
    }
}

// ---------- 连接 ----------

let socket = null;
let reconnectTimer = null;
let authTimer = null;

function setConn(status) {
    dom.conn.textContent = status === 'online' ? S.online : S.offline;
    dom.conn.className = `conn ${status}`;
}

function connect() {
    if (!state.token || state.screen !== 'stage') return;

    clearTimeout(reconnectTimer);
    setConn('offline');

    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    socket = new WebSocket(`${protocol}://${location.host}`);

    socket.onopen = () => {
        socket.send(JSON.stringify({ type: 'auth', token: state.token }));
        // 服务端始终没认这个令牌(配置被清过、令牌被重新生成)就丢掉本地令牌回到配对页,而不是无限重连空等。
        authTimer = setTimeout(() => {
            if (state.authed) return;
            clearToken();
            socket.close();
            showPairing();
        }, 5000);
    };

    socket.onmessage = event => {
        let message;
        try {
            message = JSON.parse(event.data);
        } catch {
            return;
        }

        if (message.type === 'auth-ok') {
            state.authed = true;
            clearTimeout(authTimer);
            setConn('online');
            return;
        }
        if (message.type === 'replay-start') {
            state.replaying = true;
            return;
        }
        if (message.type === 'replay-end') {
            state.replaying = false;
            return;
        }
        if (message.channel) applyEvent(message);
    };

    socket.onclose = () => {
        state.authed = false;
        setConn('offline');
        scheduleReconnect();
    };

    socket.onerror = () => {};
}

function scheduleReconnect() {
    if (state.screen !== 'stage' || !state.token) return;
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, 1500);
}

// 手机上点了需要桌面动手的按钮时走这里。没连上就静默丢弃:指令没有补发语义,重连后再点一次即可。
function sendCommand(action) {
    if (!socket || socket.readyState !== WebSocket.OPEN || !state.authed) return;
    socket.send(JSON.stringify({ type: 'command', action }));
}

// ---------- 数据合并 ----------

function findEntry(mode, id) {
    const list = mode === 'brief' ? state.briefs : state.details;
    return list.find(entry => entry.id === id);
}

// 截图那一轮在手机的精要里单开一块:按轮次 id(turnSeq)寻址,和普通轮次同一套 id 空间。问题行用固定标签
// (图里问的是什么由摘要负责,那块不进这里);直接建立而不是走 claimEntry 收养,免得顶替掉旁边还开着的提问占位块。
function upsertScreenshotBrief(turnSeq, text, final, error) {
    // 笔试页直接把详细列表当正文显示,截图回答跟普通回答一样落在那里;再并进精要就会重复一份。
    if (isWritten() || turnSeq == null) return;
    const id = String(turnSeq);
    let entry = findEntry('brief', id);
    if (!entry) {
        entry = { id, question: S.shotQuestion, text: '', final: false, error: false, open: false, questionFinal: true };
        state.briefs.push(entry);
    }
    if (text != null) entry.text = text;
    if (final) entry.final = true;
    if (error) entry.error = true;
    updateBlock('brief', entry);
}

function upsertEntry(mode, id, text, question) {
    const list = mode === 'brief' ? state.briefs : state.details;
    let entry = list.find(candidate => candidate.id === id);
    if (!entry) {
        entry = { id, question: question || '', text: '', final: false, error: false, open: false, questionFinal: true };
        list.push(entry);
    } else if (question && !entry.question) {
        entry.question = question;
    }
    entry.text = text;
    return entry;
}

// 从历史记录恢复的整场对话：把桌面推来的轮次变成手机的两份列表，形状与实时回答一致。
// 笔试只铺详细那一列；面试时截图轮在精要里用固定标签（和实时截图回答 upsertScreenshotBrief 一致）。
function restoredEntries(turns) {
    const briefs = [];
    const details = [];
    const written = isWritten();
    const list = Array.isArray(turns) ? turns : [];
    for (const turn of list) {
        const id = String(turn && turn.id);
        const question = (turn && turn.question) || '';
        const text = (turn && turn.text) || '';
        details.push({ id, question, text, final: true, error: false, open: false, questionFinal: true });
        if (written) continue;
        briefs.push({
            id,
            question: turn && turn.screenshot ? S.shotQuestion : question,
            text,
            final: true,
            error: false,
            open: false,
            questionFinal: true,
        });
    }
    return { briefs, details };
}

// 回答到达时优先收养刚流式出来的问题占位块——它本来就是这个问题的块,复用后问题不会先消失再重画一遍。
// 收养只是把占位块的 id 换成答案的 id,并把 blockEls 里的键一起挪过去,同一个 DOM 节点留在原地。
function claimEntry(mode, id, text, question) {
    const list = mode === 'brief' ? state.briefs : state.details;
    const existing = list.find(candidate => candidate.id === id);
    if (existing) {
        existing.text = text;
        if (question && !existing.question) existing.question = question;
        return existing;
    }

    const open = list.find(candidate => candidate.open);
    if (!open) return upsertEntry(mode, id, text, question);

    const oldKey = `${mode}:${open.id}`;
    open.id = id;
    open.open = false;
    open.questionFinal = true;
    // 收养时以事件带来的问题为准:快速连问下这个占位块可能是别的问题留下的,原样留着会把错的问题带给这条回答。
    if (question) open.question = question;
    open.text = text;
    const node = blockEls.get(oldKey);
    if (node) {
        blockEls.delete(oldKey);
        blockEls.set(`${mode}:${id}`, node);
    }
    return open;
}

// 问题比它的回答早到几百毫秒到几秒。先给这一轮立一个只有问题的占位块,问题就能像回答一样逐字流式出现。
// 精要列表的回答靠轮次 id(turnId)寻址,所以问题一定稿就顺手把占位块改名成那个 id:回答到达时按 id 精确
// 配对——连续快速提问时,靠「谁是开着的那个块」去认必然认错。详细列表的回答用的是另一个 id(detailId),
// 且问题文本随 detail 事件一起来,所以它保持可收养状态,仍交给 claimEntry。
function handleQuestion(text, final, turnId) {
    if (isWritten()) return;
    state.pendingQuestion = text;

    // 重连重放:这些块在这一段之前就已经存在了,只就地补问题/定稿,绝不再立占位块——同一个 id 出现两条
    // 会让导航条数多出来。详细块由按 detailId 寻址的答案事件建立,这里不用管。
    if (state.replaying) {
        const briefId = final && turnId != null ? String(turnId) : null;
        const existing = briefId ? findEntry('brief', briefId) : null;
        if (existing) {
            existing.question = text;
            existing.questionFinal = Boolean(final);
            updateBlock('brief', existing);
        }
        if (final) state.pendingQuestionFinal = true;
        return;
    }

    // 上一个问题已定稿却还没被任何回答收养(那一轮没派发出回答),又来新文本 → 这是下一轮提问了:把旧占位
    // 封口,让它留在原地当「只有问题」的一块,别把新问题叠进去。
    if (state.pendingQuestionFinal) {
        for (const list of [state.briefs, state.details]) {
            const open = list.find(entry => entry.open);
            if (open) open.open = false;
        }
    }
    state.pendingQuestionFinal = false;

    for (const [mode, list] of [
        ['brief', state.briefs],
        ['detail', state.details],
    ]) {
        let open = list.find(entry => entry.open);
        if (!open) {
            open = { id: OPEN_ID, question: '', text: '', final: false, error: false, open: true, questionFinal: false };
            list.push(open);
        }
        open.question = text;
        open.questionFinal = Boolean(final);

        if (mode === 'brief' && final && turnId != null && open.id !== String(turnId)) {
            const oldKey = `${mode}:${open.id}`;
            const node = blockEls.get(oldKey);
            if (node) {
                blockEls.delete(oldKey);
                blockEls.set(`${mode}:${String(turnId)}`, node);
            }
            open.id = String(turnId);
            open.open = false;
        }

        updateBlock(mode, open);
    }

    if (final) state.pendingQuestionFinal = true;
}

function applyEvent({ channel, data }) {
    switch (channel) {
        case 'session-initializing':
            if (data === true) {
                state.briefs = [];
                state.details = [];
                state.pendingQuestion = '';
                state.pendingQuestionFinal = false;
                state.following = true;
                state.paused = false;
                state.codeFollow = null;
                state.codeFollowYields = true;
                renderPause();
                rebuild();
            }
            return;

        // 桌面把音源状态念出来,这里跟着点亮/熄灭暂停键。认的是原始英文串,不受手机语言影响。
        // 笔试下这颗键管的是自动截图,桌面暂停/恢复同样会走 update-status,所以状态依旧由它说了算。
        case 'update-status':
            state.paused = data === 'Paused';
            renderPause();
            return;

        case 'scroll-response-up':
            scrollResponse(-1);
            return;

        case 'scroll-response-down':
            scrollResponse(1);
            return;

        case 'navigate-previous-response':
            navigateAnswer(-1);
            return;

        case 'navigate-next-response':
            navigateAnswer(1);
            return;

        // 会话模式随开局广播;重连时由服务端补发当前值。笔试带初始暂停位(设置里关了自动截图时开局即暂停),
        // 好让手机上的暂停键和桌面按钮从第一帧起就一致。
        case 'session-mode': {
            const mode = data && data.mode === 'written' ? 'written' : 'interview';
            if (data && typeof data.paused === 'boolean') {
                state.paused = data.paused;
                renderPause();
            }
            if (mode !== state.sessionMode) {
                state.sessionMode = mode;
                applySessionMode();
            }
            return;
        }

        // 桌面从历史记录恢复了一场会话：整场对话一次推过来，手机把两份列表整份换成同一份，
        // 跟桌面一样看到恢复的那场对话（而不是开局被 session-initializing 清空后空屏等下一题）。
        // 整份重建天然幂等，重连回放同一条也不会重复。
        case 'conversation-restored': {
            const restored = restoredEntries(data && data.turns);
            state.briefs = restored.briefs;
            state.details = restored.details;
            state.pendingQuestion = '';
            state.pendingQuestionFinal = false;
            state.following = true;
            state.codeFollow = null;
            state.codeFollowYields = true;
            rebuild();
            return;
        }

        case 'transcription-update':
        case 'transcription-final':
            // 笔试没有转录。
            if (isWritten()) return;
            // 候选人的话('user')是背景,屏幕截图('screen')是一道被作答的题而不是面试官的提问:两者都
            // 不该在手机上当成待读的提问。手动输入的消息不带 speaker,要照常显示。
            if (!data || data.speaker === 'user' || data.speaker === 'screen') return;
            handleQuestion(data.text || '', channel === 'transcription-final', data.turnId);
            return;

        case 'new-response':
        case 'update-response': {
            if (!data) return;
            const id = String(data.turnId);
            // 手机这边之前没见过这一轮 → 新回答开始了,和桌面一样把视线带回最新并恢复跟随。
            const isNew = !findEntry('brief', id);
            const entry = claimEntry('brief', id, data.text || '', state.pendingQuestion);
            updateBlock('brief', entry, isNew);
            return;
        }

        case 'response-complete': {
            if (!data) return;
            const entry = findEntry('brief', String(data.turnId));
            if (!entry) return;
            entry.final = true;
            updateBlock('brief', entry);
            return;
        }

        case 'new-detail-response':
        case 'update-detail-response': {
            if (!data) return;
            const detailId = String(data.detailId);
            // 截图新题、笔试新题都走这里：新的一轮一开始就跳到它，不等用户手动去翻。
            const isNew = !findEntry('detail', detailId);
            const entry = claimEntry('detail', detailId, data.text || '', data.question || state.pendingQuestion);
            updateBlock('detail', entry, isNew);
            // 截图作答带 screenshot 标记:手机端也把它并进精要(桌面端一直只让它进详情面板)。
            if (data.screenshot) upsertScreenshotBrief(data.turnSeq, data.text || '', false, false);
            return;
        }

        case 'detail-response-complete': {
            if (!data) return;
            const entry = findEntry('detail', String(data.detailId));
            if (entry) {
                entry.final = true;
                if (data.ok === false) entry.error = true;
                updateBlock('detail', entry);
            }
            if (data.screenshot) upsertScreenshotBrief(data.turnSeq, null, true, data.ok === false);
            return;
        }

        // 笔试输入跟随:命中最新 detail 条目(笔试正文就是 details)的第 block 个代码块第 line 行。
        // 保存下来,innerHTML 被替换后据此恢复高亮;block=null 即未命中,清掉全部标记。
        case 'code-follow':
            state.codeFollow = data || null;
            applyCodeFollow();
            return;

        default:
            return;
    }
}

// ---------- 渲染 ----------

const blockEls = new Map();
// 左侧导航的一条条短横线,与 navList() 一一对应(占位块也算一条)。
let navEls = [];
let suppressScroll = false;
// code-follow 自动滚动进行中置上,免得程序化滚动被当成用户手动滑动而让位。
let suppressCodeFollowScroll = false;
let codeFollowScrollTimer = null;
// 判定「已贴底」的容差(px):滚到最底常差几个像素,不留余量会让跟随状态在真/假之间抖。
const BOTTOM_THRESHOLD = 24;
// 双栏联动滚动时置上,免得程序化滚动另一栏又反过来触发它的 scroll 处理器,滚成一个环。
let syncGuard = false;

// 笔试只有一份内容(详细列表),没有精要/详细之分。
function activeList() {
    if (isWritten()) return state.details;
    return state.answerMode === 'brief' ? state.briefs : state.details;
}

// 单栏时,精要/详细共用一个 #feed,由 answerMode 决定装哪一份;双栏时各有各的容器,两份同时在场。
// 笔试强制单栏,详细回答直接进 #feed。
function feedFor(mode) {
    if (isWritten()) return mode === 'detail' ? dom.feed : null;
    if (state.split) return mode === 'brief' ? dom.feedBrief : dom.feedDetail;
    return mode === state.answerMode ? dom.feed : null;
}

// 导航跟着精要走:单栏看当前模式那一份,双栏固定在左栏(精要);笔试跟着唯一的那列回答走。
function navList() {
    if (isWritten()) return state.details;
    return state.split ? state.briefs : activeList();
}

function navMode() {
    if (isWritten()) return 'detail';
    return state.split ? 'brief' : state.answerMode;
}

function navFeed() {
    if (isWritten()) return dom.feed;
    return state.split ? dom.feedBrief : dom.feed;
}

function rebuild() {
    if (state.screen !== 'stage') return;
    for (const el of [dom.feed, dom.feedBrief, dom.feedDetail]) el.innerHTML = '';
    blockEls.clear();
    navEls = [];
    dom.nav.innerHTML = '';

    // 笔试永远单栏:即使面试时停在「兼有」,这里也不能把分栏铺回来。
    const split = state.split && !isWritten();
    if (split) {
        for (const entry of state.briefs) upsertNode('brief', entry);
        for (const entry of state.details) upsertNode('detail', entry);
        if (!state.briefs.length) dom.feedBrief.innerHTML = `<p class="empty">${esc(S.waiting)}</p>`;
    } else {
        const list = activeList();
        if (list.length) {
            for (const entry of list) upsertNode(isWritten() ? 'detail' : state.answerMode, entry);
        } else {
            dom.feed.innerHTML = `<p class="empty">${esc(isWritten() ? S.waitingWritten : S.waiting)}</p>`;
        }
    }
    syncNav();
    if (state.following) anchorToLast();
    updateFollowBtn();
}

function upsertNode(mode, entry) {
    const parent = feedFor(mode);
    if (!parent) return null;
    const key = `${mode}:${entry.id}`;
    let node = blockEls.get(key);

    if (!node) {
        const el = document.createElement('div');
        el.className = 'turn';
        const questionEl = document.createElement('p');
        questionEl.className = 'question';
        const answerEl = document.createElement('div');
        answerEl.className = 'answer';
        el.append(questionEl, answerEl);
        parent.appendChild(el);
        node = { el, questionEl, answerEl };
        blockEls.set(key, node);
    }

    // 笔试只显示回答:固定问句和截图概括都不渲染,问题行整行为空(CSS 里也再挡一层)。
    const rawQuestion = isWritten() ? '' : entry.question || '';
    if (node.questionEl.dataset.raw !== rawQuestion) {
        node.questionEl.innerHTML = rawQuestion ? `<span class="tag">${esc(S.qLabel)}</span>${esc(rawQuestion)}` : '';
        node.questionEl.dataset.raw = rawQuestion;
    }

    // 问题也逐字进来,所以它也闪光标;收到 transcription-final 后停。非占位块的问题都是定稿的。
    const questionStreaming = Boolean(rawQuestion) && !entry.questionFinal;
    if (node.questionEl.dataset.streaming !== String(questionStreaming)) {
        node.questionEl.classList.toggle('cursor', questionStreaming);
        node.questionEl.dataset.streaming = String(questionStreaming);
    }

    const isError = Boolean(entry.error);
    if (node.answerEl.dataset.raw !== entry.text || node.answerEl.dataset.error !== String(isError)) {
        node.answerEl.innerHTML = isError ? `<span class="error">${esc(S.detailError)}</span>` : md(entry.text);
        node.answerEl.dataset.raw = entry.text;
        node.answerEl.dataset.error = String(isError);
    }

    // 光标跟着「还在流式」而不是跟着正文变化:定稿那一拍text常常没变,只在正文的 if 里切光标会让它一直闪。
    // 占位块只有问题还没有答案,这时不该在空白的回答区也闪一个光标,所以要求正文非空。
    const streaming = String(!entry.final && !isError && Boolean(entry.text));
    if (node.answerEl.dataset.streaming !== streaming) {
        node.answerEl.classList.toggle('cursor', streaming === 'true');
        node.answerEl.dataset.streaming = streaming;
    }

    // 答案正文的 innerHTML 可能刚被替换(流式更新/整场重建),重新应用最后一份 code-follow 状态。
    applyCodeFollow();

    return node;
}

// 把最近一条 code-follow 状态落到最新 detail 条目(笔试正文就是 details)的 DOM 上:第 block 个代码块的
// 第 line 条 .line 加 follow-current,mismatches 里的行加 follow-diff。未命中(block=null)清掉全部标记。
// 答案正文在流式更新/整场重建时 innerHTML 会被替换,替换后调用这里恢复高亮。
function applyCodeFollow() {
    const feed = navFeed();
    if (!feed) return;
    feed.querySelectorAll('.line.follow-current').forEach(el => el.classList.remove('follow-current'));
    feed.querySelectorAll('.line.follow-diff').forEach(el => el.classList.remove('follow-diff'));
    const follow = state.codeFollow;
    if (!follow || follow.block == null) return;
    const latest = state.details[state.details.length - 1];
    if (!latest) return;
    const node = blockEls.get(`detail:${latest.id}`);
    if (!node) return;
    const block = node.answerEl.querySelectorAll('.code-block')[follow.block];
    if (!block) return;
    const current = block.querySelectorAll('.line')[follow.line];
    if (current) {
        current.classList.add('follow-current');
        maybeScrollToLine(feed, current);
    }
    for (const mismatch of follow.mismatches || []) {
        const mismatchBlock = node.answerEl.querySelectorAll('.code-block')[mismatch.block];
        const target = mismatchBlock && mismatchBlock.querySelectorAll('.line')[mismatch.line];
        if (target) target.classList.add('follow-diff');
    }
}

// 命中行离开视口舒适区(低于 10% 或高于 65%)时,平滑滚到约 30% 位置。用户手动滑动/点导航/用桌面快捷键后
// codeFollowYields 为 false,这里让位不再抢位置;程序化滚动用 suppressCodeFollowScroll 与用户滑动区分开。
function maybeScrollToLine(feed, line) {
    if (!state.codeFollowYields) return;
    const height = feed.clientHeight;
    if (!height) return;
    const lineTop = line.getBoundingClientRect().top - feed.getBoundingClientRect().top;
    const relative = lineTop / height;
    if (relative >= 0.1 && relative <= 0.65) return;
    const top = Math.max(0, lineTop + feed.scrollTop - height * 0.3);
    suppressCodeFollowScroll = true;
    // 真正的平滑滚动结束可能超过任何固定计时,所以用 scrollend 收尾,计时器只当不支持它的引擎的兜底。
    feed.addEventListener(
        'scrollend',
        () => {
            suppressCodeFollowScroll = false;
        },
        { once: true }
    );
    feed.scrollTo({ top, behavior: 'smooth' });
    clearTimeout(codeFollowScrollTimer);
    codeFollowScrollTimer = setTimeout(() => {
        suppressCodeFollowScroll = false;
    }, 1500);
}

function updateBlock(mode, entry, reveal = false) {
    if (state.screen !== 'stage') return;
    // 单栏时只画当前模式那一份,双栏时两份都画;feedFor 在这两种情形下各自给出该进的容器或 null。
    const parent = feedFor(mode);
    if (!parent) return;

    const placeholder = parent.firstElementChild;
    if (placeholder && placeholder.classList.contains('empty')) parent.innerHTML = '';

    // 新一轮答案到达时:笔试总是把跟随拉回来并锛到最新一条(截图后就要看新答案);
    // 面试只在用户本来就跟随(在最新)时才跟着跳——用户自己往上翻/点旧回答时不抢他的位置。
    // 后续的流式更新不算新一轮,不会抢走用户往上翻后的位置。
    if (reveal) {
        if (isWritten()) state.following = true;
        state.codeFollowYields = true;
    }
    upsertNode(mode, entry);
    syncNav();
    if (state.following) anchorToLast();
}

// 只在用户本来就贴着底端时才跟随:新内容到来就把画面顶到最新底端。用户往上翻(翻成不跟随)后,新内容只
// 安静地加在下面,不再把他拽回去——要不要回到最新,交给那颗向下箭头。双栏时两栏一起贴底:详细回答常比精要
// 晚到,硬把它们对齐到同一轮反而会让右栏停在空中。
function anchorToLast() {
    suppressScroll = true;
    scrollFeedToBottom(navFeed());
    if (state.split && !isWritten()) scrollFeedToBottom(dom.feedDetail);
    requestAnimationFrame(() => {
        suppressScroll = false;
    });
    updateNavActive();
    updateFollowBtn();
}

function scrollFeedToBottom(feed) {
    feed.scrollTop = feed.scrollHeight - feed.clientHeight;
}

// 「在不在最底端」以导航那一栏为准(单栏就是唯一那栏,双栏是左栏)。
function isAtBottom(feed) {
    return feed.scrollHeight - feed.clientHeight - feed.scrollTop <= BOTTOM_THRESHOLD;
}

// 向下箭头:不在最底端时点它,滚到最新底端并恢复跟随。已在底端时点了也无妨(仍旧贴底)。
function scrollToBottom() {
    state.following = true;
    state.codeFollowYields = true;
    anchorToLast();
}

// 桌面端 Command+Shift+↑/↓ 滚动回答时，手机提词页按同样的步长滚动当前视口。
function scrollResponse(direction) {
    const feed = navFeed();
    if (!feed) return;
    const delta = direction * feed.clientHeight * 0.85;
    const maxTop = Math.max(0, feed.scrollHeight - feed.clientHeight);
    feed.scrollTop = Math.min(maxTop, Math.max(0, feed.scrollTop + delta));
    if (state.split && !isWritten()) {
        const peer = feed === dom.feedBrief ? dom.feedDetail : dom.feedBrief;
        const peerMax = Math.max(0, peer.scrollHeight - peer.clientHeight);
        peer.scrollTop = Math.min(peerMax, Math.max(0, peer.scrollTop + delta));
    }
    state.following = isAtBottom(feed);
    state.codeFollowYields = false;
    updateNavActive();
    updateFollowBtn();
}

// 当前压在视口顶部的那一轮；与 updateNavActive 的判定共用。
function activeNavIndex() {
    const list = navList();
    if (!list.length) return -1;
    const feed = navFeed();
    const top = feed.scrollTop;
    const maxTop = feed.scrollHeight - feed.clientHeight;
    if (maxTop > 0 && top >= maxTop - 2) return list.length - 1;
    let activeIndex = 0;
    list.forEach((entry, index) => {
        const node = blockEls.get(`${navMode()}:${entry.id}`);
        if (node && node.el.offsetTop <= top + 8) activeIndex = index;
    });
    return activeIndex;
}

// 桌面端 Command+←/→ 翻页答案：跳到上一/下一轮，双栏时两栏一起对齐。
function navigateAnswer(direction) {
    const list = navList();
    const current = activeNavIndex();
    if (current < 0) return;
    const next = Math.min(list.length - 1, Math.max(0, current + direction));
    if (next === current) return;
    jumpTo(list[next]);
    updateNavActive();
    updateFollowBtn();
}

// 贴底时把箭头淡下去——没有可追的新内容,留着当提示即可。
function updateFollowBtn() {
    dom.scrollBtn.classList.toggle('at-bottom', isAtBottom(navFeed()));
}

// 导航条与 navList() 同源。条数变了才重建(重建会重挂点击,条目对象在同一列表里是稳定的,收养只改
// 字段不换对象);条数没变只把条目指针挪一挪,免得每次流式更新都重造一遍 DOM。
function syncNav() {
    const list = navList();
    if (navEls.length !== list.length) {
        dom.nav.innerHTML = '';
        navEls = list.map(entry => {
            const el = document.createElement('button');
            el.type = 'button';
            el.className = 'nav-dash';
            el.addEventListener('click', () => jumpTo(entry));
            dom.nav.appendChild(el);
            return { entry, el };
        });
    } else {
        navEls.forEach((item, index) => {
            item.entry = list[index];
        });
    }
    layoutNav();
    updateNavActive();
}

// 悬浮导航的间距规则:先按「一段固定的小间距」排;一旦这样排出来的总长超过屏幕高的 1/3,就改用灵活间距,
// 把总长压到 1/3。高度交给 flex 的 space-between 去分配,这里只算该给多高——所以固定间距写成常量,
// 灵活间距由 CSS 自己摊。NAV_FIXED_GAP 是先给的经验值,后面按观感调。
const NAV_FIXED_GAP = 8;
const NAV_DASH_HEIGHT = 3;

function layoutNav() {
    if (navEls.length === 0) return;
    // 显示区域可缩到 1/4 屏，导航高度也要跟着实际滚动区走，不能再按整个窗口高度算。
    const host = navFeed();
    const span = Math.round((host.clientHeight || window.innerHeight) / 3);
    const natural = navEls.length * NAV_DASH_HEIGHT + (navEls.length - 1) * NAV_FIXED_GAP;
    dom.nav.style.height = `${Math.min(natural, span)}px`;
}

// 点某条横线就把它那块滚到顶部。跳转即停止跟随,否则下一次流式更新会把视线又拽回末尾。双栏时另一栏也跟
// 到同一轮——两栏是同一个问题的两种回答,分头滚会让人对不上号。
function jumpTo(entry) {
    const feed = navFeed();
    const node = blockEls.get(`${navMode()}:${entry.id}`);
    if (!node) return;
    state.following = false;
    state.codeFollowYields = false;
    feed.scrollTop = node.el.offsetTop;
    if (state.split && !isWritten()) syncPeerToIndex(feed, indexOfTurn(feed, node.el));
    updateNavActive();
}

// 一轮在某栏 DOM 里的序号。两栏装着同样顺序的轮次,序号就是跨栏对齐的钥匙。
function indexOfTurn(feed, el) {
    return [...feed.querySelectorAll('.turn')].indexOf(el);
}

// 两栏联动:source 滚到哪一轮,peer 就贴到同序号的轮次顶部;peer 还没有那一轮(详细回答晚到)就贴到底。
function syncPeerToIndex(source, index) {
    const peer = source === dom.feedBrief ? dom.feedDetail : dom.feedBrief;
    const turns = peer.querySelectorAll('.turn');
    syncGuard = true;
    peer.scrollTop = turns[index] ? turns[index].offsetTop : peer.scrollHeight;
    requestAnimationFrame(() => {
        syncGuard = false;
    });
}

// 用户滚某一栏时算出它压在顶上的那一轮,再让另一栏跟过去。滚到底时对面也贴到底,别因序号对齐而停在半空。
function syncPeerFromScroll(source) {
    const turns = source.querySelectorAll('.turn');
    if (!turns.length) return;
    const top = source.scrollTop;
    let index = 0;
    turns.forEach((el, i) => {
        if (el.offsetTop <= top + 8) index = i;
    });
    if (top >= source.scrollHeight - source.clientHeight - 2) {
        const peer = source === dom.feedBrief ? dom.feedDetail : dom.feedBrief;
        syncGuard = true;
        peer.scrollTop = peer.scrollHeight;
        requestAnimationFrame(() => {
            syncGuard = false;
        });
        return;
    }
    syncPeerToIndex(source, index);
}

// 高亮「当前压在顶部的那一块」:滚动位置落在谁的地界里就点亮谁;都没越过时点亮第一条。滚到底部时最后
// 一块往往顶不到最上沿(下面没内容了),这时按「到底了」处理,点亮最后一条而不是上面那条。
function updateNavActive() {
    if (!navEls.length) return;
    const activeIndex = activeNavIndex();
    navEls.forEach((item, index) => item.el.classList.toggle('active', index === activeIndex));
}

// 手机端「清空上下文」:和桌面一致,只留下还在流式的回答——截断半句是唯一绝不能做的事。判断要看回答是否
// 真的开始了(有正文且未定稿),而不是只看未定稿:只有问题的占位块也是未定稿的,留着就会在清空后孤零零地
// 挂一个「考官问题」。
const stillStreaming = entry => !entry.final && Boolean(entry.text);

function clearConversation() {
    state.briefs = state.briefs.filter(stillStreaming);
    state.details = state.details.filter(stillStreaming);
    state.following = true;
    rebuild();
}

// 顶栏三档滑块:精要/详细走单栏,兼有走双栏。三档共用一个状态——split 表示「兼有」,answerMode 记单栏看哪一份。
function currentViewMode() {
    return state.split ? 'both' : state.answerMode;
}

function updateModeButtons() {
    const mode = currentViewMode();
    dom.modeBrief.classList.toggle('active', mode === 'brief');
    dom.modeDetail.classList.toggle('active', mode === 'detail');
    dom.modeBoth.classList.toggle('active', mode === 'both');
}

function setViewMode(mode) {
    if (mode === currentViewMode()) return;
    if (mode === 'both') {
        applySplit(true);
        saveSplit(true);
    } else {
        state.answerMode = mode;
        if (state.split) {
            applySplit(false);
            saveSplit(false);
        } else {
            state.following = true;
            rebuild();
        }
    }
    updateModeButtons();
}

// ---------- 屏幕常亮 ----------

// 局域网 http://192.168.x.x 不是安全上下文，很多手机浏览器没有 navigator.wakeLock；能用就先申请
// Screen Wake Lock，拿不到或被拒绝时退回循环播放的无声音频轨 1 秒小视频（/wake.mp4）。
let wakeLock = null;
let wakeVideo = null;
let keepAwakeBound = false;

function startWakeVideo() {
    if (!wakeVideo) {
        wakeVideo = document.createElement('video');
        wakeVideo.muted = true;
        wakeVideo.setAttribute('muted', '');
        wakeVideo.playsInline = true;
        wakeVideo.setAttribute('playsinline', '');
        wakeVideo.setAttribute('aria-hidden', 'true');
        wakeVideo.loop = true;
        wakeVideo.preload = 'auto';
        wakeVideo.src = '/wake.mp4';
        wakeVideo.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1;';
        document.body.appendChild(wakeVideo);
    }
    const attempt = wakeVideo.play();
    if (attempt && typeof attempt.catch === 'function') attempt.catch(() => {});
}

async function requestWakeLock() {
    if (document.visibilityState !== 'visible' || !navigator.wakeLock) return false;
    try {
        if (!wakeLock || wakeLock.released) {
            wakeLock = await navigator.wakeLock.request('screen');
            wakeLock.addEventListener('release', () => {
                wakeLock = null;
                if (document.visibilityState === 'visible') setTimeout(refreshWakeLock, 0);
            });
        }
        return true;
    } catch {
        return false;
    }
}

async function refreshWakeLock() {
    const locked = await requestWakeLock();
    if (!locked) startWakeVideo();
    else if (wakeVideo && !wakeVideo.paused) wakeVideo.pause();
}

function keepAwake() {
    if (!keepAwakeBound) {
        keepAwakeBound = true;
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') void refreshWakeLock();
        });
        // 部分手机浏览器要求用户手势后才允许无声视频播放或申请常亮。
        const unlock = () => {
            if (!wakeLock) startWakeVideo();
            void refreshWakeLock();
        };
        document.addEventListener('pointerdown', unlock, { passive: true });
        document.addEventListener('touchstart', unlock, { passive: true });
    }
    void refreshWakeLock();
}

// ---------- 设置 ----------

// 两个字号各存 localStorage 并分别写进 :root 的 --q-font-size / --a-font-size,问题读前者、回答读后者,
// 互不影响。
function clampFont(px) {
    return Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(Number(px))));
}

function readStoredFont(key) {
    try {
        const raw = localStorage.getItem(key);
        if (raw === null || raw === '') return null;
        const value = Number(raw);
        return Number.isFinite(value) && value > 0 ? clampFont(value) : null;
    } catch {
        return null;
    }
}

// 首次打开读一次:各自的键优先,缺了回落到旧版的单键(等于把升级前的字号原样保留给两边),都没有才用默认。
function readInitialFonts() {
    const legacy = readStoredFont(LEGACY_FONT_KEY);
    return {
        question: readStoredFont(QUESTION_FONT_KEY) || legacy || DEFAULT_FONT,
        answer: readStoredFont(ANSWER_FONT_KEY) || legacy || DEFAULT_FONT,
    };
}

function applyQuestionFont(px) {
    const value = clampFont(px);
    document.documentElement.style.setProperty('--q-font-size', `${value}px`);
    dom.questionValue.textContent = `${value}px`;
}

function applyAnswerFont(px) {
    const value = clampFont(px);
    document.documentElement.style.setProperty('--a-font-size', `${value}px`);
    dom.answerValue.textContent = `${value}px`;
}

function clampHeight(percent) {
    const value = Number(percent);
    return Number.isFinite(value) ? Math.min(HEIGHT_MAX, Math.max(HEIGHT_MIN, Math.round(value))) : HEIGHT_DEFAULT;
}

function readDisplayHeight() {
    try {
        const raw = localStorage.getItem(HEIGHT_KEY);
        if (raw === null || raw === '') return HEIGHT_DEFAULT;
        return clampHeight(Number(raw));
    } catch {
        return HEIGHT_DEFAULT;
    }
}

function applyDisplayHeight(percent) {
    const value = clampHeight(percent);
    state.displayHeight = value;
    document.documentElement.style.setProperty('--stage-height', `${value}%`);
    dom.heightRange.value = String(value);
    dom.heightValue.textContent = formatHeight(value);
    dom.heightPresets.forEach(button => {
        const active = Number(button.dataset.height) === value;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
    });
    requestAnimationFrame(() => {
        layoutNav();
        if (state.screen === 'stage' && state.following) anchorToLast();
        updateFollowBtn();
    });
}

function formatHeight(percent) {
    const fractions = { 25: '1/4', 33: '1/3', 50: '1/2' };
    const fraction = fractions[percent] || (percent === HEIGHT_MAX ? S.heightFull : '');
    return fraction ? `${percent}% · ${fraction}` : `${percent}%`;
}

function setDisplayHeight(percent) {
    const value = clampHeight(percent);
    applyDisplayHeight(value);
    try {
        localStorage.setItem(HEIGHT_KEY, String(value));
    } catch {
        // 隐私模式下写不进去:本次仍生效,刷新后回默认。
    }
}

function saveFont(key, px) {
    try {
        localStorage.setItem(key, String(px));
    } catch {
        // 隐私模式下写不进去:本次仍生效,刷新后回默认。
    }
}

function openSettings() {
    dom.settings.hidden = false;
}

function closeSettings() {
    dom.settings.hidden = true;
}

// ---------- 双栏(平板) ----------

// 右栏占整宽的比例,与电脑端 detailPaneWidth 同一套做法:比例而不是像素,窗口变了份量不变。上下限靠 CSS 与
// 这里一起卡,往左拖到底也不至于剩一条读不了的窄栏。
const PANE_DEFAULT_FRACTION = 0.38;
const PANE_MIN_FRACTION = 0.18;
const PANE_MAX_FRACTION = 0.72;
const clampFraction = f => Math.min(PANE_MAX_FRACTION, Math.max(PANE_MIN_FRACTION, f));
let paneFraction = PANE_DEFAULT_FRACTION;

function readSplit() {
    try {
        return localStorage.getItem(SPLIT_KEY) === '1';
    } catch {
        return false;
    }
}

function saveSplit(value) {
    try {
        localStorage.setItem(SPLIT_KEY, value ? '1' : '0');
    } catch {
        // 隐私模式下写不进去:本次仍生效,刷新后回默认。
    }
}

function readFraction() {
    try {
        const value = Number(localStorage.getItem(SPLIT_FRACTION_KEY));
        return Number.isFinite(value) && value > 0 ? clampFraction(value) : PANE_DEFAULT_FRACTION;
    } catch {
        return PANE_DEFAULT_FRACTION;
    }
}

function saveFraction(f) {
    try {
        localStorage.setItem(SPLIT_FRACTION_KEY, String(Math.round(f * 1000) / 1000));
    } catch {
        // 同上。
    }
}

// 右栏宽度直接写到元素上。拖拽的每一帧都走这里,不重跑整套 rebuild。
function applyPaneFraction(f) {
    paneFraction = clampFraction(f);
    dom.feedDetail.style.width = `${(paneFraction * 100).toFixed(1)}%`;
}

function applySplit(value) {
    state.split = Boolean(value);
    // 单栏 #feed 与双栏 #splitView 互斥显隐,顶栏滑块在三档之间始终可见。笔试没有「兼有」,
    // 无论记忆里的选择是什么都铺单栏。
    const split = state.split && !isWritten();
    dom.feed.hidden = split;
    dom.splitView.hidden = !split;
    state.following = true;
    applyPaneFraction(paneFraction);
    rebuild();
}

// 会话模式切换:笔试收走三档滑块、露出「截图进入缓存」,并把原截图键改名为「截图并发送」;
// 回到面试时原样还原。可见性交给 CSS 类,按钮文案由 localize() 写好的两份交替显示。
function applySessionMode() {
    const written = isWritten();
    dom.stage.classList.toggle('written-mode', written);
    dom.cacheBtn.hidden = !written;
    dom.shotLabel.hidden = written;
    dom.shotSendLabel.hidden = !written;
    updateModeButtons();
    applySplit(state.split);
}

// 分隔条拖拽:按下捕获指针(拖出这 6px 也还在拖),每帧把右栏宽度写到元素上,松手才落盘。
let splitDrag = null;

dom.splitHandle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const width = dom.splitView.getBoundingClientRect().width;
    if (!width) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.classList.add('dragging');
    event.preventDefault();
    splitDrag = {
        startX: event.clientX,
        startFraction: dom.feedDetail.getBoundingClientRect().width / width,
        moved: false,
    };
});

dom.splitHandle.addEventListener('pointermove', event => {
    if (!splitDrag) return;
    const width = dom.splitView.getBoundingClientRect().width;
    if (!width) return;
    splitDrag.moved = true;
    // 右栏在右侧:往左拖是加宽,所以是减号。
    applyPaneFraction(splitDrag.startFraction - (event.clientX - splitDrag.startX) / width);
});

function endSplitDrag(event) {
    if (!splitDrag) return;
    const moved = splitDrag.moved;
    splitDrag = null;
    dom.splitHandle.classList.remove('dragging');
    if (dom.splitHandle.hasPointerCapture(event.pointerId)) dom.splitHandle.releasePointerCapture(event.pointerId);
    // 没真的拖动就不落盘,也不留一个内联宽度逼着以后每次渲染都跟它走。
    if (moved) saveFraction(paneFraction);
}

dom.splitHandle.addEventListener('pointerup', endSplitDrag);
dom.splitHandle.addEventListener('pointercancel', endSplitDrag);

// ---------- 暂停键 ----------

// 桌面每换一次音源状态都会用 update-status 播报,这里跟着点亮/熄灭:标 .paused 换成播放图标。
function renderPause() {
    dom.pauseBtn.classList.toggle('paused', state.paused);
    dom.pauseBtn.setAttribute('aria-label', state.paused ? 'Resume' : 'Pause');
}

// ---------- 全屏 ----------

// 只有 iPad Safari(WebKit)支持 documentElement.requestFullscreen;iPhone 上拿不到任何 API,按钮直接不露出来。
const supportsFullscreen = Boolean(document.documentElement.requestFullscreen);

// 是否已在真全屏(或 PWA standalone 里,工具栏已隐去,不必再点)。fullscreenchange 里跟着实际状态拨图标。
function isFullscreen() {
    return Boolean(document.fullscreenElement);
}

function renderFullscreen() {
    const full = isFullscreen();
    dom.fullscreenBtn.classList.toggle('fullscreen', full);
    dom.fullscreenBtn.setAttribute('aria-label', full ? S.exitFullscreen : S.fullscreen);
}

function toggleFullscreen() {
    if (!supportsFullscreen) return;
    if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
    } else {
        document.documentElement.requestFullscreen().catch(() => {});
    }
}

// iPhone 上 requestFullscreen 不存在,按钮保持隐藏;touch 且未 standalone 时在配对页给一行「添加到主屏幕」引导。
function setupFullscreen() {
    // 按钮在 HTML 里带内联 display:none(和 refresh/pause 同一套),内联样式压过 hidden 属性,
    // 必须直接改 style.display 才能让它露出来。
    dom.fullscreenBtn.style.display = supportsFullscreen ? 'inline-flex' : 'none';
    document.addEventListener('fullscreenchange', renderFullscreen);
    dom.fullscreenBtn.addEventListener('click', toggleFullscreen);

    const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
    const touch = window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    dom.installHint.hidden = standalone || !touch;
}

// ---------- 启动 ----------

// 跟随基准锚在「导航那一栏」(单栏就是唯一那栏,双栏是左栏):滚右栏不改判「是否仍在跟随」,只把左栏带过去。
function onFeedScroll(source) {
    // 用户手动滑动时让位给用户,自动跟随不再抢位置;code-follow 自己的平滑滚动已用 suppressCodeFollowScroll
    // 标记,不当作手动滑动。回到最底端时恢复跟随(和桌面 _codeFollowYields = atBottom 同义)。
    if (!suppressScroll && !suppressCodeFollowScroll && source === navFeed()) {
        state.following = isAtBottom(source);
        state.codeFollowYields = state.following;
    }
    updateNavActive();
    updateFollowBtn();
    if (state.split && !isWritten() && !syncGuard) syncPeerFromScroll(source);
}

dom.feed.addEventListener('scroll', () => onFeedScroll(dom.feed));
dom.feedBrief.addEventListener('scroll', () => onFeedScroll(dom.feedBrief));
dom.feedDetail.addEventListener('scroll', () => onFeedScroll(dom.feedDetail));

// 横竖屏切换、地址栏收放都会改窗口高,导航的 1/3 上限跟着重算。
window.addEventListener('resize', layoutNav);

dom.modeBrief.addEventListener('click', () => setViewMode('brief'));
dom.modeDetail.addEventListener('click', () => setViewMode('detail'));
dom.modeBoth.addEventListener('click', () => setViewMode('both'));
dom.pairBtn.addEventListener('click', () => tryPair(dom.code.value.trim()));
dom.code.addEventListener('input', () => {
    dom.code.value = dom.code.value.replace(/\D/g, '').slice(0, 6);
    if (dom.code.value.length === 6) tryPair(dom.code.value);
});

// 刷新即「清空上下文」:请桌面把模型记忆清掉,本地同步丢掉已定稿的块,两边看到的一致。
dom.refreshBtn.addEventListener('click', () => {
    sendCommand('clear-context');
    clearConversation();
});

dom.shotBtn.addEventListener('click', () => sendCommand('screenshot'));

// 笔试专有:只抓一帧攒进桌面缓存,不发送。长题目分几屏时先把上半部分存起来,最后再一次性「截图并发送」。
dom.cacheBtn.addEventListener('click', () => sendCommand('screenshot-to-cache'));

document.addEventListener('click', handleCopyCode);
dom.settingsBtn.addEventListener('click', openSettings);
dom.settingsBack.addEventListener('click', closeSettings);
dom.heightRange.addEventListener('input', () => setDisplayHeight(dom.heightRange.value));
dom.heightPresets.forEach(button => {
    button.addEventListener('click', () => setDisplayHeight(button.dataset.height));
});
dom.questionRange.addEventListener('input', () => {
    const px = Number(dom.questionRange.value);
    applyQuestionFont(px);
    saveFont(QUESTION_FONT_KEY, px);
});
dom.answerRange.addEventListener('input', () => {
    const px = Number(dom.answerRange.value);
    applyAnswerFont(px);
    saveFont(ANSWER_FONT_KEY, px);
});
dom.scrollBtn.addEventListener('click', scrollToBottom);

// 乐观翻转:真状态由桌面的 update-status 回播校正;没会话时桌面会拒绝,下一次播报就把它拨回来。
dom.pauseBtn.addEventListener('click', () => {
    state.paused = !state.paused;
    renderPause();
    sendCommand('toggle-pause');
});

// 结束会话:让桌面端收尾当前会话并回到主页(不退出应用)。页面不做乐观清空——新一轮开启时桌面会推
// session-initializing 把这里清干净;没会话时桌面端自行拒绝,这里什么都不用回滚。
dom.endBtn.addEventListener('click', () => sendCommand('end-session'));

const initialFonts = readInitialFonts();
dom.questionRange.value = String(initialFonts.question);
dom.answerRange.value = String(initialFonts.answer);
applyQuestionFont(initialFonts.question);
applyAnswerFont(initialFonts.answer);
applyDisplayHeight(state.displayHeight);

paneFraction = readFraction();
applySplit(state.split);
updateModeButtons();
renderPause();
setupFullscreen();

localize();
renderFullscreen();
if (state.token) {
    showStage();
    connect();
} else {
    showPairing();
}
