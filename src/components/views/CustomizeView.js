import { LocalizedElement, setInterfaceLanguage } from '../../utils/localized-element.js';
import { html, css } from '../../assets/lit-core-2.7.4.min.js';
import { unifiedPageStyles } from './sharedPageStyles.js';

export class CustomizeView extends LocalizedElement {
    static styles = [
        unifiedPageStyles,
        css`
            .unified-page {
                padding-top: calc(38px + var(--space-lg));
                scroll-padding-top: 38px;
            }
            .danger-surface {
                border-color: var(--danger);
            }

            .warning-callout {
                position: relative;
                margin-top: 4px;
                padding: 8px 12px;
                border: 1px solid var(--danger);
                border-radius: var(--radius-sm);
                color: var(--danger);
                font-size: var(--font-size-xs);
                line-height: 1.4;
                background: rgba(239, 68, 68, 0.06);
            }

            .warning-callout::before {
                content: '';
                position: absolute;
                top: -6px;
                left: 16px;
                width: 10px;
                height: 10px;
                background: var(--bg-surface);
                border-top: 1px solid var(--danger);
                border-left: 1px solid var(--danger);
                transform: rotate(45deg);
            }

            .toggle-row {
                display: flex;
                align-items: center;
                gap: var(--space-sm);
                padding: var(--space-sm);
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                background: var(--bg-elevated);
            }

            .toggle-input {
                width: 14px;
                height: 14px;
                accent-color: var(--text-primary);
                cursor: pointer;
            }

            .toggle-label {
                color: var(--text-primary);
                font-size: var(--font-size-sm);
                cursor: pointer;
                user-select: none;
            }

            .slider-wrap {
                display: flex;
                flex-direction: column;
                align-items: stretch;
                gap: var(--space-xs);
            }

            .slider-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: var(--space-sm);
            }

            .slider-value {
                font-family: var(--font-mono);
                font-size: var(--font-size-xs);
                color: var(--text-secondary);
                background: var(--bg-elevated);
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                padding: 2px 8px;
            }

            .slider-input {
                -webkit-appearance: none;
                appearance: none;
                width: 100%;
                height: 4px;
                border-radius: 2px;
                background: var(--border);
                outline: none;
                cursor: pointer;
            }

            .color-input {
                width: 44px;
                height: 28px;
                padding: 2px;
                background: var(--bg-elevated);
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                cursor: pointer;
            }

            .slider-input::-webkit-slider-thumb {
                -webkit-appearance: none;
                appearance: none;
                width: 14px;
                height: 14px;
                border-radius: 50%;
                background: var(--text-primary);
                border: none;
            }

            .slider-input::-moz-range-thumb {
                width: 14px;
                height: 14px;
                border-radius: 50%;
                background: var(--text-primary);
                border: none;
            }

            .keybind-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: var(--space-sm) 0;
                border-bottom: 1px solid var(--border);
            }

            .keybind-row:last-of-type {
                border-bottom: none;
            }

            .keybind-name {
                color: var(--text-secondary);
                font-size: var(--font-size-sm);
            }

            .keybind-input {
                width: 140px;
                text-align: center;
                font-family: var(--font-mono);
                font-size: var(--font-size-xs);
            }

            .danger-button {
                border: 1px solid var(--danger);
                color: var(--danger);
                background: transparent;
                border-radius: var(--radius-sm);
                padding: 9px 12px;
                font-size: var(--font-size-sm);
                cursor: pointer;
                transition: background var(--transition);
            }

            .danger-button:hover {
                background: rgba(241, 76, 76, 0.11);
            }

            .danger-button:disabled {
                opacity: 0.5;
                cursor: not-allowed;
            }

            .status {
                margin-top: var(--space-sm);
                padding: var(--space-sm);
                border-radius: var(--radius-sm);
                border: 1px solid var(--border);
                font-size: var(--font-size-xs);
            }

            .status.success {
                border-color: var(--success);
                color: var(--success);
            }

            .status.error {
                border-color: var(--danger);
                color: var(--danger);
            }
        `,
    ];

    static properties = {
        subscriptionModels: { state: true },
        subscriptionModel: { state: true },
        subscriptionReasoning: { state: true },
        subscriptionFast: { state: true },
        nonFocusableSession: { state: true },
        overlayDisplayId: { state: true },
        displays: { state: true },
        macOSAudioCapture: { state: true },
        modelListLoading: { state: true },
        modelListError: { state: true },
        applicationControls: { state: true },
        appControlsError: { state: true },
        selectedProfile: { type: String },
        selectedLanguage: { type: String },
        selectedImageQuality: { type: String },
        layoutMode: { type: String },
        keybinds: { type: Object },
        googleSearchEnabled: { type: Boolean },
        codeFollow: { type: Boolean },
        englishInterview: { type: Boolean },
        hideCandidateTranscript: { type: Boolean },
        backgroundTransparency: { type: Number },
        fontSize: { type: Number },
        uiScale: { type: Number },
        uiTextColor: { type: String },
        uiTextAlpha: { type: Number },
        questionThumbnails: { state: true },
        interfaceMode: { state: true },
        theme: { type: String },
        asrLanguage: { state: true },
        providerMode: { state: true },
        microphoneDevices: { state: true },
        microphoneDeviceId: { state: true },
        outputDevices: { state: true },
        speechOutputDeviceId: { state: true },
        microphoneProcessing: { state: true },
        microphoneError: { state: true },
        onProfileChange: { type: Function },
        onLanguageChange: { type: Function },
        onImageQualityChange: { type: Function },
        onLayoutModeChange: { type: Function },
        isClearing: { type: Boolean },
        isRestoring: { type: Boolean },
        clearStatusMessage: { type: String },
        clearStatusType: { type: String },
    };

    constructor() {
        super();
        this.selectedProfile = 'interview';
        this.selectedLanguage = 'cmn-CN';
        this.selectedImageQuality = 'medium';
        this.layoutMode = 'normal';
        this.keybinds = this.getDefaultKeybinds();
        this.onProfileChange = () => {};
        this.onLanguageChange = () => {};
        this.onImageQualityChange = () => {};
        this.onLayoutModeChange = () => {};
        this.googleSearchEnabled = true;
        this.codeFollow = true;
        this.englishInterview = false;
        this.hideCandidateTranscript = false;
        this.isClearing = false;
        this.isRestoring = false;
        this.clearStatusMessage = '';
        this.clearStatusType = '';
        this.backgroundTransparency = 0.8;
        this.fontSize = 20;
        this.uiScale = window.deskNoteAppearance.UI_SCALE.default;
        this.uiTextColor = window.deskNoteAppearance.UI_TEXT_COLOR_DEFAULT;
        this.uiTextAlpha = window.deskNoteAppearance.UI_TEXT_ALPHA.default;
        this.questionThumbnails = false;
        this.interfaceMode = 'professional';
        this.audioMode = 'speaker_only';
        this.customPrompt = '';
        this.theme = 'dark';
        this.microphoneDevices = [];
        this.microphoneDeviceId = '';
        this.outputDevices = [];
        this.speechOutputDeviceId = '';
        this.microphoneError = '';
        this.subscriptionModels = [];
        this.subscriptionModel = 'auto';
        this.subscriptionReasoning = 'low';
        this.subscriptionFast = false;
        this.nonFocusableSession = true;
        this.overlayDisplayId = null;
        this.displays = [];
        this.macOSAudioCapture = 'loopback';
        this.modelListLoading = false;
        this.modelListError = '';
        this.applicationControls = null;
        this.appControlsError = '';
        this._onAppControlsChange = state => {
            this.applicationControls = state;
        };
        this._loadFromStorage();
    }

