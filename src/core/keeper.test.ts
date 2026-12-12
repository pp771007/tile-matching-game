import { describe, expect, it } from 'vitest';
import { decorationById, decorationPrice, speciesById, speciesPrice } from './content';
import { ECONOMY, fishCapacity, xpToNextLevel } from './economy';
import { AWAY_REPORT_MIN_MS, Keeper, SAND_LEFT, SAND_RIGHT, freeSandSpot } from './keeper';
import { newGame } from './progress';

const NOW = 1_700_000_000_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const keeper = () => new Keeper(newGame(NOW));

describe('eating', () => {
    it('earns coins and experience in the tank on screen', () => {
        const k = keeper();
        const result = k.eat(5);
        expect(result.coins).toBe(5);
        expect(k.progress.coins).toBe(60 + 5);
        expect(k.tank.xp).toBe(5);
    });

    it('lets drawer fish swim in once the tank has grown', () => {
        const k = keeper();
        k.tank.fish = Array.from({ length: fishCapacity(1) }, () => 'clownfish');
        k.progress.owned = { clownfish: fishCapacity(1), shark: 1 }; // the shark was bought while the tank was full
        const result = k.eat(xpToNextLevel(1));
        expect(result.levelsGained).toBe(1);
        expect(result.joined).toEqual(['shark']);
        expect(k.tank.fish).toContain('shark');
    });
});

describe('idle feed while open', () => {
    it('gathers the idle rate for the tank on screen', () => {
        const k = keeper();
        k.accrueIdle(MINUTE);
        expect(k.takeIdle()).toBeCloseTo(ECONOMY.idlePerMinute);
        expect(k.idleWaiting).toBe(0);
    });

    it('keeps the other tanks’ share as feed to eat later', () => {
        const k = keeper();
        k.progress.tanks.push({ theme: 'reef', level: 1, xp: 0, fish: ['shark'], pellets: [], decor: [] });
        k.accrueIdle(MINUTE);
        expect(k.takeIdle()).toBeCloseTo(ECONOMY.idlePerMinute / 2);
        expect(k.progress.tanks[1].pellets).toEqual([ECONOMY.idlePerMinute / 2]);
    });

    it('records the waiting feed for the save without taking it, and the settlement eats it once', () => {
        const k = keeper();
        k.accrueIdle(MINUTE);
        const waiting = k.idleWaiting;
        k.syncPellets([2]);
        expect(k.tank.pellets).toEqual([2, waiting]);
        expect(k.idleWaiting).toBe(waiting);
        const report = k.settleAway(NOW + HOUR)!;
        expect(report.portions).toBeCloseTo(60 * ECONOMY.idlePerMinute + 2 + waiting);
        expect(k.idleWaiting).toBe(0);
    });
});

describe('coming back', () => {
    it('pays the capped idle feed plus leftover pellets', () => {
        const k = keeper();
        k.tank.pellets = [4, 6];
        const report = k.settleAway(NOW + 100 * HOUR)!;
        const idle = ECONOMY.offlineCapHours * 60 * ECONOMY.idlePerMinute;
        expect(report.portions).toBeCloseTo(idle + 10);
        expect(k.progress.coins).toBeCloseTo(60 + report.coins);
        expect(k.tank.pellets).toEqual([]);
        expect(k.progress.lastSeen).toBe(NOW + 100 * HOUR);
    });

    it('settles nothing for a short absence or a clock turned back', () => {
        const k = keeper();
        k.tank.pellets = [4];
        expect(k.settleAway(NOW + AWAY_REPORT_MIN_MS / 2)).toBeNull();
        expect(k.tank.pellets).toEqual([4]);
        expect(keeper().settleAway(NOW - HOUR)).toBeNull();
    });
});

describe('buying', () => {
    const sharkPrice = speciesPrice(speciesById('shark')!);

    it('refuses what the player cannot afford', () => {
        const k = keeper();
        expect(k.buy('fish', 'shark')).toBeNull();
        expect(k.progress.coins).toBe(60);
    });

    it('puts the fish in the tank, and undo takes it all back', () => {
        const k = keeper();
        k.progress.coins = sharkPrice;
        const purchase = k.buy('fish', 'shark')!;
        expect(purchase.placedIn).toBe(0);
        expect(k.tank.fish).toContain('shark');
        k.undo(purchase);
        expect(k.progress.coins).toBe(sharkPrice);
        expect(k.progress.owned.shark).toBe(0);
        expect(k.tank.fish).not.toContain('shark');
    });

    it('sends the fish to the drawer when the tank is full', () => {
        const k = keeper();
        k.tank.fish = Array.from({ length: fishCapacity(1) }, () => 'clownfish');
        k.progress.coins = sharkPrice;
        expect(k.buy('fish', 'shark')!.placedIn).toBeNull();
        expect(k.progress.owned.shark).toBe(1);
    });

    it('sets a decoration on the emptiest sand, and undo takes it back', () => {
        const k = keeper();
        const rock = decorationById('rock')!;
        k.progress.coins = decorationPrice(rock);
        k.tank.decor = [{ id: 'seaweed', x: SAND_LEFT }];
        const purchase = k.buy('decor', 'rock')!;
        expect(k.tank.decor.at(-1)).toEqual({ id: 'rock', x: SAND_RIGHT });
        expect(k.progress.coins).toBe(0);
        k.undo(purchase);
        expect(k.tank.decor).toEqual([{ id: 'seaweed', x: SAND_LEFT }]);
        expect(k.progress.coins).toBe(decorationPrice(rock));
    });
});

describe('freeSandSpot', () => {
    it('spreads decorations out instead of piling them up', () => {
        expect(freeSandSpot([])).toBeCloseTo((SAND_LEFT + SAND_RIGHT) / 2);
        expect(freeSandSpot([0.12, 0.3, 0.7])).toBeCloseTo(0.5);
    });
});
