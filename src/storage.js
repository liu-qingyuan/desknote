const fs = require('fs');
const path = require('path');
const os = require('os');

const CONFIG_VERSION = 1;

// Default values
const DEFAULT_CONFIG = {
    configVersion: CONFIG_VERSION,
    onboarded: false,
    layout: 'normal',
    teleprompterPort: 8765,
    teleprompterToken: '',
    // 手机提词服务默认随 app 启动；用户手动点「停止」后记为 false，下次启动不再自动起。
    teleprompterEnabled: true,
    geminiLiveModel: 'gemini-3.1-flash-live-preview',
    groqModel: 'qwen/qwen3.6-27b',
    groqImageModel: 'qwen/qwen3.6-27b',
    disableGroqThinking: true,
};

const DEFAULT_CREDENTIALS = {
    apiKey: '',
    answerApiKey: '',
    bailianApiKey: '',
    tencentAppId: '',
    tencentSecretId: '',
    tencentSecretKey: '',
    groqApiKey: '',
};

const { DEFAULT_PURPOSE_PROMPTS, getPurposePrompt } = require('./utils/session-purpose');

const DEFAULT_PREFERENCES = {
    showMenuBarIcon: true,
    // Live view with click-through on does not take keyboard focus (WS_EX_NOACTIVATE on Windows); see applyWindowFocusability in utils/window.js.
    nonFocusableSession: true,
    // Display the main window is placed on (Electron display.id); null = system default. See utils/window.js.
    overlayDisplayId: null,
    // macOS system audio: 'loopback' = Electron getDisplayMedia (ScreenCaptureKit); 'systemAudioDump' = legacy bundled binary.
    macOSAudioCapture: 'loopback',
    sessionPurpose: 'interview',
    speechProvider: 'local',
    bailianWsUrl: 'wss://dashscope.aliyuncs.com/api-ws/v1/inference',
    bailianModel: 'fun-asr-realtime-2026-02-28',
    tencentEngineModel: '16k_zh',
    windowsQwenExecutable: '',
    windowsQwenModelsDir: '',
    answerMode: 'codex',
    answerApiBaseUrl: 'https://api.deepseek.com',
    answerApiModel: 'deepseek-flash',
    answerApiImageModel: '',
    // 'deepseek' = OpenAI-compatible /chat/completions (fields above); 'claude' = `cage claude -p` through Claude-Cage, no key.
    answerApiProvider: 'deepseek',
    // A Claude Code model alias (sonnet / opus / haiku / fable) or a full model id.
    answerApiClaudeModel: 'sonnet',
    // DeepSeek-style reasoning for the compatible API, chosen separately per session purpose.
    interviewThinking: false,
    writtenThinking: true,
    // Code input follow (ticket #5): auto-highlight the answer's current code line as the user types.
    codeFollow: true,
    // 英文面试模式：回答分中英两段，TTS 只播英文部分。
    englishInterview: false,
    // 隐藏我自己的转写：识别仍在后台跑、仍作上下文，只是不显示 source 为 mic 的转写气泡。
    hideCandidateTranscript: false,
    answerContextTurns: 3,
    knowledgeDir: '',

    interviewPrompt: DEFAULT_PURPOSE_PROMPTS.interview,
    writtenPrompt: DEFAULT_PURPOSE_PROMPTS.written,
    personalBackground: '',
    targetCompany: '',
    targetRole: '',
    companyBackground: '',
    customPrompt: '',
    providerMode: 'subscription',
    selectedProfile: 'interview',
    selectedLanguage: 'cmn-CN',
    uiLanguage: 'zh-CN',
    asrLanguage: 'auto',
    microphoneDeviceId: '',
    // 悬停读单词的输出设备；'' = 跟随系统默认输出。
    speechOutputDeviceId: '',
    microphoneProcessing: 'communications',
    selectedScreenshotInterval: '5',
    selectedImageQuality: 'medium',
    advancedMode: false,
    audioMode: 'speaker_only',
    subscriptionAudioMode: 'files_only',
    fontSize: 'medium',
    backgroundTransparency: 0.8,
    // Whole-interface zoom (renderer root style.zoom), 0.8–1.3; independent of fontSize, which only scales responses.
    uiScale: 1,
    // Interface text color (--text-primary): null follows the theme; a picked '#rrggbb' overrides it until the theme changes.
    uiTextColor: null,
    // Interface text opacity, 0.1–1; 1 leaves the color opaque.
    uiTextAlpha: 1,
    // Written-mode screenshot list: false shows '图片一…' text chips, true shows image thumbnails.
    questionThumbnails: false,
    // Assistant view density: 'professional' shows every control; 'simple' shows only the answer and screenshot chips.
    interfaceMode: 'professional',
    googleSearchEnabled: false,
    localLlmModel: 'unsloth/Qwen3.5-4B-GGUF:Q4_K_M',
    whisperModel: 'tiny.en',
    voxtModelDirectory: path.join(os.homedir(), 'work/desknote/work/mlx-community_Qwen3-ASR-1.7B-6bit'),
    voxtAsrExecutable: '/Applications/Voxt.app/Contents/Resources/OmniRuntime/bin/qwen3_asr_server',
    codexExecutable: '',
    subscriptionModel: 'auto',
    subscriptionReasoning: 'low',
    subscriptionFast: false,
};

