// Pure-function alignment seam for code input follow (ticket #3).
//
// Given two adjacent OCR frames and the answer markdown's code blocks, find the line whose
// text changed (the line the user is currently typing), map it to a `{ block, line }` position
// in the answer, and report whole-line mismatches. No side effects and no Electron / OCR / DOM
// access, so it can be unit-tested directly.
//
// Types:
//   OCR line:  { text: string, box: { x, y, w, h } }  (box is reserved for later gutter
//              filtering; this seam only reads `text`).
//   block:     { lines: string[] }  — one answer code block, `lines` in render order (0-based).
//   prevState: { block: number, line: number } | null  — the previous hit, used for window priority.
//   result:    { block: number | null, line: number | null, mismatches: [{ block, line }] }

const DEFAULT_THRESHOLD = 0.6; // minimum similarity for a line to count as a hit
const DEFAULT_CHANGE_THRESHOLD = 0.9; // a curr line below this similarity to every prev line counts as changed
const DEFAULT_WINDOW = 5; // lines around the previous hit searched before the rest

// Remove all whitespace so OCR spacing noise (`nums [i]` vs `nums[i]`) compares equal.
function normalize(text) {
    return String(text).replace(/\s+/g, '');
}

// Normalised edit similarity in [0, 1]: 1 = identical, 0 = no shared content.
function similarity(a, b) {
    const x = normalize(a);
    const y = normalize(b);
    if (x === y) return 1;
    if (!x.length || !y.length) return 0;
    return 1 - levenshtein(x, y) / Math.max(x.length, y.length);
}

function levenshtein(a, b) {
    const n = b.length;
    let prevRow = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        const row = [i];
        for (let j = 1; j <= n; j++) {
            row[j] = Math.min(row[j - 1] + 1, prevRow[j] + 1, prevRow[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        prevRow = row;
    }
    return prevRow[n];
}

// Flatten blocks into an ordered list of { block, line, text, flat } where `flat` is the
// position in the concatenation of every block's lines.
function flattenBlocks(blocks) {
    const flat = [];
    (blocks || []).forEach((block, blockIndex) => {
        const lines = block && Array.isArray(block.lines) ? block.lines : [];
        lines.forEach((text, lineIndex) => flat.push({ block: blockIndex, line: lineIndex, text: String(text), flat: flat.length }));
    });
    return flat;
}

// Indices (0-based) of curr lines whose text changed relative to prev: a curr line counts as
// changed when it is not similar enough to any prev line.
function findChangedLines(prev, curr, options) {
    const changeThreshold = (options && options.changeThreshold) ?? DEFAULT_CHANGE_THRESHOLD;
    const prevKeys = (prev || []).map(line => normalize(line.text));
    const changed = [];
    (curr || []).forEach((line, index) => {
        const key = normalize(line.text);
        const unchanged = prevKeys.some(p => similarity(p, key) >= changeThreshold);
        if (!unchanged) changed.push(index);
    });
    return changed;
}

// Best `{ block, line }` in the answer for one changed line. Lines near the previous hit are
// searched first and win ties, so a steady typing position does not jump to a similar far-away line.
function matchLine(text, blocks, prevState, options) {
    const threshold = (options && options.threshold) ?? DEFAULT_THRESHOLD;
    const windowSize = (options && options.window) ?? DEFAULT_WINDOW;
    const key = normalize(text);
    if (!key) return null;
    const flat = flattenBlocks(blocks);
    if (!flat.length) return null;

    let prevFlat = null;
    if (prevState && Number.isInteger(prevState.block) && Number.isInteger(prevState.line)) {
        const hit = flat.find(entry => entry.block === prevState.block && entry.line === prevState.line);
        if (hit) prevFlat = hit.flat;
    }

    const consider = (entry, best) => {
        const sim = similarity(key, normalize(entry.text));
        if (sim < threshold) return best;
        const dist = prevFlat == null ? Infinity : Math.abs(entry.flat - prevFlat);
        if (!best || sim > best.similarity || (sim === best.similarity && dist < best.dist)) {
            return { block: entry.block, line: entry.line, similarity: sim, dist };
        }
        return best;
    };

    let best = null;
    if (prevFlat != null) {
        for (let i = prevFlat - windowSize; i <= prevFlat + windowSize; i++) {
            const entry = flat[i];
            if (entry) best = consider(entry, best);
        }
        if (best) return { block: best.block, line: best.line, similarity: best.similarity };
    }
    for (const entry of flat) best = consider(entry, best);
    return best ? { block: best.block, line: best.line, similarity: best.similarity } : null;
}

// Align one frame transition to the answer. Returns `{ block, line, mismatches }`; when the
// changed line cannot be matched (or no line changed), block/line are null and mismatches is [].
function alignFrame({ prev = [], curr = [], blocks = [], prevState = null, options } = {}) {
    const changed = findChangedLines(prev, curr, options);
    if (!changed.length) return { block: null, line: null, mismatches: [] };

    const flat = flattenBlocks(blocks);
    let prevFlat = null;
    if (prevState && Number.isInteger(prevState.block) && Number.isInteger(prevState.line)) {
        const hit = flat.find(entry => entry.block === prevState.block && entry.line === prevState.line);
        if (hit) prevFlat = hit.flat;
    }

    let best = null;
    let bestText = null;
    for (const index of changed) {
        const text = curr[index].text;
        const hit = matchLine(text, blocks, prevState, options);
        if (!hit) continue;
        const entry = flat.find(e => e.block === hit.block && e.line === hit.line);
        const dist = prevFlat == null || !entry ? Infinity : Math.abs(entry.flat - prevFlat);
        if (!best || hit.similarity > best.similarity || (hit.similarity === best.similarity && dist < best.dist)) {
            best = { ...hit, dist };
            bestText = text;
        }
    }
    if (!best) return { block: null, line: null, mismatches: [] };

    const answerText = blocks[best.block].lines[best.line];
    const mismatch = normalize(bestText) !== normalize(answerText);
    return { block: best.block, line: best.line, mismatches: mismatch ? [{ block: best.block, line: best.line }] : [] };
}

module.exports = { alignFrame, normalize, similarity, findChangedLines, matchLine };
