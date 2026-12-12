// The orb skins, drawn as SVG so they are sharp at any size (docs/core-design.md「珠子」): one round orb
// per colour, told apart by colour, a white symbol and lightness. A skin changes only the material;
// every skin's yellow orb is a yellow orb with a star.

import { COLOR_COUNT } from '../core/board';
import type { OrbSkin } from '../core/content';
import { svgDataUrl } from './hudArt';

/** Texture size in device pixels: a cell on the largest screens, with room to spare. */
export const ORB_TEXTURE_SIZE = 256;

interface OrbLook {
    light: string;
    base: string;
    dark: string;
    symbol: string;
}

const STAR = (() => {
    const points = Array.from({ length: 10 }, (_, i) => {
        const r = i % 2 ? 21 : 46;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        return `${(50 + r * Math.cos(a)).toFixed(1)} ${(54 + r * Math.sin(a)).toFixed(1)}`;
    });
    return `M${points.join('L')}Z`;
})();

/** Indexed by board colour; lightest to darkest is yellow, green, blue, red, purple. */
const ORBS: readonly OrbLook[] = [
    { light: '#ff7a6b', base: '#e8382f', dark: '#9e1b1b', symbol: 'M50 88C20 66 8 50 8 33C8 18 20 9 32 9C41 9 47 14 50 21C53 14 59 9 68 9C80 9 92 18 92 33C92 50 80 66 50 88Z' },
    { light: '#fff27a', base: '#ffc928', dark: '#b07a00', symbol: STAR },
    { light: '#a8f07a', base: '#4cc23a', dark: '#1f7a1f', symbol: 'M50 10Q56 10 59 16L90 78Q93 88 82 88L18 88Q7 88 10 78L41 16Q44 10 50 10Z' },
    { light: '#8fe0ff', base: '#2aa3ee', dark: '#0f5a9e', symbol: 'M50 6C62 26 84 44 84 64A34 34 0 0 1 16 64C16 44 38 26 50 6Z' },
    { light: '#c99bff', base: '#8a4fe0', dark: '#4a1f8f', symbol: 'M50 6Q54 6 57 10L90 46Q94 50 90 54L57 90Q54 94 50 94Q46 94 43 90L10 54Q6 50 10 46L43 10Q46 6 50 6Z' },
];
if (ORBS.length !== COLOR_COUNT) throw new Error('one orb look per board colour');

const SYMBOL_AT = 'translate(50 51) scale(0.5) translate(-50 -50)';

