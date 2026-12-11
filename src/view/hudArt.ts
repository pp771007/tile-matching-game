// Small pictures drawn in the canvas next to numbers, as SVG so they stay sharp (docs/visual-style.md).

/** Texture size in device pixels. */
const ART_SIZE = 128;

/** The coin: gold disc, thin dark-gold outline, a groove and an engraved wave, a white shine. */
const COIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${ART_SIZE}" height="${ART_SIZE}"><defs>
<radialGradient id="k" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#fff5a8"/><stop offset=".45" stop-color="#ffcf33"/><stop offset="1" stop-color="#e99a00"/></radialGradient></defs>
<circle cx="32" cy="34" r="28" fill="#a05f00"/>
<circle cx="32" cy="32" r="28" fill="url(#k)" stroke="#8a4b00" stroke-width="2.5"/>
<circle cx="32" cy="32" r="20" fill="none" stroke="#d58800" stroke-width="2.5"/>
<path d="M19 35Q25.5 27 32 35T45 35" fill="none" stroke="#b86e00" stroke-width="5" stroke-linecap="round"/>
<path d="M19 33Q25.5 25 32 33T45 33" fill="none" stroke="#fff3b0" stroke-width="3.5" stroke-linecap="round"/>
<ellipse cx="20" cy="18" rx="8" ry="4" transform="rotate(-35 20 18)" fill="#fff" opacity=".85"/>
<circle cx="45" cy="46" r="2.2" fill="#fff" opacity=".8"/></svg>`;

/** The fish glyph (the 魚 concept, as on the drawer's fish tab): white body, dark-blue outline. */
const FISH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 12 46 40" width="${ART_SIZE}" height="${(ART_SIZE * 40) / 46}">
<path d="M12 32Q21 19 35 24.5L46.5 17.5Q49.5 16.5 48.8 19.8L46 32L48.8 44.2Q49.5 47.5 46.5 46.5L35 39.5Q21 45 12 32Z" fill="#fff" stroke="#0b4f75" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke fill"/>
<circle cx="21.5" cy="30" r="2.9" fill="#1e8fbf" stroke="#0b4f75" stroke-width="3" paint-order="stroke fill"/></svg>`;

/** Base64, the only data URL form Phaser's loader decodes. The SVGs here are plain ASCII, which btoa needs. */
export const svgDataUrl = (svg: string) => `data:image/svg+xml;base64,${btoa(svg)}`;

export const COIN_ART = svgDataUrl(COIN_SVG);
export const FISH_GLYPH_KEY = 'fish-glyph';
export const FISH_GLYPH_ART = svgDataUrl(FISH_SVG);
