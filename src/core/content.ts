// What can be owned. Ids are stable save keys: never rename one, add a new one instead.

import { type Color, ORB } from './board';

/** The two kinds of things the shop sells and tanks hold. */
export type ShopKind = 'fish' | 'decor';

// ---- special feed (docs/core-design.md「其他花金幣的地方」) ---------------

export const FEED_IDS = ['star', 'bubble', 'rainbow', 'moon'] as const;
export type FeedId = (typeof FEED_IDS)[number];

/** Scattered by hand, a pellet at a time: the fish that eats it does something special. No extra coins. */
export interface SpecialFeed {
    id: FeedId;
    name: string;
    file: string;
    /** For one pack of FEED_PACK pellets. */
    price: number;
    /** What it does, shown under its name: what Aquarium's tricks draw for it. */
    does: string;
}

export const SPECIAL_FEEDS: readonly SpecialFeed[] = [
    { id: 'star', name: '星星飼料', file: 'star.webp', price: 200, does: '吃到的魚轉圈圈' },
    { id: 'bubble', name: '泡泡飼料', file: 'bubble.webp', price: 400, does: '吃到的魚跳出水面' },
    { id: 'rainbow', name: '彩虹飼料', file: 'rainbow.webp', price: 600, does: '吃到的魚變彩虹色' },
    { id: 'moon', name: '月光飼料', file: 'moon.webp', price: 1000, does: '整缸照進月光' },
];

/** Pellets in one pack. */
export const FEED_PACK = 5;

// ---- orb skins (docs/core-design.md「珠子」) --------------------------------

export const ORB_SKINS = ['glass', 'jelly', 'pearl', 'gem', 'metal'] as const;
export type OrbSkin = (typeof ORB_SKINS)[number];
/** Everyone has this one. */
export const DEFAULT_SKIN: OrbSkin = 'glass';

/** In the order they are sold; the first is the default, not sold. */
export const SKIN_NAMES: Record<OrbSkin, string> = { glass: '玻璃', jelly: '果凍', pearl: '珍珠', gem: '寶石', metal: '金屬' };

/** One-time, the i-th skin for sale costs 2,000 × 2.2^i (docs/core-design.md「起始數值」). */
export const skinPrice = (skin: OrbSkin) => roundPrice(2000 * 2.2 ** (ORB_SKINS.indexOf(skin) - 1));

export const feedById = (id: string) => SPECIAL_FEEDS.find((f) => f.id === id);
/** The shop's feed tab shows two of them (docs/visual-style.md: a tab for a kind is two of its pictures). */
export const FEED_TAB_ART: readonly FeedId[] = ['star', 'moon'];
export const feedImageUrl = (file: string) => `images/飼料/${file}`;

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
    | { kind: 'feed'; feed: FeedId }
    | { kind: 'hall'; part: HallPartId }
);

// ---- the aquarium hall's parts (docs/core-design.md「海洋館」; the rest is in core/hall.ts) ----

/** In the order they are built. */
export const HALL_PART_IDS = ['entrance', 'tunnel', 'jelly', 'touch', 'dome', 'theater', 'cafe', 'show', 'shop', 'tower'] as const;
export type HallPartId = (typeof HALL_PART_IDS)[number];

