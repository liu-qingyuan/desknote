import { LocalizedElement, setInterfaceLanguage } from '../../utils/localized-element.js';
import { html, css } from '../../assets/lit-core-2.7.4.min.js';
import { MainView } from '../views/MainView.js';
import { CustomizeView } from '../views/CustomizeView.js';
import { HelpView } from '../views/HelpView.js';
import { HistoryView } from '../views/HistoryView.js';
import { AssistantView } from '../views/AssistantView.js';
import { OnboardingView } from '../views/OnboardingView.js';
import { AICustomizeView } from '../views/AICustomizeView.js';
import { FeedbackView } from '../views/FeedbackView.js';

export class DesknoteApp extends LocalizedElement {
    static styles = css`
        * {
            box-sizing: border-box;
            font-family: var(--font);
            margin: 0;
            padding: 0;
            cursor: default;
            user-select: none;
        }

        :host {
            display: block;
            width: 100%;
            /* % follows the window at any interface zoom; vh is multiplied by the zoom and overflowed the window. */
            height: 100%;
            overflow: hidden;
            border-radius: 12px;
            background: var(--bg-app);
            color: var(--text-primary);
        }

        /* ── Full app shell: top bar + sidebar/content ── */

        .app-shell {
            display: flex;
            height: calc(100% - 2px);
            margin: 1px;
            overflow: hidden;
            border: 2px solid rgba(255, 255, 255, 0.18);
            border-radius: 11px;
        }

        .top-drag-bar {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            z-index: 9999;
            display: flex;
            align-items: center;
            height: 38px;
            background: transparent;
        }

        .drag-region {
            flex: 1;
            height: 100%;
            -webkit-app-region: drag;
        }

        .top-drag-bar.hidden {
            display: none;
        }

        .traffic-lights {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 0 var(--space-md);
            height: 100%;
            -webkit-app-region: no-drag;
        }

        .traffic-light {
            width: 12px;
            height: 12px;
            border-radius: 50%;
            border: none;
            cursor: pointer;
            padding: 0;
            transition: opacity 0.15s ease;
        }

        .traffic-light:hover {
            opacity: 0.8;
        }

        .traffic-light.close {
            background: #ff5f57;
        }

        .traffic-light.minimize {
            background: #febc2e;
        }

        .traffic-light.maximize {
            background: #28c840;
        }

        .sidebar {
            width: var(--sidebar-width);
            min-width: var(--sidebar-width);
            background: var(--bg-surface);
            border-right: 1px solid var(--border);
            display: flex;
            flex-direction: column;
            padding: 42px 0 var(--space-md) 0;
            transition:
                width var(--transition),
                min-width var(--transition),
                opacity var(--transition);
        }

        .sidebar.hidden {
            width: 0;
            min-width: 0;
            padding: 0;
            overflow: hidden;
            border-right: none;
            opacity: 0;
        }

        .sidebar-brand {
            padding: var(--space-sm) var(--space-lg);
            padding-top: var(--space-md);
            margin-bottom: var(--space-lg);
        }

        .sidebar-brand h1 {
            font-size: var(--font-size-sm);
            font-weight: var(--font-weight-semibold);
            color: var(--text-primary);
            letter-spacing: -0.01em;
        }

        .sidebar-nav {
            flex: 1;
            display: flex;
            flex-direction: column;
            gap: var(--space-xs);
            padding: 0 var(--space-sm);
            -webkit-app-region: no-drag;
        }

        .nav-item {
            display: flex;
            align-items: center;
            gap: var(--space-sm);
            padding: var(--space-sm) var(--space-md);
            border-radius: var(--radius-md);
            color: var(--text-secondary);
            font-size: var(--font-size-sm);
            font-weight: var(--font-weight-medium);
            cursor: pointer;
            transition:
                color var(--transition),
                background var(--transition);
            border: none;
            background: none;
            width: 100%;
            text-align: left;
        }

        .nav-item:hover {
            color: var(--text-primary);
            background: var(--bg-hover);
        }

        .nav-item.active {
            color: var(--text-primary);
            background: var(--bg-elevated);
        }

        .nav-item svg {
            width: 20px;
            height: 20px;
            flex-shrink: 0;
        }

        .sidebar-footer {
            padding: var(--space-sm);
            margin-top: var(--space-sm);
            -webkit-app-region: no-drag;
        }

        .update-btn {
            display: flex;
            align-items: center;
            gap: var(--space-sm);
            width: 100%;
            padding: var(--space-sm) var(--space-md);
            border-radius: var(--radius-md);
            border: 1px solid rgba(239, 68, 68, 0.2);
            background: rgba(239, 68, 68, 0.08);
            color: var(--danger);
            font-size: var(--font-size-sm);
            font-weight: var(--font-weight-medium);
            cursor: pointer;
            text-align: left;
            transition:
                background var(--transition),
                border-color var(--transition);
            animation: update-wobble 5s ease-in-out infinite;
        }

        .update-btn:hover {
            background: rgba(239, 68, 68, 0.14);
            border-color: rgba(239, 68, 68, 0.35);
        }

        @keyframes update-wobble {
            0%,
            90%,
            100% {
                transform: rotate(0deg);
            }
            92% {
                transform: rotate(-2deg);
            }
            94% {
                transform: rotate(2deg);
            }
            96% {
                transform: rotate(-1.5deg);
            }
            98% {
                transform: rotate(1.5deg);
            }
        }

        .update-btn svg {
            width: 20px;
            height: 20px;
            flex-shrink: 0;
        }

        .version-text {
            font-size: var(--font-size-xs);
            color: var(--text-muted);
            padding: var(--space-xs) var(--space-md);
        }

        /* Narrow window: the sidebar keeps its icons only (labels stay in each button's title). */
        @media (max-width: 600px) {
            .sidebar:not(.hidden) {
                width: var(--sidebar-width-collapsed);
                min-width: var(--sidebar-width-collapsed);
            }
            .sidebar-brand h1,
            .nav-label,
            .version-text {
                display: none;
            }
            .nav-item {
                justify-content: center;
                padding: var(--space-sm);
            }
        }

        /* ── Main content area ── */

        .content {
            flex: 1;
            overflow: hidden;
            display: flex;
            flex-direction: column;
            background: var(--bg-app);
        }

        /* Live mode top bar */
        .live-bar {
            position: relative;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 0 var(--space-md);
            background: var(--bg-surface);
            border-bottom: 1px solid var(--border);
            height: 36px;
            -webkit-app-region: drag;
        }

        /* Simple interface mode: the live bar keeps its frame and the back button only; the request timing row goes too. */
        :host([interface-mode='simple']) .live-bar-center,
        :host([interface-mode='simple']) .live-bar-right,
        :host([interface-mode='simple']) #requestTiming {
            display: none !important;
        }

        .live-bar-left {
            display: flex;
            align-items: center;
            -webkit-app-region: no-drag;
            z-index: 1;
        }

        .live-bar-back {
            display: flex;
            align-items: center;
            justify-content: center;
            color: var(--text-muted);
            cursor: pointer;
            background: none;
            border: none;
            padding: var(--space-xs);
            border-radius: var(--radius-sm);
            transition: color var(--transition);
        }

        .live-bar-back:hover {
            color: var(--text-primary);
        }

        .live-bar-back svg {
            width: 14px;
            height: 14px;
        }

        .live-bar-center {
            display: flex;
            align-items: center;
            gap: 10px;
            min-width: 0;
            overflow: hidden;
            font-size: var(--font-size-xs);
            color: var(--text-muted);
            font-weight: var(--font-weight-medium);
            white-space: nowrap;
            pointer-events: none;
        }

        .live-bar-right {
            display: flex;
            min-width: 0;
            margin-left: auto;
            align-items: center;
            gap: var(--space-md);
            -webkit-app-region: no-drag;
            z-index: 1;
        }

        .live-bar-text {
            font-size: var(--font-size-xs);
            color: var(--text-muted);
            font-family: var(--font-mono);
            white-space: nowrap;
        }

        .live-bar-text.live-status {
            color: #ffffff;
            font-weight: 600;
            max-width: min(34vw / var(--ui-zoom, 1), 420px);
            overflow: hidden;
            text-overflow: ellipsis;
            background: rgba(0, 0, 0, 0.7);
            padding: 3px 6px;
            border-radius: 4px;
        }
        .request-timing {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 6px 16px;
            min-height: 30px;
            padding: 2px var(--space-md);
            background: var(--bg-surface);
            border-bottom: 1px solid var(--border);
            color: #fff;
            font: 12px var(--font-mono);
            -webkit-app-region: no-drag;
        }
        .request-timing button {
            color: inherit;
            background: transparent;
            border: 1px solid var(--border-strong);
            border-radius: 4px;
            cursor: pointer;
            padding: 2px 8px;
        }

        .capture-mode-badge {
            background: rgba(0, 0, 0, 0.7);
            padding: 3px 6px;
            border-radius: 4px;
            color: #ffffff;
            font-weight: 600;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .live-bar-text.clickable {
            cursor: pointer;
            transition: color var(--transition);
        }

        .live-bar-text.clickable:hover {
            color: var(--text-primary);
        }

        /* Content inner */
        .content-inner {
            scroll-padding-top: 38px;
            flex: 1;
            overflow-y: auto;
            overflow-x: hidden;
        }

        .content-inner.live {
            overflow: hidden;
            display: flex;
            flex-direction: column;
        }

        /* Onboarding fills everything */
        .fullscreen {
            position: fixed;
            inset: 0;
            z-index: 100;
            background: var(--bg-app);
        }

        ::-webkit-scrollbar {
            width: 6px;
            height: 6px;
        }

        ::-webkit-scrollbar-track {
            background: transparent;
        }

        ::-webkit-scrollbar-thumb {
            background: var(--border-strong);
            border-radius: 3px;
        }

        ::-webkit-scrollbar-thumb:hover {
            background: #444444;
        }
    `;

