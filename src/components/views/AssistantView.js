import { LocalizedElement } from '../../utils/localized-element.js';
import { html, css } from '../../assets/lit-core-2.7.4.min.js';
import './SessionShots.js';
import { copyCodeFromClick, markdownStyles, renderMarkdown } from './MarkdownBlock.js';
import { themedButtonStyles } from './sharedPageStyles.js';

export class AssistantView extends LocalizedElement {
    static styles = [
        markdownStyles,
        themedButtonStyles,
        css`
            :host {
                height: 100%;
                display: flex;
                flex-direction: column;
            }

            * {
                font-family: var(--font);
                cursor: default;
            }

            /* Simple interface mode (interfaceMode = 'simple'): only the answer, the two transcript columns (me / interviewer),
               the screenshot chips (their section takes no space while empty), the question-screenshot error and the screenshot
               error banner stay visible. Everything is hidden, not removed, so shortcuts and status updates keep working. */
            :host([interface-mode='simple']) #writtenModeNotice,
            :host([interface-mode='simple']) #automaticRecordingState,
            :host([interface-mode='simple']) #speechPanel > details,
            :host([interface-mode='simple']) #navigationRow,
            :host([interface-mode='simple']) #answerSource,
            :host([interface-mode='simple']) .response-nav,
            :host([interface-mode='simple']) #questionScreenshots[data-empty],
            :host([interface-mode='simple']) #questionToolbar,
            :host([interface-mode='simple']) #questionShortcutHints,
            :host([interface-mode='simple']) #questionCaptureGuide,
            :host([interface-mode='simple']) #questionScreenshotStatus,
            :host([interface-mode='simple']) #importRow,
            :host([interface-mode='simple']) .input-bar {
                display: none !important;
            }

            /* Speech transcript as a chat: one time-ordered list, 面试官 (system audio) on the left, 我 (mic / typed) on the right. */
            #chatTranscript {
                display: flex;
                flex-direction: column;
                gap: 6px;
                margin: 8px 0;
                max-height: 180px;
                overflow: auto;
            }
            .chat-row {
                display: flex;
                flex-direction: column;
                max-width: 78%;
            }
            .chat-row.interviewer {
                align-self: flex-start;
                align-items: flex-start;
            }
            .chat-row.self {
                align-self: flex-end;
                align-items: flex-end;
            }
            .chat-name {
                font-size: 11px;
                opacity: 0.7;
                margin: 0 4px 2px;
            }
            .chat-bubble {
                padding: 6px 10px;
                border-radius: 10px;
                line-height: 1.45;
                white-space: pre-wrap;
                word-break: break-word;
            }
            .chat-row.interviewer .chat-bubble {
                background: var(--bg-surface);
                border: 1px solid var(--border-color, rgba(128, 128, 128, 0.35));
                border-top-left-radius: 3px;
            }
            .chat-row.self .chat-bubble {
                background: rgba(52, 211, 153, 0.28);
                border-top-right-radius: 3px;
            }

            /* Default list mode: one compact '图片一' chip + delete button per screenshot. */
            .question-image-chip {
                flex: 0 0 auto;
                display: flex;
                gap: 4px;
                align-items: center;
            }

            /* Thumbnail preview buttons wrap a 114px image inside a 130px column; keep the themed frame tight. */
            #questionScreenshotThumbnails div:not(.question-image-chip) > button[data-preview-id] {
                padding: 2px;
                line-height: 0;
            }

            /* ── Response area ── */

            .response-container {
                flex: 1;
                overflow-y: auto;
                font-size: var(--response-font-size, 15px);
                line-height: var(--line-height);
                background: var(--bg-app);
                padding: var(--space-sm) var(--space-md);
                scroll-behavior: auto;
                user-select: text;
                cursor: text;
                color: var(--text-primary);
            }

            .response-container * {
                user-select: text;
                cursor: text;
            }

            .response-container a {
                cursor: pointer;
            }

            .response-container [data-word] {
                display: inline-block;
            }

            .response-container::-webkit-scrollbar {
                width: 6px;
            }

            .response-container::-webkit-scrollbar-track {
                background: transparent;
            }

            .response-container::-webkit-scrollbar-thumb {
                background: var(--border-strong);
                border-radius: 3px;
            }

            .response-container::-webkit-scrollbar-thumb:hover {
                background: #444444;
            }

            /* ── Response navigation strip ── */

            .response-nav {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: var(--space-sm);
                padding: var(--space-xs) var(--space-md);
                border-top: 1px solid var(--border);
                background: var(--bg-app);
            }

            .nav-btn {
                background: none;
                border: none;
                color: var(--text-muted);
                cursor: pointer;
                padding: var(--space-xs);
                border-radius: var(--radius-sm);
                display: flex;
                align-items: center;
                justify-content: center;
                transition: color var(--transition);
            }

            .nav-btn:hover:not(:disabled) {
                color: var(--text-primary);
            }

            .nav-btn:disabled {
                opacity: 0.25;
                cursor: default;
            }

            .nav-btn svg {
                width: 14px;
                height: 14px;
            }

            .response-counter {
                font-size: var(--font-size-xs);
                color: var(--text-muted);
                font-family: var(--font-mono);
                min-width: 40px;
                text-align: center;
            }

            /* ── Bottom input bar ── */

            .input-bar {
                display: flex;
                align-items: center;
                gap: var(--space-sm);
                padding: var(--space-md);
                background: var(--bg-app);
            }

            .input-bar-inner {
                display: flex;
                align-items: center;
                flex: 1;
                background: var(--bg-elevated);
                border: 1px solid var(--border);
                border-radius: 100px;
                padding: 0 var(--space-md);
                height: 32px;
                transition: border-color var(--transition);
            }

            .input-bar-inner:focus-within {
                border-color: var(--accent);
            }

            .input-bar-inner input {
                flex: 1;
                background: none;
                color: var(--text-primary);
                border: none;
                padding: 0;
                font-size: var(--font-size-sm);
                font-family: var(--font);
                height: 100%;
                outline: none;
            }

            .input-bar-inner input::placeholder {
                color: var(--text-muted);
            }

            .analyze-btn {
                position: relative;
                background: var(--bg-elevated);
                border: 1px solid var(--border);
                color: var(--text-primary);
                cursor: pointer;
                font-size: var(--font-size-xs);
                font-family: var(--font-mono);
                white-space: nowrap;
                padding: var(--space-xs) var(--space-md);
                border-radius: 100px;
                height: 32px;
                display: flex;
                align-items: center;
                gap: 4px;
                transition:
                    border-color 0.4s ease,
                    background var(--transition);
                flex-shrink: 0;
                overflow: hidden;
            }

            .analyze-btn:hover:not(.analyzing) {
                border-color: var(--accent);
                background: var(--bg-surface);
            }

            .analyze-btn.analyzing {
                cursor: default;
                border-color: transparent;
            }

            .analyze-btn-content {
                display: flex;
                align-items: center;
                gap: 4px;
                transition: opacity 0.4s ease;
                z-index: 1;
                position: relative;
            }

            .analyze-btn.analyzing .analyze-btn-content {
                opacity: 0;
            }

            .analyze-canvas {
                position: absolute;
                inset: -1px;
                width: calc(100% + 2px);
                height: calc(100% + 2px);
                pointer-events: none;
            }
        `,
    ];