    connectedCallback() {
        super.connectedCallback();
        this._refreshAppControls();
        this._unsubscribeAppControls = desknote.storage.onAppControlsChanged(this._onAppControlsChange);
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this._unsubscribeAppControls?.();
    }

    async _refreshAppControls() {
        try {
            this.applicationControls = await desknote.storage.getAppControls();
        } catch (error) {
            this.appControlsError = error.message;
        }
    }

    appControlKey(control) {
        const state = this.applicationControls?.[control];
        const key = (state?.key || '').replace('Cmd', '⌘').replace('Ctrl', '⌃').replace('Shift', '⇧').replace('Alt', '⌥').replaceAll('+', '');
        return key + (state?.registered === false ? this.t('（快捷键被占用）') : '');
    }

    _renderAppControls() {
        if (!desknote.isMacOS) return '';
        return html`<section id="appControls" class="surface">
            <div class="surface-title">${this.t('应用显示与退出')}</div>
            <label
                ><input
                    id="showMenuBarIcon"
                    style="width:auto;display:inline-block;margin:0 8px 0 0;flex:none"
                    type="checkbox"
                    .checked=${this.applicationControls?.menuBarVisible ?? true}
                    ?disabled=${!this.applicationControls}
                    @change=${async event => {
                        const result = await desknote.storage.setMenuBarVisible(event.target.checked);
                        this.appControlsError = result.success ? '' : result.error;
                        await this._refreshAppControls();
                    }}
                />
                ${this.t('显示菜单栏图标')}</label
            >
            <p>
                ${this.t('显示/隐藏窗口')} ${this.appControlKey('restore')} · ${this.t('切换菜单栏图标')} ${this.appControlKey('toggleMenuBar')} ·
                ${this.t('正常退出软件（不清空历史）')} ${this.appControlKey('quit')}
            </p>
            <p>${this.t('图标隐藏后可用快捷键恢复；完全退出后，请从“应用程序”重新打开。未提交截图不会在退出后保留。')}</p>
            <button id="quitFromSettings" @click=${() => window.deskNoteApp.quit()}>${this.t('退出软件')}</button>
            ${this.appControlsError || this.applicationControls?.warning ? html`<div role="alert">${this.appControlsError || this.applicationControls.warning}</div>` : ''}
        </section>`;
    }

    getThemes() {
        return desknote.theme.getAll();
    }

    async _loadFromStorage() {
        try {
            const [prefs, keybinds] = await Promise.all([desknote.storage.getPreferences(), desknote.storage.getKeybinds()]);
            this.googleSearchEnabled = prefs.googleSearchEnabled ?? true;
            this.codeFollow = prefs.codeFollow !== false;
            this.englishInterview = prefs.englishInterview === true;
            this.hideCandidateTranscript = prefs.hideCandidateTranscript === true;
            this.backgroundTransparency = prefs.backgroundTransparency ?? 0.8;
            this.fontSize = Number.isFinite(Number(prefs.fontSize)) ? Number(prefs.fontSize) : 20;
            this.uiScale = window.deskNoteAppearance.normalizeUiScale(prefs.uiScale);
            this.uiTextColor = window.deskNoteAppearance.normalizeUiTextColor(prefs.uiTextColor);
            this.uiTextAlpha = window.deskNoteAppearance.normalizeUiTextAlpha(prefs.uiTextAlpha);
            this.questionThumbnails = prefs.questionThumbnails === true;
            this.interfaceMode = prefs.interfaceMode === 'simple' ? 'simple' : 'professional';
            this.audioMode = prefs.audioMode ?? 'speaker_only';
            this.customPrompt = prefs.customPrompt ?? '';
            this.theme = prefs.theme ?? 'dark';
            this.asrLanguage = prefs.asrLanguage || 'auto';
            this.providerMode = prefs.providerMode;
            this.subscriptionModel = prefs.subscriptionModel || 'auto';
            this.subscriptionReasoning = prefs.subscriptionReasoning || 'low';
            this.subscriptionFast = prefs.subscriptionFast === true;
            this.nonFocusableSession = prefs.nonFocusableSession !== false;
            this.overlayDisplayId = Number.isInteger(prefs.overlayDisplayId) ? prefs.overlayDisplayId : null;
            this.macOSAudioCapture = prefs.macOSAudioCapture === 'systemAudioDump' ? 'systemAudioDump' : 'loopback';
            void this.refreshDisplays();
            if (this.providerMode === 'subscription') void this.refreshSubscriptionModels();
            this.microphoneDeviceId = prefs.microphoneDeviceId || '';
            this.speechOutputDeviceId = prefs.speechOutputDeviceId || '';
            this.microphoneProcessing = prefs.microphoneProcessing || 'communications';
            void this.refreshMicrophones();
            void this.refreshOutputDevices();
            this.audioMode = prefs.providerMode === 'subscription' ? prefs.subscriptionAudioMode || 'files_only' : prefs.audioMode || 'speaker_only';
            if (keybinds) {
                this.keybinds = { ...this.getDefaultKeybinds(), ...keybinds };
            }
            this.updateBackgroundAppearance();
            this.updateFontSize();
            this.requestUpdate();
        } catch (error) {
            console.error('Error loading settings:', error);
        }
    }

    getProfiles() {
        return [
            { value: 'interview', name: this.t('Job Interview') },
            { value: 'sales', name: this.t('Sales Call') },
            { value: 'meeting', name: this.t('Business Meeting') },
            { value: 'presentation', name: this.t('Presentation') },
            { value: 'negotiation', name: this.t('Negotiation') },
            { value: 'exam', name: this.t('Exam Assistant') },
        ];
    }

