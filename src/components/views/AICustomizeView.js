import { LocalizedElement } from '../../utils/localized-element.js';
import { html, css } from '../../assets/lit-core-2.7.4.min.js';
import { unifiedPageStyles } from './sharedPageStyles.js';

export class AICustomizeView extends LocalizedElement {
    static styles = [
        unifiedPageStyles,
        css`
            :host {
                height: auto;
                min-height: 100%;
            }
            .unified-page {
                height: auto;
                min-height: 100%;
                overflow: visible;
                padding-top: calc(38px + var(--space-lg));
            }
            .unified-wrap {
                min-height: 0;
            }
            .prompt-grid {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: var(--space-md);
            }
            .field {
                display: flex;
                flex-direction: column;
                gap: 8px;
                margin: 10px 0;
            }
            .card-heading {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
            }
            textarea.control {
                min-height: 160px;
                resize: vertical;
                line-height: 1.6;
            }
            .prompt-editor {
                min-height: 260px !important;
            }
            @media (max-width: 850px) {
                .prompt-grid {
                    grid-template-columns: 1fr;
                }
            }
        `,
    ];

    static properties = {
        interviewPrompt: { state: true },
        writtenPrompt: { state: true },
        personalBackground: { state: true },
        targetCompany: { state: true },
        targetRole: { state: true },
        companyBackground: { state: true },
        knowledgeDirectory: { state: true },
        customPrompt: { state: true },
        saveStatus: { state: true },
        saveError: { state: true },
    };

    constructor() {
        super();
        this.knowledgeDirectory = '';
        void window.deskNoteApp
            ?.getKnowledgeDirectory()
            .then(directory => {
                this.knowledgeDirectory = directory;
            })
            .catch(console.error);
        const defaults = this._defaultPrompts();
        this.interviewPrompt = defaults.interview;
        this.writtenPrompt = defaults.written;
        for (const field of ['personalBackground', 'targetCompany', 'targetRole', 'companyBackground', 'customPrompt']) this[field] = '';
        this.saveStatus = '';
        this.saveError = '';
        this._loadFromStorage();
    }

    _defaultPrompts() {
        return window.deskNoteSessionDefaults.DEFAULT_PURPOSE_PROMPTS;
    }

    async _loadFromStorage() {
        try {
            const prefs = await desknote.storage.getPreferences();
            for (const field of [
                'interviewPrompt',
                'writtenPrompt',
                'personalBackground',
                'targetCompany',
                'targetRole',
                'companyBackground',
                'customPrompt',
            ]) {
                if (typeof prefs[field] === 'string') this[field] = prefs[field];
            }
            const defaults = this._defaultPrompts();
            if (!this.interviewPrompt.trim()) this.interviewPrompt = defaults.interview;
            if (!this.writtenPrompt.trim()) this.writtenPrompt = defaults.written;
        } catch (error) {
            this.saveError = error.message;
        }
    }

    async _saveField(field, value) {
        if (
            !['interviewPrompt', 'writtenPrompt', 'personalBackground', 'targetCompany', 'targetRole', 'companyBackground', 'customPrompt'].includes(
                field
            )
        )
            return;
        if (field === 'interviewPrompt' || field === 'writtenPrompt') {
            if (!value.trim()) value = this._defaultPrompts()[field === 'interviewPrompt' ? 'interview' : 'written'];
        }
        this[field] = value;
        this.saveError = '';
        try {
            const result = await desknote.storage.updatePreference(field, value);
            if (result === false) throw new Error(this.t('保存失败，请重试。'));
            this.saveStatus = this.t('已保存，下次开始会话生效。');
        } catch (error) {
            this.saveError = error.message;
        }
    }

    _renderPrompt(purpose) {
        const field = purpose + 'Prompt';
        return html`<section class="surface" id=${purpose + 'PromptSection'}>
            <div class="card-heading">
                <h2 class="surface-title">${this.t(purpose === 'interview' ? '面试模式 Prompt' : '笔试模式 Prompt')}</h2>
                <button
                    id=${'reset' + (purpose === 'interview' ? 'Interview' : 'Written') + 'Prompt'}
                    class="control"
                    style="width:auto"
                    @click=${() => this._saveField(field, this._defaultPrompts()[purpose])}
                >
                    ${this.t('恢复此模式预设')}
                </button>
            </div>
            <label class="field"
                ><span class="form-label">${this.t('角色与回答要求')}</span
                ><textarea
                    id=${field}
                    class="control prompt-editor"
                    rows="9"
                    .value=${this[field]}
                    @change=${e => this._saveField(field, e.target.value)}
                ></textarea>
            </label>
        </section>`;
    }

