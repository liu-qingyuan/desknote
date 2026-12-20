'use strict';

// Phone teleprompter rendering + WS forwarding + reconnect replay for the `code-follow` channel
// (ticket #6). The main-process wiring in gemini.js/teleprompter.js and the phone page's applyEvent are
// checked the same way the earlier teleprompter/code-follow tests do: read the source and assert the
// seams exist, then drive the phone's applyCodeFollow / maybeScrollToLine in a vm with a mock DOM.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const teleprompter = read('src/utils/teleprompter.js');
const gemini = read('src/utils/gemini.js');
const phoneApp = read('src/teleprompter/app.js');
const phoneCss = read('src/teleprompter/app.css');

// ---------- forwarding + replay ----------

test('code-follow is on the FORWARDED_CHANNELS whitelist', () => {
    assert.match(teleprompter, /const FORWARDED_CHANNELS = new Set\(\[[\s\S]*?'code-follow'[\s\S]*?\]\);/);
});

test('gemini broadcasts code-follow to the phone from sendToRenderer', () => {
    assert.match(gemini, /channel === 'code-follow'/);
    assert.match(gemini, /require\('\.\/teleprompter'\)\.broadcast\('code-follow', data\)/);
});

test('teleprompter caches the latest code-follow and clears it when a session initializes', () => {
    assert.match(teleprompter, /let lastCodeFollow = null;/);
    assert.match(teleprompter, /if \(channel === 'code-follow'\) lastCodeFollow = data;/);
    assert.match(teleprompter, /if \(channel === 'session-initializing' && data === true\) lastCodeFollow = null;/);
});

test('teleprompter replays the cached code-follow to a freshly authed phone', () => {
    assert.match(teleprompter, /if \(lastCodeFollow\) ws\.send\(JSON\.stringify\(\{ channel: 'code-follow', data: lastCodeFollow \}\)\);/);
});

// ---------- phone applyEvent + rendering ----------

test('phone applyEvent handles code-follow and clears the saved state on session-initializing', () => {
    assert.match(phoneApp, /case 'code-follow':[\s\S]*?state\.codeFollow = data \|\| null;[\s\S]*?applyCodeFollow\(\);/);
    assert.match(
        phoneApp,
        /case 'session-initializing':[\s\S]*?state\.codeFollow = null;[\s\S]*?state\.codeFollowYields = true;[\s\S]*?rebuild\(\);/
    );
});

