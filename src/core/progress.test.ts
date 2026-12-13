import { describe, expect, it } from 'vitest';
import { fishCapacity } from './economy';
import { STARTING_COINS, STARTING_DECOR } from './content';
import { DEFAULT_SETTINGS, inDrawer, newGame, parseProgress, sanitizeProgress, serializeProgress } from './progress';

const NOW = 1_700_000_000_000;

describe('newGame', () => {
    it('starts with an empty tank, the gift coins and the tutorial ahead', () => {
        const p = newGame(NOW);
        expect(p.coins).toBe(STARTING_COINS);
        expect(p.tanks).toHaveLength(1);
        expect(p.tanks[0].fish).toEqual([]);
        expect(p.tanks[0].decor).toEqual([]);
        expect(p.tutorial).toBe('drag');
        expect(p.lastSeen).toBe(NOW);
    });

    it('numbers the tanks of saves from before tanks had names', () => {
        const p = sanitizeProgress({ version: 1, tanks: [{ level: 1 }, { level: 2, name: '' }, { level: 1, name: '海底城' }] }, NOW)!;
        expect(p.tanks.map((t) => t.name)).toEqual(['魚缸 1', '魚缸 2', '海底城']);
    });

    it('does not put saves from before the tutorial through it', () => {
        const p = sanitizeProgress({ version: 1, tanks: [{ level: 1, fish: ['clownfish'] }], owned: { clownfish: 1 } }, NOW)!;
        expect(p.tutorial).toBe('done');
    });
});

describe('reading progress back', () => {
    it('round-trips', () => {
        const p = newGame(NOW);
        p.coins = 123.4;
        p.tanks[0].pellets = [2, 3.5];
        p.settings.musicVolume = 7;
        expect(parseProgress(serializeProgress(p), NOW)).toEqual(p);
    });

    it('refuses something that is not this game’s progress', () => {
        expect(parseProgress('not json', NOW)).toBeNull();
        expect(parseProgress('{"score":5}', NOW)).toBeNull();
        expect(sanitizeProgress({ version: 1, tanks: [] }, NOW)).toBeNull();
    });

    it('repairs bad fields instead of losing the save', () => {
        const p = sanitizeProgress(
            { version: 1, coins: -5, tanks: [{ level: 'x', fish: ['clownfish', 'no_such_fish'] }], currentTank: 9, settings: { musicVolume: 400 } },
            NOW,
        )!;
        expect(p.coins).toBe(0);
        expect(p.tanks[0]).toMatchObject({ level: 1, fish: ['clownfish'], theme: 'reef' });
        expect(p.currentTank).toBe(0);
        expect(p.settings).toEqual({ ...DEFAULT_SETTINGS, musicVolume: 100 });
    });

    it('never lets a tank hold more fish than its level allows', () => {
        const fish = Array.from({ length: 50 }, () => 'clownfish');
        const p = sanitizeProgress({ version: 1, tanks: [{ level: 2, fish }] }, NOW)!;
        expect(p.tanks[0].fish).toHaveLength(fishCapacity(2));
    });

    it('gives saves from before decorations the gift ones', () => {
        const p = sanitizeProgress({ version: 1, tanks: [{ level: 1, fish: ['clownfish'] }], owned: { clownfish: 1 } }, NOW)!;
        expect(p.tanks[0].decor.map((d) => d.id).sort()).toEqual([...STARTING_DECOR].sort());
        expect(STARTING_DECOR.every((id) => p.ownedDecor[id] === 1)).toBe(true);
    });

    it('counts every fish in a tank as owned', () => {
        const p = sanitizeProgress({ version: 1, tanks: [{ level: 1, fish: ['shark', 'shark'] }], owned: { shark: 1 } }, NOW)!;
        expect(p.owned.shark).toBe(2);
        expect(inDrawer(p, 'shark')).toBe(0);
    });
});
