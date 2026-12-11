// Everything a player keeps between visits (docs/core-design.md「存檔」). Pure data and validation;
// where it is stored lives in src/saveStore.ts.

import { ECONOMY, fishCapacity } from './economy';
import { STARTING_COINS, STARTING_FISH, speciesById } from './content';

export const PROGRESS_VERSION = 1;

export const AUTO_PLAY_SPEED_MIN = 1;
export const AUTO_PLAY_SPEED_MAX = 30;
/** Volumes are whole percents. */
export const VOLUME_MAX = 100;

export type TankTheme = 'reef' | 'freshwater';
const TANK_THEMES: readonly TankTheme[] = ['reef', 'freshwater'];

export interface TankState {
    theme: TankTheme;
    level: number;
    xp: number;
    /** Species ids swimming in this tank. */
    fish: string[];
    /** Feed still floating or lying in the tank, as portions per pellet; eaten next time it is on screen. */
    pellets: number[];
}

export interface Settings {
    autoPlaySpeed: number;
    musicOn: boolean;
    musicVolume: number;
    sfxOn: boolean;
    sfxVolume: number;
}

export interface Progress {
    version: typeof PROGRESS_VERSION;
    coins: number;
    tanks: TankState[];
    /** Index of the tank on screen, where hand-cleared feed lands. */
    currentTank: number;
    /** Copies owned per species id, in tanks or in the drawer. */
    owned: Record<string, number>;
    /** When the game was last running, for offline feed (ms since epoch). */
    lastSeen: number;
    settings: Settings;
}

export const DEFAULT_SETTINGS: Settings = {
    autoPlaySpeed: 3,
    musicOn: true,
    musicVolume: 50,
    sfxOn: true,
    sfxVolume: 80,
};

export function newGame(now: number): Progress {
    return {
        version: PROGRESS_VERSION,
        coins: STARTING_COINS,
        tanks: [{ theme: 'reef', level: 1, xp: 0, fish: [...STARTING_FISH], pellets: [] }],
        currentTank: 0,
        owned: Object.fromEntries(STARTING_FISH.map((id) => [id, 1])),
        lastSeen: now,
        settings: { ...DEFAULT_SETTINGS },
    };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function num(value: unknown, min: number, max: number, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

const int = (value: unknown, min: number, max: number, fallback: number) => Math.floor(num(value, min, max, fallback));
const bool = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);

function sanitizeTank(raw: unknown): TankState | null {
    if (!isRecord(raw)) return null;
    const level = int(raw.level, 1, Number.MAX_SAFE_INTEGER, 1);
    const fish = (Array.isArray(raw.fish) ? raw.fish : [])
        .filter((id): id is string => typeof id === 'string' && speciesById(id) !== undefined)
        .slice(0, fishCapacity(level));
    const pellets = (Array.isArray(raw.pellets) ? raw.pellets : []).filter(
        (p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0,
    );
    return {
        theme: TANK_THEMES.includes(raw.theme as TankTheme) ? (raw.theme as TankTheme) : 'reef',
        level,
        xp: num(raw.xp, 0, Number.MAX_SAFE_INTEGER, 0),
        fish,
        pellets,
    };
}

function sanitizeSettings(raw: unknown): Settings {
    const s = isRecord(raw) ? raw : {};
    const d = DEFAULT_SETTINGS;
    return {
        autoPlaySpeed: int(s.autoPlaySpeed, AUTO_PLAY_SPEED_MIN, AUTO_PLAY_SPEED_MAX, d.autoPlaySpeed),
        musicOn: bool(s.musicOn, d.musicOn),
        musicVolume: int(s.musicVolume, 0, VOLUME_MAX, d.musicVolume),
        sfxOn: bool(s.sfxOn, d.sfxOn),
        sfxVolume: int(s.sfxVolume, 0, VOLUME_MAX, d.sfxVolume),
    };
}

/**
 * Reads progress from untrusted data (storage or an imported file). Returns null when it is not
 * this game's progress at all; otherwise repairs what it can, so one bad field never loses a save.
 */
export function sanitizeProgress(raw: unknown, now: number): Progress | null {
    if (!isRecord(raw) || raw.version !== PROGRESS_VERSION || !Array.isArray(raw.tanks)) return null;
    const tanks = raw.tanks
        .map(sanitizeTank)
        .filter((t): t is TankState => t !== null)
        .slice(0, ECONOMY.tankMax);
    if (tanks.length === 0) return null;

    const owned: Record<string, number> = {};
    if (isRecord(raw.owned)) {
        for (const [id, count] of Object.entries(raw.owned)) {
            if (speciesById(id)) owned[id] = int(count, 0, Number.MAX_SAFE_INTEGER, 0);
        }
    }
    // A fish in a tank is always owned, whatever the count says.
    const inTanks: Record<string, number> = {};
    for (const id of tanks.flatMap((t) => t.fish)) inTanks[id] = (inTanks[id] ?? 0) + 1;
    for (const [id, count] of Object.entries(inTanks)) owned[id] = Math.max(owned[id] ?? 0, count);

    return {
        version: PROGRESS_VERSION,
        coins: num(raw.coins, 0, Number.MAX_SAFE_INTEGER, 0),
        tanks,
        currentTank: int(raw.currentTank, 0, tanks.length - 1, 0),
        owned,
        lastSeen: num(raw.lastSeen, 0, Number.MAX_SAFE_INTEGER, now),
        settings: sanitizeSettings(raw.settings),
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

/** Copies of a species not placed in any tank: what the drawer shows. */
export function inDrawer(p: Progress, id: string): number {
    const placed = p.tanks.reduce((n, t) => n + t.fish.filter((f) => f === id).length, 0);
    return (p.owned[id] ?? 0) - placed;
}
