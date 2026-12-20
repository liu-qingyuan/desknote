import { LocalizedElement } from '../../utils/localized-element.js';
import { html, css, nothing } from '../../assets/lit-core-2.7.4.min.js';
import { themedButtonStyles } from './sharedPageStyles.js';

// Suggestions for the Claude model field. Each value is a Claude Code alias, which always resolves to the newest model of
// its family, so new releases are picked up without an app update; the label names the version it resolves to today.
// A full model id (e.g. claude-opus-5-5) can still be typed to pin one version.
const CLAUDE_MODEL_PRESETS = [
    { value: 'fable', label: 'Fable 5.2 · 自动跟随最新' },
    { value: 'opus', label: 'Opus 5.5 · 自动跟随最新' },
    { value: 'sonnet', label: 'Sonnet 5.5 · 自动跟随最新' },
    { value: 'haiku', label: 'Haiku 5.5 · 自动跟随最新' },
];

const LOCAL_LLM_PRESETS = [
    { value: 'unsloth/Qwen3.5-0.8B-GGUF:Q4_K_M', label: 'Qwen 3.5 0.8B Q4 — 0.74 GB · Fastest' },
    { value: 'unsloth/Qwen3.5-0.8B-GGUF:Q8_0', label: 'Qwen 3.5 0.8B Q8 — 1.02 GB' },
    { value: 'unsloth/Qwen3.5-2B-GGUF:Q4_K_M', label: 'Qwen 3.5 2B Q4 — 1.95 GB' },
    { value: 'unsloth/Qwen3.5-2B-GGUF:Q8_0', label: 'Qwen 3.5 2B Q8 — 2.68 GB' },
    { value: 'unsloth/Qwen3.5-4B-GGUF:Q4_K_M', label: 'Qwen 3.5 4B Q4 — 3.42 GB · Recommended' },
    { value: 'unsloth/Qwen3.5-4B-GGUF:Q8_0', label: 'Qwen 3.5 4B Q8 — 5.16 GB' },
    { value: 'unsloth/Qwen3.5-9B-GGUF:Q4_K_M', label: 'Qwen 3.5 9B Q4 — 6.60 GB' },
    { value: 'unsloth/Qwen3.5-9B-GGUF:Q8_0', label: 'Qwen 3.5 9B Q8 — 10.45 GB' },
    { value: 'unsloth/Qwen3.5-27B-GGUF:Q4_K_M', label: 'Qwen 3.5 27B Q4 — 17.67 GB' },
    { value: 'unsloth/Qwen3.5-35B-A3B-GGUF:Q4_K_M', label: 'Qwen 3.5 35B-A3B Q4 — 22.92 GB · Largest' },
];

