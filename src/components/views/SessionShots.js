import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';

// Screenshots saved with one history turn, shown as small thumbnails so the answer text stays in view.
export class SessionShots extends LitElement {
    static properties = {
        sessionId: { type: String },
        names: { type: Array },
        _urls: { state: true },
    };

    static styles = css`
        :host {
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
            margin: 4px 0;
        }
        img {
            height: 40px;
            max-width: 72px;
            object-fit: cover;
            border: 1px solid var(--border-color, #444);
            border-radius: 3px;
        }
    `;

    constructor() {
        super();
        this.names = [];
        this._urls = [];
    }

    updated(changed) {
        if (changed.has('sessionId') || changed.has('names')) void this._load();
    }

    async _load() {
        const { sessionId, names } = this;
        if (!sessionId || !names?.length) {
            if (this._urls.length) this._urls = [];
            return;
        }
        const urls = await Promise.all(names.map(name => window.deskNoteStorage.getSessionImage(sessionId, name)));
        if (sessionId === this.sessionId && names === this.names) this._urls = urls.filter(Boolean);
    }

    render() {
        return this._urls.map((url, index) => html`<img src=${url} alt="截图 ${index + 1}" title="截图 ${index + 1}" />`);
    }
}

customElements.define('session-shots', SessionShots);
