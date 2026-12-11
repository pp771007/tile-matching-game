import { COLOR_COUNT } from './core/board';
import { ORB_SET_COUNT } from './core/save';

/** Orb image numbers (public/images/珠/N.webp), one row per selectable set. */
export const ORB_SETS: readonly (readonly number[])[] = Array.from({ length: ORB_SET_COUNT }, (_, set) =>
    Array.from({ length: COLOR_COUNT }, (_, color) => set * COLOR_COUNT + color + 1),
);

export const orbTextureKey = (image: number) => `orb-${image}`;
/** The bundled round font; the same name is declared by @font-face in src/style.css. */
export const UI_FONT = 'GameRound';
export const COMBO_SOUND_COUNT = 8;
export const comboSoundKey = (n: number) => `combo${n}`;
export const SWAP_SOUND_KEY = 'change';
export const AQUARIUM_BG_KEY = 'aquarium-bg';
export const FOOD_KEY = 'food';

/** Which depth band of the tank a creature keeps to. */
export type Band = 'top' | 'middle' | 'lower' | 'floor' | 'anywhere';

export interface FishSpec {
    file: string;
    band: Band;
    /** Relative swim speed. */
    speed: number;
    /** Relative size; 1 is a tenth of the tank width. */
    size: number;
}

export const FISH: readonly FishSpec[] = [
    { file: '寄居蟹.webp', band: 'floor', speed: 0.5, size: 0.8 },
    { file: '小丑魚.webp', band: 'middle', speed: 1.5, size: 0.9 },
    { file: '水母.webp', band: 'top', speed: 0.8, size: 1.1 },
    { file: '沙丁魚.webp', band: 'anywhere', speed: 2, size: 0.85 },
    { file: '河豚.webp', band: 'middle', speed: 1, size: 1 },
    { file: '河豚2.webp', band: 'middle', speed: 1.2, size: 1.05 },
    { file: '海星.webp', band: 'floor', speed: 0.3, size: 0.9 },
    { file: '海豚.webp', band: 'top', speed: 1.9, size: 1.2 },
    { file: '海馬.webp', band: 'middle', speed: 0.7, size: 0.85 },
    { file: '燈籠魚.webp', band: 'lower', speed: 1, size: 1 },
    { file: '獅子魚.webp', band: 'middle', speed: 1.3, size: 1 },
    { file: '神仙魚.webp', band: 'middle', speed: 1.8, size: 0.95 },
    { file: '神仙魚2.webp', band: 'middle', speed: 1.6, size: 0.95 },
    { file: '蝴蝶魚.webp', band: 'top', speed: 1.4, size: 1 },
    { file: '螃蟹.webp', band: 'floor', speed: 0.6, size: 0.9 },
    { file: '鯊魚.webp', band: 'middle', speed: 1.9, size: 1.1 },
    { file: '鯨魚.webp', band: 'middle', speed: 1.7, size: 1.2 },
];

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