test('phone applyCodeFollow targets the newest detail entry and both follow classes', () => {
    assert.match(phoneApp, /function applyCodeFollow\(\) \{/);
    assert.match(phoneApp, /state\.details\[state\.details\.length - 1\]/);
    assert.match(phoneApp, /blockEls\.get\(`detail:\$\{latest\.id\}`\)/);
    assert.match(phoneApp, /querySelectorAll\('\.code-block'\)\[follow\.block\]/);
    assert.match(phoneApp, /classList\.add\('follow-current'\)/);
    assert.match(phoneApp, /classList\.add\('follow-diff'\)/);
    assert.match(phoneApp, /if \(!follow \|\| follow\.block == null\) return;/);
});

test('phone re-applies code-follow after the answer innerHTML is replaced', () => {
    assert.match(phoneApp, /function upsertNode\([\s\S]*?applyCodeFollow\(\);[\s\S]*?return node;/);
});

test('phone auto-scroll only moves outside the comfortable zone and parks at ~30%', () => {
    assert.match(phoneApp, /function maybeScrollToLine\(/);
    assert.match(phoneApp, /if \(!state\.codeFollowYields\) return;/);
    assert.match(phoneApp, /relative >= 0\.1 && relative <= 0\.65/);
    assert.match(phoneApp, /height \* 0\.3/);
    assert.match(phoneApp, /feed\.scrollTo\(\{ top, behavior: 'smooth' \}\)/);
});

test('phone yields the auto-scroll on manual scroll, navigation and desktop shortcuts', () => {
    assert.match(phoneApp, /suppressCodeFollowScroll && source === navFeed\(\)/);
    assert.match(phoneApp, /state\.codeFollowYields = state\.following;/);
    assert.match(phoneApp, /function jumpTo\([\s\S]*?state\.codeFollowYields = false;/);
    assert.match(phoneApp, /function scrollResponse\([\s\S]*?state\.codeFollowYields = false;/);
    assert.match(phoneApp, /function scrollToBottom\(\) \{[\s\S]*?state\.codeFollowYields = true;[\s\S]*?anchorToLast\(\);/);
});

test('phone CSS styles follow-current / follow-diff like the desktop', () => {
    assert.match(phoneCss, /\.answer pre\.code-lines \.line\.follow-current \{/);
    assert.match(phoneCss, /\.answer pre\.code-lines \.line\.follow-diff \{/);
    assert.match(phoneCss, /color-mix\(in srgb, var\(--accent, #fe8019\) 18%, transparent\)/);
    assert.match(phoneCss, /text-decoration: underline wavy var\(--warning, #d4a017\)/);
});

// ---------- vm: applyCodeFollow class switching ----------

function makeLine() {
    const classes = new Set();
    return {
        classes,
        classList: {
            add: c => classes.add(c),
            remove: c => classes.delete(c),
            contains: c => classes.has(c),
        },
        has: c => classes.has(c),
        getBoundingClientRect: () => ({ top: 0 }),
    };
}

function applyCodeFollowFixture(follow, linesByBlock) {
    const start = phoneApp.indexOf('function applyCodeFollow()');
    const end = phoneApp.indexOf('function maybeScrollToLine(', start);
    assert.ok(start >= 0 && end > start, 'applyCodeFollow exists');

    const codeBlocks = linesByBlock.map(lines => ({
        querySelectorAll: sel => (sel === '.line' ? lines : []),
    }));
    const allLines = linesByBlock.flat();
    const feed = {
        querySelectorAll: sel => allLines.filter(line => line.has(sel.replace('.line.', ''))),
    };
    const scrolled = [];
    const context = {
        state: {
            codeFollow: follow,
            details: [{ id: 'latest' }],
        },
        blockEls: new Map([['detail:latest', { answerEl: { querySelectorAll: sel => (sel === '.code-block' ? codeBlocks : []) } }]]),
        navFeed: () => feed,
        maybeScrollToLine: (_feed, line) => scrolled.push(line),
    };
    vm.runInNewContext(phoneApp.slice(start, end) + '\nthis.applyCodeFollow = applyCodeFollow;', context);
    return { run: () => context.applyCodeFollow(), allLines, scrolled };
}

test('applyCodeFollow marks the current line and mismatch lines on the newest detail entry', () => {
    const block0 = [makeLine(), makeLine(), makeLine()];
    const block1 = [makeLine(), makeLine()];
    const { run, scrolled } = applyCodeFollowFixture({ block: 1, line: 1, mismatches: [{ block: 0, line: 2 }] }, [block0, block1]);

    run();

    assert.equal(block1[1].has('follow-current'), true);
    assert.equal(block0[2].has('follow-diff'), true);
    assert.equal(block0[0].has('follow-current'), false);
    assert.equal(block1[0].has('follow-diff'), false);
    assert.equal(scrolled.length, 1);
    assert.equal(scrolled[0], block1[1]);
});

test('applyCodeFollow clears every highlight on a miss (block=null)', () => {
    const block0 = [makeLine(), makeLine(), makeLine()];
    const block1 = [makeLine(), makeLine()];
    block0[2].classList.add('follow-diff');
    block1[1].classList.add('follow-current');
    const { run } = applyCodeFollowFixture({ block: null, line: null, mismatches: [] }, [block0, block1]);

    run();

    assert.equal(block0[2].has('follow-diff'), false);
    assert.equal(block1[1].has('follow-current'), false);
});

// ---------- vm: maybeScrollToLine scroll threshold ----------

function maybeScrollToLineFixture(lineTop, yields) {
    const start = phoneApp.indexOf('function maybeScrollToLine(');
    const end = phoneApp.indexOf('function updateBlock(', start);
    assert.ok(start >= 0 && end > start, 'maybeScrollToLine exists');

    const scrollCalls = [];
    const feed = {
        clientHeight: 1000,
        scrollTop: 200,
        getBoundingClientRect: () => ({ top: 0 }),
        addEventListener: () => {},
        scrollTo: options => scrollCalls.push(options),
    };
    const line = { getBoundingClientRect: () => ({ top: lineTop }) };
    const context = {
        state: { codeFollowYields: yields },
        suppressCodeFollowScroll: false,
        codeFollowScrollTimer: null,
        clearTimeout: () => {},
        setTimeout: () => {},
    };
    vm.runInNewContext(phoneApp.slice(start, end) + '\nthis.maybeScrollToLine = maybeScrollToLine;', context);
    context.maybeScrollToLine(feed, line);
    return scrollCalls;
}

test('maybeScrollToLine does not move a line already inside the comfortable zone', () => {
    assert.deepEqual(maybeScrollToLineFixture(500, true), []);
});

test('maybeScrollToLine scrolls a low line to ~30% and yields when told', () => {
    const calls = maybeScrollToLineFixture(800, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].top, 700); // 800 + 200 - 1000 * 0.3
    assert.equal(calls[0].behavior, 'smooth');

    assert.deepEqual(maybeScrollToLineFixture(800, false), []);
});

test('code-follow stays out of the replay window; the cached latest value covers reconnects', () => {
    assert.match(teleprompter, /const TRANSIENT_CHANNELS = new Set\(\[[\s\S]*?'code-follow'[\s\S]*?\]\);/);
});
