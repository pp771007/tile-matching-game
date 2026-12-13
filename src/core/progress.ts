// Everything a player keeps between visits (docs/core-design.md「存檔」). Pure data and validation;
// where it is stored lives in src/saveStore.ts.

import { ECONOMY, fishCapacity } from './economy';
import { COLOR_COUNT } from './board';
import { type HallState, HALL_PARTS, hallPartPrice, openSongs, openThemes, ownsMod } from './hall';
import { DEFAULT_SKIN, DEFAULT_SONG, FEED_IDS, type FeedId, MOD_SLOTS, ORB_SKINS, type OrbSkin, SOLD_MODS, SONGS, type Song, STARTING_COINS, type TankMods, modById, STARTING_DECOR, type ShopKind, TANK_THEMES, type TankTheme, decorationById, speciesById } from './content';

export const PROGRESS_VERSION = 1;

export const AUTO_PLAY_SPEED_MIN = 1;
export const AUTO_PLAY_SPEED_MAX = 30;
/** Volumes are whole percents. */
export const VOLUME_MAX = 100;
/** Longest tank name, in characters: it fits the name plate over the tank on a narrow phone. */
export const TANK_NAME_MAX = 8;

/** The name a tank starts with, by its place when it was made (1-based). Renaming is up to the player. */
export const defaultTankName = (n: number) => `魚缸 ${n}`;

/** A typed name made fit to keep: trimmed and cut to TANK_NAME_MAX characters (not UTF-16 units); blank gives `fallback`. */
export function cleanTankName(raw: unknown, fallback: string): string {
    const name = typeof raw === 'string' ? [...raw.trim()].slice(0, TANK_NAME_MAX).join('') : '';
    return name || fallback;
}

export interface TankState {
    /** The player's name for it, shown on switching and in 我的魚缸. */
    name: string;
    theme: TankTheme;
    level: number;
    xp: number;
    /** Species ids swimming in this tank. */
    fish: string[];
    /** Feed still floating or lying in the tank, as portions per pellet; eaten next time it is on screen. */
    pellets: number[];
    /** Decorations standing on the sand, back to front. */
    decor: PlacedDecor[];
    /** The mods on this tank, per layer; an empty slot shows the theme's own. */
    mods: TankMods;
}

export interface PlacedDecor {
    id: string;
    /** Centre on the sand, as a share of the tank width. */
    x: number;
    /** Mirrored left to right. */
    flip: boolean;
}

export interface Settings {
    autoPlaySpeed: number;
    musicOn: boolean;
    musicVolume: number;
    sfxOn: boolean;
    sfxVolume: number;
    /** The tank's water and bubbles (docs/core-design.md「設定」). */
    ambientOn: boolean;
    ambientVolume: number;
    /** The orb skin on the board; always one the player owns. */
    orbSkin: OrbSkin;
    /** The background music; always one the player has. */
    song: Song;
    /** The tank's light follows the phone's clock (docs/core-design.md「缸」); off, it is always day. */
    dayNight: boolean;
}

export interface Progress {
    version: typeof PROGRESS_VERSION;
    coins: number;
    tanks: TankState[];
    /** Index of the tank on screen, where hand-cleared feed lands. */
    currentTank: number;
    /** Copies owned per species id, in tanks or in the drawer. */
    owned: Record<string, number>;
    /**
     * Fish bought while the tank was full, in the drawer until a tank has room; they swim in by
     * themselves then. Fish the player put away stay in the drawer.
     */
    waiting: string[];
    /** Copies owned per decoration id, in tanks or in the drawer. */
    ownedDecor: Record<string, number>;
    /** When the game was last running, for offline feed (ms since epoch). */
    lastSeen: number;
    settings: Settings;
    /** What the player has done that unlocks things (docs/core-design.md「解鎖條件」). */
    feats: Feats;
    /** Items whose unlock came true and whose gift was given, as itemKey()s. */
    unlocked: string[];
    /** Unlocked since the shop was last opened: the shop button's red dot. */
    unseen: string[];
    /** Where the new-player tutorial is (docs/core-design.md「新手教學」). */
    tutorial: TutorialStep;
    /** Special feed pellets left, per kind. */
    feeds: Partial<Record<FeedId, number>>;
    /** Orb skins bought, besides the default everyone has. */
    skins: OrbSkin[];
    /** Tank mods bought, by id; each can go on any tank. The hall's lights are not here: they come with its parts. */
    mods: string[];
    /** The aquarium hall: how far it is built (docs/core-design.md「海洋館」). */
    hall: HallState;
}

/**
 * The tutorial's steps in order: drag orbs; the first feed falls and the first fish comes to eat it;
 * more gifts; place a decoration; open the shop.
 */
