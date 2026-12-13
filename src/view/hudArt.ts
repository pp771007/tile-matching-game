// Small pictures drawn in the canvas next to numbers, as SVG so they stay sharp (docs/visual-style.md).

import { TEXT_OUTLINE } from './palette';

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

const GLYPH = `fill="#fff" stroke="${TEXT_OUTLINE}" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke fill"`;
const FISH_VIEW = { x: 4, y: 4, w: 60, h: 50 };

/**
 * The fish glyph (the 魚 concept, as on the drawer's fish tab): a round white fish with a dorsal fin,
 * a side fin and a big shining eye, outlined in dark blue; the tail is the one gold accent.
 */
const FISH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${FISH_VIEW.x} ${FISH_VIEW.y} ${FISH_VIEW.w} ${FISH_VIEW.h}" width="${ART_SIZE}" height="${(ART_SIZE * FISH_VIEW.h) / FISH_VIEW.w}">
<path d="M43 33C48 25 53 17 59 18C62 19 61 26 58.5 33C61 40 62 47 59 48C53 49 48 41 43 33Z" fill="#ffd166" stroke="#8a4b00" stroke-width="3" stroke-linejoin="round"/>
<path ${GLYPH} d="M21 19C23 9 35 7 40 18Z"/>
<path ${GLYPH} d="M8 33C8 22 18 15 29 15C40 15 47 23 47 33C47 43 40 51 29 51C18 51 8 44 8 33Z"/>
<path ${GLYPH} d="M27 34C32 32 37 35 37 40C33 42 28 40 27 34Z"/>
<circle cx="19.5" cy="28.5" r="5" fill="${TEXT_OUTLINE}"/><circle cx="18" cy="27" r="1.9" fill="#fff"/></svg>`;

/** Base64, the only data URL form Phaser's loader decodes. The SVGs here are plain ASCII, which btoa needs. */
export const svgDataUrl = (svg: string) => `data:image/svg+xml;base64,${btoa(svg)}`;

export const COIN_ART = svgDataUrl(COIN_SVG);
export const FISH_GLYPH_KEY = 'fish-glyph';
export const FISH_GLYPH_ART = svgDataUrl(FISH_SVG);