    getLanguages() {
        return [
            { value: 'en-US', name: this.t('English (US)') },
            { value: 'en-GB', name: this.t('English (UK)') },
            { value: 'en-AU', name: 'English (Australia)' },
            { value: 'en-IN', name: 'English (India)' },
            { value: 'de-DE', name: 'German (Germany)' },
            { value: 'es-US', name: 'Spanish (US)' },
            { value: 'es-ES', name: 'Spanish (Spain)' },
            { value: 'fr-FR', name: 'French (France)' },
            { value: 'fr-CA', name: 'French (Canada)' },
            { value: 'hi-IN', name: 'Hindi (India)' },
            { value: 'pt-BR', name: 'Portuguese (Brazil)' },
            { value: 'ar-XA', name: 'Arabic (Generic)' },
            { value: 'id-ID', name: 'Indonesian (Indonesia)' },
            { value: 'it-IT', name: 'Italian (Italy)' },
            { value: 'ja-JP', name: 'Japanese (Japan)' },
            { value: 'tr-TR', name: 'Turkish (Turkey)' },
            { value: 'vi-VN', name: 'Vietnamese (Vietnam)' },
            { value: 'bn-IN', name: 'Bengali (India)' },
            { value: 'gu-IN', name: 'Gujarati (India)' },
            { value: 'kn-IN', name: 'Kannada (India)' },
            { value: 'ml-IN', name: 'Malayalam (India)' },
            { value: 'mr-IN', name: 'Marathi (India)' },
            { value: 'ta-IN', name: 'Tamil (India)' },
            { value: 'te-IN', name: 'Telugu (India)' },
            { value: 'nl-NL', name: 'Dutch (Netherlands)' },
            { value: 'ko-KR', name: 'Korean (South Korea)' },
            { value: 'cmn-CN', name: this.t('Mandarin Chinese (China)') },
            { value: 'pl-PL', name: 'Polish (Poland)' },
            { value: 'ru-RU', name: 'Russian (Russia)' },
            { value: 'th-TH', name: 'Thai (Thailand)' },
        ];
    }

    getDefaultKeybinds() {
        const isMac = desknote.isMacOS || navigator.platform.includes('Mac');
        return {
            moveUp: isMac ? 'Alt+Up' : 'Ctrl+Up',
            moveDown: isMac ? 'Alt+Down' : 'Ctrl+Down',
            moveLeft: isMac ? 'Alt+Left' : 'Ctrl+Left',
            moveRight: isMac ? 'Alt+Right' : 'Ctrl+Right',
            toggleVisibility: isMac ? 'Cmd+\\' : 'Ctrl+\\',
            toggleClickThrough: isMac ? 'Cmd+M' : 'Ctrl+M',
            toggleMenuBarIcon: isMac ? 'Cmd+Shift+M' : 'Ctrl+Shift+M',
            quitApplication: isMac ? 'Cmd+Alt+Q' : 'Ctrl+Alt+Q',
            nextStep: isMac ? 'Cmd+Enter' : 'Ctrl+Enter',
            collectQuestionScreenshot: isMac ? 'Cmd+Shift+Enter' : 'Ctrl+Shift+Enter',
            toggleQuestionPreview: isMac ? 'Cmd+Alt+P' : 'Ctrl+Alt+P',
            previousQuestionScreenshot: isMac ? 'Cmd+Alt+Left' : 'Ctrl+Alt+Left',
            nextQuestionScreenshot: isMac ? 'Cmd+Alt+Right' : 'Ctrl+Alt+Right',
            deleteQuestionScreenshot: isMac ? 'Cmd+Alt+Backspace' : 'Ctrl+Alt+Backspace',
            submitQuestionScreenshots: isMac ? 'Cmd+Alt+Enter' : 'Ctrl+Alt+Enter',
            toggleSessionHistory: isMac ? 'Cmd+Shift+H' : 'Ctrl+Shift+H',
            resumeLatest: isMac ? 'Cmd+Shift+L' : 'Ctrl+Shift+L',
            scrollInputsUp: isMac ? 'Cmd+Alt+Up' : 'Ctrl+Alt+Up',
            scrollInputsDown: isMac ? 'Cmd+Alt+Down' : 'Ctrl+Alt+Down',
            previousResponse: isMac ? 'Cmd+Shift+Left' : 'Ctrl+Shift+Left',
            nextResponse: isMac ? 'Cmd+Shift+Right' : 'Ctrl+Shift+Right',
            scrollUp: isMac ? 'Cmd+Shift+Up' : 'Ctrl+Shift+Up',
            scrollDown: isMac ? 'Cmd+Shift+Down' : 'Ctrl+Shift+Down',
            cancelAnswer: isMac ? 'Cmd+Shift+X' : 'Ctrl+Shift+X',
            restartApplication: isMac ? 'Cmd+Alt+R' : 'Ctrl+Alt+R',
            switchAnswerProvider: isMac ? 'Cmd+Shift+D' : 'Ctrl+Shift+D',
        };
    }

    getKeybindActions() {
        return [
            { key: 'moveUp', name: this.t('Move Window Up'), description: 'Move the app window up' },
            { key: 'moveDown', name: this.t('Move Window Down'), description: 'Move the app window down' },
            { key: 'moveLeft', name: this.t('Move Window Left'), description: 'Move the app window left' },
            { key: 'moveRight', name: this.t('Move Window Right'), description: 'Move the app window right' },
            { key: 'toggleMenuBarIcon', name: this.t('切换菜单栏图标'), description: '' },
            { key: 'quitApplication', name: this.t('正常退出软件（不清空历史）'), description: '' },
            { key: 'restartApplication', name: this.t('重启软件（保留会话与穿透）'), description: '' },
            { key: 'toggleVisibility', name: this.t('Toggle Visibility'), description: 'Show or hide the app window' },
            { key: 'toggleClickThrough', name: this.t('Toggle Click-through'), description: 'Enable or disable click-through mode' },
            { key: 'nextStep', name: this.t('Ask Next Step'), description: 'Take screenshot and ask for next step' },
            { key: 'collectQuestionScreenshot', name: this.t('追加长题截图'), description: '' },
            { key: 'toggleQuestionPreview', name: this.t('预览或关闭长题截图'), description: '' },
            { key: 'previousQuestionScreenshot', name: this.t('预览上一张截图'), description: '' },
            { key: 'nextQuestionScreenshot', name: this.t('预览下一张截图'), description: '' },
            { key: 'deleteQuestionScreenshot', name: this.t('删除当前截图'), description: '' },
            { key: 'submitQuestionScreenshots', name: this.t('提交长题全部截图'), description: '' },
            { key: 'cancelAnswer', name: this.t('中断当前回答'), description: '' },
            { key: 'switchAnswerProvider', name: this.t('切换回答 API（DeepSeek / Claude）'), description: '' },
            { key: 'toggleSessionHistory', name: this.t('当前会话历史'), description: '' },
            { key: 'resumeLatest', name: this.t('回到最新并自动跟随'), description: '' },
            { key: 'scrollInputsUp', name: this.t('输入记录向上翻页'), description: '' },
            { key: 'scrollInputsDown', name: this.t('输入记录向下翻页'), description: '' },
            { key: 'previousResponse', name: this.t('Previous Response'), description: 'Move to previous AI response' },
            { key: 'nextResponse', name: this.t('Next Response'), description: 'Move to next AI response' },
            { key: 'scrollUp', name: this.t('Scroll Response Up'), description: 'Scroll response content upward' },
            { key: 'scrollDown', name: this.t('Scroll Response Down'), description: 'Scroll response content downward' },
        ];
    }

