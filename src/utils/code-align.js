// Pure-function alignment seam for code input follow (ticket #3).
//
// Given two adjacent OCR frames and the answer markdown's code blocks, find the line whose
// text changed (the line the user is currently typing), map it to a `{ block, line }` position
// in the answer, and report whole-line mismatches. No side effects and no Electron / OCR / DOM
// access, so it can be unit-tested directly.
//
// The mapping is an *ordered* (monotonic) sequence alignment between the visible OCR lines and
// the answer's code lines: answer code is ordered and the user transcribes it top-down, so a
// global monotonic alignment disambiguates repeated short lines (`}`, `return`, `});`) that a
// single-line fuzzy match cannot. The previous hit only breaks near-ties — it never blocks a
// clearly better global match, and it never wins over a large similarity gap.
//
// Types:
//   OCR line:  { text: string, box: { x, y, w, h } }  (box: normalized 0..1, top-left origin)
//   block:     { lines: string[] }  — one answer code block, `lines` in render order (0-based).
//   prevState: { block: number, line: number } | null  — the previous hit.
//   result:    { block: number | null, line: number | null, mismatches: [{ block, line }] }

const DEFAULT_THRESHOLD = 0.6; // minimum similarity for a line to count as a hit
const DEFAULT_CHANGE_THRESHOLD = 0.9; // a curr line below this similarity to the aligned prev line counts as changed
const DEFAULT_SHORT_EXACT_MAX = 3; // normalized length at or below which a line must match exactly
const DEFAULT_OCR_GAP = -0.2; // penalty for skipping an OCR line (noise) in the alignment
const DEFAULT_ANSWER_GAP = -0.05; // penalty for skipping an answer line (blank / not yet reached)
const POSITIONAL_PRIOR = 0.002; // tiny tiebreaker favouring lines near the previous hit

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

// The flat position of a previous hit, or null when it cannot be located.
function resolvePrevFlat(prevState, flat) {
    if (prevState && Number.isInteger(prevState.block) && Number.isInteger(prevState.line)) {
        const hit = flat.find(entry => entry.block === prevState.block && entry.line === prevState.line);
        if (hit) return hit.flat;
    }
    return null;
}

// Indices (0-based) of curr lines whose text changed relative to prev. Changed lines are found
// by an *ordered* diff (longest common subsequence over similarity-equal lines), not by comparing
// each curr line against the whole previous set: a newly typed line that happens to equal some
// other line already present elsewhere in the frame still counts as changed, because it appears
// at a position where the previous frame had something different.
function findChangedLines(prev, curr, options) {
    const changeThreshold = (options && options.changeThreshold) ?? DEFAULT_CHANGE_THRESHOLD;
    const a = (prev || []).map(line => normalize(line.text));
    const b = (curr || []).map(line => normalize(line.text));
    const n = a.length;
    const m = b.length;
    const equal = (x, y) => similarity(x, y) >= changeThreshold;

    // dp[i][j] = length of the longest similarity-equal subsequence of a[0..i) and b[0..j).
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = 1; i <= n; i++) {
        for (let j = 1; j <= m; j++) {
            dp[i][j] = equal(a[i - 1], b[j - 1]) ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
        }
    }

    const matched = new Array(m).fill(false);
    let i = n;
    let j = m;
    while (i > 0 && j > 0) {
        if (equal(a[i - 1], b[j - 1])) {
            // When this curr line is a redundant copy (the same LCS length exists without it),
            // skip it: the newly typed duplicate at the end is the changed line, not the earlier one.
            if (dp[i][j - 1] === dp[i][j]) {
                j--;
            } else {
                matched[j - 1] = true;
                i--;
                j--;
            }
        } else if (dp[i - 1][j] >= dp[i][j - 1]) {
            i--;
        } else {
            j--;
        }
    }

    const changed = [];
    for (let k = 0; k < m; k++) if (!matched[k]) changed.push(k);
    return changed;
}

