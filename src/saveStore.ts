// Where progress is kept: IndexedDB, not localStorage. Every game under pp771007.github.io shares
// localStorage's ~5 MB, and another game has filled it before (docs/core-design.md「存檔」).

const DB_NAME = 'tile-matching-aquarium';
const DB_VERSION = 1;
const STORE = 'save';
const PROGRESS_KEY = 'progress';
const BACKUPS_KEY = 'backups';
/** A save replaced by an import stays restorable this long. */
const BACKUP_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
/** The save of the version before this one; the new game starts fresh, so it only frees shared space. */
const OLD_LOCAL_SAVE_KEY = 'tile-matching-aquarium.save';

export interface Backup {
    /** When it was replaced (ms since epoch). */
    at: number;
    text: string;
}

function done<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

export class SaveStore {
    private constructor(private readonly db: IDBDatabase) {}

    static async open(): Promise<SaveStore> {
        localStorage.removeItem(OLD_LOCAL_SAVE_KEY);
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        return new SaveStore(await done(request));
    }

    private async get<T>(key: string): Promise<T | undefined> {
        return done(this.db.transaction(STORE).objectStore(STORE).get(key));
    }

    private async put(key: string, value: unknown) {
        await done(this.db.transaction(STORE, 'readwrite').objectStore(STORE).put(value, key));
    }

    async load(): Promise<string | null> {
        return (await this.get<string>(PROGRESS_KEY)) ?? null;
    }

    save(text: string): Promise<void> {
        return this.put(PROGRESS_KEY, text);
    }

    /** Backups still within the keeping period, newest first. */
    async backups(now: number): Promise<Backup[]> {
        const all = (await this.get<Backup[]>(BACKUPS_KEY)) ?? [];
        return all.filter((b) => now - b.at < BACKUP_KEEP_MS).sort((a, b) => b.at - a.at);
    }

    /** Keeps the save about to be overwritten, dropping backups past the keeping period. */
    async keepBackup(text: string, now: number) {
        await this.put(BACKUPS_KEY, [{ at: now, text }, ...(await this.backups(now))]);
    }
}
