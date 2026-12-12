import { describe, expect, it } from 'vitest';
import { ORB } from './board';
import { STARTING_DECOR, STARTING_FISH, decorationById, decorationPrice, speciesById, speciesPrice } from './content';
import { ECONOMY, fishCapacity, xpToNextLevel } from './economy';
import { AWAY_REPORT_MIN_MS, Keeper, SAND_LEFT, SAND_RIGHT, freeSandSpot } from './keeper';
import { decorInDrawer, newGame } from './progress';

const NOW = 1_700_000_000_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** A player past the tutorial: its gifts in the tank. */
const keeper = () => {
    const k = new Keeper(newGame(NOW));
    k.skipTutorial();
    return k;
};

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
        k.progress.owned = { clownfish: fishCapacity(1), shark: 1 };
        k.progress.waiting = ['shark']; // bought while the tank was full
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
        k.tank.decor = [{ id: 'seaweed', x: SAND_LEFT, flip: false }];
        const purchase = k.buy('decor', 'rock')!;
        expect(k.tank.decor.find((d) => d.id === 'rock')).toEqual({ id: 'rock', x: SAND_RIGHT, flip: false });
        expect(k.progress.coins).toBe(0);
        k.undo(purchase);
        expect(k.tank.decor).toEqual([{ id: 'seaweed', x: SAND_LEFT, flip: false }]);
        expect(k.progress.coins).toBe(decorationPrice(rock));
    });
});

describe('arranging', () => {
    it('a fish put away stays in the drawer when the tank grows', () => {
        const k = keeper();
        expect(k.storeFish('clownfish')).toBe(true);
        expect(k.eat(xpToNextLevel(1)).joined).toEqual([]);
        expect(k.tank.fish).not.toContain('clownfish');
        expect(k.placeFish('clownfish')).toBe(true);
        expect(k.placeFish('clownfish')).toBe(false);
    });

    it('a fish bought into a full tank waits, and placing it by hand ends the wait', () => {
        const k = keeper();
        k.tank.fish = Array.from({ length: fishCapacity(1) }, () => 'clownfish');
        k.progress.owned.clownfish = fishCapacity(1);
        k.progress.coins = speciesPrice(speciesById('shark')!);
        k.buy('fish', 'shark');
        expect(k.progress.waiting).toEqual(['shark']);
        expect(k.placeFish('shark')).toBe(false);
        k.storeFish('clownfish');
        expect(k.placeFish('shark')).toBe(true);
        expect(k.progress.waiting).toEqual([]);
    });

    it('decorations go on the sand from the drawer, flip, change layer and go back', () => {
        const k = keeper();
        const seaweed = k.tank.decor.find((d) => d.id === 'seaweed')!;
        const rock = k.tank.decor.find((d) => d.id === 'rock')!;
        expect(k.placeDecor('rock', 0.5)).toBeNull();
        expect(k.storeDecor(rock)).toBe(true);
        const again = k.placeDecor('rock', 2)!;
        expect(again.x).toBe(SAND_RIGHT);
        // The bigger rock goes behind the seaweed.
        expect(k.tank.decor).toEqual([again, seaweed]);
        expect(k.layerDecor(again, -1)).toBe(false);
        expect(k.layerDecor(again, 1)).toBe(true);
        expect(k.tank.decor).toEqual([seaweed, again]);
        k.flipDecor(again);
        expect(again.flip).toBe(true);
    });
});

describe('more tanks', () => {
    it('a new tank costs coins, starts empty and on screen, and fish waiting for room swim in', () => {
        const k = keeper();
        k.progress.waiting = ['shark'];
        k.progress.owned.shark = 1;
        const price = k.nextTankPrice!;
        expect(price).toBe(ECONOMY.tankPriceFirst);
        k.progress.coins = price - 1;
        expect(k.buyTank('reef', [])).toBeNull();
        k.progress.coins = price;
        expect(k.buyTank('reef', [])).toBe(1);
        expect(k.progress.coins).toBe(0);
        expect(k.tank).toMatchObject({ level: 1, fish: ['shark'], decor: [] });
        expect(k.progress.waiting).toEqual([]);
    });

    it('feed left in a tank stays there, idle feed included, until it is back on screen', () => {
        const k = keeper();
        k.progress.tanks.push({ theme: 'reef', level: 1, xp: 0, fish: [], pellets: [], decor: [] });
        k.accrueIdle(MINUTE);
        const waiting = k.idleWaiting;
        k.switchTank(1, [3]);
        expect(k.progress.tanks[0].pellets).toEqual([3, waiting]);
        expect(k.idleWaiting).toBe(0);
        k.switchTank(0, []);
        expect(k.tank.pellets).toEqual([3, waiting]);
    });
});

