import { describe, expect, it } from 'vitest';
import {
    ECONOMY,
    addXp,
    coinsPerPortion,
    feedFromClear,
    fishCapacity,
    idlePortions,
    nextTankPrice,
    shareIdleFeed,
    xpToNextLevel,
} from './economy';

const HOUR = 3_600_000;

describe('feed and coins', () => {
    it('adds a tenth of the orbs for each combo after the first', () => {
        expect(feedFromClear(3, 1)).toBe(3);
        expect(feedFromClear(5, 3)).toBeCloseTo(6);
    });

    it('pays by the sum of tank levels only', () => {
        expect(coinsPerPortion([{ level: 1, xp: 0 }])).toBe(1);
        expect(coinsPerPortion([{ level: 5, xp: 0 }, { level: 2, xp: 0 }])).toBeCloseTo(1.6);
    });
});

describe('tank growth', () => {
    it('levels up when the experience is full and keeps the rest', () => {
        const tank = { level: 1, xp: 0 };
        expect(addXp(tank, xpToNextLevel(1) + 5, 1)).toBe(1);
        expect(tank).toEqual({ level: 2, xp: 5 });
    });

    it('can gain several levels at once', () => {
        const tank = { level: 1, xp: 0 };
        expect(addXp(tank, xpToNextLevel(1) + xpToNextLevel(2), 1)).toBe(2);
        expect(tank.level).toBe(3);
    });

    it('lets a newer tank catch up with the highest one', () => {
        const fresh = { level: 1, xp: 0 };
        addXp(fresh, 10, 4);
        expect(fresh.xp).toBe(40);
    });

    it('holds more fish as it grows, up to the frame-rate limit', () => {
        expect(fishCapacity(1)).toBe(4);
        expect(fishCapacity(100)).toBe(ECONOMY.capacityMax);
    });

    it('prices each new tank higher and stops at the limit', () => {
        expect(nextTankPrice(1)).toBe(ECONOMY.tankPriceFirst);
        expect(nextTankPrice(2)).toBeGreaterThan(ECONOMY.tankPriceFirst);
        expect(nextTankPrice(ECONOMY.tankMax)).toBeNull();
    });
});

describe('idle feed', () => {
    it('owes the idle rate for the time away, capped', () => {
        expect(idlePortions(0, HOUR)).toBeCloseTo(60 * ECONOMY.idlePerMinute);
        expect(idlePortions(0, 100 * HOUR)).toBeCloseTo(ECONOMY.offlineCapHours * 60 * ECONOMY.idlePerMinute);
    });

    it('gives nothing when the clock was turned back', () => {
        expect(idlePortions(HOUR, 0)).toBe(0);
    });

    it('shares the same total over the tanks that have fish', () => {
        expect(shareIdleFeed(90, [3, 0, 5])).toEqual([45, 0, 45]);
        expect(shareIdleFeed(90, [0, 0])).toEqual([0, 0]);
    });
});
