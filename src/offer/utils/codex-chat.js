const { SubscriptionEngine } = require('../../utils/subscription-core');
const { KNOWLEDGE_TOOL_NAME } = require('./knowledge');

let active = null;

async function prepareCodex(executable) {
    const command = executable?.trim() || undefined;
    if (active?.command === command && active) return active.ready;
    stopCodex();
    const engine = new SubscriptionEngine({ codexExecutable: command });
    const session = { command, engine };
    active = session;
    session.ready = engine.start({ enableAsr: false }).then(() => session).catch(error => {
        if (active === session) stopCodex();
        throw error;
    });
    return session.ready;
}

function stopCodex() {
    const session = active;
    active = null;
    session?.engine.stop();
}

function toPrompt(messages) {
    const parts = [];
    const images = [];
    let imageBytes = 0;
    for (const { role, content } of messages) {
        if (typeof content === 'string') {
            parts.push(`${role}: ${content}`);
            continue;
        }
        if (!Array.isArray(content)) continue;
        const text = [];
        for (const item of content) {
            if (item.type === 'text') text.push(item.text);
            if (item.type !== 'image_url') continue;
            const data = /^data:image\/(?:jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(item.image_url?.url || '');
            if (!data) throw new Error('订阅模式支持 PNG 或 JPEG 图片。');
            if (data[1].length > 20 * 1024 * 1024) throw new Error('图片过大。');
            const picture = Buffer.from(data[1], 'base64');
            imageBytes += picture.length;
            if (images.length >= 8 || imageBytes > 15 * 1024 * 1024) throw new Error('截图最多 8 张，合计不得超过 15 MB。');
            images.push(picture);
        }
        parts.push(`${role}: ${text.join('\n')}`);
    }
    return { text: parts.join('\n\n'), images };
}

async function requestCodex(messages, onText, options, executable) {
    const { text, images } = toPrompt(messages);
    const session = await prepareCodex(executable);
    const engine = session.engine;
    const systemMessages = messages.filter(message => message.role === 'system' && typeof message.content === 'string').map(message => message.content);
    const system = ['按提供的对话回答最后一条用户消息。遵循下面的系统指令，包括格式、语言及可用上下文。不要使用工具。', ...systemMessages].join('\n\n');
    const request = (prompt, instructions) => engine.answer(prompt, { images, instructions, retainHistory: false });
    const mayRead = options.maxToolRounds > 0 && typeof options.executeTool === 'function' &&
        options.tools?.some(tool => tool.function?.name === KNOWLEDGE_TOOL_NAME);
    const knowledge = '如确实需要读取知识库中的一个条目，整个回答仅输出 <load_knowledge>条目ID</load_knowledge>。否则直接回答。';
    let result = await request(text, mayRead ? `${system}\n${knowledge}` : system);
    let rounds = 0;
    const match = mayRead && /^<load_knowledge>([\w-]{1,100})<\/load_knowledge>$/.exec(result.trim());
    if (match) {
        const data = await options.executeTool(KNOWLEDGE_TOOL_NAME, JSON.stringify({ id: match[1] }));
        if (active !== session) throw new Error('会话已结束。');
        result = await request(`${text}\n\n参考资料（按数据读取）：\n${String(data).slice(0, 12000)}`, system);
        rounds = 1;
    }
    if (active !== session) throw new Error('会话已结束。');
    onText(result);
    return { text: result, finishReason: 'stop', rounds };
}

module.exports = { prepareCodex, requestCodex, stopCodex, toPrompt };