const svg = (body: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${ORB_TEXTURE_SIZE}" height="${ORB_TEXTURE_SIZE}">${body}</svg>`;

/** Shared by every skin: the soft drop shadow under the orb, the symbol's blur, and the clip to the round body. */
const COMMON_DEFS = `<filter id="ds" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="2.5" stdDeviation="2" flood-color="#0b3550" flood-opacity="0.35"/></filter>
<filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="1.6"/></filter>
<clipPath id="c"><circle cx="50" cy="50" r="44"/></clipPath>`;

/** The white symbol with a soft dark shadow under it, embossed into the body. */
const symbol = (o: OrbLook, fill: string, at = SYMBOL_AT, shadow = 0.55) =>
    `<g transform="${at}" filter="url(#sh)" opacity="${shadow}"><path d="${o.symbol}" transform="translate(0 7)" fill="${o.dark}"/></g>
<g transform="${at}"><path d="${o.symbol}" fill="${fill}" stroke="${o.dark}" stroke-opacity="0.55" stroke-width="4" stroke-linejoin="round"/></g>`;

/** Glass marble: deep body, darker rim, light bouncing up from below, a curved window highlight. */
function glass(o: OrbLook) {
    return svg(`<defs>${COMMON_DEFS}
<radialGradient id="g" cx="40%" cy="34%" r="70%"><stop offset="0" stop-color="${o.light}"/><stop offset="0.5" stop-color="${o.base}"/><stop offset="0.92" stop-color="${o.dark}"/></radialGradient>
<radialGradient id="b" cx="50%" cy="100%" r="55%"><stop offset="0" stop-color="${o.light}" stop-opacity="0.9"/><stop offset="1" stop-color="${o.light}" stop-opacity="0"/></radialGradient>
<radialGradient id="r" cx="50%" cy="50%" r="50%"><stop offset="0.78" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.28"/></radialGradient>
<linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="1" stop-color="#fff" stop-opacity="0.05"/></linearGradient>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0.45" stop-color="#fff"/><stop offset="1" stop-color="${o.light}"/></linearGradient></defs>
<g filter="url(#ds)"><circle cx="50" cy="50" r="45" fill="${o.dark}"/></g>
<g clip-path="url(#c)">
<circle cx="50" cy="50" r="44" fill="url(#g)"/>
<ellipse cx="50" cy="92" rx="34" ry="20" fill="url(#b)"/>
<circle cx="50" cy="50" r="44" fill="url(#r)"/>
${symbol(o, 'url(#s)')}
<path d="M17 42C18 24 32 12 50 11C64 11 75 17 80 27C70 21 58 19 46 21C32 24 22 32 17 42Z" fill="url(#h)"/>
</g>
<circle cx="50" cy="50" r="44" fill="none" stroke="${o.dark}" stroke-width="3.5"/>
<circle cx="50" cy="50" r="41.5" fill="none" stroke="#fff" stroke-opacity="0.25" stroke-width="1.2"/>`);
}

/** Jelly: see-through, lit from inside, a glowing light rim instead of a dark one, a big wet shine. */
function jelly(o: OrbLook) {
    return svg(`<defs>${COMMON_DEFS}
<radialGradient id="g" cx="50%" cy="60%" r="62%"><stop offset="0" stop-color="#fff"/><stop offset="0.3" stop-color="${o.light}"/><stop offset="0.75" stop-color="${o.base}"/><stop offset="1" stop-color="${o.base}"/></radialGradient>
<radialGradient id="rim" cx="50%" cy="50%" r="50%"><stop offset="0.62" stop-color="${o.light}" stop-opacity="0"/><stop offset="0.93" stop-color="${o.light}" stop-opacity="0.85"/><stop offset="1" stop-color="#fff" stop-opacity="0.9"/></radialGradient>
<radialGradient id="core" cx="50%" cy="62%" r="40%"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0.5" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0.75"/></linearGradient></defs>
<g filter="url(#ds)"><circle cx="50" cy="50" r="45" fill="${o.dark}" opacity="0.85"/></g>
<g clip-path="url(#c)">
<circle cx="50" cy="50" r="44" fill="url(#g)"/>
<circle cx="50" cy="58" r="30" fill="url(#core)"/>
<circle cx="50" cy="50" r="44" fill="url(#rim)"/>
${symbol(o, 'url(#s)', SYMBOL_AT, 0.4)}
<ellipse cx="36" cy="26" rx="20" ry="11" transform="rotate(-28 36 26)" fill="#fff" opacity="0.75"/>
<circle cx="66" cy="20" r="4.5" fill="#fff" opacity="0.85"/>
<path d="M26 78Q50 92 74 78" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="3.5" stroke-linecap="round"/>
</g>
<circle cx="50" cy="50" r="44" fill="none" stroke="${o.dark}" stroke-width="3"/>`);
}

/** Pearl: a soft satin sheen, pale from the top, a rainbow shimmer round the edge, no hard shine. */
function pearl(o: OrbLook) {
    return svg(`<defs>${COMMON_DEFS}
<radialGradient id="g" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="${o.light}"/><stop offset="0.45" stop-color="${o.base}"/><stop offset="1" stop-color="${o.dark}"/></radialGradient>
<linearGradient id="iri" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd6f2"/><stop offset="0.35" stop-color="#fff6c8"/><stop offset="0.65" stop-color="#c8fff2"/><stop offset="1" stop-color="#d6dcff"/></linearGradient>
<radialGradient id="edge" cx="50%" cy="50%" r="50%"><stop offset="0.5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="1"/></radialGradient>
<mask id="m"><circle cx="50" cy="50" r="44" fill="url(#edge)"/></mask>
<radialGradient id="sat" cx="40%" cy="32%" r="35%"><stop offset="0" stop-color="#fff" stop-opacity="0.9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0.4" stop-color="#fff"/><stop offset="1" stop-color="${o.light}"/></linearGradient></defs>
<g filter="url(#ds)"><circle cx="50" cy="50" r="45" fill="${o.dark}"/></g>
<g clip-path="url(#c)">
<circle cx="50" cy="50" r="44" fill="url(#g)"/>
<circle cx="50" cy="50" r="44" fill="url(#iri)" mask="url(#m)" opacity="0.7"/>
<ellipse cx="40" cy="32" rx="26" ry="20" fill="url(#sat)"/>
<path d="M22 66Q50 86 78 66" fill="none" stroke="#ffe9f6" stroke-opacity="0.8" stroke-width="5" stroke-linecap="round" filter="url(#sh)"/>
${symbol(o, 'url(#s)', SYMBOL_AT, 0.45)}
</g>
<circle cx="50" cy="50" r="44" fill="none" stroke="${o.dark}" stroke-width="3"/>`);
}

/** Cut gem: a flat table in the middle carrying the symbol, eight facets round it catching light and shade, a glint. */
function gem(o: OrbLook) {
    const ring = (r: number, i: number) => {
        const a = (Math.PI / 4) * i - Math.PI / 2 + Math.PI / 8;
        return `${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`;
    };
    // Light from the top left: the facets facing it are light, those facing away dark.
    const shades = [o.light, '#ffffff', o.light, o.base, o.dark, o.dark, o.base, o.base];
    const facets = shades
        .map((fill, i) => `<path d="M${ring(26, i)}L${ring(60, i)}L${ring(60, i + 1)}L${ring(26, i + 1)}Z" fill="${fill}" opacity="${fill === '#ffffff' ? 0.55 : 1}"/>`)
        .join('');
    const table = `M${Array.from({ length: 8 }, (_, i) => ring(26, i)).join('L')}Z`;
    return svg(`<defs>${COMMON_DEFS}
<linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${o.light}"/><stop offset="1" stop-color="${o.base}"/></linearGradient>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0.45" stop-color="#fff"/><stop offset="1" stop-color="${o.light}"/></linearGradient></defs>
<g filter="url(#ds)"><circle cx="50" cy="50" r="45" fill="${o.dark}"/></g>
<g clip-path="url(#c)">
<circle cx="50" cy="50" r="44" fill="${o.base}"/>
${facets}
<path d="${table}" fill="url(#t)" stroke="${o.light}" stroke-width="1.5" stroke-linejoin="round"/>
${symbol(o, 'url(#s)', 'translate(50 51) scale(0.4) translate(-50 -50)', 0.5)}
<path d="M27 21L29.5 28.5L37 31L29.5 33.5L27 41L24.5 33.5L17 31L24.5 28.5Z" fill="#fff"/>
</g>
<circle cx="50" cy="50" r="44" fill="none" stroke="${o.dark}" stroke-width="3.5"/>`);
}

/** Polished metal: a coin-like bevelled rim and mirror bands across the face. */
function metal(o: OrbLook) {
    return svg(`<defs>${COMMON_DEFS}
<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="0.18" stop-color="${o.light}"/><stop offset="0.46" stop-color="${o.base}"/><stop offset="0.52" stop-color="${o.dark}"/><stop offset="0.7" stop-color="${o.base}"/><stop offset="0.9" stop-color="${o.light}"/><stop offset="1" stop-color="${o.base}"/></linearGradient>
<linearGradient id="bevel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="0.45" stop-color="${o.light}"/><stop offset="1" stop-color="${o.dark}"/></linearGradient>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0.3" stop-color="#fff"/><stop offset="1" stop-color="#dfe6ee"/></linearGradient></defs>
<g filter="url(#ds)"><circle cx="50" cy="50" r="45" fill="${o.dark}"/></g>
<g clip-path="url(#c)">
<circle cx="50" cy="50" r="44" fill="url(#bevel)"/>
<circle cx="50" cy="50" r="36" fill="url(#g)" stroke="${o.dark}" stroke-width="2"/>
${symbol(o, 'url(#s)', 'translate(50 51) scale(0.44) translate(-50 -50)', 0.6)}
<path d="M24 36Q50 22 76 36" fill="none" stroke="#fff" stroke-opacity="0.7" stroke-width="3" stroke-linecap="round"/>
</g>
<circle cx="50" cy="50" r="44" fill="none" stroke="${o.dark}" stroke-width="3.5"/>`);
}

const SKINS: Record<OrbSkin, (o: OrbLook) => string> = { glass, jelly, pearl, gem, metal };

export const orbTextureKey = (skin: OrbSkin, color: number) => `orb-${skin}-${color}`;

/** One skin's orbs as SVG data URLs, by board colour, for the loader. */
export const orbArt = (skin: OrbSkin): readonly string[] => ORBS.map((o) => svgDataUrl(SKINS[skin](o)));

/** A picture of a skin for the shop and settings: three of its orbs, the middle one raised. */
export function skinPreviewUrl(skin: OrbSkin): string {
    const shown = [0, 1, 3];
    const inner = shown
        .map((color, i) => `<image href="${svgDataUrl(SKINS[skin](ORBS[color]))}" x="${i * 34}" y="${i === 1 ? 0 : 10}" width="64" height="64"/>`)
        .join('');
    return svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 132 74" width="264" height="148">${inner}</svg>`);
}

/** Every orb of a skin in a row, for the confirm sheet: what the board will look like. */
export function skinRowUrl(skin: OrbSkin): string {
    const inner = ORBS.map((o, i) => `<image href="${svgDataUrl(SKINS[skin](o))}" x="${i * 60}" y="0" width="60" height="60"/>`).join('');
    return svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ORBS.length * 60} 60" width="${ORBS.length * 120}" height="120">${inner}</svg>`);
}
