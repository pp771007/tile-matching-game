// The arranging tools' symbols: interface glyphs off a round button, so blue on a light chip
// (docs/visual-style.md「介面圖示」). Each is one concept and used nowhere else.

import { svgDataUrl } from './hudArt';
import { AQUA_FACE, TEXT_OUTLINE, cssColor } from './palette';

/** Texture size in device pixels. */
const ART_SIZE = 128;

const GLYPH = `fill="${cssColor(AQUA_FACE)}" stroke="${TEXT_OUTLINE}" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke fill"`;
const PALE = `fill="#ffffff" stroke="${TEXT_OUTLINE}" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke fill"`;
const svg = (body: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${ART_SIZE}" height="${ART_SIZE}">${body}</svg>`;

export type ArrangeTool = 'flip' | 'forward' | 'back' | 'store';

/** Two cards, the blue one ahead of or behind the white one. */
const FRONT_CARD = 'M24 26H49Q53 26 53 30V49Q53 53 49 53H24Q20 53 20 49V30Q20 26 24 26Z';
const BACK_CARD = 'M15 11H40Q44 11 44 15V34Q44 38 40 38H15Q11 38 11 34V15Q11 11 15 11Z';

const TOOL_SVG: Record<ArrangeTool, string> = {
    // A mirror line with a shape pointing away on either side.
    flip: svg(
        `<path ${GLYPH} d="M27 14L27 50L7 32Z"/><path ${PALE} d="M37 14L37 50L57 32Z"/>` +
            `<rect x="29.5" y="8" width="5" height="48" rx="2.5" fill="${TEXT_OUTLINE}"/>`,
    ),
    // The blue card moves in front.
    forward: svg(`<path ${PALE} d="${BACK_CARD}"/><path ${GLYPH} d="${FRONT_CARD}"/>`),
    // The blue card moves behind.
    back: svg(`<path ${GLYPH} d="${BACK_CARD}"/><path ${PALE} d="${FRONT_CARD}"/>`),
    // An arrow dropping into an open drawer.
    store: svg(
        `<path ${PALE} d="M8 36H20L24 43H40L44 36H56V52Q56 56 52 56H12Q8 56 8 52Z"/>` +
            `<path ${GLYPH} d="M27 8H37V24H45L32 38L19 24H27Z"/>`,
    ),
};

export const ARRANGE_TOOLS: readonly ArrangeTool[] = ['flip', 'back', 'forward', 'store'];
export const arrangeToolKey = (tool: ArrangeTool) => `arrange-${tool}`;
export const arrangeToolArt = (tool: ArrangeTool) => svgDataUrl(TOOL_SVG[tool]);