    static properties = {
        currentView: { type: String },
        statusText: { type: String },
        startTime: { type: Number },
        isRecording: { type: Boolean },
        sessionActive: { type: Boolean },
        selectedProfile: { type: String },
        selectedLanguage: { type: String },
        responses: { type: Array },
        currentResponseIndex: { type: Number },
        selectedScreenshotInterval: { type: String },
        selectedImageQuality: { type: String },
        layoutMode: { type: String },
        _viewInstances: { type: Object, state: true },
        _isClickThrough: { state: true },
        // Preference interfaceMode ('professional' | 'simple'), reflected so the simple-mode live-bar rules can match
        // :host([interface-mode='simple']).
        interfaceMode: { type: String, reflect: true, attribute: 'interface-mode' },
        _captureModeLabel: { state: true },
        _captureWorkStatus: { state: true },
        _subscriptionRequests: { state: true },
        _lastSubscriptionTiming: { state: true },
        _cancellingRequest: { state: true },
        _awaitingNewResponse: { state: true },
        shouldAnimateResponse: { type: Boolean },
        _storageLoaded: { state: true },
        _updateAvailable: { state: true },
        _whisperDownloading: { state: true },
        _localAiDownloadProgress: { state: true },
        _lastTranscript: { state: true },
        _transcripts: { state: true },
        _responseContexts: { state: true },
        _followLatest: { state: true },
        _audioLevels: { state: true },
        _microphoneCapture: { state: true },
        _activeInputMode: { state: true },
        _answerLanguage: { state: true },
        _asrLanguage: { state: true },
        _hideCandidateTranscript: { state: true },
        _englishInterview: { state: true },
        _speechOutputDeviceId: { state: true },
        _sessionInitializing: { state: true },
    };