const DEFAULT_KEYBINDS = null; // null means use system defaults

const DEFAULT_LIMITS = {
    data: [], // Array of { date: 'YYYY-MM-DD', flash: { count }, flashLite: { count }, groq: { 'qwen3-32b': { chars, limit }, 'gpt-oss-120b': { chars, limit }, 'gpt-oss-20b': { chars, limit } }, gemini: { 'gemma-4-26b-a4b-it': { chars } } }
};

// Get the config directory path based on OS
function getConfigDir() {
    const platform = os.platform();
    let configDir;

    if (platform === 'win32') {
        configDir = path.join(os.homedir(), 'AppData', 'Roaming', 'desknote-config');
    } else if (platform === 'darwin') {
        configDir = path.join(os.homedir(), 'Library', 'Application Support', 'desknote-config');
    } else {
        configDir = path.join(os.homedir(), '.config', 'desknote-config');
    }

    return configDir;
}

// File paths
function getConfigPath() {
    return path.join(getConfigDir(), 'config.json');
}

function getCredentialsPath() {
    return path.join(getConfigDir(), 'credentials.json');
}

function getPreferencesPath() {
    return path.join(getConfigDir(), 'preferences.json');
}

function getKeybindsPath() {
    return path.join(getConfigDir(), 'keybinds.json');
}

function getLimitsPath() {
    return path.join(getConfigDir(), 'limits.json');
}

function getHistoryDir() {
    return path.join(getConfigDir(), 'history');
}

// Helper to read JSON file safely
function readJsonFile(filePath, defaultValue) {
    try {
        if (fs.existsSync(filePath)) {
            const data = fs.readFileSync(filePath, 'utf8');
            return JSON.parse(data);
        }
    } catch (error) {
        console.warn(`Error reading ${filePath}:`, error.message);
    }
    return defaultValue;
}

