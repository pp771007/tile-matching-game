// The aquarium hall (docs/core-design.md「海洋館」): ten parts built one after another with coins put in
// at any time; each built part gives something, and the halls with tanks show what has been collected.
// Pure rules; the keeper moves the coins.

import {
    HALL_PART_IDS,
    type HallPartId,
    SPECIES,
    SONGS,
    SONG_FROM_HALL,
    type Song,
    TANK_THEMES,
    THEME_FROM_HALL,
    type TankMod,
    type TankTheme,
    roundPrice,
} from './content';

export interface HallPart {
    id: HallPartId;
    name: string;
    /** public/images/海洋館/<file>: the building. */
    file: string;
    /** The collection shown inside; every species is in exactly one part. */
    exhibit: Exhibit | null;
    /** What building it gives, said when it is built. */
    gives: string;
}

export interface Exhibit {
    species: readonly string[];
    /** public/images/缸/<back>: the water behind the windows. */
    back: string;
}

export const HALL_PARTS: readonly HallPart[] = [
    {
        id: 'entrance',
        name: '入口售票亭',
        file: 'entrance.webp',
        exhibit: { species: ['goldfish', 'koi', 'betta', 'neon_tetra', 'axolotl'], back: 'fresh-back.webp' },
        gives: '海洋館招牌',
    },
    {
        id: 'tunnel',
        name: '海底隧道',
        file: 'tunnel.webp',
        exhibit: { species: ['sardine', 'sea_turtle', 'dolphin', 'swordfish', 'manta_ray', 'shark', 'whale', 'sunfish'], back: 'kelp-back.webp' },
        gives: '背景音樂「海底隧道」',
    },
    {
        id: 'jelly',
        name: '水母廳',
        file: 'jelly.webp',
        exhibit: { species: ['jellyfish', 'sea_slug', 'seahorse', 'nautilus'], back: 'jelly-back.webp' },
        gives: '缸主題「水母燈」',
    },
    {
        id: 'touch',
        name: '觸摸池',
        file: 'touch.webp',
        exhibit: { species: ['hermit_crab', 'starfish', 'shrimp', 'crab', 'sea_urchin', 'flounder'], back: 'reef-back.webp' },
        gives: '貝殼椅',
    },
    {
        id: 'dome',
        name: '深海圓頂',
        file: 'dome.webp',
        exhibit: { species: ['lanternfish', 'anglerfish', 'octopus', 'moray_eel', 'narwhal'], back: 'deep-back.webp' },
        gives: '燈光「深海藍光」',
    },
    {
        id: 'theater',
        name: '珊瑚劇場',
        file: 'theater.webp',
        exhibit: {
            species: ['clownfish', 'butterflyfish', 'angelfish', 'pufferfish', 'boxfish', 'pufferfish_gold', 'parrotfish', 'lionfish'],
            back: 'reef-back.webp',
        },
        gives: '背景音樂「珊瑚劇場」',
    },
    { id: 'cafe', name: '咖啡廳', file: 'cafe.webp', exhibit: null, gives: '茶杯屋' },
    { id: 'show', name: '夜間燈光秀', file: 'show.webp', exhibit: null, gives: '燈光「燈光秀」' },
    { id: 'shop', name: '紀念品店', file: 'shop.webp', exhibit: null, gives: '缸主題「夕陽淺灘」' },
    {
        id: 'tower',
        name: '觀景塔',
        file: 'tower.webp',
        exhibit: { species: ['winged_whale', 'sea_dragon', 'star_jelly', 'cat_angler'], back: 'sunset-back.webp' },
        gives: '稀客「飛鯨」',
    },
];

// The halls together are the collection (docs/core-design.md「海洋館」): a species in no hall, or in two, is a mistake.
{
    const shown = HALL_PARTS.flatMap((p) => p.exhibit?.species ?? []);
    const wrong = SPECIES.filter((s) => shown.filter((id) => id === s.id).length !== 1).map((s) => s.id);
    if (wrong.length > 0 || shown.length !== SPECIES.length) throw new Error(`each species belongs in one hall: ${wrong.join()}`);
}

/** The empty lot the parts stand on: one picture for an upright screen, one for a wide one. */
export const HALL_LOTS = { tall: 'lot-tall.webp', wide: 'lot-wide.webp' } as const;
export type LotShape = keyof typeof HALL_LOTS;
/** The boardwalk from part to part: a piece of planks that repeats along it, and the round deck at each door. */
export const BOARDWALK_PLANKS = 'boardwalk.webp';
export const BOARDWALK_DECK = 'deck.webp';
/** public/images/海洋館/<file>: the visitors who walk about once a part is built. */
export const VISITORS = ['visitor-kid.webp', 'visitor-girl.webp', 'visitor-grandpa.webp'] as const;
if (HALL_PARTS.map((p) => p.id).join() !== HALL_PART_IDS.join()) throw new Error('HALL_PARTS out of step with HALL_PART_IDS');

/** How far the building has got: parts finished, and coins already in the next one. */
export interface HallState {
    built: number;
    paid: number;
}

/** The i-th part costs 20,000 × 1.6^i (docs/core-design.md「起始數值」). */
export const hallPartPrice = (index: number) => roundPrice(20000 * 1.6 ** index);

export const partIndex = (id: HallPartId) => HALL_PART_IDS.indexOf(id);

export const partBuilt = (hall: HallState, id: HallPartId) => hall.built > partIndex(id);

/** The part being built now, or null when all are done. */
export const nextPart = (hall: HallState): HallPart | null => HALL_PARTS[hall.built] ?? null;

/**
 * Coins put in: they go into the part being built, and what is over runs on into the next.
 * Returns how many coins were taken and the parts finished by them.
 */
export function invest(hall: HallState, coins: number): { taken: number; finished: HallPart[] } {
    let left = Math.floor(coins);
    let taken = 0;
    const finished: HallPart[] = [];
    while (left > 0 && hall.built < HALL_PARTS.length) {
        const need = hallPartPrice(hall.built) - hall.paid;
        const put = Math.min(need, left);
        hall.paid += put;
        left -= put;
        taken += put;
        if (hall.paid >= hallPartPrice(hall.built)) {
            finished.push(HALL_PARTS[hall.built]);
            hall.built++;
            hall.paid = 0;
        }
    }
    return { taken, finished };
}

/** Themes a new tank can have, and an old one can change to. */
export const openThemes = (hall: HallState): TankTheme[] =>
    TANK_THEMES.filter((t) => {
        const from = THEME_FROM_HALL[t];
        return !from || partBuilt(hall, from);
    });

export const openSongs = (hall: HallState): Song[] =>
    SONGS.filter((s) => {
        const from = SONG_FROM_HALL[s];
        return !from || partBuilt(hall, from);
    });

/** Bought, or given by a built part. */
export const ownsMod = (mods: readonly string[], hall: HallState, mod: TankMod) => (mod.hall ? partBuilt(hall, mod.hall) : mods.includes(mod.id));