    constructor() {
        super();
        this.currentView = 'main';
        this.statusText = '';
        this._captureModeLabel = '';
        this._captureWorkStatus = '';
        this._subscriptionRequests = [];
        this._lastSubscriptionTiming = null;
        this._cancellingRequest = null;
        this.startTime = null;
        this.isRecording = false;
        this.sessionActive = false;
        this.selectedProfile = 'interview';
        this.selectedLanguage = 'cmn-CN';
        this.selectedScreenshotInterval = '5';
        this.selectedImageQuality = 'medium';
        this.layoutMode = 'normal';
        this.responses = [];
        this._lastTranscript = '';
        this._transcripts = [];
        this._responseContexts = [];
        this._pendingResponseContext = null;
        this._subscriptionDraft = null;
        this._resetSubscriptionStreams();
        this._followLatest = true;
        this._audioLevels = {};
        this._microphoneCapture = null;
        this._sessionInitializing = false;
        this._sessionRun = 0;
        this._hideCandidateTranscript = false;
        this._englishInterview = false;
        this._speechOutputDeviceId = '';
        this.currentResponseIndex = -1;
        this._viewInstances = new Map();
        this._isClickThrough = false;
        this.interfaceMode = 'professional';
        this._awaitingNewResponse = false;
        this._currentResponseIsComplete = true;
        this.shouldAnimateResponse = false;
        this._storageLoaded = false;
        this._timerInterval = null;
        this._updateAvailable = false;
        this._whisperDownloading = false;
        this._localAiDownloadProgress = { active: false, label: '', percentage: null };
        this._localVersion = '';

        this._loadFromStorage();
        this._checkForUpdates();
    }

    async _checkForUpdates() {
        try {
            this._localVersion = await desknote.getVersion();
            this.requestUpdate();

            const res = await fetch('https://raw.githubusercontent.com/sohzm/desknote/refs/heads/master/package.json');
            if (!res.ok) return;
            const remote = await res.json();
            const remoteVersion = remote.version;

            const toNum = v => v.split('.').map(Number);
            const [rMaj, rMin, rPatch] = toNum(remoteVersion);
            const [lMaj, lMin, lPatch] = toNum(this._localVersion);

            if (rMaj > lMaj || (rMaj === lMaj && rMin > lMin) || (rMaj === lMaj && rMin === lMin && rPatch > lPatch)) {
                this._updateAvailable = true;
                this.requestUpdate();
            }
        } catch (e) {
            // silently ignore
        }
    }

    async _loadFromStorage() {
        try {
            const [config, prefs] = await Promise.all([desknote.storage.getConfig(), desknote.storage.getPreferences()]);

            this.currentView = 'main';
            this.selectedProfile = prefs.selectedProfile || 'interview';
            this.selectedLanguage = prefs.selectedLanguage || 'cmn-CN';
            setInterfaceLanguage(prefs.uiLanguage || 'zh-CN');
            this.selectedScreenshotInterval = prefs.selectedScreenshotInterval || '5';
            this.selectedImageQuality = prefs.selectedImageQuality || 'medium';
            this.layoutMode = config.layout || 'normal';
            this.interfaceMode = prefs.interfaceMode === 'simple' ? 'simple' : 'professional';

            this._storageLoaded = true;
            this.requestUpdate();
            void this._resumeAfterRestart();
        } catch (error) {
            console.error('Error loading from storage:', error);
            this._storageLoaded = true;
            this.requestUpdate();
        }
    }

    // 由重启快捷键带来的会话：有保存过的记录就接着这场会话（带上历史），否则开一场新会话。
    async _resumeAfterRestart() {
        try {
            const state = await window.deskNoteApp.takeRestartState?.();
            if (!state?.resume) return;
            let resume = null;
            if (state.sessionId) {
                const [prefs, session] = await Promise.all([desknote.storage.getPreferences(), desknote.storage.getSession(state.sessionId)]);
                if (session && prefs.providerMode === 'subscription') resume = { ...session, sessionId: state.sessionId };
            }
            await this.updateComplete;
            await this.handleStart(resume);
        } catch (error) {
            this.setStatus('重启后恢复会话失败：' + error.message);
        }
    }

    connectedCallback() {
        super.connectedCallback();

        this._onMicrophoneCapture = event => {
            this._microphoneCapture = event.detail;
            if (Number.isFinite(event.detail?.rms)) this._audioLevels = { ...this._audioLevels, mic: event.detail.rms };
        };
        window.addEventListener('microphone-capture-state', this._onMicrophoneCapture);
        // Settings broadcasts a mode change; the saved value is read in _loadFromStorage.
        this._interfaceModeChanged = event => {
            this.interfaceMode = event.detail === 'simple' ? 'simple' : 'professional';
        };
        window.addEventListener('interface-mode-changed', this._interfaceModeChanged);
        this._audioSubscriptions = [
            window.deskNoteAudio.onTranscript(data => {
                const item = typeof data === 'string' ? { text: data, source: 'file' } : data;
                if (!item?.text) return;
                this._lastTranscript = item.text;
                this._transcripts = [...this._transcripts, item].slice(-20);
            }),
            window.deskNoteAudio.onAudioLevel(data => {
                if (data && ['mic', 'system'].includes(data.source) && !(data.source === 'mic' && this._microphoneCapture))
                    this._audioLevels = { ...this._audioLevels, [data.source]: data.rms };
            }),
        ];
        const session = window.deskNoteSession;
        this._sessionSubscriptions = [
            session.onPhase(payload => this.applySubscriptionPhase(payload)),
            session.onStream(payload => this.applySubscriptionStream(payload)),
            session.onNewResponse(response => this.addNewResponse(response)),
            session.onInitializing(value => {
                this._sessionInitializing = value;
            }),
            session.onUpdatedResponse(response => this.updateCurrentResponse(response)),
            session.onStatus(status => this.setStatus(status)),
            window.deskNoteApp.onClickThrough(enabled => {
                this._isClickThrough = enabled;
            }),
            session.onReconnectFailed(data => this.addNewResponse(data.message)),
            session.onWhisperDownloading(downloading => {
                this._whisperDownloading = downloading;
            }),
            session.onDownloadProgress(progress => {
                this._localAiDownloadProgress = progress;
            }),
        ];
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        window.removeEventListener('microphone-capture-state', this._onMicrophoneCapture);
        window.removeEventListener('interface-mode-changed', this._interfaceModeChanged);
        for (const unsubscribe of [...(this._audioSubscriptions || []), ...(this._sessionSubscriptions || [])]) unsubscribe();
        this._stopTimer();
    }

