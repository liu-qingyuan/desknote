// The renderer only sees these application fields; the storage module keeps its existing on-disk format.
const { isUiScale, isUiTextAlpha, isUiTextColor } = require('./interface-appearance');
const text = value => typeof value === 'string';
const flag = value => typeof value === 'boolean';
const number = value => Number.isFinite(value);
const record = value => Object.prototype.toString.call(value) === '[object Object]';
const configFields = {
    onboarded: flag,
    layout: text,
    geminiLiveModel: text,
    groqModel: text,
    groqImageModel: text,
    disableGroqThinking: flag,
};
const preferenceFields = Object.fromEntries(
    (
        'sessionPurpose interviewPrompt writtenPrompt personalBackground targetCompany targetRole companyBackground customPrompt ' +
        'providerMode selectedProfile selectedLanguage uiLanguage asrLanguage microphoneDeviceId speechOutputDeviceId microphoneProcessing selectedScreenshotInterval ' +
        'selectedImageQuality audioMode subscriptionAudioMode localLlmModel whisperModel subscriptionModel subscriptionReasoning theme ' +
        'speechProvider bailianWsUrl bailianModel tencentEngineModel windowsQwenExecutable windowsQwenModelsDir ' +
        'answerMode answerApiBaseUrl answerApiModel answerApiImageModel answerApiClaudeModel'
    )
        .split(' ')
        .map(key => [key, text])
);
Object.assign(preferenceFields, {
    fontSize: value => number(value) || text(value),
    backgroundTransparency: number,
    uiScale: isUiScale,
    uiTextColor: isUiTextColor,
    uiTextAlpha: isUiTextAlpha,
    questionThumbnails: flag,
    interfaceMode: value => value === 'professional' || value === 'simple',
    googleSearchEnabled: flag,
    subscriptionFast: flag,
    nonFocusableSession: flag,
    overlayDisplayId: value => value === null || Number.isInteger(value),
    macOSAudioCapture: value => value === 'loopback' || value === 'systemAudioDump',
    interviewThinking: flag,
    writtenThinking: flag,
    codeFollow: flag,
    englishInterview: flag,
    hideCandidateTranscript: flag,
    answerApiProvider: value => value === 'deepseek' || value === 'claude',
    answerContextTurns: value => Number.isInteger(value) && value >= 0 && value <= 50,
});
const sessionId = value => text(value) && /^\d{1,16}(?:-import-\d{1,8})?$/.test(value);
const sessionFields = { createdAt: number, lastUpdated: number, profile: text, customPrompt: text };
const imageNames = value =>
    Array.isArray(value) && value.length <= 8 && value.every(name => text(name) && /^\d{1,16}-\d{1,2}\.(?:png|jpg)$/.test(name));
const conversationFields = { timestamp: number, transcription: text, ai_response: text, source: text, images: imageNames };
const screenFields = { timestamp: number, prompt: text, response: text, model: text };
const project = (data, fields) =>
    Object.fromEntries(
        Object.entries(fields)
            .filter(([k, valid]) => Object.hasOwn(data, k) && valid(data[k]))
            .map(([k]) => [k, data[k]])
    );
const keyValue = (fields, key, value) => text(key) && Object.hasOwn(fields, key) && fields[key](value);
const error = message => ({ success: false, error: message });
const invalid = () => error('无效的设置或历史记录请求。');
const success = data => ({ success: true, data });
const written = saved => (saved === true ? { success: true } : error('无法保存数据。'));
const rows = (data, fields) => (Array.isArray(data) ? data.filter(record).map(item => project(item, fields)) : []);

const extraCredentials = {
    answerApi: 'answerApiKey',
    bailian: 'bailianApiKey',
    tencentAppId: 'tencentAppId',
    tencentSecretId: 'tencentSecretId',
    tencentSecretKey: 'tencentSecretKey',
};

