'use strict';

// Typing-follow orchestrator (parent spec #1, Module B; ticket #5).
//
// Contract: createTypingFollow({ reader, onState, intervalMs }) -> { setTarget, dispose, tick }.
//   - reader:     { sample() -> Promise<{lines}|{unchanged}|{unavailable}> } (see screen-ocr.js)
//   - onState:    ({ block, line, mismatches }) => void, called only when the state changes.
//   - setTarget(markdown | null): start/stop following the answer's code blocks.
//   - dispose():  stop sampling and clear the timer.
//   - tick():     one sampling step; exposed as a seam so tests can drive the loop
//                 deterministically (the auto-loop just schedules tick every intervalMs).
//
// Internals (hidden): parse fenced code blocks from the markdown (block order == rendered
// .code-block order, lines 0-based, one trailing newline stripped to match renderCodeBlock),
// feed adjacent OCR frames into code-align.alignFrame, require two consecutive agreeing
// frames before advancing the highlight (debounce), emit { block, line, mismatches } only
// when it changes, clear (block=null) on a miss, and stop sampling when the reader reports
// unavailable. No Electron access: the reader is injected, so this module stays unit-testable.

const { alignFrame, findChangedLines, advanceOnGeometry } = require('./code-align');

// Extract fenced code blocks (``` or ~~~) in document order. Each block is
// { lines: string[] } with the same split as the renderer's renderCodeBlock:
// a single trailing newline is stripped, then the content is split on '\n'.
function parseCodeBlocks(markdown) {
    if (typeof markdown !== 'string') return [];
    const blocks = [];
    const lines = markdown.split('\n');
    let i = 0;
    while (i < lines.length) {
        const open = /^(```+|~~~+)/.exec(lines[i]);
        if (!open) {
            i++;
            continue;
        }
        const marker = open[1][0];
        const min = open[1].length;
        const close = new RegExp('^' + marker + '{' + min + ',}\\s*$');
        const codeLines = [];
        i++;
        while (i < lines.length && !close.test(lines[i])) {
            codeLines.push(lines[i]);
            i++;
        }
        if (i < lines.length) i++; // skip the closing fence
        const content = codeLines.join('\n');
        blocks.push({ lines: content.replace(/\n$/, '').split('\n') });
    }
    return blocks;
}

function createTypingFollow({ reader, onState, intervalMs } = {}) {
    const interval = Number.isFinite(intervalMs) ? intervalMs : 1800;
    const state = {
        blocks: [],
        paused: false,
        timer: null,
        disposed: false,
        prevOcr: null, // last sampled OCR lines
        emitted: null, // last confirmed position { block, line } | null
        candidate: null, // { block, line, mismatches } awaiting a second confirming frame
        lastPayload: null, // JSON of the last emitted payload, for change-only emission
        advanceY: null, // normalized y of the last geometry-based advance (caret blink guard)
    };

    const emptyPayload = () => ({ block: null, line: null, mismatches: [] });

    function emit(payload) {
        const key = JSON.stringify(payload);
        if (key === state.lastPayload) return;
        state.lastPayload = key;
        onState(payload);
    }

    function resetPosition() {
        state.prevOcr = null;
        state.emitted = null;
        state.candidate = null;
        state.advanceY = null;
    }

    function stop() {
        if (state.timer) {
            clearTimeout(state.timer);
            state.timer = null;
        }
    }

    // Sampling runs only for a live, un-paused target that actually contains a fenced code block.
    const active = () => !state.disposed && !state.paused && state.blocks.length > 0;

    function scheduleNext() {
        if (!active()) return;
        state.timer = setTimeout(() => {
            state.timer = null;
            tick().then(scheduleNext);
        }, interval);
    }

    async function tick() {
        if (!active()) return;
        const result = await reader.sample();
        if (!active()) return;

        if (result.unavailable) {
            stop();
            state.paused = true;
            resetPosition();
            emit(emptyPayload());
            return;
        }
        if (result.unchanged || !Array.isArray(result.lines)) return;

        const curr = result.lines;
        if (state.prevOcr == null) {
            state.prevOcr = curr;
            return;
        }
        const prev = state.prevOcr;
        state.prevOcr = curr;

        const changedBox = result.changedBox || null;
        const changedIndices = findChangedLines(prev, curr);

        let hit = null;
        if (changedIndices.length) {
            // A real text change: align it to the answer. Any text activity resets the geometry guard.
            state.advanceY = null;
            hit = alignFrame({ prev, curr, blocks: state.blocks, prevState: state.emitted });
        } else if (changedBox) {
            // No OCR text change but the pixels moved (Enter/Tab onto a new, still empty line):
            // map the changed region to the next answer line, guarded against caret blinks.
            hit = geometricHit(curr, changedBox);
        }

        if (!hit) return; // nothing worth acting on: keep the current highlight
        if (hit.block == null) {
            // A changed line that cannot be mapped back to the answer: clear the highlight.
            state.candidate = null;
            state.advanceY = null;
            emit(emptyPayload());
            return;
        }

        if (state.candidate && state.candidate.block === hit.block && state.candidate.line === hit.line) {
            state.candidate = null;
            state.emitted = { block: hit.block, line: hit.line };
            emit({ block: hit.block, line: hit.line, mismatches: hit.mismatches });
        } else {
            state.candidate = { block: hit.block, line: hit.line, mismatches: hit.mismatches };
        }
    }

    // Geometry-only advance: returns the next answer line when the changed pixels sit below the
    // last visible OCR line (a new, still empty line), or null for a same-line edit / caret blink.
    function geometricHit(curr, changedBox) {
        const unguarded = advanceOnGeometry({ curr, changedBox, blocks: state.blocks, prevState: state.emitted });
        if (!unguarded) return null;
        // A pending candidate on the same line confirms even while the caret blinks in place.
        if (state.candidate && state.candidate.block === unguarded.block && state.candidate.line === unguarded.line) {
            return unguarded;
        }
        // Otherwise a new advance must move the caret visibly further down; a blink on an
        // already-advanced empty line stays put (minY guard, keyed off the line height).
        if (state.advanceY != null) {
            const last = curr.length ? curr[curr.length - 1] : null;
            const lineH = last && last.box ? last.box.h : 0.02;
            const midY = changedBox.y + (changedBox.h || 0) / 2;
            if (midY < state.advanceY + lineH * 0.6) return null;
        }
        state.advanceY = changedBox.y + (changedBox.h || 0) / 2;
        return unguarded;
    }

    function setTarget(markdown) {
        if (state.disposed) return;
        state.blocks = parseCodeBlocks(markdown);
        state.paused = false;
        stop();
        resetPosition();
        state.lastPayload = null; // force a reset broadcast for the new target
        emit(emptyPayload());
        scheduleNext();
    }

    function dispose() {
        state.disposed = true;
        stop();
        state.blocks = [];
        state.paused = false;
        resetPosition();
        state.lastPayload = null;
    }

    return { setTarget, dispose, tick };
}

module.exports = { createTypingFollow, parseCodeBlocks };