// Match score of one OCR line against one answer line, used by the sequence alignment and by
// candidate ranking. Higher is better; a score below the answer-gap penalty makes the alignment
// prefer to leave the line unmatched. Short lines must match exactly (a 1–3 char line like `}`
// is not allowed to fuzzy-match a different line), and the length ratio slightly discounts a
// short-vs-long fuzzy match. When `options.prevFlat` is set, a tiny positional prior favours
// answer lines near the previous hit so repeated identical lines resolve to the nearest one.
function matchScore(key, answerKey, answerIndex, options) {
    const threshold = (options && options.threshold) ?? DEFAULT_THRESHOLD;
    const shortMax = (options && options.shortLineMax) ?? DEFAULT_SHORT_EXACT_MAX;
    const sim = similarity(key, answerKey);
    const len = Math.min(key.length, answerKey.length);
    if (!len) return -Infinity;
    if (len <= shortMax && sim < 1) return -Infinity;
    const ratio = Math.min(key.length, answerKey.length) / Math.max(key.length, answerKey.length);
    let score = sim * (0.5 + 0.5 * ratio) - threshold;
    const prevFlat = options && options.prevFlat;
    if (Number.isInteger(prevFlat)) score += POSITIONAL_PRIOR / (1 + Math.abs(answerIndex - prevFlat));
    return score;
}

// Monotonic sequence alignment between the visible OCR line texts and the answer line texts.
// Returns an array mapping each OCR index to an answer flat index (-1 = unmatched). Blank answer
// lines and OCR noise are skipped via gap penalties; the mapping is non-decreasing, so the
// answer order is always respected and repeated lines resolve by surrounding context.
function alignSequences(ocr, answer, options) {
    const n = (ocr || []).length;
    const m = (answer || []).length;
    if (!n || !m) return [];
    const ocrGap = (options && options.ocrGap) ?? DEFAULT_OCR_GAP;
    const answerGap = (options && options.answerGap) ?? DEFAULT_ANSWER_GAP;

    const NEG = -Infinity;
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(NEG));
    const back = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0)); // 1=match, 2=skip ocr, 3=skip answer
    dp[0][0] = 0;
    for (let j = 1; j <= m; j++) {
        dp[0][j] = dp[0][j - 1] + answerGap;
        back[0][j] = 3;
    }
    for (let i = 1; i <= n; i++) {
        dp[i][0] = dp[i - 1][0] + ocrGap;
        back[i][0] = 2;
    }
    for (let i = 1; i <= n; i++) {
        for (let j = 1; j <= m; j++) {
            const fromMatch = dp[i - 1][j - 1] + matchScore(ocr[i - 1], answer[j - 1], j - 1, options);
            const fromSkipOcr = dp[i - 1][j] + ocrGap;
            const fromSkipAnswer = dp[i][j - 1] + answerGap;
            // Prefer a real match, but on an exact tie skip the answer line: among identical
            // answer lines this resolves to the *earliest* occurrence (the first duplicate wins).
            let bestScore = fromMatch;
            let bestOp = 1;
            if (fromSkipOcr > bestScore) {
                bestScore = fromSkipOcr;
                bestOp = 2;
            }
            if (fromSkipAnswer >= bestScore) {
                bestScore = fromSkipAnswer;
                bestOp = 3;
            }
            dp[i][j] = bestScore;
            back[i][j] = bestOp;
        }
    }

    const mapping = new Array(n).fill(-1);
    let i = n;
    let j = m;
    while (i > 0 && j > 0) {
        const op = back[i][j];
        if (op === 1) {
            mapping[i - 1] = j - 1;
            i--;
            j--;
        } else if (op === 2) {
            i--;
        } else {
            j--;
        }
    }
    return mapping;
}

// Best `{ block, line }` in the answer for one changed line. Every answer line is considered
// (no early return from a local window); the previous hit only breaks ties. Short lines must
// match exactly, so a bare `}` cannot fuzzy-match a different line elsewhere.
function matchLine(text, blocks, prevState, options) {
    const key = normalize(text);
    if (!key) return null;
    const flat = flattenBlocks(blocks);
    if (!flat.length) return null;
    const threshold = (options && options.threshold) ?? DEFAULT_THRESHOLD;
    const shortMax = (options && options.shortLineMax) ?? DEFAULT_SHORT_EXACT_MAX;
    const prevFlat = resolvePrevFlat(prevState, flat);

    let best = null;
    for (const entry of flat) {
        const answerKey = normalize(entry.text);
        const sim = similarity(key, answerKey);
        const len = Math.min(key.length, answerKey.length);
        if (len <= shortMax && sim < 1) continue;
        if (sim < threshold) continue;
        const dist = prevFlat == null ? Infinity : Math.abs(entry.flat - prevFlat);
        const score = sim + (prevFlat == null ? 0 : POSITIONAL_PRIOR / (1 + dist));
        if (!best || score > best.score || (score === best.score && dist < best.dist)) {
            best = { block: entry.block, line: entry.line, similarity: sim, dist, score };
        }
    }
    return best ? { block: best.block, line: best.line, similarity: best.similarity } : null;
}

