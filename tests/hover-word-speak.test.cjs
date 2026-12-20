'use strict';

// Focused checks for desktop hover-to-speak: hovering an English word in the answer window
// speaks that single word via the renderer Web Speech API, gated behind englishInterview.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('AssistantView binds mouseover/mouseout on the response container', () => {
    const source = read('src/components/views/AssistantView.js');
    assert.match(source, /@mouseover=\$\{this\.handleWordHover\}/);
    assert.match(source, /@mouseout=\$\{this\.handleWordHoverOut\}/);
});

test('AssistantView exposes the englishInterview property and gates word hover on it', () => {
    const source = read('src/components/views/AssistantView.js');
    assert.match(source, /englishInterview: \{ type: Boolean \}/);
    assert.match(source, /handleWordHover\(event\) \{[\s\S]*?if \(!this\.englishInterview\) return;/);
});

test('handleWordHover debounces 200ms and keeps only English letters, hyphen and apostrophe', () => {
    const source = read('src/components/views/AssistantView.js');
    assert.match(source, /replace\(\/\[\^A-Za-z'-\]\/g, ''\)/);
    assert.match(source, /if \(!word \|\| word\.length < 2\) return;/);
    assert.match(source, /clearTimeout\(this\._wordSpeakTimer\);[\s\S]*?setTimeout\(\(\) => this\.speakWord\(word\), 200\)/);
    assert.match(source, /handleWordHoverOut\(\) \{[\s\S]*?clearTimeout\(this\._wordSpeakTimer\);/);
});

test('speakWord uses the renderer Web Speech API with en-US at rate 0.95', () => {
    const source = read('src/components/views/AssistantView.js');
    assert.match(source, /if \(!window\.speechSynthesis\) return;/);
    // 外放（默认输出不是耳机）时不出声，避免被会议麦克风收进去
    assert.match(source, /enumerateDevices\(\)/);
    assert.match(source, /item\.kind === 'audiooutput'/);
    assert.match(source, /if \(\s*!\/airpods\|headphone\|headset/);
    assert.match(source, /new SpeechSynthesisUtterance\(word\)/);
    assert.match(source, /utterance\.lang = 'en-US';/);
    assert.match(source, /utterance\.rate = 0\.95;/);
    assert.match(source, /window\.speechSynthesis\.cancel\(\);[\s\S]*?window\.speechSynthesis\.speak\(utterance\);/);
});

test('speakWord default-output guard also allows Bluetooth and Bluetooth Chinese labels', () => {
    const source = read('src/components/views/AssistantView.js');
    assert.match(
        source,
        /airpods\|headphone\|headset\|earphone\|earbud\|buds\|beats\|bose\|sony\|wh-\|wf-\|jabra\|sennheiser\|momentum\|shokz\|soundcore\|edifier\|bluetooth\|蓝牙\|耳机\|耳麦/
    );
});

test('AssistantView clears the word-speak timer on disconnect', () => {
    const source = read('src/components/views/AssistantView.js');
    assert.match(source, /disconnectedCallback\(\) \{[\s\S]*?clearTimeout\(this\._wordSpeakTimer\);/);
});

test('DesknoteApp tracks and passes englishInterview to assistant-view', () => {
    const source = read('src/components/app/DesknoteApp.js');
    assert.match(source, /_englishInterview: \{ state: true \}/);
    assert.match(source, /this\._englishInterview = prefs\.englishInterview === true;/);
    assert.match(source, /\.englishInterview=\$\{this\._englishInterview\}/);
});
