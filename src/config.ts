/** The bundled round font; the same name is declared by @font-face in src/style.css. */
export const UI_FONT = 'GameRound';
export const COMBO_SOUND_COUNT = 8;
export const comboSoundKey = (n: number) => `combo${n}`;
export const SWAP_SOUND_KEY = 'change';
export const tankLayerKey = (file: string) => `tank-${file}`;
export const tankLayerUrl = (file: string) => `images/缸/${file}`;
export const FOOD_KEY = 'food';
export const COIN_KEY = 'coin';

export const fishTextureKey = (file: string) => `fish-${file}`;
export const decorTextureKey = (id: string) => `decor-${id}`;
export const feedTextureKey = (id: string) => `feed-${id}`;
/** Served from public/, read by both the canvas and the shop. */
export const decorImageUrl = (file: string) => `images/裝飾/${file}`;
export const fishImageUrl = (file: string) => `images/水族/${file}`;
export const hallImageUrl = (file: string) => `images/海洋館/${file}`;

/** Animation timings, in milliseconds. */
export const TIMING = {
    swap: 120,
    snap: 100,
    /** Between one combo group disappearing and the next. */
    groupGap: 200,
    /** After the last group starts disappearing, before orbs fall. */
    afterClear: 300,
    fall: 300,
    /** Grow, then shrink away. */
    clearGrow: 150,
    clearShrink: 200,
    comboPop: 500,
} as const;