describe('unlocks', () => {
    const NOON = new Date(2026, 0, 1, 12);
    const EVENING = new Date(2026, 0, 1, 20);

    it('a feat by hand brings the creature: the first one swims in free, once, and it joins the shop', () => {
        const k = keeper();
        k.progress.coins = speciesPrice(speciesById('lionfish')!);
        expect(k.buy('fish', 'lionfish')).toBeNull();
        k.recordClear(7, 3, ORB.red);
        expect(k.claimUnlocks(NOON)).toEqual([]);
        k.recordClear(8, 3, ORB.red);
        expect(k.claimUnlocks(NOON)).toEqual([{ kind: 'fish', id: 'lionfish', placedIn: 0 }]);
        expect(k.tank.fish).toContain('lionfish');
        expect(k.progress.unseen).toEqual(['fish:lionfish']);
        expect(k.claimUnlocks(NOON)).toEqual([]);
        expect(k.buy('fish', 'lionfish')).not.toBeNull();
        k.seeUnlocks();
        expect(k.progress.unseen).toEqual([]);
    });

    it('the night fish comes only at night; a tapped chest gives a decoration on the sand', () => {
        const k = keeper();
        expect(k.claimUnlocks(NOON)).toEqual([]);
        expect(k.claimUnlocks(EVENING).map((g) => g.id)).toEqual(['lanternfish']);
        for (let i = 0; i < 10; i++) k.recordTap('decor', 'treasure_chest');
        const [gift] = k.claimUnlocks(NOON);
        expect(gift).toMatchObject({ kind: 'decor', id: 'pearl_clam' });
        expect(k.tank.decor.map((d) => d.id)).toContain('pearl_clam');
    });

    it('something already owned stays in the shop and is not given again', () => {
        const k = keeper();
        k.progress.owned.dolphin = 1;
        k.tank.level = 6;
        expect(k.claimUnlocks(NOON)).toEqual([]);
        expect(k.progress.owned.dolphin).toBe(1);
        expect(k.progress.unlocked).toContain('fish:dolphin');
    });
});

describe('the tutorial', () => {
    it('gives each gift once: a fish swims in, a decoration waits in the drawer', () => {
        const k = new Keeper(newGame(NOW));
        expect(k.tank.fish).toEqual([]);
        expect(k.giveStarter('fish', 'clownfish')).toBe(true);
        expect(k.giveStarter('fish', 'clownfish')).toBe(false);
        expect(k.giveStarter('decor', 'seaweed')).toBe(true);
        expect(k.tank.fish).toEqual(['clownfish']);
        expect(k.tank.decor).toEqual([]);
        expect(decorInDrawer(k.progress, 'seaweed')).toBe(1);
    });

    it('skipping hands over every gift that is left, decorations on the sand', () => {
        const k = new Keeper(newGame(NOW));
        k.giveStarter('fish', 'clownfish');
        k.skipTutorial();
        expect([...k.tank.fish].sort()).toEqual([...STARTING_FISH].sort());
        expect(k.tank.decor.map((d) => d.id).sort()).toEqual([...STARTING_DECOR].sort());
        expect(k.progress.owned.clownfish).toBe(1);
        expect(k.progress.tutorial).toBe('done');
    });
});

describe('freeSandSpot', () => {
    it('spreads decorations out instead of piling them up', () => {
        expect(freeSandSpot([])).toBeCloseTo((SAND_LEFT + SAND_RIGHT) / 2);
        expect(freeSandSpot([0.12, 0.3, 0.7])).toBeCloseTo(0.5);
    });
});
