const { spawn } = require('node:child_process');
const readline = require('node:readline');
const os = require('node:os');

function openClient(executable, signal, overrides = []) {
    const env = { ...process.env };
    for (const key of ['OPENAI_API_KEY', 'CODEX_API_KEY', 'OPENAI_BASE_URL']) delete env[key];
    const args = ['app-server', '--listen', 'stdio://', '-c', 'model_provider="openai"'];
    for (const feature of ['shell_tool', 'apps', 'plugins', 'skill_mcp_dependency_install', 'multi_agent', 'multi_agent_v2'])
        args.push('--disable', feature);
    for (const name of overrides) args.push('-c', `mcp_servers.${name}.enabled=false`);
    const child = spawn(executable, args, { cwd: os.tmpdir(), stdio: ['pipe', 'pipe', 'pipe'], env, signal, windowsHide: true });
    let id = 0;
    let error;
    let diagnostics = '';
    const pending = new Map();
    const listeners = new Set();
    const fail = failure => {
        if (error) return;
        error = failure;
        for (const { reject } of pending.values()) reject(error);
        pending.clear();
        for (const listener of listeners) listener(null, error);
        listeners.clear();
    };
    const write = value => {
        if (!error && child.stdin.writable) child.stdin.write(JSON.stringify(value) + '\n');
    };
    child.stdin.on('error', fail);
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', value => (diagnostics = (diagnostics + value).slice(-1200)));
    child.on('error', fail);
    child.on('close', code => fail(new Error(`Codex 流式连接已关闭（${code ?? 'signal'}）：${diagnostics.trim()}`)));
    readline.createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', line => {
        let message;
        try {
            message = JSON.parse(line);
        } catch {
            return;
        }
        if (message.id != null && message.method) {
            write({ id: message.id, error: { code: -32601, message: 'Desknote does not allow tool calls or approvals.' } });
        } else if (message.id != null) {
            const request = pending.get(message.id);
            pending.delete(message.id);
            if (message.error) request?.reject(new Error(message.error.message));
            else request?.resolve(message.result);
        } else {
            for (const listener of listeners) listener(message);
        }
    });
    const client = {
        get closed() {
            return !!error;
        },
        call(method, params) {
            return new Promise((resolve, reject) => {
                if (error) return reject(error);
                const key = ++id;
                const timeout = setTimeout(() => {
                    pending.delete(key);
                    reject(new Error(`Codex ${method} 超时。`));
                }, 30000);
                pending.set(key, {
                    resolve(value) {
                        clearTimeout(timeout);
                        resolve(value);
                    },
                    reject(reason) {
                        clearTimeout(timeout);
                        reject(reason);
                    },
                });
                write({ id: key, method, params });
            });
        },
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        async initialize() {
            await client.call('initialize', {
                clientInfo: { name: 'desknote', version: require('../../package.json').version },
                capabilities: { experimentalApi: true },
            });
            write({ method: 'initialized' });
        },
        close() {
            fail(new Error('Codex 流式连接已关闭。'));
            child.kill('SIGTERM');
            setTimeout(() => {
                if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
            }, 2000).unref();
        },
    };
    return client;
}

async function connect(executable, signal) {
    signal?.throwIfAborted();
    let client = openClient(executable, signal);
    try {
        const enabledMcp = async () => {
            await client.initialize();
            const { config } = await client.call('config/read', { includeLayers: false });
            if (config.model_provider !== 'openai') throw new Error('订阅模式只允许官方 OpenAI 模型。');
            return Object.entries(config.mcp_servers || {})
                .filter(([, server]) => server.enabled !== false)
                .map(([name]) => name);
        };
        const enabled = await enabledMcp();
        // TOML table overrides merge. Explicitly disable inherited tools before starting any turn.
        if (enabled.length) {
            if (enabled.some(name => !/^[A-Za-z0-9_-]+$/.test(name))) throw new Error('无法安全禁用 Codex 的外部 MCP 工具，未发送请求。');
            client.close();
            client = openClient(executable, signal, enabled);
            if ((await enabledMcp()).length) throw new Error('无法禁用 Codex 的外部 MCP 工具，未发送请求。');
        }
        return client;
    } catch (error) {
        client.close();
        throw error;
    }
}