export const TUTORIAL_STEPS = ['drag', 'feed', 'decor', 'arrange', 'shop', 'done'] as const;
export type TutorialStep = (typeof TUTORIAL_STEPS)[number];

export interface Feats {
    /** Longest combo of a move made by hand. */
    bestCombo: number;
    /** Most orbs of one colour cleared in a single group by hand. */
    bestGroup: number;
    /** Orbs cleared by hand, per board colour. */
    cleared: number[];
    /** Taps on creatures and decorations in a tank, per itemKey(). */
    taps: Record<string, number>;
    /** Special feed pellets scattered, per kind. */
    fed: Partial<Record<FeedId, number>>;
    /** Coins fish have earned, here and while away; what was spent is not taken off (the 統計 page). */
    earned: number;
    /** How long the game has been played, the title screen not counted (the 統計 page). */
    playMs: number;
}

/** Every fish the player has: in the tanks and in the drawer. */
export const fishOwned = (p: Progress) => p.tanks.reduce((n, t) => n + t.fish.length, 0) + p.waiting.length;

/** One key for a species or a decoration, for lists that hold both. */
export const itemKey = (kind: ShopKind, id: string) => `${kind}:${id}`;

const newFeats = (): Feats => ({
    bestCombo: 0,
    bestGroup: 0,
    cleared: Array.from({ length: COLOR_COUNT }, () => 0),
    taps: {},
    fed: {},
    earned: 0,
    playMs: 0,
});

export const DEFAULT_SETTINGS: Settings = {
    autoPlaySpeed: 3,
    musicOn: true,
    musicVolume: 50,
    sfxOn: true,
    sfxVolume: 80,
    ambientOn: true,
    ambientVolume: 50,
    orbSkin: DEFAULT_SKIN,
    song: DEFAULT_SONG,
    dayNight: true,
};

/** The gift decorations, spread over the sand. */
const STARTING_DECOR_X: readonly number[] = [0.22, 0.62];

const startingDecor = (): PlacedDecor[] => biggestBehind(STARTING_DECOR.map((id, i) => ({ id, x: STARTING_DECOR_X[i], flip: false })));

/** Back to front with the biggest furthest back: how decorations stood before the player could order them. */
const biggestBehind = (decor: PlacedDecor[]) => decor.sort((a, b) => decorationById(b.id)!.size - decorationById(a.id)!.size);
const countIds = (ids: readonly string[]) => {
    const counts: Record<string, number> = {};
    for (const id of ids) counts[id] = (counts[id] ?? 0) + 1;
    return counts;
};