module.exports = function setupStorageIpcHandlers({ ipcMain, storage, getWindow, getDefaultKeybinds, applyKeybinds, onPreferenceUpdated }) {
    const handlers = {
        'get-config': () => success(project(storage.getConfig(), configFields)),
        'update-config': (key, value) => (keyValue(configFields, key, value) ? written(storage.updateConfig(key, value)) : invalid()),
        'get-preferences': () => success(project(storage.getPreferences(), preferenceFields)),
        'update-preference': (key, value) => {
            if (!keyValue(preferenceFields, key, value)) return invalid();
            const saved = written(storage.updatePreference(key, value));
            if (saved.success) onPreferenceUpdated?.(key, value);
            return saved;
        },
        'get-keybinds': () => {
            const saved = storage.getKeybinds();
            return success(record(saved) ? project(saved, shortcutFields()) : null);
        },
        'set-keybinds': value => {
            if (value !== null && !record(value)) return invalid();
            const fields = shortcutFields();
            if (value && Object.entries(value).some(([key, shortcut]) => !keyValue(fields, key, shortcut))) return invalid();
            const saved = written(storage.setKeybinds(value));
            if (saved.success) applyKeybinds(value ?? getDefaultKeybinds());
            return saved;
        },
        'credential-status': () => {
            const keys = storage.getCredentials();
            return success({
                gemini: configured(keys.apiKey),
                groq: configured(keys.groqApiKey),
                ...Object.fromEntries(Object.entries(extraCredentials).map(([provider, key]) => [provider, configured(keys[key])])),
            });
        },
        'set-credential': (provider, value) => {
            if (!text(value) || value.length > 4096) return invalid();
            const key = value.trim();
            let result;
            if (provider === 'gemini') result = storage.setApiKey(key);
            else if (provider === 'groq') result = storage.setGroqApiKey(key);
            else if (text(provider) && Object.hasOwn(extraCredentials, provider))
                result = storage.setCredentials({ [extraCredentials[provider]]: key });
            else return invalid();
            const saved = written(result);
            return saved.success ? { ...saved, configured: configured(value) } : saved;
        },
        'get-all-sessions': () =>
            success(
                storage
                    .getAllSessions()
                    .filter(item => sessionId(item.sessionId))
                    .map(item => ({
                        sessionId: item.sessionId,
                        ...project(item, {
                            createdAt: number,
                            lastUpdated: number,
                            profile: text,
                            messageCount: number,
                            screenAnalysisCount: number,
                        }),
                    }))
            ),
        'get-session': id => {
            if (!sessionId(id)) return invalid();
            const session = storage.getSession(id);
            if (!record(session)) return success(null);
            return success({
                sessionId: id,
                ...project(session, sessionFields),
                conversationHistory: rows(session.conversationHistory, conversationFields),
                screenAnalysisHistory: rows(session.screenAnalysisHistory, screenFields),
            });
        },
        'get-session-image': (id, name) => (sessionId(id) && text(name) ? success(storage.getSessionImage(id, name)) : invalid()),
        'save-session': (id, data) => {
            if (!sessionId(id) || !record(data)) return invalid();
            const clean = project(data, { profile: text, customPrompt: text });
            for (const [key, fields] of [
                ['conversationHistory', conversationFields],
                ['screenAnalysisHistory', screenFields],
            ]) {
                if (!Object.hasOwn(data, key)) continue;
                if (!Array.isArray(data[key])) return invalid();
                clean[key] = rows(data[key], fields);
            }
            if (!Object.keys(clean).length) return invalid();
            return written(storage.saveSession(id, clean));
        },
        'delete-all-sessions': () => written(storage.deleteAllSessions()),
        'clear-all': () => written(storage.clearAllData()),
    };
    const configured = key => text(key) && !!key.trim();
    const shortcutFields = () => Object.fromEntries(Object.keys(getDefaultKeybinds()).map(key => [key, value => text(value) && value.length <= 100]));

    for (const [channel, handle] of Object.entries(handlers)) {
        ipcMain.handle('storage:' + channel, (event, ...args) => {
            const contents = getWindow()?.webContents;
            if (!contents || event.sender !== contents || !event.senderFrame || event.senderFrame !== contents.mainFrame)
                return error('无权访问应用设置或历史。');
            try {
                return handle(...args);
            } catch (failure) {
                console.error('Storage operation failed:', channel, failure);
                return error('应用无法完成设置或历史记录操作。');
            }
        });
    }
};
