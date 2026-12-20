// 英文面试模式第二步：英文回答拿到后，用一个独立请求把它完整翻成简体中文。
// 与答题共用 answer-api（deepseek / claude 自动按配置走），失败或无 API 配置返回 null，由调用方保持英文原文。
const { configureAnswerApi, answerWithApi } = require('./answer-api');

const TRANSLATE_SYSTEM_PROMPT =
    '你是面试翻译助手。把面试官的问题和候选人的英文回答完整、忠实、通顺地翻译成简体中文，不要只给大意、不要遗漏内容、不要加入解释或点评、不要输出英文原文。只输出下面两行固定格式：\n' +
    '\n' +
    '**问题翻译**：<面试官问题的中文翻译>\n' +
    '\n' +
    '**回答翻译**：<候选人英文回答的中文翻译>';

// Returns the translation text (without the `## 中文` heading) or null when no API is configured or the call fails.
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
