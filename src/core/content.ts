// What can be owned. Ids are stable save keys: never rename one, add a new one instead.

import { type Color, ORB } from './board';

/** The two kinds of things the shop sells and tanks hold. */
export type ShopKind = 'fish' | 'decor';

/** How a creature moves; purely visual (docs/core-design.md「魚的動作」). */
export type Motion = 'swim' | 'big' | 'hover' | 'jelly' | 'seahorse' | 'walk' | 'crawl';

/** Which depth band of the tank a creature keeps to. */
export type Band = 'top' | 'middle' | 'lower' | 'floor' | 'anywhere';

/**
 * One piece of a creature drawn in parts: its picture's top-left and the joint it turns on,
 * in pixels of the rig's square canvas (the framing of the whole-creature picture).
 */
export interface RigPart {
    /** public/images/水族/<file> */
    file: string;
    x: number;
    y: number;
    jointX: number;
    jointY: number;
}

/**
 * A crab-like creature in parts, so its legs step and its claws lift (docs/core-design.md「魚的動作」).
 * Pairs are [left, right] as seen in the picture.
 */
export interface Rig {
    canvas: number;
    body: RigPart;
    legs: readonly [RigPart, RigPart];
    claws: readonly [RigPart, RigPart];
}

const CRAB_RIG: Rig = {
    canvas: 512,
    body: { file: '螃蟹/body.webp', x: 94, y: 70, jointX: 265, jointY: 241 },
    legs: [
        { file: '螃蟹/leg-left.webp', x: 60, y: 293, jointX: 103, jointY: 325 },
        { file: '螃蟹/leg-right.webp', x: 386, y: 295, jointX: 410, jointY: 325 },
    ],
    claws: [
        { file: '螃蟹/claw-left.webp', x: 86, y: 318, jointX: 125, jointY: 345 },
        { file: '螃蟹/claw-right.webp', x: 283, y: 318, jointX: 400, jointY: 345 },
    ],
};

const HERMIT_CRAB_RIG: Rig = {
    canvas: 512,
    body: { file: '寄居蟹/body.webp', x: 47, y: 67, jointX: 263, jointY: 250 },
    legs: [
        { file: '寄居蟹/leg-left.webp', x: 41, y: 248, jointX: 115, jointY: 260 },
        { file: '寄居蟹/leg-right.webp', x: 283, y: 256, jointX: 300, jointY: 265 },
    ],
    claws: [
        { file: '寄居蟹/claw-left.webp', x: 41, y: 248, jointX: 85, jointY: 275 },
        { file: '寄居蟹/claw-right.webp', x: 194, y: 256, jointX: 320, jointY: 275 },
    ],
};

export const rigParts = (rig: Rig): RigPart[] => [...rig.legs, rig.body, ...rig.claws];

/**
 * What brings a creature or decoration that is not in the shop from the start (docs/core-design.md「解鎖條件」).
 * The board counts only moves the player made by hand. `hint` is what the shop shows under its silhouette.
 */
export type Unlock = { hint: string } & (
    | { kind: 'tankLevel'; level: number }
    | { kind: 'combo'; combo: number }
    | { kind: 'sameColor'; orbs: number }
    | { kind: 'colorTotal'; color: Color; orbs: number }
    | { kind: 'decorInTank'; decor: string }
    | { kind: 'night' }
    | { kind: 'tapFish'; species: string; taps: number }
    | { kind: 'tapDecor'; decor: string; taps: number }
);

export interface Species {
    id: string;
    name: string;
    /** Not in the shop until this happens; then the first one is a gift. */
    unlock?: Unlock;
    /** public/images/水族/<file>: the whole creature, as the shop shows it. */
    file: string;
    /** Drawn in moving parts in the tank instead of `file`. */
    rig?: Rig;
    band: Band;
    motion: Motion;
    /** Relative swim speed. */
    speed: number;
    /** Relative size; 1 is a tenth of the tank width. */
    size: number;
    /**
     * Place in the price ladder of the first batch (small fish first, big ones last). Slots are spread
     * over all 36 planned species, so adding the rest later leaves these prices unchanged.
     */
    priceSlot: number;
}