    async saveKeybinds() {
        await desknote.storage.setKeybinds(this.keybinds);
    }

    handleProfileSelect(e) {
        this.selectedProfile = e.target.value;
        this.onProfileChange(this.selectedProfile);
    }

    handleLanguageSelect(e) {
        this.selectedLanguage = e.target.value;
        this.onLanguageChange(this.selectedLanguage);
    }

    handleImageQualitySelect(e) {
        this.selectedImageQuality = e.target.value;
        this.onImageQualityChange(this.selectedImageQuality);
    }

    handleLayoutModeSelect(e) {
        this.layoutMode = e.target.value;
        this.onLayoutModeChange(this.layoutMode);
    }

    async handleCustomPromptInput(e) {
        this.customPrompt = e.target.value;
        await desknote.storage.updatePreference('customPrompt', this.customPrompt);
    }

    async handleAudioModeSelect(e) {
        this.audioMode = e.target.value;
        await desknote.storage.updatePreference(this.providerMode === 'subscription' ? 'subscriptionAudioMode' : 'audioMode', this.audioMode);
        this.requestUpdate();
    }

    async handleThemeChange(e) {
        this.theme = e.target.value;
        await desknote.theme.save(this.theme);
        // The theme switch dropped any picked text color; the picker now shows the new theme's color.
        this.uiTextColor = null;
        this.updateBackgroundAppearance();
        this.requestUpdate();
    }

    async handleGoogleSearchChange(e) {
        this.googleSearchEnabled = e.target.checked;
        await desknote.storage.updatePreference('googleSearchEnabled', this.googleSearchEnabled);
        this.requestUpdate();
    }

    async handleBackgroundTransparencyChange(e) {
        this.backgroundTransparency = parseFloat(e.target.value);
        await desknote.storage.updatePreference('backgroundTransparency', this.backgroundTransparency);
        this.updateBackgroundAppearance();
        this.requestUpdate();
    }

    updateBackgroundAppearance() {
        const colors = desknote.theme.get(this.theme);
        desknote.theme.applyBackgrounds(colors.background, this.backgroundTransparency);
    }

    async handleFontSizeChange(e) {
        this.fontSize = parseInt(e.target.value, 10);
        await desknote.storage.updatePreference('fontSize', this.fontSize);
        this.updateFontSize();
        this.requestUpdate();
    }

    updateFontSize() {
        document.documentElement.style.setProperty('--response-font-size', `${this.fontSize}px`);
    }

    // Scale, text color and text opacity apply live on input; color and opacity are saved once the user lets go (change).
    // Unlike color and opacity, scale is also saved on each step while dragging: the main process grows the window's
    // minimum size with it (applyMinimumWindowSize), and that must track the zoom live. 11 slider steps bound the writes.
    async handleUiScaleInput(e) {
        const previous = this.uiScale;
        this.uiScale = desknote.theme.applyScale(e.target.value);
        if (this.uiScale !== previous) await desknote.storage.updatePreference('uiScale', this.uiScale);
    }

    async handleUiScaleChange(e) {
        this.uiScale = desknote.theme.applyScale(e.target.value);
        await desknote.storage.updatePreference('uiScale', this.uiScale);
    }

    handleUiTextColorInput(e) {
        this.uiTextColor = window.deskNoteAppearance.normalizeUiTextColor(e.target.value);
        desknote.theme.applyTextColor(this.uiTextColor, this.uiTextAlpha);
    }

    async handleUiTextColorChange(e) {
        this.handleUiTextColorInput(e);
        await desknote.storage.updatePreference('uiTextColor', this.uiTextColor);
    }

    handleUiTextAlphaInput(e) {
        this.uiTextAlpha = window.deskNoteAppearance.normalizeUiTextAlpha(e.target.value);
        desknote.theme.applyTextColor(this.uiTextColor, this.uiTextAlpha);
    }

    async handleUiTextAlphaChange(e) {
        this.handleUiTextAlphaInput(e);
        await desknote.storage.updatePreference('uiTextAlpha', this.uiTextAlpha);
    }

    handleKeybindChange(action, value) {
        this.keybinds = { ...this.keybinds, [action]: value };
        this.saveKeybinds();
        this.requestUpdate();
    }

    handleKeybindFocus(e) {
        e.target.placeholder = 'Press key combination...';
        e.target.select();
    }

    handleKeybindInput(e) {
        e.preventDefault();
        const modifiers = [];
        if (e.ctrlKey) modifiers.push('Ctrl');
        if (e.metaKey) modifiers.push('Cmd');
        if (e.altKey) modifiers.push('Alt');
        if (e.shiftKey) modifiers.push('Shift');
        let mainKey = e.key;

        switch (e.code) {
            case 'ArrowUp':
                mainKey = 'Up';
                break;
            case 'ArrowDown':
                mainKey = 'Down';
                break;
            case 'ArrowLeft':
                mainKey = 'Left';
                break;
            case 'ArrowRight':
                mainKey = 'Right';
                break;
            case 'Enter':
                mainKey = 'Enter';
                break;
            case 'Space':
                mainKey = 'Space';
                break;
            case 'Backslash':
                mainKey = '\\';
                break;
            default:
                if (e.key.length === 1) mainKey = e.key.toUpperCase();
                break;
        }

        if (['Control', 'Meta', 'Alt', 'Shift'].includes(e.key)) return;

        const action = e.target.dataset.action;
        const keybind = [...modifiers, mainKey].join('+');
        this.handleKeybindChange(action, keybind);
        e.target.value = keybind;
        e.target.blur();
    }

    async resetKeybinds() {
        this.keybinds = this.getDefaultKeybinds();
        await desknote.storage.setKeybinds(this.keybinds);
        this.requestUpdate();
    }

