/** The bundled round font; the same name is declared by @font-face in src/style.css. */
export const UI_FONT = 'GameRound';
export const COMBO_SOUND_COUNT = 8;
export const comboSoundKey = (n: number) => `combo${n}`;
export const SWAP_SOUND_KEY = 'change';
export const AQUARIUM_BG_KEY = 'aquarium-bg';
export const FOOD_KEY = 'food';
export const COIN_KEY = 'coin';

export const fishTextureKey = (file: string) => `fish-${file}`;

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