    // ── Timer ──

    _startTimer() {
        this._stopTimer();
        if (this.startTime) {
            this._timerInterval = setInterval(() => this.requestUpdate(), 1000);
        }
    }

    _stopTimer() {
        if (this._timerInterval) {
            clearInterval(this._timerInterval);
            this._timerInterval = null;
        }
    }

    getElapsedTime() {
        if (!this.startTime) return '0:00';
        const elapsed = Math.floor((Date.now() - this.startTime) / 1000);
        const h = Math.floor(elapsed / 3600);
        const m = Math.floor((elapsed % 3600) / 60);
        const s = elapsed % 60;
        const pad = n => String(n).padStart(2, '0');
        if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
        return `${m}:${pad(s)}`;
    }

    // ── Status & Responses ──

    setStatus(text) {
        this.statusText = text;
        if (text.includes('Ready') || text.includes('Listening') || text.includes('Error')) {
            this._currentResponseIsComplete = true;
        }
    }

    addNewResponse(response) {
        this.responses = [...this.responses, response];
        this._responseContexts = [...this._responseContexts, this._pendingResponseContext || null];
        this._pendingResponseContext = null;
        if (this._followLatest || this.currentResponseIndex === -1) {
            this.currentResponseIndex = this.responses.length - 1;
        }
        this._awaitingNewResponse = false;
        this.requestUpdate();
    }

    // The terminal phase and the final text arrive on separate IPC channels. Whichever comes second finishes the request:
    // a terminal phase seen first keeps the id open (_awaitingFinalFrame) so the final frame can still land, and a final
    // frame seen first is remembered (_finalFrameSeen) so the phase does not wait for it again.
    applySubscriptionPhase({ id, sessionRun, phase, elapsedMs, timings }) {
        if (!this.sessionActive || sessionRun !== this._sessionRun || !id) return;
        const active = this._subscriptionRequests.some(request => request.id === id);
        const next = this._subscriptionRequests.filter(request => request.id !== id);
        const snapshot = { id, phase, elapsedMs, timings, receivedAt: Date.now() };
        if (['complete', 'failed', 'cancelled'].includes(phase)) {
            if (active) {
                this._lastSubscriptionTiming = snapshot;
                if (this._finalFrameSeen?.has(id)) this._finalFrameSeen.delete(id);
                else this._awaitFinalFrame(id, phase, sessionRun);
            }
        } else {
            next.push(snapshot);
        }
        this._subscriptionRequests = next;
    }

    // Grace window for the final frame after a terminal phase; if it never comes the draft is released, never left behind.
    _awaitFinalFrame(id, phase, sessionRun) {
        this._awaitingFinalFrame ??= new Map();
        const timer = setTimeout(() => {
            if (sessionRun !== this._sessionRun || !this._awaitingFinalFrame?.delete(id)) return;
            const draft = this._subscriptionDraft;
            if (draft?.id !== id) return;
            if (phase === 'complete') this._subscriptionDraft = null;
            else this._removeSubscriptionDraft(draft);
        }, 5000);
        this._awaitingFinalFrame.set(id, timer);
    }

    _removeSubscriptionDraft(draft) {
        this.responses = this.responses.filter((_, i) => i !== draft.index);
        this._responseContexts = this._responseContexts.filter((_, i) => i !== draft.index);
        if (this.currentResponseIndex >= draft.index) this.currentResponseIndex--;
        this._subscriptionDraft = null;
    }

    _resetSubscriptionStreams() {
        for (const timer of this._awaitingFinalFrame?.values() || []) clearTimeout(timer);
        this._awaitingFinalFrame = new Map();
        this._finalFrameSeen = new Set();
    }