export class MainView extends LocalizedElement {
    static styles = css`
        ${themedButtonStyles}

        * {
            font-family: var(--font);
            cursor: default;
            user-select: none;
            box-sizing: border-box;
        }

        :host {
            min-height: 100%;
            height: auto;
            box-sizing: border-box;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: flex-start;
            padding: calc(38px + var(--space-xl)) var(--space-lg) var(--space-xl);
        }

        .form-wrapper {
            width: 100%;
            max-width: 420px;
            display: flex;
            flex-direction: column;
            gap: var(--space-md);
        }

        .page-title {
            font-size: var(--font-size-xl);
            font-weight: var(--font-weight-semibold);
            color: var(--text-primary);
            margin-bottom: var(--space-xs);
        }

        .page-title .mode-suffix {
            opacity: 0.5;
        }

        .page-subtitle {
            font-size: var(--font-size-sm);
            color: var(--text-muted);
            margin-bottom: var(--space-md);
        }

        /* ── Cloud promo card ── */

        .cloud-promo {
            position: relative;
            overflow: hidden;
            display: flex;
            flex-direction: column;
            gap: 10px;
            padding: 14px 16px;
            border-radius: var(--radius-md);
            border: 1px solid rgba(59, 130, 246, 0.45);
            background: linear-gradient(135deg, rgba(59, 130, 246, 0.12) 0%, rgba(139, 92, 246, 0.09) 100%);
            cursor: pointer;
            transition:
                border-color 0.2s,
                background 0.2s;
        }

        .cloud-promo:hover {
            border-color: rgba(59, 130, 246, 0.65);
            background: linear-gradient(135deg, rgba(59, 130, 246, 0.16) 0%, rgba(139, 92, 246, 0.12) 100%);
            box-shadow:
                0 0 20px rgba(59, 130, 246, 0.15),
                0 0 40px rgba(139, 92, 246, 0.08);
        }

        .cloud-promo-glow {
            position: absolute;
            top: -40%;
            right: -20%;
            width: 120px;
            height: 120px;
            background: radial-gradient(circle, rgba(59, 130, 246, 0.15) 0%, transparent 70%);
            pointer-events: none;
        }

        .cloud-promo-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
        }

        .cloud-promo-title {
            font-size: var(--font-size-sm);
            font-weight: var(--font-weight-semibold);
            color: var(--text-primary);
        }

        .cloud-promo-arrow {
            color: var(--accent);
            font-size: 16px;
            transition: transform 0.2s;
        }

        .cloud-promo:hover .cloud-promo-arrow {
            transform: translateX(2px);
        }

        .cloud-promo-desc {
            font-size: var(--font-size-xs);
            color: var(--text-secondary);
            line-height: var(--line-height);
        }

        /* ── Form controls ── */

        .form-group {
            display: flex;
            flex-direction: column;
            gap: var(--space-xs);
        }

        .config-section {
            border: 1px solid var(--border);
            border-radius: var(--radius-md);
            background: var(--bg-surface);
            overflow: hidden;
        }

        .config-summary {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: var(--space-md);
            padding: 12px 14px;
            cursor: pointer;
            list-style: none;
        }

        .config-summary::-webkit-details-marker {
            display: none;
        }

        .config-summary-text {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }

        .config-summary-title {
            font-size: var(--font-size-sm);
            font-weight: var(--font-weight-medium);
            color: var(--text-primary);
        }

        .config-summary-description {
            font-size: var(--font-size-xs);
            color: var(--text-muted);
        }

        .config-chevron {
            width: 16px;
            height: 16px;
            color: var(--text-muted);
            transition: transform var(--transition);
        }

        .config-section[open] .config-chevron {
            transform: rotate(180deg);
        }

        .config-content {
            display: flex;
            flex-direction: column;
            gap: var(--space-md);
            padding: 14px;
            border-top: 1px solid var(--border);
        }

        .config-note {
            padding: 10px 12px;
            border: 1px solid rgba(212, 160, 23, 0.28);
            border-radius: var(--radius-sm);
            background: rgba(212, 160, 23, 0.08);
            color: var(--text-secondary);
            font-size: var(--font-size-xs);
            line-height: var(--line-height);
        }

        .config-checkbox {
            display: flex;
            align-items: flex-start;
            gap: var(--space-sm);
            cursor: pointer;
        }

        .config-checkbox input {
            width: 16px;
            height: 16px;
            margin-top: 2px;
            padding: 0;
            accent-color: var(--accent);
            cursor: pointer;
        }

        .config-checkbox-text {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }

        .form-label {
            font-size: var(--font-size-xs);
            font-weight: var(--font-weight-medium);
            color: var(--text-secondary);
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }

        input,
        select,
        textarea {
            background: var(--bg-elevated);
            color: var(--text-primary);
            border: 1px solid var(--border);
            padding: 10px 12px;
            width: 100%;
            border-radius: var(--radius-sm);
            font-size: var(--font-size-sm);
            font-family: var(--font);
            transition:
                border-color var(--transition),
                box-shadow var(--transition);
        }

        input:hover:not(:focus),
        select:hover:not(:focus),
        textarea:hover:not(:focus) {
            border-color: var(--text-muted);
        }

        input:focus,
        select:focus,
        textarea:focus {
            outline: none;
            border-color: var(--accent);
            box-shadow: 0 0 0 1px var(--accent);
        }

        input::placeholder,
        textarea::placeholder {
            color: var(--text-muted);
        }

        input.error {
            border-color: var(--danger, #ef4444);
        }

        select {
            cursor: pointer;
            appearance: none;
            background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%23999' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e");
            background-position: right 8px center;
            background-repeat: no-repeat;
            background-size: 14px;
            padding-right: 28px;
        }

        textarea {
            resize: vertical;
            min-height: 80px;
            line-height: var(--line-height);
        }

        .form-hint {
            font-size: var(--font-size-xs);
            color: var(--text-muted);
        }

        .form-hint a,
        .form-hint span.link {
            color: var(--accent);
            text-decoration: none;
            cursor: pointer;
        }

        .form-hint span.link:hover {
            text-decoration: underline;
        }

        .whisper-label-row {
            display: flex;
            align-items: center;
            gap: 6px;
        }

        .whisper-spinner {
            width: 12px;
            height: 12px;
            border: 2px solid var(--border);
            border-top-color: var(--accent);
            border-radius: 50%;
            animation: whisper-spin 0.8s linear infinite;
        }

        @keyframes whisper-spin {
            to {
                transform: rotate(360deg);
            }
        }

        /* ── Start button ── */

        .start-button {
            position: relative;
            overflow: hidden;
            background: #e8e8e8;
            color: #111111;
            border: none;
            padding: 12px var(--space-md);
            border-radius: var(--radius-sm);
            font-size: var(--font-size-base);
            font-weight: var(--font-weight-semibold);
            cursor: pointer;
            width: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: var(--space-sm);
        }

        .start-button canvas.btn-aurora {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            z-index: 0;
        }

        .start-button canvas.btn-dither {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            z-index: 1;
            opacity: 0.1;
            mix-blend-mode: overlay;
            pointer-events: none;
            image-rendering: pixelated;
        }

        .start-button .btn-label {
            position: relative;
            z-index: 2;
            display: flex;
            align-items: center;
            gap: var(--space-sm);
        }

        .start-button:hover {
            opacity: 0.9;
        }

        .start-button.disabled {
            opacity: 0.5;
            cursor: not-allowed;
        }

        .start-button.disabled:hover {
            opacity: 0.5;
        }

        .download-progress-fill {
            position: absolute;
            inset: 0 auto 0 0;
            z-index: 2;
            width: 0;
            background: rgba(17, 17, 17, 0.16);
            transition: width 0.2s ease;
            pointer-events: none;
        }

        .download-progress-fill.indeterminate {
            width: 38%;
            animation: download-progress-slide 1.2s ease-in-out infinite;
        }

        .download-controls {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: var(--space-md);
            margin-top: var(--space-xs);
            font-size: var(--font-size-xs);
            color: var(--text-muted);
        }

        .download-cancel {
            flex: none;
            padding: 0;
            border: none;
            background: none;
            color: var(--danger, #ef4444);
            font: inherit;
            cursor: pointer;
        }

        .download-cancel:hover {
            text-decoration: underline;
        }

        @keyframes download-progress-slide {
            from {
                transform: translateX(-105%);
            }
            to {
                transform: translateX(270%);
            }
        }

        .shortcut-hint {
            display: inline-flex;
            align-items: center;
            gap: 2px;
            opacity: 0.5;
            font-family: var(--font-mono);
        }

        /* ── Divider ── */

        .divider {
            display: flex;
            align-items: center;
            gap: var(--space-md);
            margin: var(--space-sm) 0;
        }

        .divider-line {
            flex: 1;
            height: 1px;
            background: var(--border);
        }

        .divider-text {
            font-size: var(--font-size-xs);
            color: var(--text-muted);
            text-transform: lowercase;
        }

        /* ── Mode switch links ── */

        .mode-links {
            display: flex;
            justify-content: center;
            gap: var(--space-lg);
        }

        .mode-link {
            font-size: var(--font-size-sm);
            color: var(--text-secondary);
            cursor: pointer;
            background: none;
            border: none;
            padding: 0;
            transition: color var(--transition);
        }

        .mode-link:hover {
            color: var(--text-primary);
        }

        /* ── Mode option cards ── */

        .mode-cards {
            display: flex;
            gap: var(--space-sm);
        }

        .mode-card {
            flex: 1;
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding: 12px 14px;
            border-radius: var(--radius-md);
            border: 1px solid var(--border);
            background: var(--bg-elevated);
            cursor: pointer;
            transition:
                border-color 0.2s,
                background 0.2s;
        }

        .mode-card:hover {
            border-color: var(--text-muted);
            background: var(--bg-hover);
        }

        .mode-card-title {
            font-size: var(--font-size-sm);
            font-weight: var(--font-weight-semibold);
            color: var(--text-primary);
        }

        .mode-card-desc {
            font-size: var(--font-size-xs);
            color: var(--text-muted);
            line-height: var(--line-height);
        }

        /* ── Title row with help ── */

        .title-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: var(--space-xs);
        }

        .title-row .page-title {
            margin-bottom: 0;
        }

        .help-btn {
            background: none;
            border: none;
            color: var(--text-muted);
            cursor: pointer;
            padding: 4px;
            border-radius: var(--radius-sm);
            transition: color 0.2s;
            display: flex;
            align-items: center;
        }

        .help-btn:hover {
            color: var(--text-secondary);
        }

        .help-btn * {
            pointer-events: none;
        }

        .help-dialog-backdrop {
            position: fixed;
            inset: 0;
            z-index: 10000;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: var(--space-lg);
            background: rgba(0, 0, 0, 0.62);
        }

        .help-dialog {
            width: min(680px, 100%);
            max-height: calc(100vh / var(--ui-zoom, 1) - 48px);
            display: flex;
            flex-direction: column;
            gap: var(--space-md);
            padding: var(--space-lg);
            overflow: hidden;
            background: var(--bg-surface);
            border: 1px solid var(--border-strong);
            border-radius: var(--radius-lg);
            color: var(--text-primary);
        }

        .help-dialog-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: var(--space-md);
        }

        .help-dialog-title {
            font-size: var(--font-size-lg);
            font-weight: var(--font-weight-semibold);
        }

        /* ── Help content ── */

        .help-content {
            display: flex;
            flex-direction: column;
            gap: var(--space-md);
            overflow-y: auto;
        }

        .help-section {
            display: flex;
            flex-direction: column;
            gap: 4px;
        }

        .help-section-title {
            font-size: var(--font-size-xs);
            font-weight: var(--font-weight-semibold);
            color: var(--text-primary);
        }

        .help-section-text {
            font-size: var(--font-size-xs);
            color: var(--text-secondary);
            line-height: var(--line-height);
        }

        .help-code {
            font-family: var(--font-mono);
            font-size: 11px;
            background: var(--bg-hover);
            padding: 6px 8px;
            border-radius: var(--radius-sm);
            color: var(--text-primary);
            display: block;
        }

        .help-link {
            color: var(--accent);
            cursor: pointer;
            text-decoration: none;
        }

        .help-link:hover {
            text-decoration: underline;
        }

        .help-models {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }

        .help-model {
            font-size: var(--font-size-xs);
            color: var(--text-secondary);
            display: flex;
            justify-content: space-between;
        }

        .help-model-name {
            font-family: var(--font-mono);
            font-size: 11px;
            color: var(--text-primary);
        }

        .help-divider {
            border: none;
            border-top: 1px solid var(--border);
            margin: 0;
        }

        .help-cloud-btn {
            background: #e8e8e8;
            color: #111111;
            border: none;
            padding: 10px var(--space-md);
            border-radius: var(--radius-sm);
            font-size: var(--font-size-sm);
            font-family: var(--font);
            font-weight: var(--font-weight-semibold);
            cursor: pointer;
            width: 100%;
            transition: opacity 0.15s;
        }

        .help-cloud-btn:hover {
            opacity: 0.9;
        }

        .help-warn {
            font-size: var(--font-size-xs);
            color: var(--warning);
            line-height: var(--line-height);
        }
    `;

