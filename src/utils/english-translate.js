// 英文面试模式第二步：英文回答拿到后，用一个独立请求把它完整翻成简体中文。
// 与答题共用 answer-api（deepseek / claude 自动按配置走），失败或无 API 配置返回 null，由调用方保持英文原文。
const { configureAnswerApi, answerWithApi } = require('./answer-api');

const TRANSLATE_SYSTEM_PROMPT =
    '你是面试翻译助手。把面试官的问题和候选人的英文回答逐句对照翻译成简体中文：第一行固定为「**问题翻译**：」加上面试官问题的中文翻译；然后把候选人的英文回答按句拆分，每句英文原文原样保留一行（不要改写、不要省略），紧接着下一行用 Markdown 引用（以 `> ` 开头）给出这句的中文翻译；每对（英文句 + 引用中文）之间空一行。翻译要忠实、通顺、完整，只输出这些内容，不要另外的标题、解释、点评或代码块。\n' +
    '\n' +
    '示例：\n' +
    '**问题翻译**：请介绍一下你自己。\n' +
    '\n' +
    'I am an engineer.\n' +
    '\n' +
    '> 我是一名工程师。\n' +
    '\n' +
    'I have five years of experience.\n' +
    '\n' +
    '> 我有五年的工作经验。';

// Returns the full bilingual display text (question translation + per-sentence English + Chinese blockquotes)
// or null when no API is configured or the call fails.
async function translateAnswer({ question, english, answerApi, signal, onUpdate }) {
    let config;
    try {
        config = configureAnswerApi({ ...(answerApi || {}), thinking: false });
    } catch {
        return null;
    }
    try {
        const messages = [
            { role: 'system', content: TRANSLATE_SYSTEM_PROMPT },
            { role: 'user', content: `面试官问题：\n${question || ''}\n\n候选人英文回答：\n${english || ''}` },
        ];
        const result = await answerWithApi(config, messages, undefined, signal, onUpdate);
        return typeof result === 'string' && result.trim() ? result.trim() : null;
    } catch {
        return null;
    }
}

module.exports = { translateAnswer };
