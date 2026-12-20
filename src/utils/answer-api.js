// Two answer providers behind one interface:
// - 'deepseek' (default): any OpenAI-compatible service, POST {baseUrl}/chat/completions with a Bearer key.
// - 'claude': Claude Code running in Claude-Cage (`cage claude -p`), signed in with the Cage account; no API key.
const PROVIDERS = ['deepseek', 'claude'];

// thinking: true/false asks the endpoint to turn reasoning on or off; anything else leaves the field out and uses its default.
function configureAnswerApi({ provider, baseUrl, apiKey, model, imageModel, thinking, command }) {
    if (provider === 'claude') return require('./claude-cage').configureClaudeCage({ model, thinking, command });
    let url;
    try {
        url = new URL(baseUrl);
    } catch {
        throw new Error('请填写有效的回答 API Base URL。');
    }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) || url.username || url.password || url.search || url.hash) {
        throw new Error('回答 API 需要 HTTPS 地址。本机服务可使用 HTTP。');
    }
    if ((!local && !apiKey?.trim()) || !model?.trim()) throw new Error('请填写回答模型及该服务对应的 API Key。');
    return {
        provider: 'deepseek',
        url: url.href.replace(/\/+$/, '') + '/chat/completions',
        apiKey: apiKey?.trim(),
        model: model.trim(),
        imageModel: imageModel?.trim(),
        thinking: typeof thinking === 'boolean' ? thinking : undefined,
    };
}

// onReasoning receives the reasoning text so far while the model thinks; it never becomes part of the answer.
async function answerWithApi(config, messages, image, signal, onUpdate, onReasoning) {
    let model = config.model;
    const pictures = Array.isArray(image) ? image : image ? [image] : [];
    if (
        pictures.length &&
        (pictures.length > 8 ||
            pictures.some(picture => !Buffer.isBuffer(picture) || !picture.length) ||
            pictures.reduce((bytes, picture) => bytes + picture.length, 0) > 15 * 1024 * 1024)
    )
        throw new Error('图片过大或格式无效。');
    if (config.provider === 'claude') return require('./claude-cage').answerWithClaudeCage(config, messages, pictures, signal, onUpdate, onReasoning);
    if (pictures.length) {
        model = config.imageModel || config.model;
        messages = messages.slice();
        const { content } = messages.pop();
        messages.push({
            role: 'user',
            content: [
                { type: 'text', text: content },
                ...pictures.map(picture => ({
                    type: 'image_url',
                    image_url: { url: 'data:' + (picture[0] === 0x89 ? 'image/png' : 'image/jpeg') + ';base64,' + picture.toString('base64') },
                })),
            ],
        });
    }
    const body = { model, messages, stream: Boolean(onUpdate) };
    if (config.thinking !== undefined) body.thinking = { type: config.thinking ? 'enabled' : 'disabled' };
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(120000)]);
    const send = () =>
        fetch(config.url, {
            method: 'POST',
            redirect: 'error',
            headers: { 'Content-Type': 'application/json', ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}) },
            body: JSON.stringify(body),
            signal: timeout,
        });
    let response = await send();
    // Services that do not know the DeepSeek-style `thinking` field may reject it; retry once with their default.
    if (response.status === 400 && body.thinking && /thinking/i.test(await response.text().catch(() => ''))) {
        delete body.thinking;
        response = await send();
    }
    if (!response.ok) throw new Error(`回答 API 返回 HTTP ${response.status}，请检查地址、密钥及模型。`);
    const answer = response.headers.get('content-type')?.includes('text/event-stream')
        ? await readAnswerStream(response, onUpdate, onReasoning)
        : (await response.json()).choices?.[0]?.message?.content;
    if (typeof answer !== 'string' || !answer.trim()) throw new Error('回答 API 没有返回文字，请检查模型设置。');
    return answer.trim();
}

async function readAnswerStream(response, onUpdate, onReasoning) {
    const decoder = new TextDecoder();
    let pending = '';
    let answer = '';
    let reasoning = '';
    const consume = line => {
        if (!line.startsWith('data:')) return;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') return;
        const { content: delta, reasoning_content: thought } = JSON.parse(data).choices?.[0]?.delta || {};
        if (typeof thought === 'string' && thought) {
            reasoning += thought;
            onReasoning?.(reasoning);
        }
        if (typeof delta !== 'string' || !delta) return;
        answer += delta;
        onUpdate?.(answer);
    };
    for await (const chunk of response.body) {
        pending += decoder.decode(chunk, { stream: true });
        const lines = pending.split('\n');
        pending = lines.pop();
        for (const line of lines) consume(line);
    }
    consume(pending + decoder.decode());
    return answer;
}

module.exports = { PROVIDERS, configureAnswerApi, answerWithApi };
