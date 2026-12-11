// Everything the game keeps between visits, behind one versioned key.

export const SAVE_KEY = 'tile-matching-aquarium.save';
export const SAVE_VERSION = 1;

export const AUTO_PLAY_SPEED_MIN = 1;
export const AUTO_PLAY_SPEED_MAX = 30;
export const ORB_SET_COUNT = 4;
/** Volumes are whole percents. */
export const VOLUME_MAX = 100;

export interface SaveData {
    version: typeof SAVE_VERSION;
    score: number;
    autoPlaySpeed: number;
    orbSet: number;
    magicDrop: boolean;
    musicOn: boolean;
    musicVolume: number;
    sfxOn: boolean;
    sfxVolume: number;
}

export const DEFAULT_SAVE: SaveData = {
    version: SAVE_VERSION,
    score: 0,
    autoPlaySpeed: 3,
    orbSet: 0,
    magicDrop: false,
    musicOn: true,
    musicVolume: 50,
    sfxOn: true,
    sfxVolume: 80,
};

/** Keys written by the CreateJS prototype, one value per key. */
const LEGACY_KEYS = { score: 'score', autoPlaySpeed: 'autoPlaySpeed', orbSet: 'currentOrbImageIndex' } as const;

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function intIn(value: unknown, min: number, max: number, fallback: number): number {
    const n = typeof value === 'number' ? value : parseInt(String(value), 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.floor(n)));
}

function bool(value: unknown, fallback: boolean): boolean {
    return typeof value === 'boolean' ? value : fallback;
}

/** Missing fields (saves from before they existed) get their defaults. */
function sanitize(raw: Record<string, unknown>): SaveData {
    return {
        version: SAVE_VERSION,
        score: intIn(raw.score, 0, Number.MAX_SAFE_INTEGER, DEFAULT_SAVE.score),
        autoPlaySpeed: intIn(raw.autoPlaySpeed, AUTO_PLAY_SPEED_MIN, AUTO_PLAY_SPEED_MAX, DEFAULT_SAVE.autoPlaySpeed),
        orbSet: intIn(raw.orbSet, 0, ORB_SET_COUNT - 1, DEFAULT_SAVE.orbSet),
        magicDrop: bool(raw.magicDrop, DEFAULT_SAVE.magicDrop),
        musicOn: bool(raw.musicOn, DEFAULT_SAVE.musicOn),
        musicVolume: intIn(raw.musicVolume, 0, VOLUME_MAX, DEFAULT_SAVE.musicVolume),
        sfxOn: bool(raw.sfxOn, DEFAULT_SAVE.sfxOn),
        sfxVolume: intIn(raw.sfxVolume, 0, VOLUME_MAX, DEFAULT_SAVE.sfxVolume),
    };
}

function readLegacy(store: KeyValueStore): SaveData | null {
    const values = Object.fromEntries(
        Object.entries(LEGACY_KEYS).map(([field, key]) => [field, store.getItem(key)]),
    );
    if (Object.values(values).every((v) => v === null)) return null;
    for (const key of Object.values(LEGACY_KEYS)) store.removeItem(key);
    return sanitize(values);
}

export function loadSave(store: KeyValueStore): SaveData {
    const stored = store.getItem(SAVE_KEY);
    if (stored === null) {
        const legacy = readLegacy(store);
        if (legacy) writeSave(store, legacy);
        return legacy ?? { ...DEFAULT_SAVE };
    }
    try {
        return sanitize(JSON.parse(stored));
    } catch (err) {
        console.warn('Unreadable save, starting fresh', err);
        return { ...DEFAULT_SAVE };
    }
}

export function writeSave(store: KeyValueStore, data: SaveData): void {
    store.setItem(SAVE_KEY, JSON.stringify(data));
}