async function listModels(client) {
    const models = [];
    let cursor = null;
    do {
        const page = await client.call('model/list', { limit: 40, cursor, includeHidden: false });
        for (const model of page.data) {
            if (model.hidden || !model.inputModalities?.includes('image') || typeof model.model !== 'string') continue;
            models.push({
                id: model.model,
                name: model.displayName || model.model,
                default: model.isDefault === true,
                defaultEffort: model.defaultReasoningEffort,
                efforts: (model.supportedReasoningEfforts || []).map(item => item.reasoningEffort),
                fast: (model.serviceTiers || []).some(tier => tier.id === 'priority' || tier.id === 'fast'),
            });
        }
        cursor = page.nextCursor;
    } while (cursor);
    return models;
}

function selectModel(models, { subscriptionModel, subscriptionReasoning, subscriptionFast }) {
    const model =
        subscriptionModel && subscriptionModel !== 'auto'
            ? models.find(entry => entry.id === subscriptionModel)
            : models.find(entry => entry.default) || models[0];
    if (!model) throw new Error('此订阅模型不可用或不支持截图。请到通用设置选择其他模型。');
    const effort = model.efforts.includes(subscriptionReasoning) ? subscriptionReasoning : model.defaultEffort;
    return { model: model.id, effort, serviceTierForTurn: subscriptionFast === true && model.fast ? 'priority' : 'default' };
}

async function prepareTurn(client, { cwd, settings, models }) {
    const { model, effort, serviceTierForTurn } = selectModel(models, settings);
    const { thread } = await client.call('thread/start', { cwd, model, approvalPolicy: 'never', sandbox: 'read-only', ephemeral: true });
    return { threadId: thread.id, effort, serviceTierForTurn };
}

function discardTurn(client, threadId) {
    return client.call('thread/unsubscribe', { threadId }).catch(() => {});
}

async function streamAnswer(client, { cwd, input, settings, models, onUpdate, prepared, signal, onSubmitted = () => {} }) {
    const { threadId, effort, serviceTierForTurn } = prepared || (await prepareTurn(client, { cwd, settings, models }));
    signal?.throwIfAborted();
    const answers = new Map();
    const render = () => [...answers.values()].join('\n\n').trim();
    let timeout;
    let unsubscribe, onAbort;
    let completed = false;
    try {
        const done = new Promise((resolve, reject) => {
            onAbort = () => reject(signal.reason);
            signal?.addEventListener('abort', onAbort, { once: true });
            timeout = setTimeout(() => reject(new Error('GPT 订阅回答超时，请重试。')), 180000);
            unsubscribe = client.subscribe((message, error) => {
                if (error) return reject(error);
                const { method, params } = message;
                if (params?.threadId !== threadId) return;
                if (method === 'item/agentMessage/delta' && typeof params.delta === 'string' && params.delta) {
                    answers.set(params.itemId, (answers.get(params.itemId) || '') + params.delta);
                    const text = render();
                    if (text) onUpdate(text);
                } else if (method === 'item/completed' && params.item?.type === 'agentMessage') {
                    const hadVisibleText = !!render();
                    answers.set(params.item.id, params.item.text);
                    if (!hadVisibleText && render()) onUpdate(render());
                } else if (method === 'turn/completed') {
                    if (params.turn.status !== 'completed') reject(new Error(params.turn.error?.message || 'GPT 回答未完成。'));
                    else resolve(render());
                }
            });
        });
        const started = client.call('turn/start', { threadId, effort, serviceTierForTurn, input });
        onSubmitted();
        const [, answer] = await Promise.all([started, done]);
        completed = true;
        if (!answer) throw new Error('GPT 返回了空答案，请检查订阅额度和登录状态。');
        return answer;
    } finally {
        clearTimeout(timeout);
        if (onAbort) signal?.removeEventListener('abort', onAbort);
        unsubscribe?.();
        if (completed) void discardTurn(client, threadId);
        else client.close();
    }
}

module.exports = { connect, listModels, prepareTurn, discardTurn, streamAnswer };
