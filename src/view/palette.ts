// The interface's colours drawn from code (docs/visual-style.md「顏色」): numbers for Phaser's fills,
// cssColor for text and SVG. The page's own controls take the same values in src/style.css.

/** The navy ring round buttons, pills and windows; a title's shadow. */
export const DEEP_SEA = 0x0b5f8a;
/** The outline round symbols and text. */
export const OUTLINE = 0x0b4f75;
/** A pill's or chosen tab's aqua face. */
export const AQUA_FACE = 0x1f9fd0;
/** The white rim between a ring and its face. */
export const RIM = 0xffffff;

/** A pill: the ring and the rim inside it, CSS px. */
export const PILL_RING = 3;
export const PILL_RIM = 3;

export const cssColor = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** Text's outline, and navy text on a light card. */
export const TEXT_OUTLINE = cssColor(OUTLINE);
export const DEEP_SEA_TEXT = cssColor(DEEP_SEA);
