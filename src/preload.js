const { ipcRenderer, contextBridge } = require('electron');

contextBridge.exposeInMainWorld('deskNoteCapture', {
    submitImage: image => ipcRenderer.invoke('send-image-content', image),
    submitImages: submission => ipcRenderer.invoke('send-images-content', submission),
    captureQuestion: quality => ipcRenderer.invoke('capture-question-screen', { quality }),
    copyText: text => ipcRenderer.invoke('clipboard-write-text', text),
    checkPermissions: () => ipcRenderer.invoke('media-permissions'),
    openPermissionSettings: type => ipcRenderer.invoke('open-media-settings', type),
    requestMicrophonePermission: () => ipcRenderer.invoke('media-access-status', 'microphone', true),
});

function subscribe(channel, callback) {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('deskNoteAudio', {
    startSystemAudio: () => ipcRenderer.invoke('start-macos-audio'),
    stopSystemAudio: () => ipcRenderer.invoke('stop-macos-audio'),
    sendMicrophoneChunk: chunk => ipcRenderer.invoke('send-mic-audio-content', chunk),
    sendSystemAudioChunk: chunk => ipcRenderer.invoke('send-audio-content', chunk),
    reportMicrophoneDiagnostics: snapshot => ipcRenderer.invoke('microphone-diagnostics', snapshot),
    transcribeWav: data => ipcRenderer.invoke('subscription-transcribe-wav', data, true),
    flushSpeech: () => ipcRenderer.invoke('subscription-flush-audio'),
    synthesizeWord: word => ipcRenderer.invoke('synthesize-word', word),
    onTranscript: callback => subscribe('subscription-transcript', callback),
    onAudioLevel: callback => subscribe('subscription-audio-level', callback),
    onLoopbackStop: callback => subscribe('macos-loopback-stop', callback),
});

const readStorage = async (channel, fallback, ...args) => {
    const result = await ipcRenderer.invoke(channel, ...args);
    return result.success ? result.data : fallback;
};
const clearAll = () => ipcRenderer.invoke('storage:clear-all');
contextBridge.exposeInMainWorld('deskNoteStorage', {
    getConfig: () => readStorage('storage:get-config', {}),
    updateConfig: (key, value) => ipcRenderer.invoke('storage:update-config', key, value),
    getPreferences: () => readStorage('storage:get-preferences', {}),
    updatePreference: (key, value) => ipcRenderer.invoke('storage:update-preference', key, value),
    getKeybinds: () => readStorage('storage:get-keybinds', null),
    setKeybinds: keybinds => ipcRenderer.invoke('storage:set-keybinds', keybinds),
    getAppControls: () => ipcRenderer.invoke('get-app-controls'),
    onAppControlsChanged: callback => subscribe('app-controls-changed', callback),
    setMenuBarVisible: visible => ipcRenderer.invoke('set-menu-bar-visible', visible),
    getCredentialStatus: () => readStorage('storage:credential-status', {}),
    setCredential: (provider, value) => ipcRenderer.invoke('storage:set-credential', provider, value),
    importHistory: () => ipcRenderer.invoke('storage:import-history'),
    deleteAllSessions: () => ipcRenderer.invoke('storage:delete-all-sessions'),
    getAllSessions: () => readStorage('storage:get-all-sessions', []),
    getSession: id => readStorage('storage:get-session', null, id),
    getSessionImage: (id, name) => readStorage('storage:get-session-image', null, id, name),
    clearAll,
});

// Persist main-created sessions without exposing a general history writer to the page.
const saveSession = async (id, data) => {
    try {
        const result = await ipcRenderer.invoke('storage:save-session', id, data);
        if (!result.success) console.error('Unable to save session.');
    } catch {
        console.error('Unable to save session.');
    }
};
subscribe('save-conversation-turn', ({ sessionId, fullHistory }) => saveSession(sessionId, { conversationHistory: fullHistory }));
subscribe('save-session-context', ({ sessionId, profile, customPrompt }) => saveSession(sessionId, { profile, customPrompt }));
subscribe('save-screen-analysis', ({ sessionId, fullHistory, profile, customPrompt }) =>
    saveSession(sessionId, { screenAnalysisHistory: fullHistory, profile, customPrompt })
);
subscribe('clear-sensitive-data', () => void clearAll());

const assistantActions = [
    'navigate-previous-response',
    'navigate-next-response',
    'scroll-response-up',
    'scroll-response-down',
    'toggle-session-history',
    'resume-latest-response',
    'scroll-inputs-up',
    'scroll-inputs-down',
    'question-capture-add',
    'question-preview-toggle',
    'question-preview-previous',
    'question-preview-next',
    'question-capture-delete',
    'question-capture-submit',
    'discard-question-round',
];
contextBridge.exposeInMainWorld('deskNoteApp', {
    platform: process.platform,
    getKnowledgeDirectory: () => ipcRenderer.invoke('knowledge:get-directory'),
    chooseKnowledgeDirectory: () => ipcRenderer.invoke('knowledge:choose-directory'),
    clearKnowledgeDirectory: () => ipcRenderer.invoke('knowledge:clear-directory'),
    getVersion: () => ipcRenderer.invoke('get-app-version'),
    getSubscriptionModels: () => ipcRenderer.invoke('subscription-model-list'),
    openWebLink: url => ipcRenderer.invoke('open-external', url),
    minimize: () => ipcRenderer.invoke('window-minimize'),
    toggleVisibility: () => ipcRenderer.invoke('toggle-window-visibility'),
    getDisplays: () => ipcRenderer.invoke('get-displays'),
    quit: () => ipcRenderer.invoke('quit-application'),
    setClickThrough: enabled => ipcRenderer.invoke('set-window-click-through', enabled),
    reportView: view => ipcRenderer.send('view-changed', view),
    getQuestionShortcuts: () => ipcRenderer.invoke('get-question-shortcuts'),
    takeRestartState: () => ipcRenderer.invoke('take-restart-state'),
    onClickThrough: callback => subscribe('click-through-toggled', callback),
    onQuestionShortcuts: callback => subscribe('question-shortcuts-registered', callback),
    getPhoneStatus: () => ipcRenderer.invoke('phone:status'),
    startPhone: () => ipcRenderer.invoke('phone:start'),
    stopPhone: () => ipcRenderer.invoke('phone:stop'),
    renewPhoneCode: () => ipcRenderer.invoke('phone:renew-code'),
    onPhoneEndSession: callback => subscribe('phone-end-session', callback),
    onSessionShortcut: callback => subscribe('session-next-step', callback),
    onAssistantAction: callback => {
        const disposers = assistantActions.map(action => subscribe(action, payload => callback(action, payload)));
        return () => disposers.forEach(dispose => dispose());
    },
});

contextBridge.exposeInMainWorld('deskNoteSession', {
    startGemini: (profile, language) => ipcRenderer.invoke('initialize-gemini', profile, language),
    startCloud: profile => ipcRenderer.invoke('initialize-cloud', profile),
    startSubscription: (options, profile, prompt) => ipcRenderer.invoke('initialize-subscription', options, profile, prompt),
    startLocal: (model, whisperModel, profile, prompt) => ipcRenderer.invoke('initialize-local', model, whisperModel, profile, prompt),
    cancelRequest: (id, sessionRun) => ipcRenderer.invoke('cancel-subscription-request', id, sessionRun),
    cancelInitialization: () => ipcRenderer.invoke('cancel-local-initialization'),
    close: () => ipcRenderer.invoke('close-session'),
    sendText: text => ipcRenderer.invoke('send-text-message', text),
    onPhase: callback => subscribe('subscription-request-phase', callback),
    onStream: callback => subscribe('subscription-response-stream', callback),
    onCodeFollow: callback => subscribe('code-follow', callback),
    onNewResponse: callback => subscribe('new-response', callback),
    onUpdatedResponse: callback => subscribe('update-response', callback),
    onInitializing: callback => subscribe('session-initializing', callback),
    onStatus: callback => subscribe('update-status', callback),
    onReconnectFailed: callback => subscribe('reconnect-failed', callback),
    onWhisperDownloading: callback => subscribe('whisper-downloading', callback),
    onDownloadProgress: callback => subscribe('local-ai-download-progress', callback),
});
