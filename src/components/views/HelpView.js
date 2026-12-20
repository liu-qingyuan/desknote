import { LocalizedElement } from '../../utils/localized-element.js';
import { html, css } from '../../assets/lit-core-2.7.4.min.js';
import { unifiedPageStyles } from './sharedPageStyles.js';

export class HelpView extends LocalizedElement {
    static styles = [
        unifiedPageStyles,
        css`
            .shortcut-grid {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: var(--space-sm);
            }

            .shortcut-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: var(--space-sm);
                padding: var(--space-sm);
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                background: var(--bg-elevated);
            }

            .shortcut-label {
                color: var(--text-secondary);
                font-size: var(--font-size-xs);
            }

            .shortcut-keys {
                display: inline-flex;
                gap: 4px;
                flex-wrap: wrap;
                justify-content: flex-end;
            }

            .key {
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                padding: 2px 6px;
                font-size: var(--font-size-xs);
                color: var(--text-primary);
                background: var(--bg-surface);
                font-family: var(--font-mono);
            }

            .list {
                display: grid;
                gap: var(--space-sm);
            }

            .list-item {
                padding: var(--space-sm);
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                color: var(--text-secondary);
                font-size: var(--font-size-sm);
                line-height: 1.45;
                background: var(--bg-elevated);
            }

            .link-row {
                display: flex;
                flex-wrap: wrap;
                gap: var(--space-sm);
            }

            .link-button {
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                padding: 8px 10px;
                background: var(--bg-elevated);
                color: var(--text-primary);
                font-size: var(--font-size-sm);
                cursor: pointer;
                transition:
                    border-color var(--transition),
                    color var(--transition),
                    background var(--transition);
            }

            .link-button:hover {
                color: var(--text-primary);
                border-color: var(--accent);
                background: rgba(63, 125, 229, 0.14);
            }

            @media (max-width: 820px) {
                .shortcut-grid {
                    grid-template-columns: 1fr;
                }
            }
        `,
    ];

    static properties = {
        onExternalLinkClick: { type: Function },
        keybinds: { type: Object },
    };

    constructor() {
        super();
        this.onExternalLinkClick = () => {};
        this.keybinds = this.getDefaultKeybinds();
        this._loadKeybinds();
    }

    async _loadKeybinds() {
        try {
            const keybinds = await desknote.storage.getKeybinds();
            if (keybinds) {
                this.keybinds = { ...this.getDefaultKeybinds(), ...keybinds };
                this.requestUpdate();
            }
        } catch (error) {
            console.error('Error loading keybinds:', error);
        }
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
            speakAnswer: isMac ? 'Cmd+Shift+S' : 'Ctrl+Shift+S',
        };
    }

    _formatKeybind(keybind) {
        return keybind.split('+').map(key => html`<span class="key">${key}</span>`);
    }

    _open(url) {
        this.onExternalLinkClick(url);
    }

    render() {
        const shortcutRows = [
            [this.t('Move Window Up'), this.keybinds.moveUp],
            [this.t('Move Window Down'), this.keybinds.moveDown],
            [this.t('Move Window Left'), this.keybinds.moveLeft],
            [this.t('Move Window Right'), this.keybinds.moveRight],
            [this.t('切换菜单栏图标'), this.keybinds.toggleMenuBarIcon],
            [this.t('正常退出软件（不清空历史）'), this.keybinds.quitApplication],
            [this.t('重启软件（保留会话与穿透）'), this.keybinds.restartApplication],
            [this.t('Toggle Visibility'), this.keybinds.toggleVisibility],
            [this.t('Toggle Click-through'), this.keybinds.toggleClickThrough],
            [this.t('Ask Next Step'), this.keybinds.nextStep],
            [this.t('追加长题截图'), this.keybinds.collectQuestionScreenshot],
            [this.t('预览或关闭长题截图'), this.keybinds.toggleQuestionPreview],
            [this.t('预览上一张截图'), this.keybinds.previousQuestionScreenshot],
            [this.t('预览下一张截图'), this.keybinds.nextQuestionScreenshot],
            [this.t('删除当前截图'), this.keybinds.deleteQuestionScreenshot],
            [this.t('提交长题全部截图'), this.keybinds.submitQuestionScreenshots],
            [this.t('中断当前回答'), this.keybinds.cancelAnswer],
            [this.t('切换回答 API（DeepSeek / Claude）'), this.keybinds.switchAnswerProvider],
            [this.t('重播英文回答'), this.keybinds.speakAnswer],
            [this.t('当前会话历史'), this.keybinds.toggleSessionHistory],
            [this.t('回到最新并自动跟随'), this.keybinds.resumeLatest],
            [this.t('输入记录向上翻页'), this.keybinds.scrollInputsUp],
            [this.t('输入记录向下翻页'), this.keybinds.scrollInputsDown],
            [this.t('Previous Response'), this.keybinds.previousResponse],
            [this.t('Next Response'), this.keybinds.nextResponse],
            [this.t('Scroll Response Up'), this.keybinds.scrollUp],
            [this.t('Scroll Response Down'), this.keybinds.scrollDown],
        ];

        return html`
            <div class="unified-page">
                <div class="unified-wrap">
                    <div class="page-title">${this.t('Help')}</div>

                    <section class="surface">
                        <div class="surface-title">${this.t('Support')}</div>
                        <div class="link-row">
                            <button class="link-button" @click=${() => this._open('https://github.com/liu-qingyuan/desknote')}>GitHub</button>
                        </div>
                    </section>

                    <section class="surface">
                        <div class="surface-title">${this.t('Keyboard Shortcuts')}</div>
                        <div class="shortcut-grid">
                            ${shortcutRows.map(
                                ([label, keys]) => html`
                                    <div class="shortcut-row">
                                        <span class="shortcut-label">${label}</span>
                                        <span class="shortcut-keys">${this._formatKeybind(keys)}</span>
                                    </div>
                                `
                            )}
                        </div>
                    </section>
                </div>
            </div>
        `;
    }
}

customElements.define('help-view', HelpView);
