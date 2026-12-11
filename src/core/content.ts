// What can be owned. Ids are stable save keys: never rename one, add a new one instead.

/** How a creature moves; purely visual (docs/core-design.md「魚的動作」). */
export type Motion = 'swim' | 'big' | 'hover' | 'jelly' | 'seahorse' | 'walk' | 'crawl';

/** Which depth band of the tank a creature keeps to. */
export type Band = 'top' | 'middle' | 'lower' | 'floor' | 'anywhere';

export interface Species {
    id: string;
    name: string;
    /** public/images/水族/<file> */
    file: string;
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
    { id: 'hermit_crab', name: '寄居蟹', file: '寄居蟹.webp', band: 'floor', motion: 'walk', speed: 0.5, size: 0.8, priceSlot: 1 },
    { id: 'starfish', name: '海星', file: '海星.webp', band: 'floor', motion: 'crawl', speed: 0.3, size: 0.9, priceSlot: 2 },
    { id: 'sardine', name: '沙丁魚', file: '沙丁魚.webp', band: 'anywhere', motion: 'swim', speed: 2, size: 0.85, priceSlot: 4 },
    { id: 'butterflyfish', name: '蝴蝶魚', file: '蝴蝶魚.webp', band: 'top', motion: 'swim', speed: 1.4, size: 1, priceSlot: 6 },
    { id: 'angelfish', name: '神仙魚', file: '神仙魚.webp', band: 'middle', motion: 'swim', speed: 1.8, size: 0.95, priceSlot: 8 },
    { id: 'crab', name: '螃蟹', file: '螃蟹.webp', band: 'floor', motion: 'walk', speed: 0.6, size: 0.9, priceSlot: 10 },
    { id: 'betta', name: '鬥魚', file: '神仙魚2.webp', band: 'middle', motion: 'swim', speed: 1.6, size: 0.95, priceSlot: 11 },
    { id: 'seahorse', name: '海馬', file: '海馬.webp', band: 'middle', motion: 'seahorse', speed: 0.7, size: 0.85, priceSlot: 12 },
    { id: 'pufferfish', name: '河豚', file: '河豚.webp', band: 'middle', motion: 'hover', speed: 1, size: 1, priceSlot: 14 },
    { id: 'pufferfish_gold', name: '金紋河豚', file: '河豚2.webp', band: 'middle', motion: 'hover', speed: 1.2, size: 1.05, priceSlot: 17 },
    { id: 'lanternfish', name: '燈籠魚', file: '燈籠魚.webp', band: 'lower', motion: 'swim', speed: 1, size: 1, priceSlot: 21 },
    { id: 'lionfish', name: '獅子魚', file: '獅子魚.webp', band: 'middle', motion: 'swim', speed: 1.3, size: 1, priceSlot: 22 },
    { id: 'jellyfish', name: '水母', file: '水母.webp', band: 'top', motion: 'jelly', speed: 0.8, size: 1.1, priceSlot: 23 },
    { id: 'dolphin', name: '海豚', file: '海豚.webp', band: 'top', motion: 'big', speed: 1.9, size: 1.2, priceSlot: 29 },
    { id: 'shark', name: '鯊魚', file: '鯊魚.webp', band: 'middle', motion: 'big', speed: 1.9, size: 1.1, priceSlot: 33 },
    { id: 'whale', name: '鯨魚', file: '鯨魚.webp', band: 'middle', motion: 'big', speed: 1.7, size: 1.2, priceSlot: 35 },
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

/** What a new game starts with (docs/core-design.md「開局贈送」); decorations join when their art is in. */
export const STARTING_FISH: readonly string[] = ['clownfish', 'hermit_crab', 'starfish'];
export const STARTING_COINS = 60;