    static properties = {
        responses: { type: Array },
        transcript: { type: String },
        transcripts: { type: Array },
        responseContexts: { type: Array },
        followLatest: { type: Boolean },
        showHistory: { state: true },
        navigationKeys: { state: true },
        audioLevels: { type: Object },
        microphoneCapture: { type: Object },
        isReconnectingMicrophone: { state: true },
        inputMode: { type: String },
        answerLanguage: { type: String },
        asrLanguage: { type: String },
        hideCandidateTranscript: { type: Boolean },
        englishInterview: { type: Boolean },
        speechOutputDeviceId: { type: String },
        isSubmittingSpeech: { state: true },
        currentResponseIndex: { type: Number },
        selectedProfile: { type: String },
        onSendText: { type: Function },
        shouldAnimateResponse: { type: Boolean },
        isAnalyzing: { type: Boolean, state: true },
        screenshotError: { state: true },
        questionScreenshots: { state: true },
        showQuestionThumbnails: { state: true },
        // Preference interfaceMode ('professional' | 'simple'), reflected so the simple-mode rules in static styles can match
        // :host([interface-mode='simple']).
        interfaceMode: { type: String, reflect: true, attribute: 'interface-mode' },
        questionCaptureMode: { state: true },
        questionShortcutStatus: { state: true },
        isCollectingQuestion: { state: true },
        isSubmittingQuestion: { state: true },
        questionSubmissionPhase: { state: true },
        previewScreenshotId: { state: true },
        questionScreenshotError: { state: true },
        questionScreenshotStatus: { state: true },
    };

    constructor() {
        super();
        this.responses = [];
        this.transcript = '';
        this.transcripts = [];
        this.responseContexts = [];
        this.followLatest = true;
        this.showHistory = false;
        const mod = desknote.isMacOS ? 'Cmd' : 'Ctrl';
        this.navigationKeys = {
            toggleSessionHistory: mod + '+Shift+H',
            resumeLatest: mod + '+Shift+L',
            scrollInputsUp: mod + '+Alt+Up',
            scrollInputsDown: mod + '+Alt+Down',
            scrollUp: mod + '+Shift+Up',
            scrollDown: mod + '+Shift+Down',
            previousResponse: mod + '+Shift+Left',
            nextResponse: mod + '+Shift+Right',
            collectQuestionScreenshot: mod + '+Shift+Enter',
            toggleQuestionPreview: mod + '+Alt+P',
            previousQuestionScreenshot: mod + '+Alt+Left',
            nextQuestionScreenshot: mod + '+Alt+Right',
            deleteQuestionScreenshot: mod + '+Alt+Backspace',
            submitQuestionScreenshots: mod + '+Alt+Enter',
        };
        desknote.storage
            .getKeybinds()
            .then(saved => {
                if (saved) this.navigationKeys = { ...this.navigationKeys, ...saved };
            })
            .catch(error => console.warn('Navigation shortcuts:', error.message));
        this.audioLevels = {};
        this.isSubmittingSpeech = false;
        this.isReconnectingMicrophone = false;
        this.currentResponseIndex = -1;
        this.selectedProfile = 'interview';
        this.onSendText = () => {};
        this.isAnalyzing = false;
        this.screenshotError = '';
        this.questionScreenshots = [];
        // Preference questionThumbnails: false lists captured screenshots as '图片一…' text chips, true as image thumbnails.
        this.showQuestionThumbnails = false;
        this.hideCandidateTranscript = false;
        this.speechOutputDeviceId = '';
        this.interfaceMode = 'professional';
        this.questionCaptureMode = 'single';
        this.questionShortcutStatus = {};
        this.isCollectingQuestion = false;
        this.isSubmittingQuestion = false;
        this.questionSubmissionPhase = '';
        this._imageSubmission = null;
        this.previewScreenshotId = null;
        this.questionScreenshotError = '';
        this.questionScreenshotStatus = '';
        this._screenshotSequence = 0;
        this._animFrame = null;
        // Code input follow (ticket #5): last code-follow state, re-applied after each response re-render.
        this._codeFollow = null;
        this._codeFollowYields = true;
        this._autoScrolling = false;
        this._autoScrollTimer = null;
    }

    getProfileNames() {
        return {
            interview: this.t('Job Interview'),
            sales: this.t('Sales Call'),
            meeting: this.t('Business Meeting'),
            presentation: this.t('Presentation'),
            negotiation: this.t('Negotiation'),
            exam: this.t('Exam Assistant'),
        };
    }

    getCurrentResponse() {
        return this.responses.length > 0 && this.currentResponseIndex >= 0
            ? this.responses[this.currentResponseIndex]
            : this.t('等待题目。说话后停顿约 1 秒；未提交时可点击“提交刚才语音”。文件模式请导入音频或截图。');
    }

    renderMarkdown(content) {
        return this.wrapWordsInSpans(renderMarkdown(content));
    }

    handleWordHover(event) {
        if (!this.englishInterview) return;
        const span = event.target.closest?.('[data-word]');
        if (!span) return;
        const word = span.textContent.replace(/[^A-Za-z'-]/g, '');
        if (!word || word.length < 2) return;
        clearTimeout(this._wordSpeakTimer);
        this._wordSpeakTimer = setTimeout(() => this.speakWord(word), 200);
    }

    handleWordHoverOut() {
        clearTimeout(this._wordSpeakTimer);
    }

    // 悬停朗读只允许从耳机出声：默认输出是内置扬声器（外放）时，声音会被会议软件的麦克风收进去、面试官能听到。
    async defaultAudioOutputLabel() {
        const now = Date.now();
        if (this._audioOutputLabel !== undefined && now - (this._audioOutputAt || 0) < 2000) return this._audioOutputLabel;
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const output = devices.find(item => item.kind === 'audiooutput' && (item.deviceId === 'default' || /^Default/i.test(item.label || '')));
            this._audioOutputLabel = output?.label || '';
        } catch {
            this._audioOutputLabel = '';
        }
        this._audioOutputAt = now;
        return this._audioOutputLabel;
    }

    async speakWord(word) {
        // 用户选了输出设备时：用 macOS `say` 合成 WAV，setSinkId 到该设备后播放，不依赖系统默认输出。
        if (this.speechOutputDeviceId) {
            try {
                const dataUrl = await window.deskNoteAudio?.synthesizeWord?.(word);
                if (dataUrl) {
                    const audio = new Audio(dataUrl);
                    await audio.setSinkId(this.speechOutputDeviceId);
                    await audio.play();
                    return;
                }
            } catch {
                // 设备没了 / 合成失败 → 落到系统默认 + 防护路径
            }
        }
        if (!window.speechSynthesis) return;
        // 耳机/耳麦才出声；默认输出是 MacBook 扬声器这类外放设备时静音，免得被会议麦克风收进去暴露。
        const output = await this.defaultAudioOutputLabel();
        if (
            !/airpods|headphone|headset|earphone|earbud|buds|beats|bose|sony|wh-|wf-|jabra|sennheiser|momentum|shokz|soundcore|edifier|bluetooth|蓝牙|耳机|耳麦/i.test(
                output
            )
        )
            return;
        const utterance = new SpeechSynthesisUtterance(word);
        utterance.lang = 'en-US';
        utterance.rate = 0.95;
        // 不指定 voice 时 Chromium 可能挑到奇怪的音色（novelty 的 Albert、或非英文的默认 Daniel）：
        // 显式挑一个内置英文语音，和整段朗读用的 Samantha 保持一致。
        const voices = window.speechSynthesis.getVoices?.() || [];
        const preferred = ['Samantha', 'Sandy', 'Shelley', 'Flo', 'Karen', 'Daniel'];
        for (const name of preferred) {
            const voice = voices.find(item => item.name.startsWith(name) && /^en-/.test(item.lang));
            if (voice) {
                utterance.voice = voice;
                break;
            }
        }
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
    }

    wrapWordsInSpans(html) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        const tagsToSkip = ['PRE'];

        function wrap(node) {
            if (node.nodeType === Node.ELEMENT_NODE && (node.classList?.contains('katex') || tagsToSkip.includes(node.tagName))) return;
            if (node.nodeType === Node.TEXT_NODE && node.textContent.trim() && !tagsToSkip.includes(node.parentNode.tagName)) {
                const words = node.textContent.split(/(\s+)/);
                const frag = document.createDocumentFragment();
                words.forEach(word => {
                    if (word.trim()) {
                        const span = document.createElement('span');
                        span.setAttribute('data-word', '');
                        span.textContent = word;
                        frag.appendChild(span);
                    } else {
                        frag.appendChild(document.createTextNode(word));
                    }
                });
                node.parentNode.replaceChild(frag, node);
            } else if (node.nodeType === Node.ELEMENT_NODE && !tagsToSkip.includes(node.tagName)) {
                Array.from(node.childNodes).forEach(wrap);
            }
        }
        Array.from(doc.body.childNodes).forEach(wrap);
        return doc.body.innerHTML;
    }

