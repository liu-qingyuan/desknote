'use strict';

// 英文面试模式的英文朗读 + 自己声音的回声识别。
// 用 macOS 自带的 /usr/bin/say 朗读回答里的英文部分，并识别「loopback 系统音频把刚播报的话又录回来」的回声，
// 避免被当成面试官说话再次触发回答。只在 darwin 上真正朗读；其它平台静默 no-op。
const { spawn } = require('child_process');

// 本地 whisper 在 VAD 静音后才转写，回声转写常晚于 say 退出几秒；窗口放宽到 8s（和 isSpeakerEcho 一致），
// 同时把重合率阈值提到 0.5：英文二字片段跨句重合本来就偏高，阈值太低会误杀面试官的真话。
const ECHO_AFTER_MS = 8000; // 播报结束后多久内仍视为自己的声音
const ECHO_OVERLAP = 0.5; // 按去标点后的二字片段重合率判断是不是同一句话

let current = null; // 正在朗读的 say 子进程
let speaking = false;
let spokenAt = 0; // 最近一次朗读结束（或被 stop）的时间，ms
let lastText = ''; // 最近一次朗读的英文文本，供重播与回声比对

// 与 subscription.js 的 textBigrams 同一思路：去空白/标点/符号、转小写，切成二字片段集合。
function textBigrams(text) {
    const chars = Array.from(text.replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase());
    const grams = new Set();
    for (let i = 0; i < chars.length - 1; i++) grams.add(chars[i] + chars[i + 1]);
    if (chars.length === 1) grams.add(chars[0]);
    return grams;
}

function bigramOverlap(text, reference) {
    const grams = textBigrams(text);
    if (!grams.size) return 0;
    const other = textBigrams(reference);
    let shared = 0;
    for (const gram of grams) if (other.has(gram)) shared++;
    return shared / grams.size;
}

function hasChinese(text) {
    return /[\u4e00-\u9fff]/.test(text);
}

function stripMarkdown(text) {
    return text
        .replace(/^\s*#{1,6}\s*/gm, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/^\s*>\s?/gm, '')
        .replace(/[*_~]/g, '')
        .trim();
}

// 去掉 markdown 记号后只剩标题文字（如 "## English" -> "English"、"**English**" -> "English"）。
function headingName(line) {
    return line.replace(/[*_`>#\s]/g, '').trim();
}

function isChineseHeading(line) {
    const name = headingName(line);
    return name === '中文' || name.toLowerCase() === 'chinese';
}

// 只有 # 标题或中文段标题是段落边界；加粗的正文不是边界。
function isSectionBoundary(line) {
    return /^#{1,6}\s+/.test(line.trim()) || isChineseHeading(line);
}

// 从回答 markdown 抽取英文部分（要朗读、给候选人照着说的那一段）。
// 兼容 "## English"、"### English"、"**English**" 等变体；找不到标题时兜底：去掉含中文的行。
function extractEnglish(markdown) {
    if (typeof markdown !== 'string') return '';
    const lines = markdown.split(/\r?\n/);
    let start = -1;
    for (let i = 0; i < lines.length; i++) {
        if (headingName(lines[i]).toLowerCase() === 'english') {
            start = i + 1;
            break;
        }
    }
    if (start >= 0) {
        const body = [];
        for (let i = start; i < lines.length; i++) {
            if (isSectionBoundary(lines[i])) break;
            body.push(lines[i]);
        }
        const text = stripMarkdown(body.join('\n'));
        if (text) return text;
    }
    return stripMarkdown(lines.filter(line => line.trim() && !hasChinese(line)).join('\n'));
}

function stop() {
    if (current) {
        current.kill();
        current = null;
    }
    speaking = false;
    spokenAt = Date.now();
}

function launch(text) {
    stop();
    lastText = text;
    if (process.platform !== 'darwin') return;
    let child;
    try {
        child = spawn('/usr/bin/say', ['-v', 'Samantha', '-r', '175', text]);
    } catch {
        return;
    }
    current = child;
    speaking = true;
    const done = () => {
        if (current !== child) return;
        current = null;
        speaking = false;
        spokenAt = Date.now();
    };
    child.on('error', done);
    child.on('exit', done);
    child.on('close', done);
}

function speakAnswer(markdown) {
    const text = extractEnglish(markdown);
    if (!text) return;
    launch(text);
}

function replay() {
    if (lastText) launch(lastText);
}

// 判断一条 ASR 文本是不是自己刚播报的回声：来源是系统声音、播报中或结束后 3 秒内、且与刚播报的英文 bigram 重合率足够高。
function isOwnVoice(text, source, now = Date.now()) {
    if (source !== 'system') return false;
    if (typeof text !== 'string' || !text.trim() || !lastText) return false;
    const withinWindow = speaking || now - spokenAt <= ECHO_AFTER_MS;
    if (!withinWindow) return false;
    return bigramOverlap(text, lastText) >= ECHO_OVERLAP;
}

module.exports = { speakAnswer, replay, stop, isOwnVoice, extractEnglish };