export const SPECIES: readonly Species[] = [
    { id: 'clownfish', name: '小丑魚', file: '小丑魚.webp', band: 'middle', motion: 'swim', speed: 1.5, size: 0.9, priceSlot: 0 },
    { id: 'hermit_crab', name: '寄居蟹', file: '寄居蟹.webp', rig: HERMIT_CRAB_RIG, band: 'floor', motion: 'walk', speed: 0.5, size: 0.8, priceSlot: 1 },
    { id: 'starfish', name: '海星', file: '海星.webp', band: 'floor', motion: 'crawl', speed: 0.3, size: 0.9, priceSlot: 2 },
    { id: 'neon_tetra', name: '霓虹燈魚', file: '霓虹燈魚.webp', band: 'anywhere', motion: 'swim', speed: 2.1, size: 0.7, priceSlot: 3 },
    { id: 'sardine', name: '沙丁魚', file: '沙丁魚.webp', band: 'anywhere', motion: 'swim', speed: 2, size: 0.85, priceSlot: 4 },
    { id: 'shrimp', name: '小蝦', file: '小蝦.webp', band: 'floor', motion: 'walk', speed: 0.6, size: 0.7, priceSlot: 5 },
    { id: 'butterflyfish', name: '蝴蝶魚', file: '蝴蝶魚.webp', band: 'top', motion: 'swim', speed: 1.4, size: 1, priceSlot: 6 },
    { id: 'goldfish', name: '金魚', file: '金魚.webp', band: 'middle', motion: 'swim', speed: 1.2, size: 0.9, priceSlot: 7 },
    { id: 'angelfish', name: '神仙魚', file: '神仙魚.webp', band: 'middle', motion: 'swim', speed: 1.8, size: 0.95, priceSlot: 8 },
    { id: 'sea_slug', name: '海蛞蝓', file: '海蛞蝓.webp', band: 'floor', motion: 'crawl', speed: 0.25, size: 0.85, priceSlot: 9 },
    { id: 'crab', name: '螃蟹', file: '螃蟹.webp', rig: CRAB_RIG, band: 'floor', motion: 'walk', speed: 0.6, size: 0.9, priceSlot: 10 },
    { id: 'betta', unlock: { kind: 'sameColor', orbs: 10, hint: '一次消掉 10 顆同色珠' }, name: '鬥魚', file: '神仙魚2.webp', band: 'middle', motion: 'swim', speed: 1.6, size: 0.95, priceSlot: 11 },
    { id: 'seahorse', name: '海馬', file: '海馬.webp', band: 'middle', motion: 'seahorse', speed: 0.7, size: 0.85, priceSlot: 12 },
    { id: 'axolotl', name: '六角恐龍', file: '六角恐龍.webp', band: 'floor', motion: 'walk', speed: 0.5, size: 0.95, priceSlot: 13 },
    { id: 'pufferfish', name: '河豚', file: '河豚.webp', band: 'middle', motion: 'hover', speed: 1, size: 1, priceSlot: 14 },
    { id: 'boxfish', name: '箱河豚', file: '箱河豚.webp', band: 'middle', motion: 'hover', speed: 0.9, size: 0.9, priceSlot: 15 },
    { id: 'sea_urchin', name: '海膽', file: '海膽.webp', band: 'floor', motion: 'crawl', speed: 0.15, size: 0.8, priceSlot: 16 },
    { id: 'pufferfish_gold', unlock: { kind: 'colorTotal', color: ORB.yellow, orbs: 1000, hint: '消掉 1000 顆黃珠' }, name: '金紋河豚', file: '河豚2.webp', band: 'middle', motion: 'hover', speed: 1.2, size: 1.05, priceSlot: 17 },
    { id: 'flounder', name: '比目魚', file: '比目魚.webp', band: 'floor', motion: 'crawl', speed: 0.35, size: 1, priceSlot: 18 },
    { id: 'parrotfish', name: '鸚哥魚', file: '鸚哥魚.webp', band: 'middle', motion: 'swim', speed: 1.4, size: 1.05, priceSlot: 19 },
    { id: 'koi', name: '錦鯉', file: '錦鯉.webp', band: 'middle', motion: 'swim', speed: 1.2, size: 1.05, priceSlot: 20 },
    { id: 'lanternfish', unlock: { kind: 'night', hint: '晚上才會出現' }, name: '燈籠魚', file: '燈籠魚.webp', band: 'lower', motion: 'swim', speed: 1, size: 1, priceSlot: 21 },
    { id: 'lionfish', unlock: { kind: 'combo', combo: 8, hint: '轉出 8 COMBO' }, name: '獅子魚', file: '獅子魚.webp', band: 'middle', motion: 'swim', speed: 1.3, size: 1, priceSlot: 22 },
    { id: 'jellyfish', unlock: { kind: 'colorTotal', color: ORB.blue, orbs: 1000, hint: '消掉 1000 顆藍珠' }, name: '水母', file: '水母.webp', band: 'top', motion: 'jelly', speed: 0.8, size: 1.1, priceSlot: 23 },
    { id: 'octopus', name: '章魚', file: '章魚.webp', band: 'lower', motion: 'jelly', speed: 0.7, size: 1.05, priceSlot: 24 },
    { id: 'nautilus', name: '鸚鵡螺', file: '鸚鵡螺.webp', band: 'middle', motion: 'hover', speed: 0.8, size: 0.95, priceSlot: 25 },
    // Drawn upright like the seahorse, so it sways the same way.
    { id: 'moray_eel', unlock: { kind: 'decorInTank', decor: 'shipwreck', hint: '好像喜歡沉船' }, name: '海鰻', file: '海鰻.webp', band: 'lower', motion: 'seahorse', speed: 0.6, size: 1, priceSlot: 26 },
    { id: 'anglerfish', name: '鮟鱇魚', file: '鮟鱇魚.webp', band: 'lower', motion: 'swim', speed: 0.9, size: 1.05, priceSlot: 27 },
    { id: 'sea_turtle', name: '海龜', file: '海龜.webp', band: 'middle', motion: 'big', speed: 1, size: 1.15, priceSlot: 28 },
    { id: 'dolphin', unlock: { kind: 'tankLevel', level: 6, hint: '缸到 Lv6 才住得下' }, name: '海豚', file: '海豚.webp', band: 'top', motion: 'big', speed: 1.9, size: 1.2, priceSlot: 29 },
    { id: 'swordfish', name: '劍旗魚', file: '劍旗魚.webp', band: 'middle', motion: 'big', speed: 2, size: 1.5, priceSlot: 30 },
    { id: 'sunfish', name: '翻車魚', file: '翻車魚.webp', band: 'middle', motion: 'big', speed: 0.8, size: 1.2, priceSlot: 31 },
    { id: 'manta_ray', name: '鬼蝠魟', file: '鬼蝠魟.webp', band: 'top', motion: 'big', speed: 1.1, size: 1.2, priceSlot: 32 },
    { id: 'shark', name: '鯊魚', file: '鯊魚.webp', band: 'middle', motion: 'big', speed: 1.9, size: 1.1, priceSlot: 33 },
    { id: 'narwhal', name: '獨角鯨', file: '獨角鯨.webp', band: 'top', motion: 'big', speed: 1.6, size: 1.2, priceSlot: 34 },
    { id: 'whale', unlock: { kind: 'tankLevel', level: 10, hint: '缸到 Lv10 才住得下' }, name: '鯨魚', file: '鯨魚.webp', band: 'middle', motion: 'big', speed: 1.7, size: 1.2, priceSlot: 35 },
];