    applySubscriptionStream({ id, sessionRun, phase, text, reasoning, context }) {
        if (!this.sessionActive || sessionRun !== this._sessionRun) return;
        const active = this._subscriptionRequests.some(request => request.id === id);
        const awaiting = this._awaitingFinalFrame?.has(id) === true;
        if (!active && !awaiting) return;
        const draft = this._subscriptionDraft;
        if (draft && draft.id !== id) return;
        const terminal = ['complete', 'failed', 'cancelled'].includes(phase);
        if (terminal) {
            // Exactly one final frame per request: close the grace window, or tell the coming phase it need not wait.
            if (awaiting) {
                clearTimeout(this._awaitingFinalFrame.get(id));
                this._awaitingFinalFrame.delete(id);
            } else {
                (this._finalFrameSeen ??= new Set()).add(id);
            }
        }
        if (phase === 'reasoning') {
            // Shown only until the answer starts; the reasoning is never saved as the response.
            if (draft?.answering || typeof reasoning !== 'string') return;
            text = `**${this.t('思考中…')}**\n\n` + reasoning.replace(/^/gm, '> ');
        } else if (draft) {
            draft.answering = true;
        }
        if (phase === 'failed' || phase === 'cancelled') {
            if (draft) this._removeSubscriptionDraft(draft);
            return;
        }
        if (!draft) {
            // 新的一题开始回答。
            // 笔试：新回答总是跳到最新并恢复跟随（截图完就要看新答案）。
            // 面试：只有本来就在最新一页（或还没有回答）时才自动跳；用户手动翻到旧回答 /
            // 往上翻看旧内容时不抢他的位置——新回答仍追加在后面，翻到最后一页就能看到。
            const written = this._activeInputMode === 'screenshots_only' || context?.source === 'image';
            const onLatestPage = this.responses.length === 0 || this.currentResponseIndex === this.responses.length - 1;
            if (written || onLatestPage) this._followLatest = true;
            this._pendingResponseContext = context;
            this.addNewResponse(text);
            this._subscriptionDraft = { id, index: this.responses.length - 1, answering: phase !== 'reasoning' };
        } else {
            this.responses = this.responses.map((response, i) => (i === draft.index ? text : response));
            // The final context also names the screenshots saved with this answer.
            if (phase === 'complete' && context)
                this._responseContexts = this._responseContexts.map((item, i) => (i === draft.index ? context : item));
        }
        // Cleared only now, after the final text is in place.
        if (phase === 'complete') this._subscriptionDraft = null;
    }

    updateCurrentResponse(response) {
        if (this.responses.length > 0) {
            this.responses = [...this.responses.slice(0, -1), response];
        } else {
            this.addNewResponse(response);
        }
        this.requestUpdate();
    }

    // ── Navigation ──

    navigate(view) {
        this.currentView = view;
        this.requestUpdate();
    }

    async handleClose() {
        if (this.currentView === 'assistant') {
            const generation = ++this._sessionRun;
            this.sessionActive = false;
            desknote.stopCapture();
            await window.deskNoteSession.close();
            if (generation !== this._sessionRun) return;
            this._subscriptionRequests = [];
            this._lastSubscriptionTiming = null;
            this._cancellingRequest = null;
            this._subscriptionDraft = null;
            this._resetSubscriptionStreams();
            this.statusText = '';
            this._audioLevels = {};
            this._stopTimer();
            this.currentView = 'main';
        } else {
            await window.deskNoteApp.quit();
        }
    }

    async _handleMinimize() {
        await window.deskNoteApp.minimize();
    }

    async handleHideToggle() {
        await window.deskNoteApp.toggleVisibility();
    }

    // ── Session start ──

    // resume: a saved session from history; its mode is restored and new turns are appended to it.
    async handleStart(resume = null) {
        if (this._sessionInitializing) return;
        const generation = ++this._sessionRun;
        const isCurrent = () => generation === this._sessionRun;
        this._sessionInitializing = true;
        try {
            if (resume) await desknote.storage.updatePreference('sessionPurpose', resume.profile === 'exam' ? 'written' : 'interview');
            const prefs = await desknote.storage.getPreferences();
            if (!isCurrent()) return;
            if (resume && prefs.providerMode !== 'subscription') {
                this.setStatus('只有本地语音 / API 会话可以恢复。');
                return;
            }
            if (desknote.isMacOS) {
                const permissions = await window.deskNoteCapture.checkPermissions();
                if (!isCurrent()) return;
                if (!permissions.readyToStart) {
                    this.currentView = 'main';
                    this.setStatus('开始前请先开启当前输入模式必需的权限。');
                    await this.updateComplete;
                    const mainView = this.shadowRoot.querySelector('main-view');
                    if (mainView) {
                        mainView.permissionState = permissions;
                        mainView.permissionError = '权限未就绪，请使用下方按钮开启后重新检查。';
                    }
                    return;
                }
            }
            this._microphoneCapture = null;
            const providerMode = prefs.providerMode === 'cloud' ? 'byok' : prefs.providerMode || 'byok';

            if (providerMode === 'local' || providerMode === 'subscription') {
                const success = await desknote.initializeLocal(this.selectedProfile, isCurrent, generation, resume?.sessionId);
                if (!isCurrent()) return;
                if (!success) {
                    const mainView = this.shadowRoot.querySelector('main-view');
                    if (mainView && mainView.triggerApiKeyError) {
                        mainView.triggerApiKeyError();
                    }
                    return;
                }
            } else {
                const { gemini } = await desknote.storage.getCredentialStatus();
                if (!gemini) {
                    const mainView = this.shadowRoot.querySelector('main-view');
                    if (mainView && mainView.triggerApiKeyError) {
                        mainView.triggerApiKeyError();
                    }
                    return;
                }

                await desknote.initializeGemini(this.selectedProfile, this.selectedLanguage);
            }

            if (!isCurrent()) return;
            const captureStarted = await desknote.startCapture(this.selectedScreenshotInterval, this.selectedImageQuality);
            if (!isCurrent()) return;
            if (captureStarted === false) {
                await window.deskNoteSession.close();
                return;
            }
            const earlier = (resume?.conversationHistory || []).filter(turn => turn.ai_response);
            this.responses = earlier.map(turn => turn.ai_response);
            this._lastTranscript = '';
            this._transcripts = [];
            this._responseContexts = earlier.map(turn => ({
                source: turn.source,
                question: turn.transcription,
                sessionId: resume.sessionId,
                images: turn.images,
            }));
            this._pendingResponseContext = null;
            this._subscriptionDraft = null;
            this._resetSubscriptionStreams();
            this._subscriptionRequests = [];
            this._lastSubscriptionTiming = null;
            this._cancellingRequest = null;
            this._followLatest = true;
            this._audioLevels = {};
            this._activeInputMode = providerMode === 'subscription' ? window.deskNoteSessionDefaults.getSessionInputMode(prefs) : null;
            this._answerLanguage = prefs.selectedLanguage || 'cmn-CN';
            this._asrLanguage = prefs.asrLanguage || 'auto';
            this._hideCandidateTranscript = prefs.hideCandidateTranscript === true;
            this._englishInterview = prefs.englishInterview === true;
            this._speechOutputDeviceId = prefs.speechOutputDeviceId || '';
            this.currentResponseIndex = this.responses.length - 1;
            this.startTime = Date.now();
            this.sessionActive = true;
            this.currentView = 'assistant';
            this._startTimer();
        } finally {
            if (isCurrent()) this._sessionInitializing = false;
        }
    }