/** An empty tank: the tutorial hands out the first fish and decorations as it goes. */
export function newGame(now: number): Progress {
    return {
        version: PROGRESS_VERSION,
        coins: STARTING_COINS,
        tanks: [{ name: defaultTankName(1), theme: 'reef', level: 1, xp: 0, fish: [], pellets: [], decor: [], mods: {} }],
        currentTank: 0,
        owned: {},
        waiting: [],
        ownedDecor: {},
        lastSeen: now,
        settings: { ...DEFAULT_SETTINGS },
        feats: newFeats(),
        unlocked: [],
        unseen: [],
        tutorial: TUTORIAL_STEPS[0],
        feeds: {},
        skins: [],
        mods: [],
        hall: { built: 0, paid: 0 },
    };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function num(value: unknown, min: number, max: number, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

const int = (value: unknown, min: number, max: number, fallback: number) => Math.floor(num(value, min, max, fallback));
const bool = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);

function sanitizeTank(raw: unknown, index: number): TankState | null {
    if (!isRecord(raw)) return null;
    const level = int(raw.level, 1, Number.MAX_SAFE_INTEGER, 1);
    const fish = (Array.isArray(raw.fish) ? raw.fish : [])
        .filter((id): id is string => typeof id === 'string' && speciesById(id) !== undefined)
        .slice(0, fishCapacity(level));
    const pellets = (Array.isArray(raw.pellets) ? raw.pellets : []).filter(
        (p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0,
    );
    const decor = (Array.isArray(raw.decor) ? raw.decor : [])
        .filter((d): d is Record<string, unknown> => isRecord(d) && typeof d.id === 'string' && decorationById(d.id) !== undefined)
        .map((d) => ({ id: d.id as string, x: num(d.x, 0, 1, 0.5), flip: bool(d.flip, false) }));
    // Saved before decorations could be flipped or ordered: they keep the order they were shown in.
    const ordered = Array.isArray(raw.decor) && raw.decor.some((d) => isRecord(d) && 'flip' in d);
    if (!ordered) biggestBehind(decor);
    return {
        // Saves from before tanks had names: numbered in the order they stand.
        name: cleanTankName(raw.name, defaultTankName(index + 1)),
        theme: TANK_THEMES.includes(raw.theme as TankTheme) ? (raw.theme as TankTheme) : 'reef',
        level,
        xp: num(raw.xp, 0, Number.MAX_SAFE_INTEGER, 0),
        fish,
        pellets,
        decor,
        mods: sanitizeTankMods(raw.mods),
    };
}

/** Each slot keeps a known mod of its own kind; whether it is owned is checked with the whole save. */
function sanitizeTankMods(raw: unknown): TankMods {
    const mods: TankMods = {};
    if (!isRecord(raw)) return mods;
    for (const slot of MOD_SLOTS) {
        const id = raw[slot];
        if (typeof id === 'string' && modById(id)?.slot === slot) mods[slot] = id;
    }
    return mods;
}

/** Owned counts from storage, never fewer than are standing in the tanks. */
function sanitizeOwned(raw: unknown, known: (id: string) => boolean, placed: readonly string[]): Record<string, number> {
    const owned: Record<string, number> = {};
    if (isRecord(raw)) {
        for (const [id, count] of Object.entries(raw)) {
            if (known(id)) owned[id] = int(count, 0, Number.MAX_SAFE_INTEGER, 0);
        }
    }
    for (const [id, count] of Object.entries(countIds(placed))) owned[id] = Math.max(owned[id] ?? 0, count);
    return owned;
}

function sanitizeFeats(raw: unknown): Feats {
    const f = isRecord(raw) ? raw : {};
    const count = (value: unknown) => int(value, 0, Number.MAX_SAFE_INTEGER, 0);
    const cleared = Array.isArray(f.cleared) ? f.cleared : [];
    const taps: Record<string, number> = {};
    if (isRecord(f.taps)) for (const [key, n] of Object.entries(f.taps)) if (knownItem(key)) taps[key] = count(n);
    return {
        bestCombo: count(f.bestCombo),
        bestGroup: count(f.bestGroup),
        cleared: Array.from({ length: COLOR_COUNT }, (_, i) => count(cleared[i])),
        taps,
        fed: sanitizeFeedCounts(f.fed),
        earned: num(f.earned, 0, Number.MAX_SAFE_INTEGER, 0),
        playMs: num(f.playMs, 0, Number.MAX_SAFE_INTEGER, 0),
    };
}

/** Counts per special feed kind; unknown kinds and empty counts dropped. */
function sanitizeFeedCounts(raw: unknown): Partial<Record<FeedId, number>> {
    const counts: Partial<Record<FeedId, number>> = {};
    if (!isRecord(raw)) return counts;
    for (const id of FEED_IDS) {
        const n = int(raw[id], 0, Number.MAX_SAFE_INTEGER, 0);
        if (n > 0) counts[id] = n;
    }
    return counts;
}

function knownItem(key: string) {
    const [kind, id] = key.split(':');
    return kind === 'fish' ? speciesById(id) !== undefined : kind === 'decor' && decorationById(id) !== undefined;
}

const itemKeys = (raw: unknown) => [...new Set(Array.isArray(raw) ? raw.filter((k): k is string => typeof k === 'string' && knownItem(k)) : [])];

function sanitizeSettings(raw: unknown): Settings {
    const s = isRecord(raw) ? raw : {};
    const d = DEFAULT_SETTINGS;
    return {
        autoPlaySpeed: int(s.autoPlaySpeed, AUTO_PLAY_SPEED_MIN, AUTO_PLAY_SPEED_MAX, d.autoPlaySpeed),
        musicOn: bool(s.musicOn, d.musicOn),
        musicVolume: int(s.musicVolume, 0, VOLUME_MAX, d.musicVolume),
        sfxOn: bool(s.sfxOn, d.sfxOn),
        sfxVolume: int(s.sfxVolume, 0, VOLUME_MAX, d.sfxVolume),
        ambientOn: bool(s.ambientOn, d.ambientOn),
        ambientVolume: int(s.ambientVolume, 0, VOLUME_MAX, d.ambientVolume),
        orbSkin: ORB_SKINS.find((k) => k === s.orbSkin) ?? d.orbSkin,
        song: SONGS.find((k) => k === s.song) ?? d.song,
        dayNight: bool(s.dayNight, d.dayNight),
    };
}

function sanitizeHall(raw: unknown): HallState {
    const h = isRecord(raw) ? raw : {};
    const built = int(h.built, 0, HALL_PARTS.length, 0);
    const paid = built < HALL_PARTS.length ? int(h.paid, 0, hallPartPrice(built) - 1, 0) : 0;
    return { built, paid };
}

/**
 * Reads progress from untrusted data (storage or an imported file). Returns null when it is not
 * this game's progress at all; otherwise repairs what it can, so one bad field never loses a save.
 */
export function sanitizeProgress(raw: unknown, now: number): Progress | null {
    if (!isRecord(raw) || raw.version !== PROGRESS_VERSION || !Array.isArray(raw.tanks)) return null;
    const tanks = raw.tanks
        .map((t, i) => sanitizeTank(t, i))
        .filter((t): t is TankState => t !== null)
        .slice(0, ECONOMY.tankMax);
    if (tanks.length === 0) return null;
    // Saves from before decorations existed get the gift ones, as a new game would.
    if (!('ownedDecor' in raw)) tanks[0].decor = startingDecor();
    const owned = sanitizeOwned(raw.owned, (id) => speciesById(id) !== undefined, tanks.flatMap((t) => t.fish));
    const drawer = (id: string) => (owned[id] ?? 0) - tanks.reduce((n, t) => n + t.fish.filter((f) => f === id).length, 0);
    // Saves from before the player could put fish away: everything in the drawer was waiting for room.
    const waitingRaw = Array.isArray(raw.waiting)
        ? raw.waiting.filter((id): id is string => typeof id === 'string')
        : Object.keys(owned).flatMap((id) => Array.from({ length: drawer(id) }, () => id));
    const waiting = waitingRaw.filter((id, i) => waitingRaw.slice(0, i).filter((w) => w === id).length < drawer(id));
    const skins = ORB_SKINS.filter((k) => k !== DEFAULT_SKIN && Array.isArray(raw.skins) && raw.skins.includes(k));
    const mods = SOLD_MODS.map((m) => m.id).filter((id) => Array.isArray(raw.mods) && raw.mods.includes(id));
    const hall = sanitizeHall(raw.hall);
    // What is not the player's (a hand-edited file) comes off: a mod not owned, a theme not open yet.
    const themes = openThemes(hall);
    for (const tank of tanks) {
        for (const slot of MOD_SLOTS) {
            const id = tank.mods[slot];
            if (id && !ownsMod(mods, hall, modById(id)!)) delete tank.mods[slot];
        }
        if (!themes.includes(tank.theme)) tank.theme = 'reef';
    }
    const settings = sanitizeSettings(raw.settings);
    if (settings.orbSkin !== DEFAULT_SKIN && !skins.includes(settings.orbSkin)) settings.orbSkin = DEFAULT_SKIN;
    if (!openSongs(hall).includes(settings.song)) settings.song = DEFAULT_SONG;

    return {
        version: PROGRESS_VERSION,
        coins: num(raw.coins, 0, Number.MAX_SAFE_INTEGER, 0),
        tanks,
        currentTank: int(raw.currentTank, 0, tanks.length - 1, 0),
        owned,
        waiting,
        ownedDecor: sanitizeOwned(raw.ownedDecor, (id) => decorationById(id) !== undefined, tanks.flatMap((t) => t.decor.map((d) => d.id))),
        lastSeen: num(raw.lastSeen, 0, Number.MAX_SAFE_INTEGER, now),
        settings,
        feats: sanitizeFeats(raw.feats),
        unlocked: itemKeys(raw.unlocked),
        unseen: itemKeys(raw.unseen),
        // Saves from before the tutorial already started with the gifts.
        tutorial: TUTORIAL_STEPS.find((s) => s === raw.tutorial) ?? 'done',
        feeds: sanitizeFeedCounts(raw.feeds),
        skins,
        mods,
        hall,
    };
}

export function parseProgress(text: string, now: number): Progress | null {
    try {
        return sanitizeProgress(JSON.parse(text), now);
    } catch {
        return null;
    }
}

export const serializeProgress = (p: Progress): string => JSON.stringify(p);

/** Copies of a species standing in any tank. */
export const fishInTanks = (p: Progress, id: string) => p.tanks.reduce((n, t) => n + t.fish.filter((f) => f === id).length, 0);

/** Copies of a decoration standing in any tank. */
export const decorInTanks = (p: Progress, id: string) => p.tanks.reduce((n, t) => n + t.decor.filter((d) => d.id === id).length, 0);

/** Copies of a species not placed in any tank: what the drawer shows. */
export function inDrawer(p: Progress, id: string): number {
    return (p.owned[id] ?? 0) - fishInTanks(p, id);
}

/** Copies of a decoration not standing in any tank. */
export function decorInDrawer(p: Progress, id: string): number {
    return (p.ownedDecor[id] ?? 0) - decorInTanks(p, id);
}