    static properties = {
        onStart: { type: Function },
        onExternalLink: { type: Function },
        selectedProfile: { type: String },
        onProfileChange: { type: Function },
        isInitializing: { type: Boolean },
        statusText: { type: String },
        whisperDownloading: { type: Boolean },
        downloadProgress: { type: Object },
        onCancelDownload: { type: Function },
        permissionState: { state: true },
        permissionsBusy: { state: true },
        permissionError: { state: true },
        // Internal state
        _mode: { state: true },
        _geminiLiveModel: { state: true },
        _groqModel: { state: true },
        _groqImageModel: { state: true },
        _disableGroqThinking: { state: true },
        _keyError: { state: true },
        _credentialStatus: { state: true },
        _services: { state: true },
        _servicesError: { state: true },
        _phone: { state: true },
        _phoneError: { state: true },
        _phoneBusy: { state: true },
        _credentialError: { state: true },
        // Local AI state
        _localLlmModel: { state: true },
        _useCustomLocalLlmModel: { state: true },
        _whisperModel: { state: true },
        _showLocalHelp: { state: true },
        _subscriptionAudioMode: { state: true },
        _sessionPurpose: { state: true },
        _purposePrompts: { state: true },
        _answerLanguage: { state: true },
        _asrLanguage: { state: true },
    };

    constructor() {
        super();
        this.permissionState = null;
        this.permissionsBusy = false;
        this.permissionError = '';
        this._onPermissionFocus = () => this._checkPermissions();
        this.onStart = () => {};
        this.onExternalLink = () => {};
        this.selectedProfile = 'interview';
        this.onProfileChange = () => {};
        this.isInitializing = false;
        this.statusText = '';
        this.whisperDownloading = false;
        this.downloadProgress = { active: false, label: '', percentage: null };
        this.onCancelDownload = () => {};

        this._mode = 'subscription';
        this._subscriptionAudioMode = 'files_only';
        this._sessionPurpose = 'interview';
        this._purposePrompts = { interview: '', written: '' };
        this._geminiLiveModel = 'gemini-3.1-flash-live-preview';
        this._groqModel = 'qwen/qwen3.6-27b';
        this._groqImageModel = 'qwen/qwen3.6-27b';
        this._disableGroqThinking = true;
        this._keyError = false;
        this._credentialStatus = {};
        this._services = {};
        this._phone = null;
        this._servicesError = '';
        this._credentialError = '';
        this._showLocalHelp = false;
        this._localLlmModel = 'unsloth/Qwen3.5-4B-GGUF:Q4_K_M';
        this._useCustomLocalLlmModel = false;
        this._whisperModel = 'tiny.en';

        this._animId = null;
        this._time = 0;
        this._mouseX = -1;
        this._mouseY = -1;

        this.boundKeydownHandler = this._handleKeydown.bind(this);
        this._loadFromStorage();
    }

    async _loadFromStorage() {
        try {
            const [config, prefs, credentialStatus] = await Promise.all([
                desknote.storage.getConfig(),
                desknote.storage.getPreferences(),
                desknote.storage.getCredentialStatus(),
            ]);

            const storedMode = prefs.providerMode || 'byok';
            this._mode = storedMode === 'cloud' ? 'byok' : storedMode;

            if (storedMode === 'cloud') {
                await desknote.storage.updatePreference('providerMode', this._mode);
            }

            this._credentialStatus = credentialStatus;
            this._services = prefs;
            this._geminiLiveModel = config.geminiLiveModel || 'gemini-3.1-flash-live-preview';
            this._groqModel = config.groqModel || 'qwen/qwen3.6-27b';
            this._groqImageModel = config.groqImageModel || 'qwen/qwen3.6-27b';
            this._disableGroqThinking = config.disableGroqThinking === true;

            // Load local AI settings
            this._localLlmModel = prefs.localLlmModel || 'unsloth/Qwen3.5-4B-GGUF:Q4_K_M';
            this._useCustomLocalLlmModel = !LOCAL_LLM_PRESETS.some(preset => preset.value === this._localLlmModel);
            this._whisperModel = prefs.whisperModel || 'tiny.en';
            this._subscriptionAudioMode = prefs.subscriptionAudioMode || 'files_only';
            this._sessionPurpose = prefs.sessionPurpose === 'written' ? 'written' : 'interview';
            this._purposePrompts = { interview: prefs.interviewPrompt || '', written: prefs.writtenPrompt || '' };
            this._answerLanguage = prefs.selectedLanguage || 'cmn-CN';
            this._asrLanguage = prefs.asrLanguage || 'auto';

            this.requestUpdate();
        } catch (e) {
            console.error('Error loading MainView storage:', e);
        }
    }

    connectedCallback() {
        super.connectedCallback();
        document.addEventListener('keydown', this.boundKeydownHandler);
        window.addEventListener('focus', this._onPermissionFocus);
        this._checkPermissions();
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        document.removeEventListener('keydown', this.boundKeydownHandler);
        window.removeEventListener('focus', this._onPermissionFocus);
        if (this._animId) cancelAnimationFrame(this._animId);
    }

    updated(changedProperties) {
        super.updated(changedProperties);
        if (changedProperties.has('_mode')) {
            // Stop old animation when switching modes
            if (this._animId) {
                cancelAnimationFrame(this._animId);
                this._animId = null;
            }
        }
    }