    async handleCancelLocalDownload() {
        ++this._sessionRun;
        this._sessionInitializing = false;
        await desknote.cancelLocalInitialization();
    }

    async handleAPIKeyHelp() {
        await window.deskNoteApp.openWebLink('https://desknote.com/help/api-key');
    }

    async handleGroqAPIKeyHelp() {
        await window.deskNoteApp.openWebLink('https://console.groq.com/keys');
    }

    // ── Settings handlers ──

    async handleProfileChange(profile) {
        this.selectedProfile = profile;
        await desknote.storage.updatePreference('selectedProfile', profile);
    }

    async handleLanguageChange(language) {
        this.selectedLanguage = language;
        await desknote.storage.updatePreference('selectedLanguage', language);
    }

    async handleScreenshotIntervalChange(interval) {
        this.selectedScreenshotInterval = interval;
        await desknote.storage.updatePreference('selectedScreenshotInterval', interval);
    }

    async handleImageQualityChange(quality) {
        this.selectedImageQuality = quality;
        await desknote.storage.updatePreference('selectedImageQuality', quality);
    }

    async handleLayoutModeChange(layoutMode) {
        this.layoutMode = layoutMode;
        await desknote.storage.updateConfig('layout', layoutMode);
        this.requestUpdate();
    }

    async handleExternalLinkClick(url) {
        await window.deskNoteApp.openWebLink(url);
    }

    async handleSendText(message) {
        const result = await window.desknote.sendTextMessage(message);
        if (result.cancelled) return;
        if (!result.success) {
            this.setStatus('Error sending message: ' + result.error);
        } else {
            this.setStatus('Message sent...');
            this._awaitingNewResponse = true;
        }
    }

    handleResponseIndexChanged(e) {
        this.currentResponseIndex = e.detail.index;
        this.shouldAnimateResponse = false;
        this.requestUpdate();
    }

    handleOnboardingComplete() {
        this.currentView = 'main';
    }

    updated(changedProperties) {
        super.updated(changedProperties);

        if (changedProperties.has('currentView')) window.deskNoteApp.reportView(this.currentView);
    }

    // ── Helpers ──

    _isLiveMode() {
        return this.currentView === 'assistant';
    }

    // ── Render ──

    renderCurrentView() {
        switch (this.currentView) {
            case 'onboarding':
                return html`
                    <onboarding-view .onComplete=${() => this.handleOnboardingComplete()} .onClose=${() => this.handleClose()}></onboarding-view>
                `;

            case 'main':
                return html`
                    <main-view
                        .isInitializing=${this._sessionInitializing}
                        .statusText=${this.statusText}
                        .selectedProfile=${this.selectedProfile}
                        .onProfileChange=${p => this.handleProfileChange(p)}
                        .onStart=${() => this.handleStart()}
                        .onExternalLink=${url => this.handleExternalLinkClick(url)}
                        .whisperDownloading=${this._whisperDownloading}
                        .downloadProgress=${this._localAiDownloadProgress}
                        .onCancelDownload=${() => this.handleCancelLocalDownload()}
                    ></main-view>
                `;

            case 'ai-customize':
                return html` <ai-customize-view></ai-customize-view> `;

            case 'customize':
                return html`
                    <customize-view
                        .selectedProfile=${this.selectedProfile}
                        .selectedLanguage=${this.selectedLanguage}
                        .selectedScreenshotInterval=${this.selectedScreenshotInterval}
                        .selectedImageQuality=${this.selectedImageQuality}
                        .layoutMode=${this.layoutMode}
                        .onProfileChange=${p => this.handleProfileChange(p)}
                        .onLanguageChange=${l => this.handleLanguageChange(l)}
                        .onScreenshotIntervalChange=${i => this.handleScreenshotIntervalChange(i)}
                        .onImageQualityChange=${q => this.handleImageQualityChange(q)}
                        .onLayoutModeChange=${lm => this.handleLayoutModeChange(lm)}
                    ></customize-view>
                `;

            case 'feedback':
                return html`<feedback-view></feedback-view>`;

            case 'help':
                return html`<help-view .onExternalLinkClick=${url => this.handleExternalLinkClick(url)}></help-view>`;

            case 'history':
                return html`<history-view @resume-session=${event => this.handleStart(event.detail)}></history-view>`;

            case 'assistant':
                return html`
                    <assistant-view
                        @capture-mode-state=${event => {
                            this._captureModeLabel = event.detail.label;
                            this._captureWorkStatus = event.detail.status;
                        }}
                        .transcript=${this._lastTranscript}
                        .transcripts=${this._transcripts}
                        .responseContexts=${this._responseContexts}
                        .followLatest=${this._followLatest}
                        @follow-latest-changed=${event => {
                            this._followLatest = event.detail.value;
                        }}
                        .audioLevels=${this._audioLevels}
                        .microphoneCapture=${this._microphoneCapture}
                        .inputMode=${this._activeInputMode}
                        .answerLanguage=${this._answerLanguage}
                        .asrLanguage=${this._asrLanguage}
                        .hideCandidateTranscript=${this._hideCandidateTranscript}
                        .englishInterview=${this._englishInterview}
                        .speechOutputDeviceId=${this._speechOutputDeviceId}
                        .responses=${this.responses}
                        .currentResponseIndex=${this.currentResponseIndex}
                        .selectedProfile=${this.selectedProfile}
                        .onSendText=${msg => this.handleSendText(msg)}
                        .shouldAnimateResponse=${this.shouldAnimateResponse}
                        @response-index-changed=${this.handleResponseIndexChanged}
                        @response-animation-complete=${() => {
                            this.shouldAnimateResponse = false;
                            this._currentResponseIsComplete = true;
                            this.requestUpdate();
                        }}
                    ></assistant-view>
                `;

            default:
                return html`<div>Unknown view: ${this.currentView}</div>`;
        }
    }