    navigateToPreviousResponse() {
        this.showHistory = false;
        this.setFollowLatest(false);
        if (this.currentResponseIndex > 0) {
            this.currentResponseIndex--;
            this.dispatchEvent(
                new CustomEvent('response-index-changed', {
                    detail: { index: this.currentResponseIndex },
                })
            );
            this.requestUpdate();
        }
    }

    navigateToNextResponse() {
        this.showHistory = false;
        if (this.currentResponseIndex < this.responses.length - 1) {
            this.currentResponseIndex++;
            this.setFollowLatest(this.currentResponseIndex === this.responses.length - 1);
            this.dispatchEvent(
                new CustomEvent('response-index-changed', {
                    detail: { index: this.currentResponseIndex },
                })
            );
            this.requestUpdate();
        }
    }

    setFollowLatest(value) {
        this.followLatest = value;
        this.dispatchEvent(new CustomEvent('follow-latest-changed', { detail: { value } }));
    }

    handleAnswerScroll(event) {
        if (this.showHistory) return;
        if (this._autoScrolling) {
            // Our own smooth follow scroll is still in flight: keep the window open while scroll events arrive.
            clearTimeout(this._autoScrollTimer);
            this._autoScrollTimer = setTimeout(() => {
                this._autoScrolling = false;
            }, 120);
            return;
        }
        const target = event.currentTarget;
        const atBottom = target.scrollTop + target.clientHeight >= target.scrollHeight - 32;
        this.setFollowLatest(atBottom);
        // Follow-to-bottom (new content landing, or the user scrolling back down) still yields to the
        // typing line; only leaving the bottom pauses auto-follow until the user returns.
        this._codeFollowYields = atBottom;
    }

    // The chat transcript follows its own newest message, independent of the answer pane's followLatest: scrolling up
    // here pauses it, scrolling back to the bottom resumes it.
    handleInputScroll(event) {
        const target = event.currentTarget;
        this._chatPinned = target.scrollTop + target.clientHeight >= target.scrollHeight - 32;
    }

    toggleSessionHistory() {
        this.showHistory = !this.showHistory;
        if (this.showHistory) this.setFollowLatest(false);
    }

    resumeLatest() {
        this.showHistory = false;
        this.setFollowLatest(true);
        this._codeFollowYields = true;
        this.currentResponseIndex = this.responses.length - 1;
        this.dispatchEvent(new CustomEvent('response-index-changed', { detail: { index: this.currentResponseIndex } }));
        this.updateComplete.then(() => this.updateResponseContent());
    }

    scrollResponseUp() {
        this.setFollowLatest(false);
        this._codeFollowYields = false;
        const container = this.shadowRoot.querySelector(this.showHistory ? '#sessionHistory' : '#responseContainer');
        if (container) container.scrollTop = Math.max(0, container.scrollTop - container.clientHeight * 0.85);
    }

    scrollResponseDown() {
        this._codeFollowYields = false;
        const container = this.shadowRoot.querySelector(this.showHistory ? '#sessionHistory' : '#responseContainer');
        if (container) {
            container.scrollTop = Math.min(container.scrollHeight, container.scrollTop + container.clientHeight * 0.85);
            if (!this.showHistory) this.setFollowLatest(container.scrollTop + container.clientHeight >= container.scrollHeight - 32);
        }
    }

    scrollInputs(direction) {
        this.setFollowLatest(false);
        this.shadowRoot.querySelectorAll('.source-messages').forEach(element => {
            element.scrollTop += direction * element.clientHeight * 0.85;
        });
    }

    sourceName(source) {
        return this.t(
            { mic: '我 · 麦克风', system: '面试官 · 系统声音', text: '我 · 文字输入', file: '我 · 导入音频', image: '我 · 截图提问' }[source] ||
                '来源未记录'
        );
    }

    connectedCallback() {
        super.connectedCallback();

        const actions = {
            'navigate-previous-response': () => this.navigateToPreviousResponse(),
            'navigate-next-response': () => this.navigateToNextResponse(),
            'scroll-response-up': () => this.scrollResponseUp(),
            'scroll-response-down': () => this.scrollResponseDown(),
            'toggle-session-history': () => this.toggleSessionHistory(),
            'resume-latest-response': () => this.resumeLatest(),
            'scroll-inputs-up': () => this.scrollInputs(-1),
            'scroll-inputs-down': () => this.scrollInputs(1),
            'question-capture-add': () => this.collectQuestionScreenshot(),
            'question-preview-toggle': () => this.toggleQuestionPreview(),
            'question-preview-previous': () => this.navigateQuestionPreview(-1),
            'question-preview-next': () => this.navigateQuestionPreview(1),
            'question-capture-delete': () => this.deleteCurrentQuestionScreenshot(),
            'question-capture-submit': () => this.submitQuestionScreenshots(),
            'discard-question-round': payload => this.discardQuestionRound(payload),
        };
        this._assistantSubscriptions = [
            window.deskNoteApp.onAssistantAction((action, payload) => actions[action]?.(payload)),
            window.deskNoteApp.onQuestionShortcuts(status => {
                this.questionShortcutStatus = status;
            }),
            window.deskNoteSession.onCodeFollow(state => this.applyCodeFollow(state)),
            window.deskNoteSession.onPhase(state => this.handleQuestionRequestPhase(state)),
        ];
        this._questionThumbnailsChanged = event => {
            this.showQuestionThumbnails = event.detail === true;
        };
        window.addEventListener('question-thumbnails-changed', this._questionThumbnailsChanged);
        this._interfaceModeChanged = event => {
            this.interfaceMode = event.detail === 'simple' ? 'simple' : 'professional';
        };
        window.addEventListener('interface-mode-changed', this._interfaceModeChanged);
        window.desknote?.storage
            .getPreferences()
            .then(prefs => {
                if (!this.isConnected) return;
                this.showQuestionThumbnails = prefs?.questionThumbnails === true;
                this.interfaceMode = prefs?.interfaceMode === 'simple' ? 'simple' : 'professional';
            })
            .catch(() => {});
        window.deskNoteApp
            .getQuestionShortcuts()
            .then(result => {
                if (this.isConnected) this.questionShortcutStatus = result.actions;
            })
            .catch(() => {});
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        clearTimeout(this._wordSpeakTimer);
        this._stopWaveformAnimation();
        for (const unsubscribe of this._assistantSubscriptions || []) unsubscribe();
        window.removeEventListener('question-thumbnails-changed', this._questionThumbnailsChanged);
        window.removeEventListener('interface-mode-changed', this._interfaceModeChanged);
    }