const SPECIES_BY_ID = new Map(SPECIES.map((s) => [s.id, s]));

export function speciesById(id: string): Species | undefined {
    return SPECIES_BY_ID.get(id);
}

/** Fish prices: first × growth^slot (docs/core-design.md「起始數值」). */
const FISH_PRICE_FIRST = 30;
const FISH_PRICE_GROWTH = 1.19;
/** Prices below this round to a multiple of 5; above it, to two significant digits. */
const ROUND_TO_FIVE_BELOW = 100;
const PRICE_STEP_SMALL = 5;
const SIGNIFICANT_DIGITS = 2;

/** A price a player can read at a glance: 36 → 35, 1234 → 1200. */
export function roundPrice(raw: number): number {
    if (raw < ROUND_TO_FIVE_BELOW) return Math.max(PRICE_STEP_SMALL, Math.round(raw / PRICE_STEP_SMALL) * PRICE_STEP_SMALL);
    const step = 10 ** (Math.floor(Math.log10(raw)) - (SIGNIFICANT_DIGITS - 1));
    return Math.round(raw / step) * step;
}

export function speciesPrice(species: Species): number {
    return roundPrice(FISH_PRICE_FIRST * FISH_PRICE_GROWTH ** species.priceSlot);
}

/**
 * A tank theme's pictures, one per layer, back to front (docs/core-design.md「缸」): files in
 * public/images/缸/. Fish, feed and decorations go between the sand and the frame.
 */
export interface TankLook {
    /** Shown when choosing the theme of a new tank. */
    name: string;
    back: string;
    sand: string;
    frame: string;
}

