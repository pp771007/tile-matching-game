import { describe, expect, it } from 'vitest';
import { DEFAULT_SAVE, SAVE_KEY, loadSave, writeSave } from './save';

function memoryStore(initial: Record<string, string> = {}) {
    const data = new Map(Object.entries(initial));
    return {
        data,
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
        removeItem: (k: string) => void data.delete(k),
    };
}

describe('loadSave', () => {
    it('starts from defaults on a first visit', () => {
        expect(loadSave(memoryStore())).toEqual(DEFAULT_SAVE);
    });

    it('carries over a prototype player’s score and settings, once', () => {
        const store = memoryStore({ score: '1234', autoPlaySpeed: '12', currentOrbImageIndex: '2' });
        const save = loadSave(store);
        expect(save).toMatchObject({ score: 1234, autoPlaySpeed: 12, orbSet: 2 });
        expect([...store.data.keys()]).toEqual([SAVE_KEY]);
        expect(loadSave(store)).toEqual(save);
    });

    it('reads back what it wrote', () => {
        const store = memoryStore();
        const save = { ...DEFAULT_SAVE, score: 99, autoPlaySpeed: 30, orbSet: 3, magicDrop: true, musicOn: false, musicVolume: 7, sfxVolume: 0 };
        writeSave(store, save);
        expect(loadSave(store)).toEqual(save);
    });

    it('keeps progress from a save made before sound and magic-drop settings existed', () => {
        const save = loadSave(memoryStore({ [SAVE_KEY]: '{"version":1,"score":500,"autoPlaySpeed":9,"orbSet":1}' }));
        expect(save).toEqual({ ...DEFAULT_SAVE, score: 500, autoPlaySpeed: 9, orbSet: 1 });
    });

    it('falls back to safe values for broken or out-of-range data', () => {
        expect(loadSave(memoryStore({ [SAVE_KEY]: '{not json' }))).toEqual(DEFAULT_SAVE);
        const save = loadSave(memoryStore({ [SAVE_KEY]: '{"score":-5,"autoPlaySpeed":999,"orbSet":"x"}' }));
        expect(save).toMatchObject({ score: 0, autoPlaySpeed: 30, orbSet: 0 });
    });
});