    _initButtonAurora() {
        const btn = this.shadowRoot.querySelector('.start-button');
        const aurora = this.shadowRoot.querySelector('canvas.btn-aurora');
        const dither = this.shadowRoot.querySelector('canvas.btn-dither');
        if (!aurora || !dither || !btn) return;

        // Mouse tracking
        this._mouseX = -1;
        this._mouseY = -1;
        btn.addEventListener('mousemove', e => {
            const rect = btn.getBoundingClientRect();
            this._mouseX = (e.clientX - rect.left) / rect.width;
            this._mouseY = (e.clientY - rect.top) / rect.height;
        });
        btn.addEventListener('mouseleave', () => {
            this._mouseX = -1;
            this._mouseY = -1;
        });

        // Dither
        const blockSize = 8;
        const cols = Math.ceil(aurora.offsetWidth / blockSize);
        const rows = Math.ceil(aurora.offsetHeight / blockSize);
        dither.width = cols;
        dither.height = rows;
        const dCtx = dither.getContext('2d');
        const img = dCtx.createImageData(cols, rows);
        for (let i = 0; i < img.data.length; i += 4) {
            const v = Math.random() > 0.5 ? 255 : 0;
            img.data[i] = v;
            img.data[i + 1] = v;
            img.data[i + 2] = v;
            img.data[i + 3] = 255;
        }
        dCtx.putImageData(img, 0, 0);

        // Aurora
        const ctx = aurora.getContext('2d');
        const scale = 0.4;
        aurora.width = Math.floor(aurora.offsetWidth * scale);
        aurora.height = Math.floor(aurora.offsetHeight * scale);

        const blobs = [
            { color: [120, 160, 230], x: 0.1, y: 0.3, vx: 0.25, vy: 0.2, phase: 0 },
            { color: [150, 120, 220], x: 0.8, y: 0.5, vx: -0.2, vy: 0.25, phase: 1.5 },
            { color: [200, 140, 210], x: 0.5, y: 0.6, vx: 0.18, vy: -0.22, phase: 3.0 },
            { color: [100, 190, 190], x: 0.3, y: 0.7, vx: 0.3, vy: 0.15, phase: 4.5 },
            { color: [220, 170, 130], x: 0.7, y: 0.4, vx: -0.22, vy: -0.25, phase: 6.0 },
        ];

        const draw = () => {
            this._time += 0.008;
            const w = aurora.width;
            const h = aurora.height;
            const maxDim = Math.max(w, h);

            ctx.fillStyle = '#f0f0f0';
            ctx.fillRect(0, 0, w, h);

            const hovering = this._mouseX >= 0;

            for (const blob of blobs) {
                const t = this._time;
                const cx = (blob.x + Math.sin(t * blob.vx + blob.phase) * 0.4) * w;
                const cy = (blob.y + Math.cos(t * blob.vy + blob.phase * 0.7) * 0.4) * h;
                const r = maxDim * 0.45;

                let boost = 1;
                if (hovering) {
                    const dx = cx / w - this._mouseX;
                    const dy = cy / h - this._mouseY;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    boost = 1 + 2.5 * Math.max(0, 1 - dist / 0.6);
                }

                const a0 = Math.min(1, 0.18 * boost);
                const a1 = Math.min(1, 0.08 * boost);
                const a2 = Math.min(1, 0.02 * boost);

                const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
                grad.addColorStop(0, `rgba(${blob.color[0]}, ${blob.color[1]}, ${blob.color[2]}, ${a0})`);
                grad.addColorStop(0.3, `rgba(${blob.color[0]}, ${blob.color[1]}, ${blob.color[2]}, ${a1})`);
                grad.addColorStop(0.6, `rgba(${blob.color[0]}, ${blob.color[1]}, ${blob.color[2]}, ${a2})`);
                grad.addColorStop(1, `rgba(${blob.color[0]}, ${blob.color[1]}, ${blob.color[2]}, 0)`);
                ctx.fillStyle = grad;
                ctx.fillRect(0, 0, w, h);
            }

            this._animId = requestAnimationFrame(draw);
        };

        draw();
    }