    render() {
        return html`<div class="unified-page">
            <div class="unified-wrap">
                <h1 class="page-title">${this.t('AI Customization')}</h1>
                <p class="surface-subtitle">
                    ${this.t('两种模式使用独立预设；仅当前模式的 Prompt 参与 GPT 订阅会话。个人和公司背景由两种模式共用。修改会自动保存，下次开始会话生效。')}
                </p>
                <div class="prompt-grid">${this._renderPrompt('interview')}${this._renderPrompt('written')}</div>
                <section class="surface" id="personalBackgroundSection">
                    <h2 class="surface-title">${this.t('个人信息与经历')}</h2>
                    <p class="surface-subtitle">${this.t('填写真实经历、技能与项目；留空就不传入，不会自动编造个人信息。')}</p>
                    <label class="field"
                        ><span class="form-label">${this.t('个人背景')}</span
                        ><textarea
                            id="personalBackground"
                            class="control"
                            rows="6"
                            maxlength="12000"
                            placeholder=${this.t('教育/工作经历：\n主要技能：\n项目经历与成果：\n希望强调的优势：')}
                            .value=${this.personalBackground}
                            @change=${e => this._saveField('personalBackground', e.target.value)}
                        ></textarea>
                    </label>
                </section>
                <section class="surface">
                    <h2 class="surface-title">${this.t('Markdown 知识库')}</h2>
                    <p>${this.t('回答时会使用所选目录中 Markdown 文件的有限摘要。选择在线回答服务时，摘要会一同提交。')}</p>
                    <p title=${this.knowledgeDirectory}>${this.knowledgeDirectory || this.t('尚未选择文件夹')}</p>
                    <button
                        @click=${async () => {
                            const chosen = await window.deskNoteApp.chooseKnowledgeDirectory();
                            if (chosen) this.knowledgeDirectory = chosen;
                        }}
                    >
                        ${this.t('选择文件夹')}
                    </button>
                    ${
                        this.knowledgeDirectory
                            ? html`<button
                                  @click=${async () => {
                                      if (await window.deskNoteApp.clearKnowledgeDirectory()) this.knowledgeDirectory = '';
                                  }}
                              >
                                  ${this.t('移除')}
                              </button>`
                            : ''
                    }
                </section>
                <section class="surface" id="companyBackgroundSection">
                    <h2 class="surface-title">${this.t('目标公司与岗位')}</h2>
                    <div class="prompt-grid">
                        <label class="field"
                            ><span class="form-label">${this.t('目标公司')}</span
                            ><input
                                id="targetCompany"
                                class="control"
                                maxlength="200"
                                placeholder=${this.t('公司或团队名称，可留空')}
                                .value=${this.targetCompany}
                                @change=${e => this._saveField('targetCompany', e.target.value)}
                        /></label>
                        <label class="field"
                            ><span class="form-label">${this.t('目标岗位')}</span
                            ><input
                                id="targetRole"
                                class="control"
                                maxlength="200"
                                placeholder=${this.t('岗位名称，可留空')}
                                .value=${this.targetRole}
                                @change=${e => this._saveField('targetRole', e.target.value)}
                        /></label>
                    </div>
                    <label class="field"
                        ><span class="form-label">${this.t('公司、岗位与面试背景')}</span
                        ><textarea
                            id="companyBackground"
                            class="control"
                            rows="5"
                            maxlength="12000"
                            placeholder=${this.t('可粘贴 JD、团队背景、你已了解的公司信息、面试关注点。这里只使用你提供的内容，不会自动做背景调查。')}
                            .value=${this.companyBackground}
                            @change=${e => this._saveField('companyBackground', e.target.value)}
                        ></textarea>
                    </label>
                </section>
                <section class="surface" id="legacyContextSection">
                    <h2 class="surface-title">${this.t('其他补充背景（保留旧版内容）')}</h2>
                    <label class="field">
                        <textarea
                            id="customPrompt"
                            class="control"
                            rows="4"
                            .value=${this.customPrompt}
                            @change=${e => this._saveField('customPrompt', e.target.value)}
                        ></textarea>
                    </label>
                    <p class="surface-subtitle">
                        ${this.t('旧版自定义内容保留在这里，不会覆盖个人信息或两种模式的预设。以上背景会随当前会话发送给 GPT，请勿填写密码或 API Key。')}
                    </p>
                </section>
                <div id="promptSaveStatus" role="status">${this.saveStatus}</div>
                ${this.saveError ? html`<div role="alert">${this.saveError}</div>` : ''}
            </div>
        </div>`;
    }
}
customElements.define('ai-customize-view', AICustomizeView);