    // Text label for the index-th captured screenshot: 图片一, 图片二, … / Image 1, Image 2, …
    questionImageLabel(index) {
        const numerals = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
        return this.uiLanguage === 'en' ? `${this.t('图片')} ${index + 1}` : this.t('图片') + (numerals[index] || String(index + 1));
    }

    async handleSendText() {
        const textInput = this.shadowRoot.querySelector('#textInput');
        if (textInput && textInput.value.trim()) {
            const message = textInput.value.trim();
            textInput.value = '';
            await this.onSendText(message);
        }
    }

    handleTextKeydown(e) {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            this.handleSendText();
        }
    }

    async collectQuestionScreenshot() {
        if (this.isAnalyzing || this.isCollectingQuestion || this.isSubmittingQuestion) return;
        this.questionCaptureMode = 'multi';
        this.previewScreenshotId = null;
        if (this.questionScreenshots.length >= window.questionImageLimits.maxCount) {
            this.questionScreenshotError = this.t('最多收集 8 张截图，请先删除多余图片。');
            return;
        }
        this.isCollectingQuestion = true;
        this.questionScreenshotError = '';
        try {
            await this.updateComplete;
            const capture = await window.captureQuestionScreenshot();
            if (!capture?.success) throw new Error(capture?.error || this.t('截图失败，请重试。'));
            this.questionScreenshots = [
                ...this.questionScreenshots,
                { id: ++this._screenshotSequence, data: capture.data, previewUrl: 'data:image/jpeg;base64,' + capture.data },
            ];
            this.questionScreenshotStatus = this.t('截图已留在本地，尚未提交。滚动题目后可继续追加。');
        } catch (error) {
            this.questionScreenshotError = error.message;
        } finally {
            this.isCollectingQuestion = false;
        }
    }

    removeQuestionScreenshot(id) {
        if (this.isCollectingQuestion || this.isSubmittingQuestion) return;
        this.questionScreenshots = this.questionScreenshots.filter(image => image.id !== id);
        if (this.previewScreenshotId === id) this.previewScreenshotId = null;
    }

    clearQuestionScreenshots() {
        if (this.isCollectingQuestion || this.isSubmittingQuestion) return;
        this.questionScreenshots = [];
        this.previewScreenshotId = null;
        this.questionScreenshotError = '';
        this.questionScreenshotStatus = '';
    }

    // 中断快捷键：这一轮当作没发生过。正在提交的截图和尚未提交的截图都清空；
    // 取消结果可能先到也可能后到，记下被丢弃的提交，免得它再显示“截图仍保留”。
    discardQuestionRound({ cancelled = false } = {}) {
        const hadScreenshots = this.questionScreenshots.length > 0;
        if (this._imageSubmission) this._discardedSubmission = this._imageSubmission;
        this.questionScreenshots = [];
        this.previewScreenshotId = null;
        this.questionScreenshotError = '';
        this.questionScreenshotStatus = hadScreenshots ? this.t('已中断本轮，截图已清空。') : '';
        if (!cancelled && !hadScreenshots) desknote.setStatus(this.t('当前没有正在进行的回答。'));
    }

    ownsQuestionSubmission(submission) {
        const app = desknote.element();
        return this.isConnected && this._imageSubmission === submission && app.sessionActive && app._sessionRun === submission.sessionRun;
    }

    handleQuestionRequestPhase(state) {
        const submission = this._imageSubmission;
        if (!submission || state?.id !== submission.id || state.sessionRun !== submission.sessionRun || !this.ownsQuestionSubmission(submission))
            return;
        if (state.phase === 'queued') {
            this.questionSubmissionPhase = 'queued';
            this.questionScreenshotStatus = this.t('已排队，等待前面的语音或回答完成；截图已保留，请勿重复提交。');
        } else if (!['complete', 'failed', 'cancelled'].includes(state.phase)) {
            this.questionSubmissionPhase = 'processing';
            this.questionScreenshotStatus = this.t('正在按顺序提交整题，请等待 GPT 回答…');
        }
    }

    async submitQuestionScreenshots() {
        if (this.isAnalyzing || this.isCollectingQuestion || this.isSubmittingQuestion || !this.questionScreenshots.length) return;
        const app = desknote.element();
        const submission = { id: crypto.randomUUID(), sessionRun: app._sessionRun };
        this._imageSubmission = submission;
        this.questionCaptureMode = 'multi';
        this.previewScreenshotId = null;
        this.isSubmittingQuestion = true;
        this.questionSubmissionPhase = 'queued';
        this.questionScreenshotError = '';
        this.questionScreenshotStatus = this.t('正在按顺序提交整题，请等待 GPT 回答…');
        try {
            const result = await window.submitQuestionScreenshots(
                this.questionScreenshots.map(image => image.data),
                submission
            );
            if (!this.ownsQuestionSubmission(submission)) return;
            if (result?.cancelled && result.id === submission.id && result.sessionRun === submission.sessionRun) {
                this.questionScreenshotStatus = this.t(
                    this._discardedSubmission === submission ? '已中断本轮，截图已清空。' : '已取消，截图仍保留。'
                );
                return;
            }
            if (!result?.success || result.id !== submission.id || result.sessionRun !== submission.sessionRun)
                throw new Error(result?.error || this.t('整题提交失败，请重试。'));
            this.questionScreenshots = [];
            this.previewScreenshotId = null;
            this.questionScreenshotStatus = this.t('整题已回答，已清空本次截图。');
        } catch (error) {
            if (!this.ownsQuestionSubmission(submission)) return;
            this.questionScreenshotError = error.message;
            this.questionScreenshotStatus = this.t('提交失败，截图仍保留，可重试。') + ' ' + error.message;
        } finally {
            if (this._imageSubmission === submission) {
                this._imageSubmission = null;
                this.isSubmittingQuestion = false;
                this.questionSubmissionPhase = '';
            }
        }
    }

    questionKey(action) {
        const key = this.questionShortcutStatus?.[action]?.key ?? this.navigationKeys[action] ?? '';
        const label = desknote.isMacOS
            ? key
                  .replace('Cmd', '⌘')
                  .replace('Shift', '⇧')
                  .replace('Alt', '⌥')
                  .replace('Enter', '↩')
                  .replace('Backspace', '⌫')
                  .replace('Left', '←')
                  .replace('Right', '→')
                  .replaceAll('+', '')
            : key;
        return label + (this.questionShortcutStatus?.[action]?.registered === false ? this.t('（快捷键被占用）') : '');
    }

    questionModeLabel() {
        const count = this.questionScreenshots.length;
        if (this.questionCaptureMode === 'multi') return `${this.t('长题多图模式')} · ${count}/${window.questionImageLimits.maxCount}`;
        return this.t('单张即时解题') + (count ? ` · ${this.t('多图草稿')} ${count}` : '');
    }

    toggleQuestionPreview() {
        if (this.isAnalyzing || this.isCollectingQuestion || this.isSubmittingQuestion) return;
        this.questionCaptureMode = 'multi';
        if (this.previewScreenshotId) {
            this.previewScreenshotId = null;
            return;
        }
        if (!this.questionScreenshots.length) {
            this.questionScreenshotError = this.t('还没有截图，请先追加。');
            return;
        }
        this.previewScreenshotId = this.questionScreenshots.at(-1).id;
    }

    navigateQuestionPreview(direction) {
        if (this.isAnalyzing || this.isCollectingQuestion || this.isSubmittingQuestion) return;
        this.questionCaptureMode = 'multi';
        const length = this.questionScreenshots.length;
        if (!length) {
            this.questionScreenshotError = this.t('还没有截图，请先追加。');
            return;
        }
        let index = this.questionScreenshots.findIndex(image => image.id === this.previewScreenshotId);
        if (index < 0) index = direction < 0 ? 0 : -1;
        this.previewScreenshotId = this.questionScreenshots[(index + direction + length) % length].id;
    }

    deleteCurrentQuestionScreenshot() {
        if (this.isAnalyzing || this.isCollectingQuestion || this.isSubmittingQuestion) return;
        this.questionCaptureMode = 'multi';
        const current = this.questionScreenshots.find(image => image.id === this.previewScreenshotId) || this.questionScreenshots.at(-1);
        if (!current) {
            this.questionScreenshotError = this.t('还没有截图，请先追加。');
            return;
        }
        const index = this.questionScreenshots.indexOf(current),
            previewing = !!this.previewScreenshotId;
        this.removeQuestionScreenshot(current.id);
        if (previewing && this.questionScreenshots.length)
            this.previewScreenshotId = this.questionScreenshots[Math.min(index, this.questionScreenshots.length - 1)].id;
        this.questionScreenshotError = '';
        this.questionScreenshotStatus = this.t('已删除当前截图。');
    }

    renderQuestionScreenshots() {
        if (!this.inputMode) return '';
        const busy = this.isAnalyzing || this.isCollectingQuestion || this.isSubmittingQuestion;
        const preview = this.questionScreenshots.find(image => image.id === this.previewScreenshotId);
        // data-empty: nothing to show (no screenshots, no error); simple mode then collapses the section to zero space.
        return html`<section
            id="questionScreenshots"
            ?data-empty=${!this.questionScreenshots.length && !this.questionScreenshotError}
            style="padding:8px 16px; border-top:1px solid var(--border); color:var(--text-primary); flex-shrink:0"
        >
            <div id="questionToolbar" style="display:flex; gap:8px; align-items:center; flex-wrap:wrap">
                <strong id="questionModeBadge">${this.questionModeLabel()}</strong>
                <button
                    id="collectQuestionScreenshot"
                    ?disabled=${busy || this.questionScreenshots.length >= window.questionImageLimits.maxCount}
                    @click=${this.collectQuestionScreenshot}
                >
                    ${this.t(this.isCollectingQuestion ? '正在截图…' : '追加截图')} · ${this.questionKey('collectQuestionScreenshot')}
                </button>
                <button id="submitQuestionScreenshots" ?disabled=${busy || !this.questionScreenshots.length} @click=${this.submitQuestionScreenshots}>
                    ${this.t(this.isSubmittingQuestion ? '正在提交整题…' : '提交整题给 GPT')} · ${this.questionKey('submitQuestionScreenshots')}
                </button>
                <button id="clearQuestionScreenshots" ?disabled=${busy || !this.questionScreenshots.length} @click=${this.clearQuestionScreenshots}>
                    ${this.t('清空截图')}
                </button>
            </div>
            <p id="questionShortcutHints" style="margin:6px 0; font-size:12px; color:var(--text-primary)">
                ${this.t('预览/关闭')} ${this.questionKey('toggleQuestionPreview')} · ${this.t('上一张/下一张')}
                ${this.questionKey('previousQuestionScreenshot')} / ${this.questionKey('nextQuestionScreenshot')} · ${this.t('删除当前/最后一张')}
                ${this.questionKey('deleteQuestionScreenshot')} · ${this.t('单张截图解题')} ${this.questionKey('nextStep')}
            </p>
            <p id="questionCaptureGuide" style="margin:6px 0; font-size:12px">
                ${this.t('按题目顺序截图，相邻页面保留少量重叠。仅在提交整题后发送给 GPT；离开此页面会丢弃未提交截图。')}
            </p>
            <div id="questionScreenshotThumbnails" style="display:flex; gap:8px; overflow-x:auto; max-height:125px">
                ${this.questionScreenshots.map((image, index) =>
                    !this.showQuestionThumbnails
                        ? html`<div class="question-image-chip">
                              <button
                                  data-preview-id=${image.id}
                                  aria-label=${this.t('预览截图') + ' ' + (index + 1)}
                                  @click=${() => {
                                      this.previewScreenshotId = image.id;
                                  }}
                                  ?disabled=${this.isSubmittingQuestion}
                              >
                                  ${this.questionImageLabel(index)}
                              </button>
                              <button data-delete-id=${image.id} ?disabled=${busy} @click=${() => this.removeQuestionScreenshot(image.id)}>
                                  ${this.t('删除')}
                              </button>
                          </div>`
                        : html`<div style="flex:0 0 130px">
                              <button
                                  data-preview-id=${image.id}
                                  aria-label=${this.t('预览截图') + ' ' + (index + 1)}
                                  @click=${() => {
                                      this.previewScreenshotId = image.id;
                                  }}
                                  ?disabled=${this.isSubmittingQuestion}
                              >
                                  <img
                                      src=${image.previewUrl}
                                      alt=${this.t('截图') + ' ' + (index + 1)}
                                      style="width:114px; height:65px; object-fit:cover"
                                  />
                              </button>
                              <div>
                                  ${index + 1}.
                                  <button data-delete-id=${image.id} ?disabled=${busy} @click=${() => this.removeQuestionScreenshot(image.id)}>
                                      ${this.t('删除')}
                                  </button>
                              </div>
                          </div>`
                )}
            </div>
            <div id="questionScreenshotStatus" role="status" style="font-size:12px">${this.questionScreenshotStatus}</div>
            ${this.questionScreenshotError ? html`<div id="questionScreenshotError" role="alert" style="color:var(--danger)">${this.questionScreenshotError}</div>` : ''}
            ${
                preview
                    ? html`<dialog
                          id="questionScreenshotPreview"
                          aria-label=${this.t('截图预览')}
                          @cancel=${() => {
                              this.previewScreenshotId = null;
                          }}
                          style="width:min(900px,calc(90vw / var(--ui-zoom, 1))); max-height:calc(85vh / var(--ui-zoom, 1)); background:var(--bg-app); color:var(--text-primary); border:1px solid var(--border)"
                      >
                          <div style="display:flex; gap:8px; margin-bottom:8px">
                              <span id="questionPreviewPosition"
                                  >${this.questionScreenshots.findIndex(image => image.id === preview.id) + 1}/${this.questionScreenshots.length}</span
                              >
                              <button @click=${() => this.navigateQuestionPreview(-1)}>
                                  ${this.t('上一张')} ${this.questionKey('previousQuestionScreenshot')}
                              </button>
                              <button @click=${() => this.navigateQuestionPreview(1)}>
                                  ${this.t('下一张')} ${this.questionKey('nextQuestionScreenshot')}
                              </button>
                              <button
                                  id="closeQuestionScreenshotPreview"
                                  @click=${() => {
                                      this.previewScreenshotId = null;
                                  }}
                              >
                                  ${this.t('关闭预览')}</button
                              ><button ?disabled=${busy} @click=${() => this.removeQuestionScreenshot(preview.id)}>${this.t('删除此图')}</button>
                          </div>
                          <img
                              src=${preview.previewUrl}
                              alt=${this.t('截图预览')}
                              style="max-width:100%; max-height:calc(70vh / var(--ui-zoom, 1)); object-fit:contain"
                          />
                      </dialog>`
                    : ''
            }
        </section>`;
    }

    async openScreenPermissionSettings() {
        try {
            const result = await window.deskNoteCapture.openPermissionSettings('screen');
            if (!result.success) throw new Error(result.error);
        } catch (error) {
            this.screenshotError = error.message;
        }
    }

    async handleScreenAnswer() {
        if (this.isAnalyzing || this.isCollectingQuestion || this.isSubmittingQuestion) return;
        if (!window.captureManualScreenshot) return;
        this.questionCaptureMode = 'single';
        this.screenshotError = '';
        this.isAnalyzing = true;
        const app = desknote.element?.();
        const generation = app?._sessionRun;
        const isCurrent = () => this.isConnected !== false && app?._sessionRun === generation && app?.sessionActive !== false;
        desknote.setStatus(this.t('正在截图…'));
        try {
            const result = await window.captureManualScreenshot(null, isCurrent);
            if (!isCurrent() || result?.cancelled) return;
            if (!result?.success) {
                this.screenshotError = result?.error || this.t('截图失败，请重试。');
                desknote.setStatus(this.screenshotError);
            }
        } catch (error) {
            if (!isCurrent()) return;
            this.screenshotError = this.t('截图失败：') + error.message;
            desknote.setStatus(this.screenshotError);
        } finally {
            this.isAnalyzing = false;
        }
    }

    _startWaveformAnimation() {
        const canvas = this.shadowRoot.querySelector('.analyze-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const dpr = window.devicePixelRatio || 1;

        const rect = canvas.getBoundingClientRect();
        // Hidden in simple mode (0x0): nothing to draw, so do not start a frame loop.
        if (!rect.width || !rect.height) return;
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        ctx.scale(dpr, dpr);

        const dangerColor = getComputedStyle(this).getPropertyValue('--danger').trim() || '#EF4444';
        const startTime = performance.now();
        const FADE_IN = 0.5; // seconds
        const PARTICLE_SPREAD = 4; // px inward from border
        const PARTICLE_COUNT = 250;

        // Pill perimeter helpers
        const w = rect.width;
        const h = rect.height;
        const r = h / 2; // pill radius = half height
        const straightLen = w - 2 * r;
        const arcLen = Math.PI * r;
        const perimeter = 2 * straightLen + 2 * arcLen;

        // Given a distance along the perimeter, return {x, y, nx, ny} (position + inward normal)
        const pointOnPerimeter = d => {
            d = ((d % perimeter) + perimeter) % perimeter;
            // Top straight: left to right
            if (d < straightLen) {
                return { x: r + d, y: 0, nx: 0, ny: 1 };
            }
            d -= straightLen;
            // Right arc
            if (d < arcLen) {
                const angle = -Math.PI / 2 + (d / arcLen) * Math.PI;
                return {
                    x: w - r + Math.cos(angle) * r,
                    y: r + Math.sin(angle) * r,
                    nx: -Math.cos(angle),
                    ny: -Math.sin(angle),
                };
            }
            d -= arcLen;
            // Bottom straight: right to left
            if (d < straightLen) {
                return { x: w - r - d, y: h, nx: 0, ny: -1 };
            }
            d -= straightLen;
            // Left arc
            const angle = Math.PI / 2 + (d / arcLen) * Math.PI;
            return {
                x: r + Math.cos(angle) * r,
                y: r + Math.sin(angle) * r,
                nx: -Math.cos(angle),
                ny: -Math.sin(angle),
            };
        };

        // Pre-seed random offsets for stable particles
        const seeds = [];
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            seeds.push({ pos: Math.random(), drift: Math.random(), depthSeed: Math.random() });
        }

        const draw = now => {
            const elapsed = (now - startTime) / 1000;
            const fade = Math.min(1, elapsed / FADE_IN);

            ctx.clearRect(0, 0, w, h);

            // ── Particle border ──
            ctx.fillStyle = dangerColor;
            for (let i = 0; i < PARTICLE_COUNT; i++) {
                const s = seeds[i];
                const along = (s.pos + s.drift * elapsed * 0.03) * perimeter;
                const depth = s.depthSeed * PARTICLE_SPREAD;
                const density = 1 - depth / PARTICLE_SPREAD;

                if (Math.random() > density) continue;

                const p = pointOnPerimeter(along);
                const px = p.x + p.nx * depth;
                const py = p.y + p.ny * depth;
                const size = 0.8 + density * 0.6;

                ctx.globalAlpha = fade * density * 0.85;
                ctx.beginPath();
                ctx.arc(px, py, size, 0, Math.PI * 2);
                ctx.fill();
            }

            // ── Waveform ──
            const midY = h / 2;
            const waves = [
                { freq: 3, amp: 0.35, speed: 2.5, opacity: 0.9, width: 1.8 },
                { freq: 5, amp: 0.2, speed: 3.5, opacity: 0.5, width: 1.2 },
                { freq: 7, amp: 0.12, speed: 5, opacity: 0.3, width: 0.8 },
            ];

            for (const wave of waves) {
                ctx.beginPath();
                ctx.strokeStyle = dangerColor;
                ctx.globalAlpha = wave.opacity * fade;
                ctx.lineWidth = wave.width;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';

                for (let x = 0; x <= w; x++) {
                    const norm = x / w;
                    const envelope = Math.sin(norm * Math.PI);
                    const y = midY + Math.sin(norm * Math.PI * 2 * wave.freq + elapsed * wave.speed) * (midY * wave.amp) * envelope;
                    if (x === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                ctx.stroke();
            }

            ctx.globalAlpha = 1;
            this._animFrame = requestAnimationFrame(draw);
        };

        this._animFrame = requestAnimationFrame(draw);
    }

    _stopWaveformAnimation() {
        if (this._animFrame) {
            cancelAnimationFrame(this._animFrame);
            this._animFrame = null;
        }
        const canvas = this.shadowRoot.querySelector('.analyze-canvas');
        if (canvas) {
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
    }

    scrollToBottom() {
        setTimeout(() => {
            const container = this.shadowRoot.querySelector('.response-container');
            if (container) {
                container.scrollTop = container.scrollHeight;
            }
        }, 0);
    }

    firstUpdated() {
        super.firstUpdated();
        this.updateResponseContent();
    }

    updated(changedProperties) {
        super.updated(changedProperties);
        if (
            [
                'questionCaptureMode',
                'questionScreenshots',
                'isCollectingQuestion',
                'isSubmittingQuestion',
                'questionSubmissionPhase',
                'uiLanguage',
            ].some(key => changedProperties.has(key))
        ) {
            this.dispatchEvent(
                new CustomEvent('capture-mode-state', {
                    bubbles: true,
                    composed: true,
                    detail: {
                        label: this.questionModeLabel(),
                        status: this.isSubmittingQuestion
                            ? this.questionSubmissionPhase === 'queued'
                                ? this.t('已排队，等待前面的回答…')
                                : this.t('正在思考 / 生成整题答案…')
                            : this.isCollectingQuestion
                              ? this.t('正在追加截图…')
                              : '',
                    },
                })
            );
        }
        if (changedProperties.has('previewScreenshotId') && this.previewScreenshotId) {
            const dialog = this.shadowRoot.querySelector('#questionScreenshotPreview');
            if (dialog && !dialog.open) dialog.showModal();
        }
        if (changedProperties.has('transcripts') && this._chatPinned !== false)
            this.shadowRoot.querySelectorAll('.source-messages').forEach(element => {
                element.scrollTop = element.scrollHeight;
            });
        if (changedProperties.has('responses') || changedProperties.has('currentResponseIndex') || changedProperties.has('uiLanguage')) {
            this.updateResponseContent();
        }
        if (changedProperties.has('followLatest') && this.followLatest) {
            this._codeFollowYields = true;
        }

        if (changedProperties.has('isAnalyzing')) {
            if (this.isAnalyzing) {
                this._startWaveformAnimation();
            } else {
                this._stopWaveformAnimation();
            }
        }
    }

    // Code input follow (ticket #5): the desktop applies the latest `code-follow` state to the
    // newest answer's rendered code block and line. Called on every state push and re-applied
    // after each response re-render (which resets innerHTML).
    applyCodeFollow(state) {
        this._codeFollow = state || null;
        this._applyCodeFollowToDom();
    }

    _applyCodeFollowToDom() {
        const container = this.shadowRoot?.querySelector('#responseContainer');
        if (!container) return;
        container.querySelectorAll('.line.follow-current').forEach(el => el.classList.remove('follow-current'));
        container.querySelectorAll('.line.follow-diff').forEach(el => el.classList.remove('follow-diff'));
        // Follow only the newest answer; an older response being reviewed is never highlighted.
        if (this.showHistory || this.currentResponseIndex !== this.responses.length - 1) return;
        const state = this._codeFollow;
        if (!state || state.block == null) return;
        const block = container.querySelectorAll('.code-block')[state.block];
        if (!block) return;
        const current = block.querySelectorAll('.line')[state.line];
        if (current) {
            current.classList.add('follow-current');
            this._maybeScrollToLine(container, current);
        }
        for (const mismatch of state.mismatches || []) {
            const mismatchBlock = container.querySelectorAll('.code-block')[mismatch.block];
            const target = mismatchBlock?.querySelectorAll('.line')[mismatch.line];
            if (target) target.classList.add('follow-diff');
        }
    }

    _maybeScrollToLine(container, line) {
        if (!this._codeFollowYields) return;
        const height = container.clientHeight;
        if (!height) return;
        const lineTop = line.getBoundingClientRect().top - container.getBoundingClientRect().top;
        const relative = lineTop / height;
        // Only move when the highlighted line leaves the comfortable zone (above 10% or below 65%).
        if (relative >= 0.1 && relative <= 0.65) return;
        const top = Math.max(0, lineTop + container.scrollTop - height * 0.3);
        this._autoScrolling = true;
        // The real end of a smooth scroll can outlast any fixed timer, so finish on `scrollend` and
        // keep the timer only as a fallback for engines that do not emit it.
        container.addEventListener(
            'scrollend',
            () => {
                this._autoScrolling = false;
            },
            { once: true }
        );
        container.scrollTo({ top, behavior: 'smooth' });
        clearTimeout(this._autoScrollTimer);
        this._autoScrollTimer = setTimeout(() => {
            this._autoScrolling = false;
        }, 1500);
    }

    updateResponseContent() {
        const container = this.shadowRoot.querySelector('#responseContainer');
        if (container) {
            const currentResponse = this.getCurrentResponse();
            const renderedResponse = this.renderMarkdown(currentResponse);
            container.innerHTML = renderedResponse;
            if (this.followLatest && !this.showHistory) container.scrollTop = container.scrollHeight;
            if (this._codeFollow) this._applyCodeFollowToDom();
            if (this.shouldAnimateResponse) {
                this.dispatchEvent(new CustomEvent('response-animation-complete', { bubbles: true, composed: true }));
            }
        }
    }

    async handleQuestionFile(event) {
        const input = event.currentTarget;
        const file = input.files?.[0];
        if (!file) return;
        this.isAnalyzing = true;
        const message = this.shadowRoot.querySelector('#importStatus');
        message.textContent = this.t('处理中：') + file.name;
        try {
            if (this.inputMode === 'screenshots_only' && !['image/png', 'image/jpeg'].includes(file.type))
                throw new Error('笔试模式仅支持 PNG 或 JPEG 截图。');
            if (file.size > 12 * 1024 * 1024) throw new Error('文件不能超过 12 MB。');
            const data = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result.split(',')[1]);
                reader.onerror = () => reject(new Error('文件读取失败。'));
                reader.readAsDataURL(file);
            });
            const result = /\.wav$/i.test(file.name)
                ? await window.deskNoteAudio.transcribeWav(data)
                : await window.deskNoteCapture.submitImage({ data, prompt: '请解答图片中的题目，说明思路；编程题给出代码和复杂度。' });
            if (result.cancelled) {
                message.textContent = this.t('已取消，未自动重发。');
                return;
            }
            if (!result.success) throw new Error(result.error);
            message.textContent = result.transcript ? this.t('本地转写：') + result.transcript : this.t('图片解题完成');
        } catch (error) {
            message.textContent = this.t('失败：') + error.message;
        } finally {
            this.isAnalyzing = false;
            input.value = '';
        }
    }

    async handleSubmitSpeech() {
        this.isSubmittingSpeech = true;
        try {
            const result = await window.deskNoteAudio.flushSpeech();
            desknote.setStatus(result.success ? this.t('语音已提交并完成回答') : result.error);
        } catch (error) {
            desknote.setStatus(error.message);
        } finally {
            this.isSubmittingSpeech = false;
        }
    }

    async handleReconnectMicrophone() {
        this.isReconnectingMicrophone = true;
        try {
            await desknote.reconnectMicrophone();
        } finally {
            this.isReconnectingMicrophone = false;
        }
    }

    renderSpeechPanel() {
        if (!this.inputMode) return '';
        if (this.inputMode === 'screenshots_only')
            return html`<section id="writtenModeNotice" style="padding:8px 16px;color:var(--text-primary)">
                ${this.t('笔试模式：未开启语音输入，请截图解题。')}
            </section>`;
        const hasSystem = ['both', 'speaker_only'].includes(this.inputMode);
        const visibleTranscripts = this.hideCandidateTranscript ? this.transcripts.filter(item => item.source !== 'mic') : this.transcripts;
        return html`<section
            id="speechPanel"
            style="padding:8px 16px;color:var(--text-primary);border-bottom:1px solid var(--border-color);flex-shrink:0;max-height:calc(40vh / var(--ui-zoom, 1));overflow:auto"
        >
            <div id="automaticRecordingState">
                ${this.t('自动录音')}：${this.t(this.inputMode === 'files_only' ? '当前未开启麦克风' : this.microphoneCapture?.state === 'running' ? '录音中，停顿后自动转写' : '等待麦克风采集')}
            </div>
            <div id="chatTranscript" class="source-messages" @scroll=${this.handleInputScroll}>
                ${
                    visibleTranscripts.length
                        ? visibleTranscripts.map(item =>
                              item.source === 'system'
                                  ? html`<div class="chat-row interviewer">
                                        <div class="chat-name">${this.t('面试官')}</div>
                                        <div class="chat-bubble">${item.text}</div>
                                    </div>`
                                  : html`<div class="chat-row self">
                                        <div class="chat-name">
                                            ${this.t('我')}${item.source === 'mic' ? '' : ' · ' + this.sourceName(item.source)}
                                        </div>
                                        <div class="chat-bubble">${item.text}</div>
                                    </div>`
                          )
                        : html`<div class="chat-empty">
                              ${this.t(hasSystem ? '等待对方的系统声音…' : '未开启系统声音；通话时请在首页选择麦克风与系统声音。')}
                          </div>`
                }
            </div>
            <details>
                <summary>${this.t('输入来源与采集诊断')}</summary>
                <div>${this.t('按声音来源标记，不是声纹识人；同一麦克风录到两个人时无法自动区分。自测请选麦克风，双方通话建议戴耳机。')}</div>
                <div id="microphoneCaptureStatus">
                    ${this.t('实际麦克风')}：${this.microphoneCapture?.deviceLabel || '—'} · ${this.t(this.microphoneCapture?.state || '等待采集')}
                </div>
                <meter min="0" max="0.06" .value=${this.audioLevels?.mic || 0}></meter>
                <div id="microphoneNumericLevel">
                    RMS ${(this.microphoneCapture?.rms || 0).toFixed(6)} · ${this.t('峰值')} ${(this.microphoneCapture?.peakRms || 0).toFixed(6)} ·
                    ${this.t('音频帧')} ${this.microphoneCapture?.frames || 0}
                </div>
                ${['mic_only', 'both'].includes(this.inputMode) ? html`<button id="reconnectMicrophone" @click=${this.handleReconnectMicrophone} ?disabled=${this.isReconnectingMicrophone}>${this.t('重连麦克风')}</button><button id="submitSpeech" @click=${this.handleSubmitSpeech} ?disabled=${this.isSubmittingSpeech}>${this.t('提交刚才语音')}</button>` : ''}
            </details>
        </section>`;
    }

    render() {
        const hasMultipleResponses = this.responses.length > 1;

        return html`
            ${this.renderSpeechPanel()}
            <div id="navigationRow" style="padding:6px 16px;color:var(--text-primary);display:flex;gap:10px;flex-wrap:wrap;align-items:center">
                <button id="toggleSessionHistory" @click=${this.toggleSessionHistory}>
                    ${this.t(this.showHistory ? '返回单条回答' : '当前会话历史')} · ${this.navigationKeys.toggleSessionHistory}
                </button>
                <button id="resumeLatest" @click=${this.resumeLatest}>
                    ${this.t(this.followLatest ? '正在跟随最新消息' : '回到最新并自动跟随')} · ${this.navigationKeys.resumeLatest}
                </button>
                <small
                    >${this.t('翻页')} ${this.navigationKeys.scrollUp} / ${this.navigationKeys.scrollDown} · ${this.t('切换回答')}
                    ${this.navigationKeys.previousResponse} / ${this.navigationKeys.nextResponse}</small
                >
            </div>
            <div id="answerSource" style="padding:6px 16px;color:var(--text-primary);border-left:3px solid #34d399">
                <strong>${this.t(this.showHistory ? '当前会话历史 · 原始输入与 AI 回答' : 'AI 回答（生成内容，不是语音原文）')}</strong>
                ${
                    !this.showHistory && this.responseContexts?.[this.currentResponseIndex]
                        ? html`<div>
                                  ${this.t('对应输入')}：${this.sourceName(this.responseContexts[this.currentResponseIndex].source)} ·
                                  ${this.responseContexts[this.currentResponseIndex].question}
                              </div>
                              <session-shots
                                  .sessionId=${this.responseContexts[this.currentResponseIndex].sessionId}
                                  .names=${this.responseContexts[this.currentResponseIndex].images || []}
                              ></session-shots>`
                        : ''
                }
            </div>
            <div
                class="response-container markdown"
                id="responseContainer"
                style=${this.showHistory ? 'display:none' : ''}
                @scroll=${this.handleAnswerScroll}
                @click=${copyCodeFromClick}
                @mouseover=${this.handleWordHover}
                @mouseout=${this.handleWordHoverOut}
            ></div>
            ${
                this.showHistory
                    ? html`<div class="response-container" id="sessionHistory">
                          ${
                              this.responses.length
                                  ? this.responses.map(
                                        (answer, index) =>
                                            html`<article style="padding:12px 0;border-bottom:1px solid var(--border-color)">
                                                <strong>#${index + 1} · ${this.sourceName(this.responseContexts[index]?.source)}</strong>
                                                <div style="white-space:pre-wrap">
                                                    ${this.responseContexts[index]?.question || this.t('旧回答未记录输入来源')}
                                                </div>
                                                <session-shots
                                                    .sessionId=${this.responseContexts[index]?.sessionId}
                                                    .names=${this.responseContexts[index]?.images || []}
                                                ></session-shots>
                                                <strong style="display:block;margin-top:8px;color:#34d399">${this.t('AI 回答')}</strong>
                                                <markdown-block .content=${answer}></markdown-block>
                                            </article>`
                                    )
                                  : this.t('暂无已完成的回答')
                          }
                      </div>`
                    : ''
            }
            ${
                hasMultipleResponses
                    ? html`
                          <div class="response-nav">
                              <button
                                  class="nav-btn"
                                  @click=${this.navigateToPreviousResponse}
                                  ?disabled=${this.currentResponseIndex <= 0}
                                  title=${this.t('Previous response')}
                              >
                                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                                      <path
                                          fill-rule="evenodd"
                                          d="M11.78 5.22a.75.75 0 0 1 0 1.06L8.06 10l3.72 3.72a.75.75 0 1 1-1.06 1.06l-4.25-4.25a.75.75 0 0 1 0-1.06l4.25-4.25a.75.75 0 0 1 1.06 0Z"
                                          clip-rule="evenodd"
                                      />
                                  </svg>
                              </button>
                              <span class="response-counter">${this.currentResponseIndex + 1} / ${this.responses.length}</span>
                              <button
                                  class="nav-btn"
                                  @click=${this.navigateToNextResponse}
                                  ?disabled=${this.currentResponseIndex >= this.responses.length - 1}
                                  title=${this.t('Next response')}
                              >
                                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                                      <path
                                          fill-rule="evenodd"
                                          d="M8.22 5.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06-1.06L11.94 10 8.22 6.28a.75.75 0 0 1 0-1.06Z"
                                          clip-rule="evenodd"
                                      />
                                  </svg>
                              </button>
                          </div>
                      `
                    : ''
            }
            ${this.renderQuestionScreenshots()}
            <div id="importRow" style="padding:8px 16px; display:flex; gap:12px; align-items:center; flex-wrap:wrap; color:var(--text-primary)">
                <button @click=${() => this.shadowRoot.querySelector('#questionFile').click()}>
                    ${this.t(this.inputMode === 'screenshots_only' ? '导入截图解题' : '导入截图或 WAV 音频解题')}
                </button>
                <input
                    id="questionFile"
                    type="file"
                    accept=${this.inputMode === 'screenshots_only' ? 'image/png,image/jpeg' : 'image/png,image/jpeg,audio/wav,.wav'}
                    @change=${this.handleQuestionFile}
                    hidden
                />
                <span id="importStatus" role="status" style="font-size:12px"></span>
            </div>
            ${
                this.screenshotError
                    ? html`<div id="screenshotError" role="alert" style="padding:8px 16px; color:var(--danger); overflow-wrap:anywhere">
                          ${this.screenshotError}
                          <button @click=${this.openScreenPermissionSettings}>${this.t('打开屏幕录制设置')}</button>
                      </div>`
                    : ''
            }
            <div class="input-bar">
                <div class="input-bar-inner">
                    <input type="text" id="textInput" placeholder=${this.t('Type a message...')} @keydown=${this.handleTextKeydown} />
                </div>
                <button
                    class="analyze-btn ${this.isAnalyzing ? 'analyzing' : ''}"
                    ?disabled=${this.isAnalyzing || this.isCollectingQuestion || this.isSubmittingQuestion}
                    aria-busy=${String(this.isAnalyzing)}
                    @click=${this.handleScreenAnswer}
                >
                    <canvas class="analyze-canvas"></canvas>
                    <span class="analyze-btn-content">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24">
                            <path
                                fill="none"
                                stroke="currentColor"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                                stroke-width="2"
                                d="M13 3v7h6l-8 11v-7H5z"
                            /></svg
                        >${this.t('Analyze Screen')}</span
                    >
                </button>
            </div>
        `;
    }
}

customElements.define('assistant-view', AssistantView);