export const TANK_LOOKS = {
    reef: { name: '珊瑚礁', back: 'reef-back.webp', sand: 'reef-sand.webp', frame: 'reef-frame.webp' },
    fresh: { name: '熱帶淡水', back: 'fresh-back.webp', sand: 'fresh-sand.webp', frame: 'fresh-frame.webp' },
} as const satisfies Record<string, TankLook>;

export type TankTheme = keyof typeof TANK_LOOKS;
export const TANK_THEMES = Object.keys(TANK_LOOKS) as TankTheme[];

/** A theme's picture files, back to front. */
export const tankLayers = (look: TankLook): string[] => [look.back, look.sand, look.frame];

/**
 * The two pictures that stand for a whole kind, overlapped on its tab in the shop and the drawer
 * (docs/visual-style.md: two illustrations make "a kind", one would read as that one fish).
 */
export const KIND_ART = {
    fish: ['angelfish', 'clownfish'],
    decor: ['seaweed', 'rock'],
} as const;

/** What a new game starts with (docs/core-design.md「開局贈送」). */
export const STARTING_FISH: readonly string[] = ['clownfish', 'hermit_crab', 'starfish'];
export const STARTING_DECOR: readonly string[] = ['seaweed', 'rock'];
export const STARTING_COINS = 60;

/** Something to set on the sand: bought like fish, does nothing but look nice (docs/core-design.md「魚與裝飾」). */
export interface Decoration {
    id: string;
    name: string;
    /** Not in the shop until this happens; then the first one is a gift. */
    unlock?: Unlock;
    /** public/images/裝飾/<file> */
    file: string;
    /** Width as a share of a tenth of the tank width, like a fish's size. */
    size: number;
    /** Place in the decoration price ladder: the order they become worth saving up for. */
    priceSlot: number;
}

export const DECORATIONS: readonly Decoration[] = [
    { id: 'seaweed', name: '水草', file: 'seaweed.webp', size: 1.1, priceSlot: 0 },
    { id: 'rock', name: '石頭', file: 'rock.webp', size: 1.3, priceSlot: 1 },
    { id: 'scallop', name: '扇貝', file: 'scallop.webp', size: 0.8, priceSlot: 2 },
    { id: 'conch', name: '海螺', file: 'conch.webp', size: 0.9, priceSlot: 3 },
    { id: 'coral', name: '珊瑚', file: 'coral.webp', size: 1.2, priceSlot: 4 },
    { id: 'anemone', unlock: { kind: 'tapFish', species: 'clownfish', taps: 50, hint: '小丑魚好像想要一個家' }, name: '海葵', file: 'anemone.webp', size: 1.1, priceSlot: 5 },
    { id: 'driftwood', name: '漂流木', file: 'driftwood.webp', size: 1, priceSlot: 6 },
    { id: 'amphora', name: '古陶罐', file: 'amphora.webp', size: 1.1, priceSlot: 7 },
    { id: 'anchor', name: '船錨', file: 'anchor.webp', size: 1, priceSlot: 8 },
    { id: 'pearl_clam', unlock: { kind: 'tapDecor', decor: 'treasure_chest', taps: 10, hint: '寶箱裡好像有東西' }, name: '珍珠貝', file: 'pearl_clam.webp', size: 1, priceSlot: 9 },
    { id: 'stone_arch', name: '石拱門', file: 'stone_arch.webp', size: 1.6, priceSlot: 10 },
    { id: 'diver_helmet', name: '潛水頭盔', file: 'diver_helmet.webp', size: 1.1, priceSlot: 11 },
    { id: 'treasure_chest', name: '寶箱', file: 'treasure_chest.webp', size: 1.2, priceSlot: 12 },
    { id: 'castle', name: '城堡', file: 'castle.webp', size: 1.5, priceSlot: 13 },
    { id: 'shipwreck', name: '沉船', file: 'shipwreck.webp', size: 1.8, priceSlot: 14 },
];

const DECORATION_BY_ID = new Map(DECORATIONS.map((d) => [d.id, d]));

export function decorationById(id: string): Decoration | undefined {
    return DECORATION_BY_ID.get(id);
}

/** Decoration prices: first × growth^slot (docs/core-design.md「起始數值」). */
const DECOR_PRICE_FIRST = 60;
const DECOR_PRICE_GROWTH = 1.45;

export function decorationPrice(decoration: Decoration): number {
    return roundPrice(DECOR_PRICE_FIRST * DECOR_PRICE_GROWTH ** decoration.priceSlot);
}