    renderSidebar() {
        const items = [
            {
                id: 'main',
                label: this.t('Home'),
                icon: html`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24">
                    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">
                        <path
                            d="m19 8.71l-5.333-4.148a2.666 2.666 0 0 0-3.274 0L5.059 8.71a2.67 2.67 0 0 0-1.029 2.105v7.2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.2c0-.823-.38-1.6-1.03-2.105"
                        />
                        <path d="M16 15c-2.21 1.333-5.792 1.333-8 0" />
                    </g>
                </svg>`,
            },
            {
                id: 'ai-customize',
                label: this.t('AI Customization'),
                icon: html`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24">
                    <path
                        fill="none"
                        stroke="currentColor"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M13 3v7h6l-8 11v-7H5z"
                    />
                </svg>`,
            },
            {
                id: 'history',
                label: this.t('History'),
                icon: html`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24">
                    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">
                        <path
                            d="M10 20.777a9 9 0 0 1-2.48-.969M14 3.223a9.003 9.003 0 0 1 0 17.554m-9.421-3.684a9 9 0 0 1-1.227-2.592M3.124 10.5c.16-.95.468-1.85.9-2.675l.169-.305m2.714-2.941A9 9 0 0 1 10 3.223"
                        />
                        <path d="M12 8v4l3 3" />
                    </g>
                </svg>`,
            },
            {
                id: 'customize',
                label: this.t('Settings'),
                icon: html`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24">
                    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">
                        <path
                            d="M19.875 6.27A2.23 2.23 0 0 1 21 8.218v7.284c0 .809-.443 1.555-1.158 1.948l-6.75 4.27a2.27 2.27 0 0 1-2.184 0l-6.75-4.27A2.23 2.23 0 0 1 3 15.502V8.217c0-.809.443-1.554 1.158-1.947l6.75-3.98a2.33 2.33 0 0 1 2.25 0l6.75 3.98z"
                        />
                        <path d="M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0" />
                    </g>
                </svg>`,
            },
            {
                id: 'feedback',
                label: this.t('Feedback'),
                icon: html`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24">
                    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">
                        <path d="M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-5 3v-3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM9.5 9h.01m4.99 0h.01" />
                        <path d="M9.5 13a3.5 3.5 0 0 0 5 0" />
                    </g>
                </svg>`,
            },
            {
                id: 'help',
                label: this.t('Help'),
                icon: html`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24">
                    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">
                        <path d="M12 3c7.2 0 9 1.8 9 9s-1.8 9-9 9s-9-1.8-9-9s1.8-9 9-9m0 13v.01" />
                        <path d="M12 13a2 2 0 0 0 .914-3.782a1.98 1.98 0 0 0-2.414.483" />
                    </g>
                </svg>`,
            },
        ];

        return html`
            <div class="sidebar ${this._isLiveMode() ? 'hidden' : ''}">
                <div class="sidebar-brand">
                    <h1>Desknote</h1>
                </div>
                <nav class="sidebar-nav">
                    ${items.map(
                        item => html`
                            <button
                                class="nav-item ${this.currentView === item.id ? 'active' : ''}"
                                @click=${() => this.navigate(item.id)}
                                title=${item.label}
                            >
                                ${item.icon}<span class="nav-label">${item.label}</span>
                            </button>
                        `
                    )}
                </nav>
                <div class="sidebar-footer">
                    ${
                        this._updateAvailable
                            ? html`
                                  <button class="update-btn" @click=${() => this.handleExternalLinkClick('https://desknote.com/download')}>
                                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
                                          <path
                                              fill="none"
                                              stroke="currentColor"
                                              stroke-linecap="round"
                                              stroke-linejoin="round"
                                              stroke-width="2"
                                              d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M7 11l5 5l5-5m-5-7v12"
                                          /></svg
                                      >${this.t('Update available')}
                                  </button>
                              `
                            : html` <div class="version-text">v${this._localVersion}</div> `
                    }
                </div>
            </div>
        `;
    }

    async cancelSubscriptionRequest(request) {
        if (this._cancellingRequest === request.id) return;
        this._cancellingRequest = request.id;
        try {
            await window.deskNoteSession.cancelRequest(request.id, this._sessionRun);
        } catch (error) {
            this.setStatus(error.message);
        } finally {
            if (this._cancellingRequest === request.id) this._cancellingRequest = null;
        }
    }

    getRequestStageTimings(request, now = Date.now()) {
        if (!request?.timings) return null;
        const times = { ...request.timings };
        const extra = Math.max(0, now - request.receivedAt);
        if (request.phase === 'queued') times.queueMs += extra;
        else if (['processing', 'preparing', 'transcribing'].includes(request.phase)) times.prepareMs += extra;
        else if (request.phase === 'waiting') times.firstTextMs += extra;
        return times;
    }