    _handleKeydown(e) {
        if (e.key === 'Escape' && this._showLocalHelp) {
            this._closeLocalHelp();
            return;
        }

        const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
        if ((isMac ? e.metaKey : e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            this._handleStart();
        }
    }

    // ── Persistence ──

    async _saveMode(mode) {
        this._mode = mode;
        this._keyError = false;
        await desknote.storage.updatePreference('providerMode', mode);
        this.requestUpdate();
    }

    async _saveCredential(provider, value) {
        this._credentialError = '';
        const result = await desknote.storage.setCredential(provider, value);
        if (!result.success) {
            this._credentialError = result.error;
            return;
        }
        this._credentialStatus = { ...this._credentialStatus, [provider]: result.configured };
        if (provider === 'gemini') this._keyError = false;
    }

    _renderCredentialInput(provider, required = false) {
        const configured = this._credentialStatus[provider] === true;
        return html`
            <input
                type="password"
                autocomplete="off"
                placeholder=${this.t(configured ? '已配置，输入可替换' : required ? 'Required' : 'Optional')}
                class=${required && this._keyError ? 'error' : ''}
                @change=${event => {
                    const input = event.currentTarget;
                    const value = input.value;
                    input.value = '';
                    if (value.trim()) void this._saveCredential(provider, value);
                }}
            />
            ${configured ? html`<button type="button" @click=${() => this._saveCredential(provider, '')}>${this.t('清除此密钥')}</button>` : ''}
        `;
    }

    async _saveGeminiLiveModel(val) {
        this._geminiLiveModel = val;
        await desknote.storage.updateConfig('geminiLiveModel', val);
        this.requestUpdate();
    }

    async _saveGroqModel(val) {
        this._groqModel = val;
        await desknote.storage.updateConfig('groqModel', val);
        this.requestUpdate();
    }

    async _saveGroqImageModel(val) {
        this._groqImageModel = val;
        await desknote.storage.updateConfig('groqImageModel', val);
        this.requestUpdate();
    }

    async _saveDisableGroqThinking(disabled) {
        this._disableGroqThinking = disabled;
        await desknote.storage.updateConfig('disableGroqThinking', disabled);
        this.requestUpdate();
    }

    async _saveLocalLlmModel(val) {
        this._localLlmModel = val;
        await desknote.storage.updatePreference('localLlmModel', val);
        this.requestUpdate();
    }

    async _selectLocalLlmModel(value) {
        if (value === 'custom') {
            this._useCustomLocalLlmModel = true;
            this.requestUpdate();
            return;
        }

        this._useCustomLocalLlmModel = false;
        await this._saveLocalLlmModel(value);
    }

    async _saveWhisperModel(val) {
        this._whisperModel = val;
        await desknote.storage.updatePreference('whisperModel', val);
        this.requestUpdate();
    }

    _handleProfileChange(e) {
        this.onProfileChange(e.target.value);
    }

    _openLocalHelp() {
        this._showLocalHelp = true;
    }

    _closeLocalHelp() {
        this._showLocalHelp = false;
    }

    _handleHelpDialogClick(e) {
        e.stopPropagation();
    }

    async _checkPermissions() {
        if (!desknote.isMacOS || this.permissionsBusy) return;
        this.permissionsBusy = true;
        try {
            this.permissionState = await window.deskNoteCapture.checkPermissions();
            this.permissionError = this.permissionState.error || '';
        } catch (error) {
            this.permissionState = null;
            this.permissionError = '无法检查权限：' + error.message;
        } finally {
            this.permissionsBusy = false;
        }
    }

    async _openPermissionSettings(type) {
        try {
            if (type === 'microphone' && this.permissionState?.microphone === 'not-determined') {
                await window.deskNoteCapture.requestMicrophonePermission();
            } else {
                const result = await window.deskNoteCapture.openPermissionSettings(type);
                if (!result.success) throw new Error(result.error);
            }
            await this._checkPermissions();
        } catch (error) {
            this.permissionError = error.message;
        }
    }

    _renderPermissionCheck() {
        if (!desknote.isMacOS) return '';
        const state = this.permissionState;
        const labels = {
            granted: '已允许',
            denied: '未允许',
            'not-determined': '尚未请求',
            restricted: '受系统策略限制',
            unknown: '未知',
            'not-checked': '未检查',
        };
        return html`<section
            id="permissionCheck"
            style="padding:10px; border:1px solid var(--border); border-radius:8px; font-size:12px; color:var(--text-primary)"
        >
            <div style="display:flex; justify-content:space-between; align-items:center">
                <strong>${this.t('权限检查')}</strong>
                <button id="refreshPermissions" ?disabled=${this.permissionsBusy} @click=${this._checkPermissions}>
                    ${this.t(this.permissionsBusy ? '检查中…' : '重新检查')}
                </button>
            </div>
            ${['microphone', 'screen'].map(
                type =>
                    html`<div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:8px">
                        <span id=${type + 'PermissionStatus'}
                            >${this.t(type === 'microphone' ? '麦克风' : '屏幕录制')}：${this.t(state ? labels[state[type]] || '未知' : '未检查')}</span
                        >
                        <button
                            id=${'open' + (type === 'microphone' ? 'Microphone' : 'Screen') + 'Settings'}
                            @click=${() => this._openPermissionSettings(type)}
                        >
                            ${this.t(type === 'microphone' && state?.microphone === 'not-determined' ? '请求麦克风权限' : type === 'microphone' ? '打开麦克风设置' : '打开屏幕录制设置')}
                        </button>
                    </div>`
            )}
            ${state && state.screen !== 'granted' ? html`<p>${this.t(state?.screenRequired ? '当前系统声音模式需要屏幕录制权限，开启后才能开始。' : '截图未授权；仅语音或文件会话仍可使用。')}</p>` : ''}
            <p>${this.t('授权后返回会自动复查；若仍未允许，请完全退出并重新打开应用。这里只检查权限，不代表录音和截图已经实测成功。')}</p>
            ${this.permissionError ? html`<div role="alert">${this.permissionError}</div>` : ''}
        </section>`;
    }

    // ── Start ──

    _handleStart() {
        if (this.isInitializing || this.downloadProgress.active) return;

        if (this._mode === 'byok') {
            if (!this._credentialStatus.gemini) {
                this._keyError = true;
                this.requestUpdate();
                return;
            }
        } else if (this._mode === 'local') {
            if (!this._localLlmModel.trim()) {
                return;
            }
        }

        this.onStart();
    }

    triggerApiKeyError() {
        this._keyError = this._mode === 'byok';
        this.requestUpdate();
        setTimeout(() => {
            this._keyError = false;
            this.requestUpdate();
        }, 2000);
    }

    // ── Render helpers ──

    _renderStartButton() {
        const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
        const isDownloading = this._mode === 'local' && this.downloadProgress.active;
        const percentage = this.downloadProgress.percentage;
        const hasPercentage = Number.isFinite(percentage);

        const cmdIcon = html`<svg
            xmlns="http://www.w3.org/2000/svg"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="3"
            stroke-linecap="round"
            stroke-linejoin="round"
        >
            <path
                d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z"
            />
        </svg>`;
        const ctrlIcon = html`<svg
            xmlns="http://www.w3.org/2000/svg"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="3"
            stroke-linecap="round"
            stroke-linejoin="round"
        >
            <path d="M6 15l6-6 6 6" />
        </svg>`;
        const enterIcon = html`<svg
            xmlns="http://www.w3.org/2000/svg"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="3"
            stroke-linecap="round"
            stroke-linejoin="round"
        >
            <path d="M9 10l-5 5 5 5" />
            <path d="M20 4v7a4 4 0 0 1-4 4H4" />
        </svg>`;

        return html`
            ${this._renderPermissionCheck()}
            <button
                class="start-button ${this.isInitializing || isDownloading ? 'disabled' : ''}"
                ?disabled=${this.isInitializing || isDownloading}
                @click=${() => this._handleStart()}
            >
                <canvas class="btn-aurora"></canvas>
                <canvas class="btn-dither"></canvas>
                ${
                    isDownloading
                        ? html`<span
                              class="download-progress-fill ${hasPercentage ? '' : 'indeterminate'}"
                              style=${hasPercentage ? `width: ${percentage}%` : ''}
                          ></span>`
                        : ''
                }
                <span class="btn-label">
                    ${isDownloading ? (hasPercentage ? `${percentage}%` : this.t('Preparing...')) : this.t('Start Session')}
                    ${isDownloading ? '' : html`<span class="shortcut-hint">${isMac ? cmdIcon : ctrlIcon}${enterIcon}</span>`}
                </span>
            </button>
            ${
                isDownloading
                    ? html`
                          <div class="download-controls">
                              <span>Downloading: ${this.downloadProgress.label || 'Local AI files'}</span>
                              <button class="download-cancel" @click=${() => this.onCancelDownload()}>${this.t('Cancel')}</button>
                          </div>
                      `
                    : ''
            }
        `;
    }

    _renderDivider() {
        return html`
            <div class="divider">
                <div class="divider-line"></div>
                <span class="divider-text">or</span>
                <div class="divider-line"></div>
            </div>
        `;
    }

    // ── Cloud mode ──
    // Cloud UI intentionally disabled. Backend cloud wiring is still present in
    // the codebase, but the renderer no longer exposes this setup path.

    // ── BYOK mode ──

    _renderConfigChevron() {
        return html`
            <svg class="config-chevron" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="m5 7.5 5 5 5-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
        `;
    }

    _renderByokMode() {
        return html`
            <details class="config-section">
                <summary class="config-summary">
                    <span class="config-summary-text">
                        <span class="config-summary-title">${this.t('Transcription')}</span>
                        <span class="config-summary-description">Gemini Live connection</span>
                    </span>
                    ${this._renderConfigChevron()}
                </summary>
                <div class="config-content">
                    <div class="form-group">
                        <label class="form-label">Gemini API Key</label>
                        ${this._renderCredentialInput('gemini', true)}
                        ${this._credentialError ? html`<div role="alert">${this._credentialError}</div>` : ''}
                        <div class="form-hint">
                            <span class="link" @click=${() => this.onExternalLink('https://aistudio.google.com/apikey')}>Get Gemini key</span>
                        </div>
                    </div>

                    <div class="form-group">
                        <label class="form-label">Gemini Live Model</label>
                        <input type="text" .value=${this._geminiLiveModel} @input=${e => this._saveGeminiLiveModel(e.target.value)} />
                    </div>
                </div>
            </details>

            <details class="config-section">
                <summary class="config-summary">
                    <span class="config-summary-text">
                        <span class="config-summary-title">AI responses</span>
                        <span class="config-summary-description">Groq key and response model</span>
                    </span>
                    ${this._renderConfigChevron()}
                </summary>
                <div class="config-content">
                    <div class="form-group">
                        <label class="form-label">Groq API Key</label>
                        ${this._renderCredentialInput('groq')}
                        <div class="form-hint">
                            <span class="link" @click=${() => this.onExternalLink('https://console.groq.com/keys')}>Get Groq key</span>
                        </div>
                    </div>

                    <div class="form-group">
                        <label class="form-label">Groq Model</label>
                        <input type="text" .value=${this._groqModel} @input=${e => this._saveGroqModel(e.target.value)} />
                    </div>

                    <div class="form-group">
                        <label class="form-label">Groq Image Model</label>
                        <input type="text" .value=${this._groqImageModel} @input=${e => this._saveGroqImageModel(e.target.value)} />
                    </div>

                    <label class="config-checkbox">
                        <input
                            type="checkbox"
                            .checked=${this._disableGroqThinking}
                            @change=${e => this._saveDisableGroqThinking(e.target.checked)}
                        />
                        <span class="config-checkbox-text">
                            <span class="config-summary-title">Disable thinking</span>
                            <span class="config-summary-description">Faster responses with less internal reasoning</span>
                        </span>
                    </label>

                    <div class="config-note">
                        If the Groq API key is empty, Gemini Live is used for answers instead. Its answer quality may be lower.
                    </div>
                </div>
            </details>

            ${this._renderStartButton()} ${this._renderDivider()}

            <!-- Cloud promo intentionally removed from the active UI. -->

            <div class="mode-links">
                <button class="mode-link" @click=${() => this._saveMode('local')}>Use local AI</button>
                <button class="mode-link" @click=${() => this._saveMode('subscription')}>面试与笔试</button>
            </div>
        `;
    }

    // ── Local AI mode ──

    _renderLocalMode() {
        return html`
            <details class="config-section">
                <summary class="config-summary">
                    <span class="config-summary-text">
                        <span class="config-summary-title">${this.t('Language model')}</span>
                        <span class="config-summary-description">Local GGUF model</span>
                    </span>
                    ${this._renderConfigChevron()}
                </summary>
                <div class="config-content">
                    <div class="form-group">
                        <label class="form-label">Model</label>
                        <select
                            .value=${this._useCustomLocalLlmModel ? 'custom' : this._localLlmModel}
                            @change=${event => this._selectLocalLlmModel(event.target.value)}
                        >
                            ${LOCAL_LLM_PRESETS.map(preset => html`<option value=${preset.value}>${preset.label}</option>`)}
                            <option value="custom">Custom Hugging Face model or local GGUF…</option>
                        </select>
                        ${
                            this._useCustomLocalLlmModel
                                ? html`
                                      <input
                                          type="text"
                                          placeholder="owner/repository:quant or /absolute/model.gguf"
                                          .value=${this._localLlmModel}
                                          @input=${event => this._saveLocalLlmModel(event.target.value)}
                                      />
                                  `
                                : ''
                        }
                        <div class="form-hint">Sizes include the vision model. Q4 uses less memory; Q8 preserves more quality.</div>
                    </div>
                </div>
            </details>

            <details class="config-section">
                <summary class="config-summary">
                    <span class="config-summary-text">
                        <span class="config-summary-title">${this.t('Transcription')}</span>
                        <span class="config-summary-description">Whisper speech-to-text model</span>
                    </span>
                    ${this._renderConfigChevron()}
                </summary>
                <div class="config-content">
                    <div class="form-group">
                        <div class="whisper-label-row">
                            <label class="form-label">Whisper Model</label>
                            ${this.whisperDownloading ? html`<div class="whisper-spinner"></div>` : ''}
                        </div>
                        <select .value=${this._whisperModel} @change=${e => this._saveWhisperModel(e.target.value)}>
                            <option value="tiny.en" ?selected=${this._whisperModel === 'tiny.en'}>Tiny English (75 MB, fastest)</option>
                            <option value="base.en" ?selected=${this._whisperModel === 'base.en'}>Base English (142 MB)</option>
                            <option value="small.en" ?selected=${this._whisperModel === 'small.en'}>Small English (466 MB, most accurate)</option>
                        </select>
                        <div class="form-hint">${this.whisperDownloading ? 'Downloading model...' : 'Downloaded automatically on first use'}</div>
                    </div>
                </div>
            </details>

            ${this._renderStartButton()} ${this._renderDivider()}

            <!-- Cloud promo intentionally removed from the active UI. -->

            <div class="mode-links">
                <button class="mode-link" @click=${() => this._saveMode('byok')}>Use own API keys</button>
                <button class="mode-link" @click=${() => this._saveMode('subscription')}>面试与笔试</button>
            </div>
        `;
    }

    async _selectSessionPurpose(purpose) {
        if (!['interview', 'written'].includes(purpose) || this.isInitializing) return;
        this._sessionPurpose = purpose;
        await desknote.storage.updatePreference('sessionPurpose', purpose);
        await this._checkPermissions();
    }

    async _saveService(key, value) {
        this._servicesError = '';
        const result = await desknote.storage.updatePreference(key, value);
        if (result.success) this._services = { ...this._services, [key]: value };
        else this._servicesError = result.error;
        return result.success;
    }

    // Interview and written test each own a separate preference, so changing one never changes the other.
    _renderThinkingSwitch() {
        const written = this._sessionPurpose === 'written';
        const key = written ? 'writtenThinking' : 'interviewThinking';
        const enabled = this._services[key] ?? written;
        return html`
            <label class="config-checkbox">
                <input type="checkbox" .checked=${enabled} @change=${event => this._saveService(key, event.currentTarget.checked)} />
                <span class="config-checkbox-text">
                    <span class="config-summary-title">${this.t(written ? '笔试：先思考再回答' : '面试：先思考再回答')}</span>
                    <span class="config-summary-description"
                        >${this.t('难题更准，但第一个字可能要等十几到几十秒；思考过程会实时显示。只对回答 API 生效（Claude 对应高/低思考强度），面试和笔试分别设置。')}</span
                    >
                </span>
            </label>
        `;
    }

    _renderServices() {
        const windows = window.deskNoteApp?.platform === 'win32';
        const speech = this._services.speechProvider || 'local';
        const answer = this._services.answerMode || 'codex';
        const provider = this._services.answerApiProvider === 'claude' ? 'claude' : 'deepseek';
        const field = (key, label, placeholder = '', list = '') => html`
            <label class="form-group">
                <span class="form-label">${this.t(label)}</span>
                <input
                    .value=${this._services[key] || ''}
                    placeholder=${this.t(placeholder)}
                    list=${list || nothing}
                    @change=${event => this._saveService(key, event.currentTarget.value.trim())}
                />
            </label>
        `;
        const credential = (key, label) => html`
            <label class="form-group"><span class="form-label">${this.t(label)}</span>${this._renderCredentialInput(key)}</label>
        `;
        return html`
            <label class="form-group">
                <span class="form-label">${this.t('回答服务')}</span>
                <select .value=${answer} @change=${event => this._saveService('answerMode', event.currentTarget.value)}>
                    <option value="codex" .selected=${answer === 'codex'}>ChatGPT / Codex</option>
                    <option value="api" .selected=${answer === 'api'}>${this.t('回答 API（DeepSeek / Claude）')}</option>
                    ${this._sessionPurpose === 'written' && answer !== 'none' ? '' : html`<option value="none" .selected=${answer === 'none'}>${this.t('仅转写')}</option>`}
                </select>
            </label>
            ${
                answer === 'api'
                    ? html`
                          <label class="form-group">
                              <span class="form-label">${this.t('服务商')}</span>
                              <select
                                  id="answerApiProvider"
                                  .value=${provider}
                                  @change=${event => this._saveService('answerApiProvider', event.currentTarget.value)}
                              >
                                  <option value="deepseek" .selected=${provider === 'deepseek'}>DeepSeek</option>
                                  <option value="claude" .selected=${provider === 'claude'}>Claude</option>
                              </select>
                          </label>
                          ${
                              provider === 'claude'
                                  ? html`
                                        <div class="form-hint">
                                            ${this.t('通过本机 Claude-Cage 的 cage claude 回答，使用 Cage 里登录的 Claude 账号，不需要 API Key；Claude 直接识图。')}
                                        </div>
                                        ${field('answerApiClaudeModel', '回答模型', 'sonnet', 'claudeModelPresets')}
                                        <datalist id="claudeModelPresets">
                                            ${CLAUDE_MODEL_PRESETS.map(({ value, label }) => html`<option value=${value} label=${label}></option>`)}
                                        </datalist>
                                    `
                                  : html`
                                        <div class="form-hint">
                                            ${this.t('使用 DeepSeek 官方 API 时，地址填 https://api.deepseek.com，文字和图片模型都可填 deepseek-flash。')}
                                        </div>
                                        ${field('answerApiBaseUrl', '回答 API Base URL')} ${credential('answerApi', '回答 API Key')}
                                        ${field('answerApiModel', '文字回答模型')}
                                        ${field('answerApiImageModel', '图片回答模型', '留空则使用文字回答模型')}
                                    `
                          }
                          ${this._renderThinkingSwitch()}
                      `
                    : ''
            }
            ${
                answer !== 'none'
                    ? html`
                          <label class="form-group">
                              <span class="form-label">${this.t('上下文轮数')}</span>
                              <input
                                  type="number"
                                  min="0"
                                  max="50"
                                  required
                                  .value=${String(this._services.answerContextTurns ?? 3)}
                                  @change=${event => {
                                      const input = event.currentTarget;
                                      if (input.checkValidity()) void this._saveService('answerContextTurns', input.valueAsNumber);
                                  }}
                              />
                          </label>
                      `
                    : ''
            }
            ${
                this._sessionPurpose === 'written'
                    ? ''
                    : html`
                          <label class="form-group">
                              <span class="form-label">${this.t('语音识别服务')}</span>
                              <select
                                  .value=${speech}
                                  @change=${async event => {
                                      const provider = event.currentTarget.value;
                                      if (
                                          (await this._saveService('speechProvider', provider)) &&
                                          provider !== 'local' &&
                                          this._subscriptionAudioMode === 'files_only'
                                      ) {
                                          if (await this._saveService('subscriptionAudioMode', 'speaker_only'))
                                              this._subscriptionAudioMode = 'speaker_only';
                                      }
                                      await this._checkPermissions();
                                  }}
                              >
                                  <option value="local" .selected=${speech === 'local'}>
                                      ${this.t(windows ? '本地千问 0.6B Q8' : '本地千问 1.7B MLX')}
                                  </option>
                                  <option value="bailian" .selected=${speech === 'bailian'}>${this.t('阿里云百炼')}</option>
                                  <option value="tencent" .selected=${speech === 'tencent'}>${this.t('腾讯云')}</option>
                              </select>
                          </label>
                          ${
                              speech === 'bailian'
                                  ? html`
                                        ${credential('bailian', '百炼语音 API Key')} ${field('bailianWsUrl', '百炼 WebSocket 地址')}
                                        ${field('bailianModel', '百炼语音模型')}
                                    `
                                  : ''
                          }
                          ${
                              speech === 'tencent'
                                  ? html`
                                        ${credential('tencentAppId', '腾讯云 AppID')} ${credential('tencentSecretId', '腾讯云 SecretId')}
                                        ${credential('tencentSecretKey', '腾讯云 SecretKey')} ${field('tencentEngineModel', '腾讯云语音引擎')}
                                    `
                                  : ''
                          }
                          ${
                              windows && speech === 'local'
                                  ? html`
                                        <details>
                                            <summary>${this.t('Windows 本地千问高级配置')}</summary>
                                            ${field('windowsQwenExecutable', '轻语运行时', '留空自动检测 engine.exe')}
                                            ${field('windowsQwenModelsDir', '轻语模型缓存', '留空读取轻语设置')}
                                        </details>
                                    `
                                  : ''
                          }
                      `
            }
            ${this._credentialError || this._servicesError ? html`<div role="alert">${this._credentialError || this._servicesError}</div>` : ''}
        `;
    }

    async _phoneAction(action) {
        if (this._phoneBusy) return;
        this._phoneBusy = true;
        this._phoneError = '';
        try {
            this._phone = await window.deskNoteApp[action]();
        } catch (error) {
            this._phoneError = error.message;
        } finally {
            this._phoneBusy = false;
        }
    }

    _renderPhone() {
        return html`
            <details
                @toggle=${event => {
                    if (event.target.open) void this._phoneAction('getPhoneStatus');
                }}
            >
                <summary>${this.t('手机提词')}</summary>
                <p class="form-hint">
                    ${this.t('手机和电脑需要连到同一个局域网。用手机浏览器访问地址，再输入配对码，即可查看当前会话的转录和回答。')}
                </p>
                ${
                    this._phone?.running
                        ? html`
                              ${this._phone.urls.map(url => html`<div><code>${url}</code></div>`)}
                              <p>${this.t('配对码')} <strong>${this._phone.code}</strong></p>
                              <button type="button" ?disabled=${this._phoneBusy} @click=${() => this._phoneAction('renewPhoneCode')}>
                                  ${this.t('更换配对码')}
                              </button>
                              <button type="button" ?disabled=${this._phoneBusy} @click=${() => this._phoneAction('stopPhone')}>
                                  ${this.t('关闭手机提词')}
                              </button>
                          `
                        : html`<button type="button" ?disabled=${this._phoneBusy} @click=${() => this._phoneAction('startPhone')}>
                              ${this.t('开启手机提词')}
                          </button>`
                }
                ${this._phoneError ? html`<p role="alert">${this._phoneError}</p>` : ''}
            </details>
        `;
    }

    _renderSubscriptionMode() {
        return html`
            <section id="sessionPurpose" role="group" aria-label=${this.t('选择使用模式')} style="display:flex;gap:10px;margin-bottom:14px">
                ${['interview', 'written'].map(
                    purpose =>
                        html`<button
                            id=${purpose + 'Mode'}
                            aria-pressed=${this._sessionPurpose === purpose ? 'true' : 'false'}
                            ?disabled=${this.isInitializing}
                            @click=${() => this._selectSessionPurpose(purpose)}
                            style=${'flex:1;padding:12px;color:var(--text-primary);background:var(--bg-surface);border:2px solid ' + (this._sessionPurpose === purpose ? 'var(--accent, #60a5fa)' : 'var(--border, #555)')}
                        >
                            <strong>${this.t(purpose === 'interview' ? '面试模式' : '笔试模式')}</strong
                            ><span style="display:block;margin-top:6px"
                                >${this.t(purpose === 'interview' ? '自动语音 + 截图解题' : '仅截图解题，不开启语音')}</span
                            >
                        </button>`
                )}
            </section>
            <details id="purposePrompt" class="config-section">
                <summary class="config-summary">${this.t('当前模式的默认提示词（可修改）')}</summary>
                <textarea
                    id="purposePromptInput"
                    rows="6"
                    aria-label=${this.t('模式提示词')}
                    style="width:100%;box-sizing:border-box"
                    .value=${this._purposePrompts[this._sessionPurpose] || ''}
                    @change=${async e => {
                        const purpose = this._sessionPurpose,
                            value = e.target.value;
                        this._purposePrompts = { ...this._purposePrompts, [purpose]: value };
                        await desknote.storage.updatePreference(purpose + 'Prompt', value);
                        const saved = await desknote.storage.getPreferences();
                        this._purposePrompts = { ...this._purposePrompts, [purpose]: saved[purpose + 'Prompt'] };
                    }}
                ></textarea>
            </details>
            ${this._renderServices()} ${this._renderPhone()}
            <div ?hidden=${this._sessionPurpose === 'written'}>
                <label class="form-group"
                    ><span class="form-label">${this.t('语音输入来源')}</span>
                    <select
                        .value=${this._subscriptionAudioMode}
                        @change=${async e => {
                            this._subscriptionAudioMode = e.target.value;
                            await desknote.storage.updatePreference('subscriptionAudioMode', e.target.value);
                            await this._checkPermissions();
                        }}
                    >
                        <option
                            value="files_only"
                            ?disabled=${['bailian', 'tencent'].includes(this._services.speechProvider)}
                            .selected=${this._subscriptionAudioMode === 'files_only'}
                        >
                            ${this.t('只导入音频与截图（不持续录音）')}
                        </option>
                        <option value="mic_only" .selected=${this._subscriptionAudioMode === 'mic_only'}>
                            ${this.t('麦克风（中英文自动识别）')}
                        </option>
                        <option value="speaker_only" .selected=${this._subscriptionAudioMode === 'speaker_only'}>${this.t('系统声音')}</option>
                        <option value="both" .selected=${this._subscriptionAudioMode === 'both'}>${this.t('麦克风与系统声音')}</option>
                    </select>
                </label>
            </div>
            <div class="form-hint">
                ${this.t('Answer language')}：${this.t(this._answerLanguage === 'cmn-CN' ? '简体中文' : this._answerLanguage === 'auto' ? 'Follow the question language' : this._answerLanguage || '简体中文')}
                ·
                ${this._sessionPurpose === 'written' ? this.t('无语音输入') : this.t('Speech recognition language') + '：' + this.t(this._asrLanguage === 'auto' ? '自动识别中英文' : this._asrLanguage === 'Chinese' ? '中文' : 'English')}
            </div>
            ${this._renderStartButton()}
            <div role="status">${this.t(this.statusText)}</div>
            <div class="mode-links">
                <button class="mode-link" @click=${() => this._saveMode('byok')}>${this.t('API Key 模式')}</button>
                <button class="mode-link" @click=${() => this._saveMode('local')}>${this.t('全部本地模式')}</button>
            </div>
        `;
    }

    // ── Main render ──

    render() {
        const helpIcon = html`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
            <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">
                <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0m9 5v.01" />
                <path d="M12 13.5a1.5 1.5 0 0 1 1-1.5a2.6 2.6 0 1 0-3-4" />
            </g>
        </svg>`;
        const closeIcon = html`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
            <path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18 6L6 18M6 6l12 12" />
        </svg>`;

        return html`
            <div class="form-wrapper">
                ${
                    this._mode === 'local'
                        ? html`
                              <div class="title-row">
                                  <div class="page-title">Desknote <span class="mode-suffix">${this.t('Local AI')}</span></div>
                                  <button class="help-btn" @click=${this._openLocalHelp} aria-label="Open Local AI help">${helpIcon}</button>
                              </div>
                          `
                        : html`
                              <div class="page-title">
                                  Desknote
                                  <span class="mode-suffix">${this._mode === 'subscription' ? this.t('桌面笔记') : this.t('BYOK')}</span>
                              </div>
                          `
                }
                <div class="page-subtitle">
                    ${this._mode === 'subscription' ? this.t('面试、笔试与语音转写') : this._mode === 'byok' ? this.t('Bring your own API keys') : this.t('Run models locally on your machine')}
                </div>

                <!-- Cloud mode render branch intentionally disabled. -->
                ${this._mode === 'subscription' ? this._renderSubscriptionMode() : ''} ${this._mode === 'byok' ? this._renderByokMode() : ''}
                ${this._mode === 'local' ? this._renderLocalMode() : ''}
            </div>
            ${this._mode === 'local' && this._showLocalHelp ? this._renderLocalHelp(closeIcon) : ''}
        `;
    }

    _renderLocalHelp(closeIcon) {
        return html`
            <div class="help-dialog-backdrop" @click=${this._closeLocalHelp}>
                <section class="help-dialog" role="dialog" aria-modal="true" aria-labelledby="local-help-title" @click=${this._handleHelpDialogClick}>
                    <div class="help-dialog-header">
                        <div id="local-help-title" class="help-dialog-title">Local AI setup</div>
                        <button class="help-btn" @click=${this._closeLocalHelp} aria-label="Close Local AI help">${closeIcon}</button>
                    </div>

                    <div class="help-content">
                        <div class="help-section">
                            <div class="help-section-title">Native local AI</div>
                            <div class="help-section-text">
                                Desknote runs llama.cpp and whisper.cpp directly. Everything stays on your computer — no external AI service or Ollama
                                installation is required.
                            </div>
                        </div>

                        <div class="help-section">
                            <div class="help-section-title">Automatic setup</div>
                            <div class="help-section-text">
                                The correct native runners, selected Whisper model, and language model are downloaded and checksum-verified on first
                                use. They are stored in the Desknote config directory.
                            </div>
                        </div>

                        <div class="help-section">
                            <div class="help-section-title">Default model</div>
                            <div class="help-models">
                                <div class="help-model">
                                    <span class="help-model-name">Qwen3.5 4B Q4_K_M</span><span>About 2.7 GB — balanced local quality and speed</span>
                                </div>
                            </div>
                        </div>

                        <div class="help-section">
                            <div class="help-section-title">Whisper</div>
                            <div class="help-section-text">
                                The selected whisper.cpp model is downloaded automatically once and kept in the config directory.
                            </div>
                        </div>

                        <hr class="help-divider" />

                        <div class="help-section">
                            <div class="help-section-title">Computer hanging or slow?</div>
                            <div class="help-section-text">
                                Running models locally uses a lot of RAM and CPU. If your computer slows down or freezes, it's likely the LLM. Switch
                                back to BYOK mode if you want to use a hosted provider instead.
                            </div>
                        </div>

                        <button
                            class="help-cloud-btn"
                            @click=${() => {
                                this._closeLocalHelp();
                                this._saveMode('byok');
                            }}
                        >
                            Switch to BYOK
                        </button>
                    </div>
                </section>
            </div>
        `;
    }
}

customElements.define('main-view', MainView);
