// The default orb skin, drawn as SVG so it is sharp at any size (docs/core-design.md「珠子」):
// one round glass marble per colour, told apart by colour, a white symbol and lightness.

import { COLOR_COUNT } from '../core/board';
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

/** Glass marble: deep body, darker rim, light bouncing up from below, a curved window highlight, an embossed symbol. */
function orbSvg(o: OrbLook): string {
    const sym = 'translate(50 51) scale(0.5) translate(-50 -50)';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${ORB_TEXTURE_SIZE}" height="${ORB_TEXTURE_SIZE}"><defs>
<radialGradient id="g" cx="40%" cy="34%" r="70%"><stop offset="0" stop-color="${o.light}"/><stop offset="0.5" stop-color="${o.base}"/><stop offset="0.92" stop-color="${o.dark}"/></radialGradient>
<radialGradient id="b" cx="50%" cy="100%" r="55%"><stop offset="0" stop-color="${o.light}" stop-opacity="0.9"/><stop offset="1" stop-color="${o.light}" stop-opacity="0"/></radialGradient>
<radialGradient id="r" cx="50%" cy="50%" r="50%"><stop offset="0.78" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.28"/></radialGradient>
<linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="1" stop-color="#fff" stop-opacity="0.05"/></linearGradient>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0.45" stop-color="#fff"/><stop offset="1" stop-color="${o.light}"/></linearGradient>
<filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="1.6"/></filter>
<filter id="ds" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="2.5" stdDeviation="2" flood-color="#0b3550" flood-opacity="0.35"/></filter>
<clipPath id="c"><circle cx="50" cy="50" r="44"/></clipPath></defs>
<g filter="url(#ds)"><circle cx="50" cy="50" r="45" fill="${o.dark}"/></g>
<g clip-path="url(#c)">
<circle cx="50" cy="50" r="44" fill="url(#g)"/>
<ellipse cx="50" cy="92" rx="34" ry="20" fill="url(#b)"/>
<circle cx="50" cy="50" r="44" fill="url(#r)"/>
<g transform="${sym}" filter="url(#sh)" opacity="0.55"><path d="${o.symbol}" transform="translate(0 7)" fill="${o.dark}"/></g>
<g transform="${sym}"><path d="${o.symbol}" fill="url(#s)" stroke="${o.dark}" stroke-opacity="0.55" stroke-width="4" stroke-linejoin="round"/></g>
<path d="M17 42C18 24 32 12 50 11C64 11 75 17 80 27C70 21 58 19 46 21C32 24 22 32 17 42Z" fill="url(#h)"/>
</g>
<circle cx="50" cy="50" r="44" fill="none" stroke="${o.dark}" stroke-width="3.5"/>
<circle cx="50" cy="50" r="41.5" fill="none" stroke="#fff" stroke-opacity="0.25" stroke-width="1.2"/></svg>`;
}

export const orbTextureKey = (color: number) => `orb-${color}`;

/** The orbs as SVG data URLs, by board colour, for the loader. */
export const ORB_ART: readonly string[] = ORBS.map((o) => svgDataUrl(orbSvg(o)));