    async restoreAllSettings() {
        if (this.isRestoring) return;
        this.isRestoring = true;
        this.clearStatusMessage = '';
        this.clearStatusType = '';
        this.requestUpdate();
        try {
            // Restore all preferences to defaults
            const defaults = {
                customPrompt: '',
                selectedProfile: 'interview',
                selectedLanguage: 'cmn-CN',
                uiLanguage: 'zh-CN',
                asrLanguage: 'auto',
                subscriptionAudioMode: 'files_only',
                microphoneDeviceId: '',
                speechOutputDeviceId: '',
                microphoneProcessing: 'communications',
                selectedScreenshotInterval: '5',
                selectedImageQuality: 'medium',
                audioMode: 'speaker_only',
                fontSize: 20,
                uiScale: 1,
                uiTextColor: null,
                uiTextAlpha: 1,
                questionThumbnails: false,
                interfaceMode: 'professional',
                answerApiProvider: 'deepseek',
                backgroundTransparency: 0.8,
                googleSearchEnabled: false,
                theme: 'dark',
            };
            for (const [key, value] of Object.entries(defaults)) {
                await desknote.storage.updatePreference(key, value);
            }

            // Restore keybinds
            this.keybinds = this.getDefaultKeybinds();
            await desknote.storage.setKeybinds(this.keybinds);

            // Apply to local state
            this.selectedProfile = defaults.selectedProfile;
            this.selectedLanguage = defaults.selectedLanguage;
            this.selectedImageQuality = defaults.selectedImageQuality;
            this.audioMode = this.providerMode === 'subscription' ? defaults.subscriptionAudioMode : defaults.audioMode;
            this.asrLanguage = defaults.asrLanguage;
            this.microphoneDeviceId = defaults.microphoneDeviceId;
            this.speechOutputDeviceId = defaults.speechOutputDeviceId;
            this.microphoneProcessing = defaults.microphoneProcessing;
            setInterfaceLanguage(defaults.uiLanguage);
            this.fontSize = defaults.fontSize;
            this.uiScale = desknote.theme.applyScale(defaults.uiScale);
            this.uiTextColor = defaults.uiTextColor;
            this.uiTextAlpha = defaults.uiTextAlpha;
            desknote.theme.applyTextColor(this.uiTextColor, this.uiTextAlpha);
            this.applyQuestionThumbnails(defaults.questionThumbnails);
            this.applyInterfaceMode(defaults.interfaceMode);
            this.backgroundTransparency = defaults.backgroundTransparency;
            this.googleSearchEnabled = defaults.googleSearchEnabled;
            this.customPrompt = defaults.customPrompt;
            this.theme = defaults.theme;

            // Notify parent callbacks
            this.onProfileChange(defaults.selectedProfile);
            this.onLanguageChange(defaults.selectedLanguage);
            this.onImageQualityChange(defaults.selectedImageQuality);

            // Apply visual changes
            this.updateBackgroundAppearance();
            this.updateFontSize();
            await desknote.theme.save(defaults.theme);

            this.clearStatusMessage = this.t('All settings restored to defaults');
            this.clearStatusType = 'success';
        } catch (error) {
            console.error('Error restoring settings:', error);
            this.clearStatusMessage = `Error restoring settings: ${error.message}`;
            this.clearStatusType = 'error';
        } finally {
            this.isRestoring = false;
            this.requestUpdate();
        }
    }

    async clearLocalData() {
        if (this.isClearing) return;
        this.isClearing = true;
        this.clearStatusMessage = '';
        this.clearStatusType = '';
        this.requestUpdate();
        try {
            await desknote.storage.clearAll();
            this.clearStatusMessage = this.t('Successfully cleared all local data');
            this.clearStatusType = 'success';
            this.requestUpdate();
            setTimeout(() => {
                this.clearStatusMessage = this.t('Closing application...');
                this.requestUpdate();
                setTimeout(async () => {
                    await window.deskNoteApp.quit();
                }, 1000);
            }, 2000);
        } catch (error) {
            console.error('Error clearing data:', error);
            this.clearStatusMessage = `Error clearing data: ${error.message}`;
            this.clearStatusType = 'error';
        } finally {
            this.isClearing = false;
            this.requestUpdate();
        }
    }

