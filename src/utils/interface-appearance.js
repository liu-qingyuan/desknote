// Whole-interface appearance preferences, applied to the renderer's root element:
// uiScale (zoom), uiTextColor + uiTextAlpha (--text-primary) and the response font size (--response-font-size).
(() => {
    const UI_SCALE = Object.freeze({ min: 0.8, max: 1.3, step: 0.05, default: 1 });
    const UI_TEXT_ALPHA = Object.freeze({ min: 0.1, max: 1, step: 0.05, default: 1 });
    // null = follow the theme's text color; only a color the user picked overrides it.
    const UI_TEXT_COLOR_DEFAULT = null;

    const HEX_COLOR = /^#[0-9a-f]{6}$/i;
    const inRange = (value, range) => Number.isFinite(value) && value >= range.min && value <= range.max;
    const isUiScale = value => inRange(value, UI_SCALE);
    const isUiTextAlpha = value => inRange(value, UI_TEXT_ALPHA);
    const isUiTextColor = value => value === null || (typeof value === 'string' && HEX_COLOR.test(value));

    // Clamp to the range and snap to its step; malformed values fall back to the default.
    function snap(value, range) {
        const number = typeof value === 'string' && value.trim() === '' ? NaN : Number(value);
        if (value === null || value === undefined || !Number.isFinite(number)) return range.default;
        const clamped = Math.min(range.max, Math.max(range.min, number));
        return Number((Math.round(clamped / range.step) * range.step).toFixed(2));
    }

    const normalizeUiScale = value => snap(value, UI_SCALE);
    const normalizeUiTextAlpha = value => snap(value, UI_TEXT_ALPHA);
    const normalizeUiTextColor = value => (typeof value === 'string' && HEX_COLOR.test(value) ? value.toLowerCase() : null);

    // '#rrggbb' + alpha -> 'rgba(r, g, b, a)'; alpha is clamped to 0–1. Returns null for anything that is not a 6-digit hex color.
    function hexToRgba(hex, alpha) {
        if (typeof hex !== 'string' || !HEX_COLOR.test(hex)) return null;
        const a = Number.isFinite(Number(alpha)) && alpha !== null ? Math.min(1, Math.max(0, Number(alpha))) : 1;
        const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
        return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(2))})`;
    }

    // The --text-primary value: the user's color (or the theme's when none is picked), with alpha only when below 1.
    function resolveTextColor(themeColor, color, alpha) {
        const base = normalizeUiTextColor(color) || themeColor;
        const a = normalizeUiTextAlpha(alpha);
        return a < 1 ? hexToRgba(base, a) || base : base;
    }

    // Chromium multiplies viewport units (vh) by the effective zoom while percentages still resolve against the window, so a
    // 100vh box is `scale` windows tall. --ui-zoom lets the few vh-based rules divide it back out: calc(40vh / var(--ui-zoom, 1)).
    function applyUiScale(root, value) {
        const scale = normalizeUiScale(value);
        root.style.zoom = String(scale);
        root.style.setProperty('--ui-zoom', String(scale));
        return scale;
    }

    // The window's minimum size in DIPs grows with the scale so the zoomed interface always has at least the room it has at
    // 1x; below 1x the base minimum stays. Clamped to the available work area when one is given.
    function minimumWindowSize(base, value, workArea) {
        const factor = Math.max(1, normalizeUiScale(value));
        const fit = (size, limit) => (Number.isFinite(limit) && limit > 0 ? Math.min(size, limit) : size);
        return {
            width: fit(Math.round(base.width * factor), workArea?.width),
            height: fit(Math.round(base.height * factor), workArea?.height),
        };
    }

    function applyUiTextColor(root, themeColor, color, alpha) {
        const value = resolveTextColor(themeColor, color, alpha);
        root.style.setProperty('--text-primary', value);
        return value;
    }

    // Saved sizes are pixel numbers; the legacy 'medium' default leaves the stylesheet fallback in place.
    function applyResponseFontSize(root, value) {
        const size = Number(value);
        if (value === null || value === '' || typeof value === 'boolean' || !Number.isFinite(size) || size <= 0) return null;
        root.style.setProperty('--response-font-size', `${size}px`);
        return size;
    }

    const api = {
        UI_SCALE,
        UI_TEXT_ALPHA,
        UI_TEXT_COLOR_DEFAULT,
        isUiScale,
        isUiTextAlpha,
        isUiTextColor,
        normalizeUiScale,
        normalizeUiTextAlpha,
        normalizeUiTextColor,
        hexToRgba,
        resolveTextColor,
        applyUiScale,
        minimumWindowSize,
        applyUiTextColor,
        applyResponseFontSize,
    };
    if (typeof module === 'object' && module.exports) module.exports = api;
    else globalThis.deskNoteAppearance = Object.freeze(api);
})();
