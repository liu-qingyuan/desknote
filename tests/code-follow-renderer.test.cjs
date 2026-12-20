'use strict';

// Source-level assertions for the code-follow renderer/desktop wiring (ticket #5). The main-process
// wiring in gemini.js and the renderer pieces (preload, AssistantView, MarkdownBlock) are Electron /
// LitElement modules, so they are checked the same way the teleprompter tests do: read the source and
// assert the seams exist.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const gemini = read('src/utils/gemini.js');
const preload = read('src/preload.js');
const assistantView = read('src/components/views/AssistantView.js');
const markdownBlock = read('src/components/views/MarkdownBlock.js');

test('preload exposes onCodeFollow on the code-follow channel', () => {
    assert.match(preload, /onCodeFollow: callback => subscribe\('code-follow', callback\)/);
});

test('gemini routes a complete answer stream to the follow target', () => {
    assert.match(gemini, /channel === 'subscription-response-stream' && data\?\.phase === 'complete' && typeof data\.text === 'string'/);
    assert.match(gemini, /setFollowTarget\(data\.text\)/);
});

test('gemini clears the target on session-mode switches and gates on the codeFollow preference', () => {
    assert.match(gemini, /sessionMode = data\?\.mode === 'written' \? 'written' : null/);
    assert.match(gemini, /getPreferences\(\)\.codeFollow === false/);
    assert.match(gemini, /if \(sessionMode !== 'written'\) return;/);
});

test('gemini re-arms follow from the latest restored written-session answer', () => {
    assert.match(gemini, /resumed && profile === 'exam'/);
    assert.match(gemini, /\.reverse\(\)\.find\(turn => turn\.ai_response/);
});

test('gemini clears follow when the session closes', () => {
    assert.match(gemini, /clearFollowTarget\(\);/);
});

test('AssistantView applies follow-current / follow-diff to the newest answer only', () => {
    assert.match(assistantView, /applyCodeFollow\(state\) \{/);
    assert.match(assistantView, /this\._codeFollow = state \|\| null/);
    assert.match(assistantView, /classList\.add\('follow-current'\)/);
    assert.match(assistantView, /classList\.add\('follow-diff'\)/);
    assert.match(assistantView, /this\.currentResponseIndex !== this\.responses\.length - 1/);
    assert.match(assistantView, /container\.querySelectorAll\('\.code-block'\)\[state\.block\]/);
});

test('AssistantView re-applies the last state after each response re-render', () => {
    assert.match(assistantView, /container\.innerHTML = renderedResponse;[\s\S]*?this\._applyCodeFollowToDom\(\)/);
});

test('AssistantView yields the auto-scroll when the user leaves the bottom, and resumes at the bottom', () => {
    assert.match(assistantView, /const atBottom = target\.scrollTop \+ target\.clientHeight >= target\.scrollHeight - 32;/);
    assert.match(assistantView, /this\._codeFollowYields = atBottom;/);
    assert.match(assistantView, /scrollResponseUp\(\) \{[\s\S]*?this\._codeFollowYields = false;/);
    assert.match(assistantView, /this\._codeFollowYields = true/);
    assert.match(assistantView, /if \(!this\._codeFollowYields\) return;/);
});

test('AssistantView scrolls only outside the comfortable zone and parks at ~30%', () => {
    assert.match(assistantView, /relative >= 0\.1 && relative <= 0\.65/);
    assert.match(assistantView, /height \* 0\.3/);
    assert.match(assistantView, /container\.scrollTo\(\{ top, behavior: 'smooth' \}\)/);
});

test('MarkdownBlock styles the follow classes for the dark theme', () => {
    assert.match(markdownBlock, /\.line\.follow-current \{/);
    assert.match(markdownBlock, /\.line\.follow-diff \{/);
    assert.match(markdownBlock, /text-decoration: underline wavy var\(--warning, #d4a017\)/);
});