    async refreshMicrophones() {
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            this.microphoneDevices = devices.filter(
                device => device.kind === 'audioinput' && !['default', 'communications'].includes(device.deviceId)
            );
            this.microphoneError = '';
        } catch (error) {
            this.microphoneError = error.message;
        }
    }

    async handleMicrophoneSelect(event) {
        this.microphoneDeviceId = event.target.value;
        await desknote.storage.updatePreference('microphoneDeviceId', this.microphoneDeviceId);
    }

    async refreshOutputDevices() {
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            this.outputDevices = devices
                .filter(device => device.kind === 'audiooutput')
                .map((device, index) => ({ deviceId: device.deviceId, label: device.label || this.t('输出设备') + ' ' + (index + 1) }));
        } catch (error) {
            this.outputDevices = [];
        }
    }

    async handleSpeechOutputDeviceSelect(event) {
        this.speechOutputDeviceId = event.target.value;
        await desknote.storage.updatePreference('speechOutputDeviceId', this.speechOutputDeviceId);
    }

    renderAudioSection() {
        return html`
            <section class="surface">
                <div class="surface-title">${this.t('Audio Input')}</div>
                <div class="form-grid">
                    <div class="form-group">
                        <label class="form-label">${this.t('Audio Mode')}</label>
                        <select id="audioMode" class="control" .value=${this.audioMode} @change=${this.handleAudioModeSelect}>
                            ${this.providerMode === 'subscription' ? html`<option value="files_only" .selected=${this.audioMode === 'files_only'}>${this.t('Files only (microphone off)')}</option>` : ''}
                            <option value="speaker_only" .selected=${this.audioMode === 'speaker_only'}>
                                ${this.t('Speaker Only (Interviewer)')}
                            </option>
                            <option value="mic_only" .selected=${this.audioMode === 'mic_only'}>${this.t('Microphone Only (Me)')}</option>
                            <option value="both" .selected=${this.audioMode === 'both'}>${this.t('Both Speaker and Microphone')}</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label class="form-label" for="speechOutputDevice">${this.t('朗读输出设备')}</label>
                        <select id="speechOutputDevice" class="control" @change=${this.handleSpeechOutputDeviceSelect}>
                            <option value="" .selected=${!this.speechOutputDeviceId}>${this.t('跟随系统默认输出')}</option>
                            ${this.speechOutputDeviceId && !this.outputDevices.some(device => device.deviceId === this.speechOutputDeviceId) ? html`<option value=${this.speechOutputDeviceId} selected disabled>${this.t('保存的输出设备当前不可用，请重新选择')}</option>` : ''}
                            ${this.outputDevices.map(device => html`<option value=${device.deviceId} .selected=${device.deviceId === this.speechOutputDeviceId}>${device.label}</option>`)}
                        </select>
                        <button class="control" @click=${this.refreshOutputDevices}>${this.t('刷新输出设备')}</button>
                        <div>${this.t('悬停读单词从所选输出设备出声；留空则跟随系统默认输出。')}</div>
                    </div>
                    <div class="form-group">
                        <label class="form-label" for="microphoneDevice">${this.t('实际麦克风设备')}</label>
                        <select id="microphoneDevice" class="control" @change=${this.handleMicrophoneSelect}>
                            <option value="" .selected=${!this.microphoneDeviceId}>${this.t('跟随系统默认麦克风')}</option>
                            <option value="none" .selected=${this.microphoneDeviceId === 'none'}>${this.t('不用麦克风')}</option>
                            ${this.microphoneDeviceId && this.microphoneDeviceId !== 'none' && !this.microphoneDevices.some(device => device.deviceId === this.microphoneDeviceId) ? html`<option value=${this.microphoneDeviceId} selected disabled>${this.t('保存的麦克风当前不可用，请重新选择')}</option>` : ''}
                            ${this.microphoneDevices.map((device, index) => html`<option value=${device.deviceId} .selected=${device.deviceId === this.microphoneDeviceId}>${device.label || this.t('麦克风') + ' ' + (index + 1)}</option>`)}
                        </select>
                        <button class="control" @click=${this.refreshMicrophones}>${this.t('刷新麦克风列表')}</button>
                        ${this.microphoneError ? html`<div role="alert">${this.microphoneError}</div>` : ''}
                        <div>${this.t('设备在下次开始会话或重连时生效；通话耳机与电脑内置麦克风不是同一个输入。')}</div>
                    </div>
                    <label class="toggle-row"
                        ><input
                            id="hideCandidateTranscript"
                            class="toggle-input"
                            type="checkbox"
                            .checked=${this.hideCandidateTranscript}
                            @change=${this.handleHideCandidateTranscriptChange}
                        />
                        ${this.t('隐藏我自己的转写')}</label
                    >
                    ${
                        this.providerMode === 'subscription'
                            ? html`<div class="form-group">
                                  <label class="form-label" for="microphoneProcessing">${this.t('麦克风处理模式')}</label>
                                  <select
                                      id="microphoneProcessing"
                                      class="control"
                                      @change=${async e => {
                                          this.microphoneProcessing = e.target.value;
                                          await desknote.storage.updatePreference('microphoneProcessing', e.target.value);
                                      }}
                                  >
                                      <option value="raw" .selected=${this.microphoneProcessing === 'raw'}>
                                          ${this.t('原始输入（本地语音识别）')}
                                      </option>
                                      <option value="communications" .selected=${this.microphoneProcessing === 'communications'}>
                                          ${this.t('通话处理（回声消除与降噪）')}
                                      </option>
                                  </select>
                                  <div>${this.t('持续自动录音与转写不变；切换处理模式后重连麦克风生效。')}</div>
                              </div>`
                            : ''
                    }
                    ${
                        desknote.isMacOS
                            ? html`<div class="form-group">
                                  <label class="form-label" for="macOSAudioCapture">${this.t('macOS 系统声音采集')}</label>
                                  <select id="macOSAudioCapture" class="control" @change=${this.handleMacOSAudioCaptureChange}>
                                      <option value="loopback" .selected=${this.macOSAudioCapture === 'loopback'}>
                                          ${this.t('系统内置（ScreenCaptureKit，推荐）')}
                                      </option>
                                      <option value="systemAudioDump" .selected=${this.macOSAudioCapture === 'systemAudioDump'}>
                                          ${this.t('SystemAudioDump（旧版兼容）')}
                                      </option>
                                  </select>
                                  <div>${this.t('下次开始会话时生效。')}</div>
                              </div>`
                            : ''
                    }
                    ${
                        this.audioMode !== 'speaker_only'
                            ? html`
                                  <div class="warning-callout">
                                      ${this.t('Sources label microphone as me and system audio as the other side. This is not voice identification. Use headphones to avoid cross-talk.')}
                                  </div>
                              `
                            : ''
                    }
                    <div class="form-group">
                        <label class="form-label">${this.t('Image Quality')}</label>
                        <select class="control" .value=${this.selectedImageQuality} @change=${this.handleImageQualitySelect}>
                            <option value="high">${this.t('High Quality')}</option>
                            <option value="medium">${this.t('Medium Quality')}</option>
                            <option value="low">${this.t('Low Quality')}</option>
                        </select>
                    </div>
                </div>
            </section>
        `;
    }

    async handleInterfaceLanguage(e) {
        const value = e.target.value;
        const saved = await desknote.storage.updatePreference('uiLanguage', value);
        if (saved === false) throw new Error('无法保存界面语言');
        setInterfaceLanguage(value);
    }

    async handleAsrLanguage(e) {
        this.asrLanguage = e.target.value;
        await desknote.storage.updatePreference('asrLanguage', this.asrLanguage);
    }

    async refreshSubscriptionModels() {
        if (this.modelListLoading) return;
        this.modelListLoading = true;
        this.modelListError = '';
        try {
            const result = await window.deskNoteApp.getSubscriptionModels();
            if (result.error) throw new Error(result.error);
            this.subscriptionModels = result.models;
            if (!result.models.length) this.modelListError = '未找到支持截图的订阅模型。';
        } catch (error) {
            this.modelListError = error.message;
        } finally {
            this.modelListLoading = false;
        }
    }

    // Saved, then announced so an open assistant view switches its screenshot list right away.
    async handleQuestionThumbnailsChange(e) {
        const value = e.target.checked;
        const result = await desknote.storage.updatePreference('questionThumbnails', value);
        this.applyQuestionThumbnails(result.success ? value : !value);
        e.target.checked = this.questionThumbnails;
    }

    applyQuestionThumbnails(value) {
        this.questionThumbnails = value;
        window.dispatchEvent(new CustomEvent('question-thumbnails-changed', { detail: value }));
    }

    // Saved, then announced so an open assistant view switches density right away.
    async handleInterfaceModeChange(e) {
        const value = e.target.value === 'simple' ? 'simple' : 'professional';
        const previous = this.interfaceMode;
        const result = await desknote.storage.updatePreference('interfaceMode', value);
        this.applyInterfaceMode(result.success ? value : previous);
        e.target.value = this.interfaceMode;
    }

    applyInterfaceMode(value) {
        this.interfaceMode = value;
        window.dispatchEvent(new CustomEvent('interface-mode-changed', { detail: value }));
    }

    async handleNonFocusableSessionChange(e) {
        const value = e.target.checked;
        const result = await desknote.storage.updatePreference('nonFocusableSession', value);
        this.nonFocusableSession = result.success ? value : !value;
        e.target.checked = this.nonFocusableSession;
    }

    async handleCodeFollowChange(e) {
        const value = e.target.checked;
        const result = await desknote.storage.updatePreference('codeFollow', value);
        this.codeFollow = result.success ? value : !value;
        e.target.checked = this.codeFollow;
    }

    async handleEnglishInterviewChange(e) {
        const value = e.target.checked;
        const result = await desknote.storage.updatePreference('englishInterview', value);
        this.englishInterview = result.success ? value : !value;
        e.target.checked = this.englishInterview;
    }

    async handleHideCandidateTranscriptChange(e) {
        const value = e.target.checked;
        const result = await desknote.storage.updatePreference('hideCandidateTranscript', value);
        this.hideCandidateTranscript = result.success ? value : !value;
        e.target.checked = this.hideCandidateTranscript;
    }

    async refreshDisplays() {
        try {
            const result = await window.deskNoteApp.getDisplays();
            this.displays = result?.success ? result.displays : [];
        } catch (error) {
            console.error('Error listing displays:', error);
            this.displays = [];
        }
    }

    async handleOverlayDisplayChange(e) {
        const previous = this.overlayDisplayId;
        const value = e.target.value === '' ? null : Number(e.target.value);
        const result = await desknote.storage.updatePreference('overlayDisplayId', value);
        this.overlayDisplayId = result.success ? value : previous;
        e.target.value = this.overlayDisplayId === null ? '' : String(this.overlayDisplayId);
    }

    async handleMacOSAudioCaptureChange(e) {
        const previous = this.macOSAudioCapture;
        const value = e.target.value;
        const result = await desknote.storage.updatePreference('macOSAudioCapture', value);
        this.macOSAudioCapture = result.success ? value : previous;
        e.target.value = this.macOSAudioCapture;
    }

    async saveSubscriptionSetting(key, value) {
        const result = await desknote.storage.updatePreference(key, value);
        if (result.success) this[key] = value;
        else this.modelListError = result.error;
    }

    renderSubscriptionSection() {
        if (this.providerMode !== 'subscription') return '';
        const models = this.subscriptionModels;
        const automatic = models.find(model => model.default) || models[0];
        const selected = this.subscriptionModel === 'auto' ? automatic : models.find(model => model.id === this.subscriptionModel);
        const efforts = selected?.efforts || [];
        return html`<section id="subscriptionModels" class="surface">
            <div class="surface-title">${this.t('GPT 订阅模型')}</div>
            <p>${this.t('面试和笔试共用；下次开始会话生效。两个模式均流式显示答案。')}</p>
            <div class="form-grid">
                <div class="form-group">
                    <label class="form-label" for="subscriptionModel">${this.t('模型')}</label>
                    <select
                        id="subscriptionModel"
                        class="control"
                        ?disabled=${!models.length}
                        @change=${e => this.saveSubscriptionSetting('subscriptionModel', e.target.value)}
                    >
                        <option value="auto" .selected=${this.subscriptionModel === 'auto'}>
                            ${this.t('自动（订阅默认）')}${automatic ? ` · ${automatic.name}` : ''}
                        </option>
                        ${this.subscriptionModel !== 'auto' && !selected ? html`<option disabled selected>${this.subscriptionModel} · ${this.t('当前不可用')}</option>` : ''}
                        ${models.map(model => html`<option value=${model.id} .selected=${this.subscriptionModel === model.id}>${model.name}</option>`)}
                    </select>
                </div>
                <div class="form-group">
                    <label class="form-label" for="subscriptionReasoning">${this.t('推理档位')}</label>
                    <select
                        id="subscriptionReasoning"
                        class="control"
                        ?disabled=${!selected}
                        @change=${e => this.saveSubscriptionSetting('subscriptionReasoning', e.target.value)}
                    >
                        <option value="auto" .selected=${!efforts.includes(this.subscriptionReasoning)}>${this.t('模型默认')}</option>
                        ${efforts.map(effort => html`<option value=${effort} .selected=${this.subscriptionReasoning === effort}>${effort === 'low' ? this.t('低（更快）') : effort}</option>`)}
                    </select>
                </div>
            </div>
            <label class="toggle-row"
                ><input
                    id="subscriptionFast"
                    class="toggle-input"
                    type="checkbox"
                    .checked=${this.subscriptionFast && !!selected?.fast}
                    ?disabled=${!selected?.fast}
                    @change=${e => this.saveSubscriptionSetting('subscriptionFast', e.target.checked)}
                />
                ${this.t('开启 Fast（可能更快，也可能消耗更多订阅额度）')}</label
            >
            <button id="refreshSubscriptionModels" ?disabled=${this.modelListLoading} @click=${this.refreshSubscriptionModels}>
                ${this.t(this.modelListLoading ? '正在读取订阅模型…' : '刷新模型列表')}
            </button>
            ${this.modelListError ? html`<p role="alert">${this.t(this.modelListError)}</p>` : ''}
        </section>`;
    }

    renderLanguageSection() {
        return html`
            <section class="surface">
                <div class="surface-title">${this.t('Language')}</div>
                <div class="form-grid">
                    <div class="form-group">
                        <label class="form-label" for="uiLanguage">${this.t('Interface language')}</label>
                        <select id="uiLanguage" class="control" @change=${this.handleInterfaceLanguage}>
                            <option value="zh-CN" .selected=${this.uiLanguage === 'zh-CN'}>${this.t('简体中文')}</option>
                            <option value="en" .selected=${this.uiLanguage === 'en'}>English</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label class="form-label" for="answerLanguage">${this.t('Answer language')}</label>
                        <select id="answerLanguage" class="control" @change=${this.handleLanguageSelect}>
                            <option value="auto" .selected=${this.selectedLanguage === 'auto'}>${this.t('Follow the question language')}</option>
                            ${this.getLanguages().map(language => html`<option value=${language.value} .selected=${this.selectedLanguage === language.value}>${this.t(language.name)}</option>`)}
                        </select>
                    </div>
                    ${
                        this.providerMode === 'subscription'
                            ? html`<div class="form-group">
                                  <label class="form-label" for="asrLanguage">${this.t('Speech recognition language')}</label>
                                  <select id="asrLanguage" class="control" @change=${this.handleAsrLanguage}>
                                      <option value="auto" .selected=${this.asrLanguage === 'auto'}>
                                          ${this.t('Auto detect Chinese / English')}
                                      </option>
                                      <option value="Chinese" .selected=${this.asrLanguage === 'Chinese'}>${this.t('中文')}</option>
                                      <option value="English" .selected=${this.asrLanguage === 'English'}>English</option>
                                  </select>
                              </div>`
                            : ''
                    }
                    <p>
                        ${this.t('Saved automatically. Interface language changes immediately; answer, speech and input settings apply to the next session.')}
                    </p>
                </div>
                <label class="toggle-row"
                    ><input
                        id="englishInterview"
                        class="toggle-input"
                        type="checkbox"
                        .checked=${this.englishInterview}
                        @change=${this.handleEnglishInterviewChange}
                    />
                    ${this.t('英文面试模式')}</label
                >
            </section>
        `;
    }

    renderAppearanceSection() {
        return html`
            <section class="surface">
                <div class="surface-title">${this.t('Appearance')}</div>
                <div class="form-grid">
                    <div class="form-group">
                        <label class="form-label">${this.t('Theme')}</label>
                        <select class="control" .value=${this.theme} @change=${this.handleThemeChange}>
                            ${this.getThemes().map(theme => html`<option value=${theme.value}>${this.t(theme.name)}</option>`)}
                        </select>
                    </div>
                    <div class="form-group slider-wrap">
                        <div class="slider-header">
                            <label class="form-label">${this.t('Background Transparency')}</label>
                            <span class="slider-value">${Math.round(this.backgroundTransparency * 100)}%</span>
                        </div>
                        <input
                            class="slider-input"
                            type="range"
                            min="0"
                            max="1"
                            step="0.01"
                            .value=${this.backgroundTransparency}
                            @input=${this.handleBackgroundTransparencyChange}
                        />
                    </div>
                    <div class="form-group slider-wrap">
                        <div class="slider-header">
                            <label class="form-label">${this.t('Response Font Size')}</label>
                            <span class="slider-value">${this.fontSize}px</span>
                        </div>
                        <input
                            class="slider-input"
                            type="range"
                            min="12"
                            max="32"
                            step="1"
                            .value=${this.fontSize}
                            @input=${this.handleFontSizeChange}
                        />
                    </div>
                    <div class="form-group slider-wrap">
                        <div class="slider-header">
                            <label class="form-label" for="uiScale">${this.t('Interface Scale')}</label>
                            <span class="slider-value">${Math.round(this.uiScale * 100)}%</span>
                        </div>
                        <input
                            id="uiScale"
                            class="slider-input"
                            type="range"
                            min="0.8"
                            max="1.3"
                            step="0.05"
                            .value=${String(this.uiScale)}
                            @input=${this.handleUiScaleInput}
                            @change=${this.handleUiScaleChange}
                        />
                    </div>
                    <div class="form-group">
                        <label class="form-label" for="uiTextColor">${this.t('Interface Text Color')}</label>
                        <input
                            id="uiTextColor"
                            class="color-input"
                            type="color"
                            .value=${desknote.theme.effectiveTextColor()}
                            @input=${this.handleUiTextColorInput}
                            @change=${this.handleUiTextColorChange}
                        />
                    </div>
                    <div class="form-group slider-wrap">
                        <div class="slider-header">
                            <label class="form-label" for="uiTextAlpha">${this.t('Interface Text Opacity')}</label>
                            <span class="slider-value">${Math.round(this.uiTextAlpha * 100)}%</span>
                        </div>
                        <input
                            id="uiTextAlpha"
                            class="slider-input"
                            type="range"
                            min="0.1"
                            max="1"
                            step="0.05"
                            .value=${String(this.uiTextAlpha)}
                            @input=${this.handleUiTextAlphaInput}
                            @change=${this.handleUiTextAlphaChange}
                        />
                    </div>
                    <div class="form-group">
                        <label class="form-label" for="interfaceMode">${this.t('界面模式')}</label>
                        <select id="interfaceMode" class="control" .value=${this.interfaceMode} @change=${this.handleInterfaceModeChange}>
                            <option value="professional" .selected=${this.interfaceMode === 'professional'}>${this.t('专业模式')}</option>
                            <option value="simple" .selected=${this.interfaceMode === 'simple'}>${this.t('简洁模式')}</option>
                        </select>
                    </div>
                </div>
                <label class="toggle-row"
                    ><input
                        id="questionThumbnails"
                        class="toggle-input"
                        type="checkbox"
                        .checked=${this.questionThumbnails}
                        @change=${this.handleQuestionThumbnailsChange}
                    />
                    ${this.t('截图列表显示缩略图（关闭时显示“图片一、图片二”文字）')}</label
                >
                <label class="toggle-row"
                    ><input id="codeFollow" class="toggle-input" type="checkbox" .checked=${this.codeFollow} @change=${this.handleCodeFollowChange} />
                    ${this.t('代码跟随（笔试）')}</label
                >
                ${
                    desknote.isLinux
                        ? ''
                        : html`<label class="toggle-row"
                              ><input
                                  id="nonFocusableSession"
                                  class="toggle-input"
                                  type="checkbox"
                                  .checked=${this.nonFocusableSession}
                                  @change=${this.handleNonFocusableSessionChange}
                              />
                              ${this.t('会话中窗口不抢焦点（点按钮时焦点留在背后的窗口；会话视图无法打字）')}</label
                          >`
                }
                <div class="form-group">
                    <label class="form-label" for="overlayDisplay">${this.t('窗口所在显示器')}</label>
                    <select id="overlayDisplay" class="control" @focus=${this.refreshDisplays} @change=${this.handleOverlayDisplayChange}>
                        <option value="" .selected=${this.overlayDisplayId === null}>${this.t('默认（系统主显示器）')}</option>
                        ${
                            this.overlayDisplayId !== null && !this.displays.some(display => display.id === this.overlayDisplayId)
                                ? html`<option value=${String(this.overlayDisplayId)} selected disabled>${this.t('保存的显示器当前不可用')}</option>`
                                : ''
                        }
                        ${this.displays.map(
                            display =>
                                html`<option value=${String(display.id)} .selected=${display.id === this.overlayDisplayId}>
                                    ${display.label} —
                                    ${display.bounds.width}×${display.bounds.height}${display.isPrimary ? ' · ' + this.t('主显示器') : ''}
                                </option>`
                        )}
                    </select>
                </div>
            </section>
        `;
    }

    renderKeyboardSection() {
        return html`
            <section class="surface">
                <div class="surface-title">${this.t('Keyboard Shortcuts')}</div>
                ${this.getKeybindActions().map(
                    action => html`
                        <div class="keybind-row">
                            <span class="keybind-name">${action.name}</span>
                            <input
                                type="text"
                                class="control keybind-input"
                                .value=${this.keybinds[action.key]}
                                data-action=${action.key}
                                @keydown=${this.handleKeybindInput}
                                @focus=${this.handleKeybindFocus}
                                readonly
                            />
                        </div>
                    `
                )}
                <div style="margin-top: var(--space-sm);">
                    <button class="control" style="width:auto;padding:8px 10px;" @click=${this.resetKeybinds}>${this.t('Reset to defaults')}</button>
                </div>
            </section>
        `;
    }

    renderPrivacySection() {
        return html`
            <section class="surface danger-surface">
                <div class="surface-title danger">${this.t('Privacy and Data')}</div>
                <div style="display:flex;gap:var(--space-sm);flex-wrap:wrap;">
                    <button class="danger-button" @click=${this.restoreAllSettings} ?disabled=${this.isRestoring}>
                        ${this.isRestoring ? this.t('Restoring...') : this.t('Restore all settings')}
                    </button>
                    <button class="danger-button" @click=${this.clearLocalData} ?disabled=${this.isClearing}>
                        ${this.isClearing ? this.t('Clearing...') : this.t('Delete all data')}
                    </button>
                </div>
                ${
                    this.clearStatusMessage
                        ? html` <div class="status ${this.clearStatusType === 'success' ? 'success' : 'error'}">${this.clearStatusMessage}</div> `
                        : ''
                }
            </section>
        `;
    }

    render() {
        return html`
            <div class="unified-page">
                <div class="unified-wrap">
                    <div class="page-title">${this.t('Settings')}</div>
                    ${this.renderAudioSection()} ${this.renderLanguageSection()} ${this.renderSubscriptionSection()} ${this._renderAppControls()}
                    ${this.renderAppearanceSection()} ${this.renderKeyboardSection()} ${this.renderPrivacySection()}
                </div>
            </div>
        `;
    }
}

customElements.define('customize-view', CustomizeView);