// Helper to write JSON file safely
function writeJsonFile(filePath, data) {
    try {
        const dir = path.dirname(filePath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
        return true;
    } catch (error) {
        console.error(`Error writing ${filePath}:`, error.message);
        return false;
    }
}

// Check if we need to reset (no configVersion or wrong version)
function needsReset() {
    const configPath = getConfigPath();
    if (!fs.existsSync(configPath)) {
        return true;
    }

    try {
        const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        return !config.configVersion || config.configVersion !== CONFIG_VERSION;
    } catch {
        return true;
    }
}

// Wipe and reinitialize the config directory
function resetConfigDir() {
    const configDir = getConfigDir();

    console.log('Resetting config directory...');

    // Remove existing directory if it exists
    if (fs.existsSync(configDir)) {
        fs.rmSync(configDir, { recursive: true, force: true });
    }

    // Create fresh directory structure
    fs.mkdirSync(configDir, { recursive: true });
    fs.mkdirSync(getHistoryDir(), { recursive: true });

    // Initialize with defaults
    writeJsonFile(getConfigPath(), DEFAULT_CONFIG);
    writeJsonFile(getCredentialsPath(), DEFAULT_CREDENTIALS);
    writeJsonFile(getPreferencesPath(), DEFAULT_PREFERENCES);

    console.log('Config directory initialized with defaults');
}

// Initialize storage - call this on app startup
function initializeStorage() {
    fs.mkdirSync(getHistoryDir(), { recursive: true });
    if (needsReset()) setConfig({});
    if (process.platform === 'win32') migrateWindowsConfig();
}

// ============ CONFIG ============

function getConfig() {
    const saved = readJsonFile(getConfigPath(), {});
    return { ...DEFAULT_CONFIG, ...saved };
}

function setConfig(config) {
    const current = getConfig();
    const updated = { ...current, ...config, configVersion: CONFIG_VERSION };
    return writeJsonFile(getConfigPath(), updated);
}

function updateConfig(key, value) {
    const config = getConfig();
    config[key] = value;
    return writeJsonFile(getConfigPath(), config);
}

// ============ CREDENTIALS ============

function getCredentials() {
    return readJsonFile(getCredentialsPath(), DEFAULT_CREDENTIALS);
}

function setCredentials(credentials) {
    const current = getCredentials();
    const updated = { ...current, ...credentials };
    return writeJsonFile(getCredentialsPath(), updated);
}

function getApiKey() {
    return getCredentials().apiKey || '';
}

function setApiKey(apiKey) {
    return setCredentials({ apiKey });
}

function getGroqApiKey() {
    return getCredentials().groqApiKey || '';
}

function setGroqApiKey(groqApiKey) {
    return setCredentials({ groqApiKey });
}

// ============ PREFERENCES ============

function getPreferences() {
    const saved = readJsonFile(getPreferencesPath(), {});
    const preferences = { ...DEFAULT_PREFERENCES, ...saved };
    for (const purpose of ['interview', 'written']) {
        const key = purpose + 'Prompt';
        const saved = preferences[key];
        const effective = getPurposePrompt({ sessionPurpose: purpose, [key]: saved });
        if (effective === DEFAULT_PURPOSE_PROMPTS[purpose]) preferences[key] = effective;
    }
    const legacyWhisperModels = {
        'Xenova/whisper-tiny': 'tiny.en',
        'Xenova/whisper-base': 'base.en',
        'Xenova/whisper-small': 'small.en',
    };

    preferences.whisperModel = legacyWhisperModels[preferences.whisperModel] || preferences.whisperModel;
    return preferences;
}

function setPreferences(preferences) {
    const current = getPreferences();
    const updated = { ...current, ...preferences };
    return writeJsonFile(getPreferencesPath(), updated);
}

function updatePreference(key, value) {
    const preferences = getPreferences();
    preferences[key] = value;
    return writeJsonFile(getPreferencesPath(), preferences);
}

// ============ KEYBINDS ============

function getKeybinds() {
    return readJsonFile(getKeybindsPath(), DEFAULT_KEYBINDS);
}

function setKeybinds(keybinds) {
    return writeJsonFile(getKeybindsPath(), keybinds);
}

// ============ LIMITS (Rate Limiting) ============

function getLimits() {
    return readJsonFile(getLimitsPath(), DEFAULT_LIMITS);
}

function setLimits(limits) {
    return writeJsonFile(getLimitsPath(), limits);
}

function getTodayDateString() {
    const now = new Date();
    return now.toISOString().split('T')[0]; // YYYY-MM-DD
}

function getTodayLimits() {
    const limits = getLimits();
    const today = getTodayDateString();

    // Find today's entry
    const todayEntry = limits.data.find(entry => entry.date === today);

    if (todayEntry) {
        // ensure new fields exist
        if (!todayEntry.groq) {
            todayEntry.groq = {
                'qwen3-32b': { chars: 0, limit: 1500000 },
                'gpt-oss-120b': { chars: 0, limit: 600000 },
                'gpt-oss-20b': { chars: 0, limit: 600000 },
                'kimi-k2-instruct': { chars: 0, limit: 600000 },
            };
        }
        if (!todayEntry.gemini) {
            todayEntry.gemini = {
                'gemma-4-26b-a4b-it': { chars: 0 },
            };
        }
        setLimits(limits);
        return todayEntry;
    }

    // No entry for today - clean old entries and create new one
    limits.data = limits.data.filter(entry => entry.date === today);
    const newEntry = {
        date: today,
        flash: { count: 0 },
        flashLite: { count: 0 },
        groq: {
            'qwen3-32b': { chars: 0, limit: 1500000 },
            'gpt-oss-120b': { chars: 0, limit: 600000 },
            'gpt-oss-20b': { chars: 0, limit: 600000 },
            'kimi-k2-instruct': { chars: 0, limit: 600000 },
        },
        gemini: {
            'gemma-4-26b-a4b-it': { chars: 0 },
        },
    };
    limits.data.push(newEntry);
    setLimits(limits);

    return newEntry;
}

function incrementLimitCount(model) {
    const limits = getLimits();
    const today = getTodayDateString();

    // Find or create today's entry
    let todayEntry = limits.data.find(entry => entry.date === today);

    if (!todayEntry) {
        // Clean old entries and create new one
        limits.data = [];
        todayEntry = {
            date: today,
            flash: { count: 0 },
            flashLite: { count: 0 },
        };
        limits.data.push(todayEntry);
    } else {
        // Clean old entries, keep only today
        limits.data = limits.data.filter(entry => entry.date === today);
    }

    // Increment the appropriate model count
    if (model === 'gemini-2.5-flash') {
        todayEntry.flash.count++;
    } else if (model === 'gemini-2.5-flash-lite') {
        todayEntry.flashLite.count++;
    }

    setLimits(limits);
    return todayEntry;
}

function incrementCharUsage(provider, model, charCount) {
    getTodayLimits();

    const limits = getLimits();
    const today = getTodayDateString();
    const todayEntry = limits.data.find(entry => entry.date === today);

    if (todayEntry[provider] && todayEntry[provider][model]) {
        todayEntry[provider][model].chars += charCount;
        setLimits(limits);
    }

    return todayEntry;
}

function getAvailableModel() {
    const todayLimits = getTodayLimits();

    // RPD limits: flash = 20, flash-lite = 20
    // After both exhausted, fall back to flash (for paid API users)
    if (todayLimits.flash.count < 20) {
        return 'gemini-2.5-flash';
    } else if (todayLimits.flashLite.count < 20) {
        return 'gemini-2.5-flash-lite';
    }

    return 'gemini-2.5-flash'; // Default to flash for paid API users
}

function getModelForToday() {
    const todayEntry = getTodayLimits();
    const groq = todayEntry.groq;

    if (groq['gpt-oss-120b'].chars < groq['gpt-oss-120b'].limit) {
        return 'openai/gpt-oss-120b';
    }
    if (groq['gpt-oss-20b'].chars < groq['gpt-oss-20b'].limit) {
        return 'openai/gpt-oss-20b';
    }
    if (groq['kimi-k2-instruct'].chars < groq['kimi-k2-instruct'].limit) {
        return 'moonshotai/kimi-k2-instruct';
    }

    // All limits exhausted
    return null;
}

// ============ HISTORY ============

function getSessionPath(sessionId) {
    return path.join(getHistoryDir(), `${sessionId}.json`);
}

function saveSession(sessionId, data) {
    const sessionPath = getSessionPath(sessionId);

    // Load existing session to preserve metadata
    const existingSession = readJsonFile(sessionPath, null);

    const sessionData = {
        sessionId,
        createdAt: existingSession?.createdAt || parseInt(sessionId),
        lastUpdated: Date.now(),
        // Profile context - set once when session starts
        profile: data.profile || existingSession?.profile || null,
        customPrompt: data.customPrompt || existingSession?.customPrompt || null,
        // Conversation data
        conversationHistory: data.conversationHistory || existingSession?.conversationHistory || [],
        screenAnalysisHistory: data.screenAnalysisHistory || existingSession?.screenAnalysisHistory || [],
    };
    return writeJsonFile(sessionPath, sessionData);
}

function getSession(sessionId) {
    return readJsonFile(getSessionPath(sessionId), null);
}

// A session's screenshots live in history/<sessionId>/ and are removed together with the session.
const SESSION_IMAGE_NAME = /^\d{1,16}-\d{1,2}\.(?:png|jpg)$/;

function getSessionImageDir(sessionId) {
    return path.join(getHistoryDir(), String(sessionId));
}

// Writes PNG/JPEG buffers and returns the stored names, in order, for the turn that used them.
function saveSessionImages(sessionId, images) {
    const dir = getSessionImageDir(sessionId);
    fs.mkdirSync(dir, { recursive: true });
    const stamp = Date.now();
    return images.map((image, index) => {
        const name = `${stamp}-${index + 1}.${image[0] === 0x89 ? 'png' : 'jpg'}`;
        fs.writeFileSync(path.join(dir, name), image);
        return name;
    });
}

// Returns a data URL for display, or null when the name is invalid or the file is gone.
function getSessionImage(sessionId, name) {
    if (typeof name !== 'string' || !SESSION_IMAGE_NAME.test(name)) return null;
    try {
        const data = fs.readFileSync(path.join(getSessionImageDir(sessionId), name));
        return `data:image/${name.endsWith('.png') ? 'png' : 'jpeg'};base64,${data.toString('base64')}`;
    } catch {
        return null;
    }
}

function getAllSessions() {
    const historyDir = getHistoryDir();

    try {
        if (!fs.existsSync(historyDir)) {
            return [];
        }

        const files = fs
            .readdirSync(historyDir)
            .filter(f => f.endsWith('.json'))
            .sort((a, b) => {
                // Sort by timestamp descending (newest first)
                const tsA = parseInt(a.replace('.json', ''));
                const tsB = parseInt(b.replace('.json', ''));
                return tsB - tsA;
            });

        return files
            .map(file => {
                const sessionId = file.replace('.json', '');
                const data = readJsonFile(path.join(historyDir, file), null);
                if (data) {
                    return {
                        sessionId,
                        createdAt: data.createdAt,
                        lastUpdated: data.lastUpdated,
                        messageCount: data.conversationHistory?.length || 0,
                        screenAnalysisCount: data.screenAnalysisHistory?.length || 0,
                        profile: data.profile || null,
                        customPrompt: data.customPrompt || null,
                    };
                }
                return null;
            })
            .filter(Boolean);
    } catch (error) {
        console.error('Error reading sessions:', error.message);
        return [];
    }
}

function deleteSession(sessionId) {
    const sessionPath = getSessionPath(sessionId);
    try {
        fs.rmSync(getSessionImageDir(sessionId), { recursive: true, force: true });
        if (fs.existsSync(sessionPath)) {
            fs.unlinkSync(sessionPath);
            return true;
        }
    } catch (error) {
        console.error('Error deleting session:', error.message);
    }
    return false;
}

function deleteAllSessions() {
    const historyDir = getHistoryDir();
    try {
        if (fs.existsSync(historyDir)) {
            for (const entry of fs.readdirSync(historyDir, { withFileTypes: true })) {
                const target = path.join(historyDir, entry.name);
                if (entry.isDirectory() && /^\d{1,16}(?:-import-\d{1,8})?$/.test(entry.name)) fs.rmSync(target, { recursive: true, force: true });
                else if (entry.name.endsWith('.json')) fs.unlinkSync(target);
            }
        }
        return true;
    } catch (error) {
        console.error('Error deleting all sessions:', error.message);
        return false;
    }
}

// ============ CLEAR ALL DATA ============

function clearAllData() {
    resetConfigDir();
    if (process.platform === 'win32') return setConfig({ importedWindowsProfile: true });
    return true;
}

function migrateWindowsConfig() {
    const legacy = path.join(path.dirname(getConfigDir()), 'offer-hunter-config');
    if (!fs.existsSync(legacy) || getConfig().importedWindowsProfile) return;
    const config = readJsonFile(path.join(legacy, 'config.json'), {}) || {};
    const credentials = readJsonFile(path.join(legacy, 'credentials.json'), {}) || {};
    const preferences = readJsonFile(path.join(legacy, 'preferences.json'), {}) || {};
    const saved = readJsonFile(getPreferencesPath(), {}) || {};
    const migrated = {
        speechProvider: config.asrProvider,
        bailianWsUrl: config.bailianWsUrl,
        bailianModel: config.bailianModel,
        tencentEngineModel: config.tencentEngineModel,
        windowsQwenExecutable: config.localAsrEnginePath,
        windowsQwenModelsDir: config.localAsrModelsDir,
        answerMode: config.chatProvider === 'api' ? 'api' : undefined,
        answerApiBaseUrl: config.chatBaseUrl,
        answerApiModel: config.deepseekModel,
        answerApiImageModel: config.deepseekModel,
        answerContextTurns: Number.isInteger(preferences.chatContextTurns) ? Math.min(50, Math.max(0, preferences.chatContextTurns)) : undefined,
        subscriptionAudioMode:
            ['bailian', 'tencent'].includes(config.asrProvider) && (!preferences.captureAudioMode || preferences.captureAudioMode === 'files_only')
                ? 'speaker_only'
                : preferences.captureAudioMode,
        asrLanguage: { zh: 'Chinese', en: 'English' }[config.asrProvider === 'bailian' ? config.bailianLanguage : config.localAsrLanguage],
        uiLanguage: preferences.uiLanguage === 'en-US' ? 'en' : 'zh-CN',
        customPrompt: preferences.customPrompt,
        knowledgeDir: preferences.knowledgeDir,
    };
    if (!writeJsonFile(getPreferencesPath(), { ...migrated, ...saved })) return;
    const keys = readJsonFile(getCredentialsPath(), {}) || {};
    if (!writeJsonFile(getCredentialsPath(), { ...credentials, answerApiKey: credentials.deepseekApiKey, ...keys })) return;
    const history = path.join(legacy, 'history');
    if (fs.existsSync(history)) {
        for (const name of fs
            .readdirSync(history, { withFileTypes: true })
            .filter(file => file.isFile())
            .map(file => file.name)) {
            if (!/^\d{1,16}\.json$/.test(name)) continue;
            const file = path.join(history, name);
            try {
                if (fs.statSync(file).size <= 10 * 1024 * 1024) importSessionDocument(readJsonFile(file, null), true);
            } catch (error) {
                console.warn('Could not import legacy Windows session:', name, error.message);
            }
        }
    }
    setConfig({ importedWindowsProfile: true });
}

function importSessionDocument(document, skipDuplicates = false) {
    if (!document || typeof document !== 'object' || !Array.isArray(document.conversationHistory)) {
        throw new Error('文件不是可识别的会话历史。');
    }
    const createdAt = Number(document.createdAt ?? document.sessionId);
    if (!Number.isSafeInteger(createdAt) || createdAt < 1 || createdAt > 8640000000000000) {
        throw new Error('会话日期无效。');
    }
    const text = value => (typeof value === 'string' ? value : '');
    const timestamp = value => (Number.isFinite(value) ? value : createdAt);
    const normalize = (items, map) => (Array.isArray(items) ? items.filter(item => item && typeof item === 'object').map(map) : []);
    const conversationHistory = [
        ...normalize(document.conversationHistory, item => ({
            transcription: text(item.transcription),
            ai_response: text(item.ai_response),
            source: text(item.source) || (Array.isArray(document.candidateHistory) ? 'system' : ''),
            timestamp: timestamp(item.timestamp),
            order: item.order,
        })),
        ...normalize(document.candidateHistory, item => ({
            transcription: text(item.text),
            ai_response: '',
            source: 'mic',
            timestamp: timestamp(item.timestamp),
            order: item.order,
        })),
    ].filter(item => item.transcription || item.ai_response);
    if (Array.isArray(document.candidateHistory)) {
        const hasOrder = conversationHistory.every(item => Number.isFinite(item.order));
        conversationHistory.sort((a, b) => (hasOrder ? a.order - b.order : a.timestamp - b.timestamp));
    }
    const screenAnalysisHistory = [
        ...normalize(document.screenAnalysisHistory, item => ({ response: text(item.response), timestamp: timestamp(item.timestamp) })),
        ...normalize(document.detailHistory, item => ({
            response: [text(item.question), text(item.ai_response)].filter(Boolean).join('\n\n'),
            timestamp: timestamp(item.timestamp),
        })),
    ].filter(item => item.response);
    if (!conversationHistory.length && !screenAnalysisHistory.length) throw new Error('会话里没有可导入的记录。');
    const session = {
        createdAt,
        lastUpdated: timestamp(document.lastUpdated),
        profile: text(document.profile),
        customPrompt: text(document.customPrompt),
        conversationHistory,
        screenAnalysisHistory,
    };
    fs.mkdirSync(getHistoryDir(), { recursive: true });
    let sessionId = String(createdAt);
    for (let copy = 1; ; copy++) {
        try {
            fs.writeFileSync(getSessionPath(sessionId), JSON.stringify({ sessionId, ...session }, null, 2), { encoding: 'utf8', flag: 'wx' });
            return;
        } catch (error) {
            if (error.code !== 'EEXIST') throw error;
            if (skipDuplicates && JSON.stringify(getSession(sessionId)) === JSON.stringify({ sessionId, ...session })) return;
            sessionId = `${createdAt}-import-${copy}`;
        }
    }
}

module.exports = {
    importSessionDocument,
    // Initialization
    initializeStorage,
    getConfigDir,

    // Config
    getConfig,
    setConfig,
    updateConfig,

    // Credentials
    getCredentials,
    setCredentials,
    getApiKey,
    setApiKey,
    getGroqApiKey,
    setGroqApiKey,

    // Preferences
    getPreferences,
    setPreferences,
    updatePreference,

    // Keybinds
    getKeybinds,
    setKeybinds,

    // Limits (Rate Limiting)
    getLimits,
    setLimits,
    getTodayLimits,
    incrementLimitCount,
    getAvailableModel,
    incrementCharUsage,
    getModelForToday,

    // History
    saveSession,
    getSession,
    saveSessionImages,
    getSessionImage,
    getAllSessions,
    deleteSession,
    deleteAllSessions,

    // Clear all
    clearAllData,
};