    renderLiveBar() {
        if (!this._isLiveMode()) return '';

        const profileLabels = {
            interview: this.t('Interview'),
            sales: this.t('Sales Call'),
            meeting: this.t('Meeting'),
            presentation: this.t('Presentation'),
            negotiation: this.t('Negotiation'),
            exam: this.t('Exam'),
        };

        const phaseLabels = {
            queued: '已排队',
            transcribing: '正在转写',
            preparing: '正在准备请求',
            processing: '正在准备请求',
            waiting: '等待首字',
            streaming: '正在输出回答',
        };
        const request = this._subscriptionRequests.find(item => item.phase !== 'queued') || this._subscriptionRequests[0];
        const requestLabel = phaseLabels[request?.phase];
        const snapshot = request || this._lastSubscriptionTiming;
        const timings = this.getRequestStageTimings(snapshot);
        const longWait = request?.phase === 'waiting' && timings?.firstTextMs >= 30000;
        const workStatus =
            (longWait ? '已提交给 GPT，仍未收到首字' : requestLabel) ||
            (!request && snapshot?.phase === 'cancelled' ? '已取消，未自动重发' : '') ||
            (this._subscriptionDraft === null ? this._captureWorkStatus || this.statusText : this.statusText);
        const seconds = ms => (ms == null ? '—' : (ms / 1000).toFixed(1) + 's');
        return html`
            <div class="live-bar">
                <div class="live-bar-left">
                    <button class="live-bar-back" @click=${() => this.handleClose()} title=${this.t('End session')}>
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                            <path
                                fill-rule="evenodd"
                                d="M12.79 5.23a.75.75 0 0 1-.02 1.06L8.832 10l3.938 3.71a.75.75 0 1 1-1.04 1.08l-4.5-4.25a.75.75 0 0 1 0-1.08l4.5-4.25a.75.75 0 0 1 1.06.02Z"
                                clip-rule="evenodd"
                            />
                        </svg>
                    </button>
                </div>
                <div class="live-bar-center">
                    <span>${this._activeInputMode === 'screenshots_only' ? this.t('笔试模式') : this.t('面试模式')}</span
                    ><span id="captureModeBadge" class="capture-mode-badge">${this._captureModeLabel || this.t('单张即时解题')}</span>
                </div>
                <div class="live-bar-right">
                    ${workStatus ? html`<span id="assistantStatus" class="live-bar-text live-status" role="status" data-phase=${request?.phase || ''} title=${this.t(workStatus)}>${this.t(workStatus)}</span>` : ''}
                    <span class="live-bar-text">${this.getElapsedTime()}</span>
                    <span
                        id="toggleClickThrough"
                        class="live-bar-text clickable"
                        @click=${async () => {
                            await window.deskNoteApp.setClickThrough(!this._isClickThrough);
                        }}
                        >${this.t(this._isClickThrough ? '[穿透已开 ⌘M]' : '[穿透未开 ⌘M]')}</span
                    >
                    <span class="live-bar-text clickable" @click=${() => this.handleHideToggle()}>${this.t('[hide]')}</span>
                    <button
                        id="quitFromSession"
                        class="live-bar-text clickable"
                        style="background:transparent;border:1px solid var(--border);border-radius:4px"
                        @click=${() => window.deskNoteApp.quit()}
                        title=${this.t('正常退出软件（不清空历史）')}
                    >
                        ${this.t('退出软件')}
                    </button>
                </div>
            </div>
            ${
                timings
                    ? html`
                          <div
                              id="requestTiming"
                              class="request-timing"
                              data-queue-ms=${timings.queueMs}
                              data-prepare-ms=${timings.prepareMs ?? ''}
                              data-first-text-ms=${timings.firstTextMs ?? ''}
                              data-first-text-received=${String(timings.firstTextReceived)}
                          >
                              <span>${this.t('排队')} ${seconds(timings.queueMs)}</span>
                              <span title=${this.t('准备包括本地转写（如有）、预热未完成的部分和附件处理。')}
                                  >${this.t('准备')} ${seconds(timings.prepareMs)}</span
                              >
                              <span>${this.t('提交后等首字')} ${seconds(timings.firstTextMs)}</span>
                              ${
                                  request
                                      ? html`<button
                                            id="cancelSubscriptionRequest"
                                            ?disabled=${this._cancellingRequest === request.id}
                                            @click=${() => this.cancelSubscriptionRequest(request)}
                                        >
                                            ${this.t('取消这道题')}
                                        </button>`
                                      : ''
                              }
                          </div>
                      `
                    : ''
            }
        `;
    }

    render() {
        // Onboarding is fullscreen, no sidebar
        if (this.currentView === 'onboarding') {
            return html` <div class="fullscreen">${this.renderCurrentView()}</div> `;
        }

        const isLive = this._isLiveMode();

        return html`
            <div class="app-shell">
                <div class="top-drag-bar ${isLive ? 'hidden' : ''}">
                    <div class="traffic-lights">
                        <button class="traffic-light close" @click=${() => this.handleClose()} title=${this.t('Close')}></button>
                        <button class="traffic-light minimize" @click=${() => this._handleMinimize()} title=${this.t('Minimize')}></button>
                        <button class="traffic-light maximize" title=${this.t('Maximize')}></button>
                    </div>
                    <div class="drag-region"></div>
                </div>
                ${this.renderSidebar()}
                <div class="content">
                    ${isLive ? this.renderLiveBar() : ''}
                    <div class="content-inner ${isLive ? 'live' : ''}">${this.renderCurrentView()}</div>
                </div>
            </div>
        `;
    }
}

customElements.define('desknote-app', DesknoteApp);