// Align one frame transition to the answer. Changed lines are mapped through the monotonic OCR→
// answer alignment; the reported line is the changed line whose match scores best (ties broken by
// nearness to the previous hit). Returns `{ block, line, mismatches }`; on a miss block/line are
// null and mismatches is [].
function alignFrame({ prev = [], curr = [], blocks = [], prevState = null, options } = {}) {
    const changed = findChangedLines(prev, curr, options);
    if (!changed.length) return { block: null, line: null, mismatches: [] };

    const flat = flattenBlocks(blocks);
    if (!flat.length) return { block: null, line: null, mismatches: [] };

    const ocrKeys = curr.map(line => normalize(line.text));
    const answerKeys = flat.map(entry => normalize(entry.text));
    const prevFlat = resolvePrevFlat(prevState, flat);
    const alignOptions = prevFlat == null ? options : { ...options, prevFlat };
    const mapping = alignSequences(ocrKeys, answerKeys, alignOptions);

    let best = null;
    let bestText = null;
    for (const index of changed) {
        const j = mapping[index];
        if (j == null || j < 0) continue;
        const entry = flat[j];
        const score = matchScore(ocrKeys[index], answerKeys[j], j, alignOptions);
        const dist = prevFlat == null ? Infinity : Math.abs(j - prevFlat);
        if (!best || score > best.score || (score === best.score && dist < best.dist)) {
            best = { block: entry.block, line: entry.line, similarity: similarity(ocrKeys[index], answerKeys[j]), dist, score };
            bestText = curr[index].text;
        }
    }
    if (!best) return { block: null, line: null, mismatches: [] };

    const answerText = blocks[best.block].lines[best.line];
    const mismatch = normalize(bestText) !== normalize(answerText);
    return { block: best.block, line: best.line, mismatches: mismatch ? [{ block: best.block, line: best.line }] : [] };
}

// Advance the highlight one answer line forward when the *pixels* changed below the last visible
// OCR line without any OCR text changing (the user pressed Enter/Tab onto a new, still empty or
// indent-only line). `changedBox` is the normalized bounding box of differing pixels. Returns
// `{ block, line, mismatches: [] }` for the next answer line, or null when the change is a
// same-line edit (tab/space) or a caret blink on an already-advanced line (`minY` guard).
function advanceOnGeometry({ curr = [], changedBox = null, blocks = [], prevState = null, minY = null, options } = {}) {
    if (!changedBox || !Array.isArray(curr) || !curr.length) return null;
    const flat = flattenBlocks(blocks);
    if (!flat.length) return null;

    const last = curr[curr.length - 1];
    const lastBox = last && last.box ? last.box : null;
    if (!lastBox) return null;
    const midY = changedBox.y + (changedBox.h || 0) / 2;
    if (midY < lastBox.y + lastBox.h) return null; // same-line edit, not a new line
    if (minY != null && midY < minY) return null; // caret blink on an already-advanced empty line

    let targetFlat = null;
    if (prevState && Number.isInteger(prevState.block) && Number.isInteger(prevState.line)) {
        const hit = flat.find(entry => entry.block === prevState.block && entry.line === prevState.line);
        if (hit) targetFlat = hit.flat + 1;
    }
    if (targetFlat == null) {
        const mapping = alignSequences(
            curr.map(line => normalize(line.text)),
            flat.map(entry => normalize(entry.text)),
            options
        );
        const lastMap = mapping[curr.length - 1];
        if (lastMap == null || lastMap < 0) return null;
        targetFlat = lastMap + 1;
    }
    if (targetFlat >= flat.length) return null;
    const entry = flat[targetFlat];
    return { block: entry.block, line: entry.line, mismatches: [] };
}

module.exports = { alignFrame, alignSequences, advanceOnGeometry, normalize, similarity, findChangedLines, matchLine };