export interface Species {
    id: string;
    name: string;
    /** One line about it, on the name tag a tap on it shows (docs/core-design.md「看魚」): short enough to read in the tag's time. */
    about: string;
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
    { id: 'clownfish', name: '小丑魚', about: '住在海葵裡，被刺也不怕', file: '小丑魚.webp', band: 'middle', motion: 'swim', speed: 1.5, size: 0.9, priceSlot: 0 },
    { id: 'hermit_crab', name: '寄居蟹', about: '長大了就搬進更大的殼', file: '寄居蟹.webp', rig: HERMIT_CRAB_RIG, band: 'floor', motion: 'walk', speed: 0.5, size: 0.8, priceSlot: 1 },
    { id: 'starfish', name: '海星', about: '斷了一隻手還會再長回來', file: '海星.webp', band: 'floor', motion: 'crawl', speed: 0.3, size: 0.9, priceSlot: 2 },
    { id: 'neon_tetra', name: '霓虹燈魚', about: '身上那條藍線會閃閃發光', file: '霓虹燈魚.webp', band: 'anywhere', motion: 'swim', speed: 2.1, size: 0.7, priceSlot: 3 },
    { id: 'sardine', name: '沙丁魚', about: '成千上萬一起游，像一團銀雲', file: '沙丁魚.webp', band: 'anywhere', motion: 'swim', speed: 2, size: 0.85, priceSlot: 4 },
    { id: 'shrimp', name: '小蝦', about: '整天用小腳撿東西吃', file: '小蝦.webp', band: 'floor', motion: 'walk', speed: 0.6, size: 0.7, priceSlot: 5 },
    { id: 'butterflyfish', name: '蝴蝶魚', about: '尾巴的黑點是假眼睛，騙敵人用', file: '蝴蝶魚.webp', band: 'top', motion: 'swim', speed: 1.4, size: 1, priceSlot: 6 },
    { id: 'goldfish', name: '金魚', about: '記性其實很好，記得住好幾個月', file: '金魚.webp', band: 'middle', motion: 'swim', speed: 1.2, size: 0.9, priceSlot: 7 },
    { id: 'angelfish', name: '神仙魚', about: '身體扁扁的，最會躲在水草間', file: '神仙魚.webp', band: 'middle', motion: 'swim', speed: 1.8, size: 0.95, priceSlot: 8 },
    { id: 'sea_slug', name: '海蛞蝓', about: '沒有殼的海螺，顏色超鮮豔', file: '海蛞蝓.webp', band: 'floor', motion: 'crawl', speed: 0.25, size: 0.85, priceSlot: 9 },
    { id: 'crab', name: '螃蟹', about: '習慣橫著走，鉗子是牠的筷子', file: '螃蟹.webp', rig: CRAB_RIG, band: 'floor', motion: 'walk', speed: 0.6, size: 0.9, priceSlot: 10 },
    { id: 'betta', unlock: { kind: 'sameColor', orbs: 10, hint: '一次消掉 10 顆同色珠' }, name: '鬥魚', about: '會在水面吐泡泡築巢', file: '神仙魚2.webp', band: 'middle', motion: 'swim', speed: 1.6, size: 0.95, priceSlot: 11 },
    { id: 'seahorse', name: '海馬', about: '是海馬爸爸懷寶寶', file: '海馬.webp', band: 'middle', motion: 'seahorse', speed: 0.7, size: 0.85, priceSlot: 12 },
    { id: 'axolotl', name: '六角恐龍', about: '一輩子都保持寶寶的模樣', file: '六角恐龍.webp', band: 'floor', motion: 'walk', speed: 0.5, size: 0.95, priceSlot: 13 },
    { id: 'pufferfish', name: '河豚', about: '嚇到就吸水脹成一顆球', file: '河豚.webp', band: 'middle', motion: 'hover', speed: 1, size: 1, priceSlot: 14 },
    { id: 'boxfish', name: '箱河豚', about: '身體像一個硬硬的小盒子', file: '箱河豚.webp', band: 'middle', motion: 'hover', speed: 0.9, size: 0.9, priceSlot: 15 },
    { id: 'sea_urchin', name: '海膽', about: '用刺下面的小管腳慢慢走', file: '海膽.webp', band: 'floor', motion: 'crawl', speed: 0.15, size: 0.8, priceSlot: 16 },
    { id: 'pufferfish_gold', unlock: { kind: 'colorTotal', color: ORB.yellow, orbs: 1000, hint: '消掉 1000 顆黃珠' }, name: '金紋河豚', about: '身上的金紋每一隻都不一樣', file: '河豚2.webp', band: 'middle', motion: 'hover', speed: 1.2, size: 1.05, priceSlot: 17 },
    { id: 'flounder', name: '比目魚', about: '兩隻眼睛都長在同一邊', file: '比目魚.webp', band: 'floor', motion: 'crawl', speed: 0.35, size: 1, priceSlot: 18 },
    { id: 'parrotfish', name: '鸚哥魚', about: '會啃珊瑚，拉出來的是白沙', file: '鸚哥魚.webp', band: 'middle', motion: 'swim', speed: 1.4, size: 1.05, priceSlot: 19 },
    { id: 'koi', name: '錦鯉', about: '可以活好幾十年', file: '錦鯉.webp', band: 'middle', motion: 'swim', speed: 1.2, size: 1.05, priceSlot: 20 },
    { id: 'lanternfish', unlock: { kind: 'night', hint: '晚上才會出現' }, name: '燈籠魚', about: '身上有一排會發光的小點', file: '燈籠魚.webp', band: 'lower', motion: 'swim', speed: 1, size: 1, priceSlot: 21 },
    { id: 'lionfish', unlock: { kind: 'combo', combo: 8, hint: '轉出 8 COMBO' }, name: '獅子魚', about: '背上的長刺有毒，別碰', file: '獅子魚.webp', band: 'middle', motion: 'swim', speed: 1.3, size: 1, priceSlot: 22 },
    { id: 'jellyfish', unlock: { kind: 'colorTotal', color: ORB.blue, orbs: 1000, hint: '消掉 1000 顆藍珠' }, name: '水母', about: '沒有腦，也沒有心臟', file: '水母.webp', band: 'top', motion: 'jelly', speed: 0.8, size: 1.1, priceSlot: 23 },
    { id: 'octopus', name: '章魚', about: '有三顆心臟，血是藍色的', file: '章魚.webp', band: 'lower', motion: 'jelly', speed: 0.7, size: 1.05, priceSlot: 24 },
    { id: 'nautilus', name: '鸚鵡螺', about: '比恐龍還早就住在海裡', file: '鸚鵡螺.webp', band: 'middle', motion: 'hover', speed: 0.8, size: 0.95, priceSlot: 25 },
    // Drawn upright like the seahorse, so it sways the same way.
    { id: 'moray_eel', unlock: { kind: 'decorInTank', decor: 'shipwreck', hint: '好像喜歡沉船' }, name: '海鰻', about: '喜歡躲在洞裡，只露出頭', file: '海鰻.webp', band: 'lower', motion: 'seahorse', speed: 0.6, size: 1, priceSlot: 26 },
    { id: 'anglerfish', unlock: { kind: 'feed', feed: 'moon', hint: '撒了月光飼料牠才會來' }, name: '鮟鱇魚', about: '頭上的小燈是釣魚用的', file: '鮟鱇魚.webp', band: 'lower', motion: 'swim', speed: 0.9, size: 1.05, priceSlot: 27 },
    { id: 'sea_turtle', name: '海龜', about: '會游回出生的海灘生寶寶', file: '海龜.webp', band: 'middle', motion: 'big', speed: 1, size: 1.15, priceSlot: 28 },
    { id: 'dolphin', unlock: { kind: 'tankLevel', level: 6, hint: '缸到 Lv6 才住得下' }, name: '海豚', about: '睡覺時只睡半邊腦', file: '海豚.webp', band: 'top', motion: 'big', speed: 1.9, size: 1.2, priceSlot: 29 },
    { id: 'swordfish', name: '劍旗魚', about: '海裡游得最快的魚之一', file: '劍旗魚.webp', band: 'middle', motion: 'big', speed: 2, size: 1.5, priceSlot: 30 },
    { id: 'sunfish', name: '翻車魚', about: '最重的硬骨魚，愛曬太陽', file: '翻車魚.webp', band: 'middle', motion: 'big', speed: 0.8, size: 1.2, priceSlot: 31 },
    { id: 'manta_ray', name: '鬼蝠魟', about: '張開像翅膀，在水裡滑翔', file: '鬼蝠魟.webp', band: 'top', motion: 'big', speed: 1.1, size: 1.2, priceSlot: 32 },
    { id: 'shark', name: '鯊魚', about: '牙齒掉了會一直長新的', file: '鯊魚.webp', band: 'middle', motion: 'big', speed: 1.9, size: 1.1, priceSlot: 33 },
    { id: 'narwhal', name: '獨角鯨', about: '那根角其實是一顆長牙', file: '獨角鯨.webp', band: 'top', motion: 'big', speed: 1.6, size: 1.2, priceSlot: 34 },
    { id: 'whale', unlock: { kind: 'tankLevel', level: 10, hint: '缸到 Lv10 才住得下' }, name: '鯨魚', about: '用歌聲跟遠方的同伴說話', file: '鯨魚.webp', band: 'middle', motion: 'big', speed: 1.7, size: 1.2, priceSlot: 35 },
    // The rare guest only the finished hall brings (docs/core-design.md「海洋館」).
    { id: 'winged_whale', unlock: { kind: 'hall', part: 'tower', hint: '海洋館蓋好那天會飛來' }, name: '飛鯨', about: '傳說牠會游到天上去', file: '飛鯨.webp', band: 'top', motion: 'big', speed: 1.4, size: 1.2, priceSlot: 36 },
    // Creatures of legend, the late collection: each comes from a long task, shown with the winged whale.
    { id: 'sea_dragon', unlock: { kind: 'colorTotal', color: ORB.green, orbs: 1000, hint: '消掉 1000 顆綠珠' }, name: '小海龍', about: '傳說中守護珊瑚礁的小龍', file: '小海龍.webp', band: 'middle', motion: 'swim', speed: 1.3, size: 1.05, priceSlot: 37 },
    { id: 'star_jelly', unlock: { kind: 'colorTotal', color: ORB.purple, orbs: 1000, hint: '消掉 1000 顆紫珠' }, name: '星空水母', about: '身體裡裝著一片夜空', file: '星空水母.webp', band: 'top', motion: 'jelly', speed: 0.8, size: 1.1, priceSlot: 38 },
    // Follows the anglerfish, which itself only comes for the moon feed.
    { id: 'cat_angler', unlock: { kind: 'tapFish', species: 'anglerfish', taps: 50, hint: '鮟鱇魚好像有個朋友' }, name: '喵鮟鱇', about: '鮟鱇魚的好朋友，會喵喵叫', file: '喵鮟鱇.webp', band: 'lower', motion: 'hover', speed: 0.9, size: 1, priceSlot: 39 },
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

/** Every picture a tank can show: the themes' and the picture mods'. */
export const allTankPictures = (): string[] => [
    ...new Set([...TANK_THEMES.flatMap((t) => tankLayers(TANK_LOOKS[t])), ...TANK_MODS.flatMap((m) => ('file' in m ? [m.file] : []))]),
];

export const TANK_LOOKS = {
    reef: { name: '珊瑚礁', back: 'reef-back.webp', sand: 'reef-sand.webp', frame: 'reef-frame.webp' },
    fresh: { name: '熱帶淡水', back: 'fresh-back.webp', sand: 'fresh-sand.webp', frame: 'fresh-frame.webp' },
    jelly: { name: '水母燈', back: 'jelly-back.webp', sand: 'jelly-sand.webp', frame: 'jelly-frame.webp' },
    sunset: { name: '夕陽淺灘', back: 'sunset-back.webp', sand: 'sunset-sand.webp', frame: 'sunset-frame.webp' },
} as const satisfies Record<string, TankLook>;

export type TankTheme = keyof typeof TANK_LOOKS;
export const TANK_THEMES = Object.keys(TANK_LOOKS) as TankTheme[];

/** Themes the hall gives: open once that part is built. The rest are open from the start. */
export const THEME_FROM_HALL: Partial<Record<TankTheme, HallPartId>> = { jelly: 'jelly', sunset: 'shop' };

/** A theme's picture files, back to front. */
export const tankLayers = (look: TankLook): string[] => [look.back, look.sand, look.frame];

// ---- tank mods (docs/core-design.md「其他花金幣的地方」: one layer of a tank swapped) ----

/** The layers a mod can swap, back to front; the light sits over the water, under the glass. */
export const MOD_SLOTS = ['back', 'sand', 'light', 'frame'] as const;
export type ModSlot = (typeof MOD_SLOTS)[number];
/** Slots whose mods are pictures; a light is drawn. */
export type PictureSlot = Exclude<ModSlot, 'light'>;

export const LIGHTS = ['warm', 'moon', 'neon', 'abyss', 'show'] as const;
export type Light = (typeof LIGHTS)[number];

interface PictureMod {
    id: string;
    slot: PictureSlot;
    name: string;
    file: string;
    hall?: undefined;
}
interface LightMod {
    id: Light;
    slot: 'light';
    name: string;
    /** Not sold: the hall gives it once this part is built. */
    hall?: HallPartId;
}
export type TankMod = PictureMod | LightMod;

/**
 * In price order (docs/core-design.md「起始數值」: the i-th costs 300 × 1.5^i). The slots take turns, so
 * every kind has a cheap first one.
 */
export const TANK_MODS: readonly TankMod[] = [
    { id: 'whiteSand', slot: 'sand', name: '白沙', file: 'white-sand.webp' },
    { id: 'warm', slot: 'light', name: '暖光' },
    { id: 'wood', slot: 'frame', name: '木框', file: 'wood-frame.webp' },
    { id: 'kelp', slot: 'back', name: '海帶林', file: 'kelp-back.webp' },
    { id: 'pinkSand', slot: 'sand', name: '粉紅沙', file: 'pink-sand.webp' },
    { id: 'moon', slot: 'light', name: '月光' },
    { id: 'gold', slot: 'frame', name: '金框', file: 'gold-frame.webp' },
    { id: 'deep', slot: 'back', name: '深海', file: 'deep-back.webp' },
    { id: 'blackSand', slot: 'sand', name: '黑沙', file: 'black-sand.webp' },
    { id: 'neon', slot: 'light', name: '霓虹' },
    { id: 'coral', slot: 'frame', name: '珊瑚框', file: 'coral-frame.webp' },
    { id: 'ruins', slot: 'back', name: '遺跡', file: 'ruins-back.webp' },
    { id: 'abyss', slot: 'light', name: '深海藍光', hall: 'dome' },
    { id: 'show', slot: 'light', name: '燈光秀', hall: 'show' },
];

/** The mods the shop sells, in price order. */
export const SOLD_MODS = TANK_MODS.filter((m) => !m.hall);

export const modById = (id: string) => TANK_MODS.find((m) => m.id === id);

export const modPrice = (mod: TankMod) => roundPrice(300 * 1.5 ** SOLD_MODS.indexOf(mod));

// ---- background music (docs/core-design.md「海洋館」: some parts give a new piece) ----

export const SONGS = ['harbor', 'tunnel', 'theater'] as const;
export type Song = (typeof SONGS)[number];
export const DEFAULT_SONG: Song = 'harbor';
export const SONG_NAMES: Record<Song, string> = { harbor: '港邊午後', tunnel: '海底隧道', theater: '珊瑚劇場' };
/** public/images/海洋館/<file>: the picture of where each song comes from. */
export const SONG_ART: Record<Song, string> = { harbor: 'lot-wide.webp', tunnel: 'tunnel.webp', theater: 'theater.webp' };
/** Songs the hall gives, by the part that brings each. */
export const SONG_FROM_HALL: Partial<Record<Song, HallPartId>> = { tunnel: 'tunnel', theater: 'theater' };

/** A tank's mods: per slot, the id of the mod on it. */
export type TankMods = Partial<Record<ModSlot, string>>;

/** The pictures a tank shows: its theme's, with any picture mod in place of the theme's own. */
export function dressedLook(theme: TankTheme, mods: TankMods): TankLook {
    const look: TankLook = { ...TANK_LOOKS[theme] };
    for (const slot of ['back', 'sand', 'frame'] as const) {
        const mod = mods[slot] ? modById(mods[slot]) : undefined;
        if (mod && mod.slot === slot) look[slot] = mod.file;
    }
    return look;
}

/** A tank's mods with one slot changed: to a mod, or with null back to the theme's own. */
export function modsWith(mods: TankMods, slot: ModSlot, id: string | null): TankMods {
    const next = { ...mods };
    if (id === null) delete next[slot];
    else next[slot] = id;
    return next;
}

/** The light a tank's mods put on it, if any. */
export const tankLight = (mods: TankMods): Light | null => LIGHTS.find((l) => l === mods.light) ?? null;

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
    // Keepsakes from the hall's parts (docs/core-design.md「海洋館」).
    { id: 'hall_sign', unlock: { kind: 'hall', part: 'entrance', hint: '海洋館的入口蓋好就送' }, name: '海洋館招牌', file: 'hall_sign.webp', size: 1.1, priceSlot: 15 },
    { id: 'giant_shell', unlock: { kind: 'hall', part: 'touch', hint: '觸摸池蓋好就送' }, name: '貝殼椅', file: 'giant_shell.webp', size: 1.3, priceSlot: 16 },
    { id: 'teacup_house', unlock: { kind: 'hall', part: 'cafe', hint: '咖啡廳蓋好就送' }, name: '茶杯屋', file: 'teacup_house.webp', size: 1.3, priceSlot: 17 },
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
