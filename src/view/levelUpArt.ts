// The level-up celebration's pictures, as SVG so they are sharp at any size (docs/visual-style.md:
// gold accent #ffd166 / #8a4b00, button blue, primary green). Plain ASCII, for svgDataUrl.

import { svgDataUrl } from './hudArt';
import { DEEP_SEA_TEXT } from './palette';

export const LEVEL_ART_SIZE = 256;

const RAY_COUNT = 14;

/** Soft gold light rays, brightest in the middle. */
const RAYS_SVG = (() => {
    const wedges = Array.from({ length: RAY_COUNT }, (_, i) => {
        const a = (i / RAY_COUNT) * Math.PI * 2;
        const half = Math.PI / RAY_COUNT / 2.2;
        const p = (ang: number) => `${(50 + 50 * Math.cos(ang)).toFixed(2)} ${(50 + 50 * Math.sin(ang)).toFixed(2)}`;
        return `M50 50L${p(a - half)}L${p(a + half)}Z`;
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${LEVEL_ART_SIZE}" height="${LEVEL_ART_SIZE}"><defs>
<radialGradient id="r"><stop offset="0" stop-color="#fffbe0" stop-opacity="1"/><stop offset="0.5" stop-color="#ffd166" stop-opacity="0.8"/><stop offset="1" stop-color="#ffc93c" stop-opacity="0"/></radialGradient>
<radialGradient id="g"><stop offset="0" stop-color="#fffbe6" stop-opacity="0.9"/><stop offset="1" stop-color="#ffd166" stop-opacity="0"/></radialGradient></defs>
<path d="${wedges}" fill="url(#r)"/><circle cx="50" cy="50" r="30" fill="url(#g)"/></svg>`;
})();

/** A rosette medal: scalloped gold rim, thin dark-gold outline, a button-blue face with a gloss. */
const MEDAL_SVG = (() => {
    const points = Array.from({ length: 48 }, (_, i) => {
        const r = i % 2 ? 44 : 48;
        const a = (i / 48) * Math.PI * 2;
        return `${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`;
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${LEVEL_ART_SIZE}" height="${LEVEL_ART_SIZE}"><defs>
<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3a0"/><stop offset="0.5" stop-color="#ffc93c"/><stop offset="1" stop-color="#e99a00"/></linearGradient>
<linearGradient id="face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4fd0f5"/><stop offset="1" stop-color="#1684aa"/></linearGradient></defs>
<path d="M${points.join('L')}Z" fill="url(#gold)" stroke="#8a4b00" stroke-width="2.2" stroke-linejoin="round"/>
<circle cx="50" cy="50" r="36.5" fill="#b86e00"/>
<circle cx="50" cy="50" r="34.5" fill="#ffffff"/>
<circle cx="50" cy="50" r="31.5" fill="url(#face)"/>
<ellipse cx="50" cy="33" rx="21" ry="9" fill="#ffffff" opacity="0.3"/>
<circle cx="24" cy="22" r="2.6" fill="#ffffff" opacity="0.9"/><circle cx="79" cy="74" r="1.8" fill="#ffffff" opacity="0.8"/></svg>`;
})();

export const PLATE_W = 160;
export const PLATE_H = 60;

/** The extra fish shows on a number plate like the fish count's (visual-style「數字牌」), and flies into it. */
const PLATE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 60" width="${PLATE_W * 2}" height="${PLATE_H * 2}"><defs>
<linearGradient id="face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4fd0f5"/><stop offset="1" stop-color="#1684aa"/></linearGradient></defs>
<rect x="1" y="1" width="158" height="58" rx="29" fill="${DEEP_SEA_TEXT}"/>
<rect x="5.5" y="5.5" width="149" height="49" rx="24.5" fill="#ffffff"/>
<rect x="10" y="10" width="140" height="40" rx="20" fill="url(#face)"/>
<rect x="28" y="13" width="104" height="12" rx="6" fill="#ffffff" opacity="0.28"/></svg>`;

/** A four-point twinkle: gold with the accent's dark-gold outline, a white heart, so it reads on bright water. */
const SPARKLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
<path d="M32 4Q35 29 60 32Q35 35 32 60Q29 35 4 32Q29 29 32 4Z" fill="#ffd166" stroke="#8a4b00" stroke-width="3" stroke-linejoin="round"/>
<path d="M32 16Q33.5 30.5 48 32Q33.5 33.5 32 48Q30.5 33.5 16 32Q30.5 30.5 32 16Z" fill="#ffffff"/></svg>`;

/** A shaft of light from the water's surface, fading toward the sand. */
const BEAM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 256" width="64" height="256"><defs>
<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.75"/><stop offset="1" stop-color="#fff3b0" stop-opacity="0"/></linearGradient></defs>
<path d="M22 0H42L64 256H0Z" fill="url(#b)"/></svg>`;

/** A bubble: white rim, a clear middle, one highlight. */
const BUBBLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
<circle cx="32" cy="32" r="27" fill="#ffffff" fill-opacity="0.25" stroke="#ffffff" stroke-width="5"/>
<ellipse cx="22" cy="21" rx="8" ry="5" transform="rotate(-35 22 21)" fill="#ffffff" opacity="0.9"/></svg>`;

export const LEVEL_ART = {
    'levelup-rays': RAYS_SVG,
    'levelup-medal': MEDAL_SVG,
    'levelup-plate': PLATE_SVG,
    'levelup-sparkle': SPARKLE_SVG,
    'levelup-beam': BEAM_SVG,
    'levelup-bubble': BUBBLE_SVG,
} as const;
export type LevelArtKey = keyof typeof LEVEL_ART;

export const levelArtUrl = (key: LevelArtKey) => svgDataUrl(LEVEL_ART[key]);
