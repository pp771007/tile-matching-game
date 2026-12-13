import { describe, expect, it } from 'vitest';
import { ORB } from './board';
import { DEFAULT_SKIN, FEED_PACK, SPECIAL_FEEDS, STARTING_DECOR, SOLD_MODS, modPrice, STARTING_FISH, decorationById, decorationPrice, feedById, skinPrice, speciesById, speciesPrice } from './content';
import { ECONOMY, fishCapacity, xpToNextLevel } from './economy';
import { HALL_PARTS, hallPartPrice, partIndex } from './hall';
import { AWAY_REPORT_MIN_MS, Keeper, SAND_LEFT, SAND_RIGHT, freeSandSpot } from './keeper';
import { decorInDrawer, newGame, sanitizeProgress } from './progress';

const NOW = 1_700_000_000_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** A player past the tutorial: its gifts in the tank. */
const keeper = () => {
    const k = new Keeper(newGame(NOW));
    k.skipTutorial();
    return k;
};

describe('naming and ordering tanks', () => {
    it('names a new tank as typed, or by its number when left blank', () => {
        const k = keeper();
        k.progress.coins = 1_000_000;
        k.buyTank('reef', '  小琉球  ', []);
        k.buyTank('reef', '', []);
        expect(k.progress.tanks.map((t) => t.name)).toEqual(['魚缸 1', '小琉球', '魚缸 3']);
    });

    it('keeps a renamed tank to eight characters, and its old name when the new one is blank', () => {
        const k = keeper();
        k.renameTank(0, '我的第一個珊瑚礁大魚缸');
        expect(k.tank.name).toBe('我的第一個珊瑚礁');
        k.renameTank(0, '   ');
        expect(k.tank.name).toBe('我的第一個珊瑚礁');
    });

    it('moves a tank and keeps the one on screen on screen', () => {
        const k = keeper();
        k.progress.coins = 1_000_000;
        k.buyTank('reef', 'B', []);
        k.buyTank('reef', 'C', []);
        k.switchTank(0, []);
        k.moveTank(0, 2);
        expect(k.progress.tanks.map((t) => t.name)).toEqual(['B', 'C', '魚缸 1']);
        expect(k.tank.name).toBe('魚缸 1');
        expect(k.progress.currentTank).toBe(2);
    });
});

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
        k.progress.tanks.push({ name: 'B', theme: 'reef', level: 1, xp: 0, fish: ['shark'], pellets: [], decor: [], mods: {} });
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
        expect(k.buyTank('reef', '', [])).toBeNull();
        k.progress.coins = price;
        expect(k.buyTank('reef', '', [])).toBe(1);
        expect(k.progress.coins).toBe(0);
        expect(k.tank).toMatchObject({ level: 1, fish: ['shark'], decor: [] });
        expect(k.progress.waiting).toEqual([]);
    });

    it('feed left in a tank stays there, idle feed included, until it is back on screen', () => {
        const k = keeper();
        k.progress.tanks.push({ name: 'B', theme: 'reef', level: 1, xp: 0, fish: [], pellets: [], decor: [], mods: {} });
        k.accrueIdle(MINUTE);
        const waiting = k.idleWaiting;
        k.switchTank(1, [3]);
        expect(k.progress.tanks[0].pellets).toEqual([3, waiting]);
        expect(k.idleWaiting).toBe(0);
        k.switchTank(0, []);
        expect(k.tank.pellets).toEqual([3, waiting]);
    });
});

const NOON = new Date(2026, 0, 1, 12);

describe('unlocks', () => {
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

describe('special feed', () => {
    it('comes in packs, is scattered a pellet at a time, and undo takes the pack back', () => {
        const k = keeper();
        k.progress.coins = 1000;
        const pack = k.buyFeed('star')!;
        expect(k.progress.feeds.star).toBe(FEED_PACK);
        expect(k.useFeed('star')).toBe(true);
        expect(k.progress.feeds.star).toBe(FEED_PACK - 1);
        k.undo(pack);
        expect(k.progress.coins).toBe(1000);
        expect(k.progress.feeds.star).toBe(0);
        expect(k.useFeed('star')).toBe(false);
    });

    it('moon feed brings the anglerfish', () => {
        const k = keeper();
        k.progress.coins = feedById('moon')!.price;
        k.buyFeed('moon');
        expect(k.claimUnlocks(NOON).map((g) => g.id)).toEqual([]);
        k.useFeed('moon');
        expect(k.claimUnlocks(NOON).map((g) => g.id)).toEqual(['anglerfish']);
    });
});

describe('orb skins', () => {
    it('are bought once, worn at once, and survive a reload', () => {
        const k = keeper();
        k.progress.coins = skinPrice('jelly');
        expect(k.buySkin('jelly')).toBe(true);
        expect(k.progress.coins).toBe(0);
        expect(k.progress.settings.orbSkin).toBe('jelly');
        expect(k.buySkin('jelly')).toBe(false);
        expect(k.buySkin(DEFAULT_SKIN)).toBe(false);
        const back = sanitizeProgress(JSON.parse(JSON.stringify(k.progress)), NOW)!;
        expect(back.skins).toEqual(['jelly']);
        expect(back.settings.orbSkin).toBe('jelly');
    });

    it('a skin in use that is not owned falls back to the default', () => {
        const k = keeper();
        const raw = { ...JSON.parse(JSON.stringify(k.progress)), settings: { ...k.progress.settings, orbSkin: 'gem' } };
        expect(sanitizeProgress(raw, NOW)!.settings.orbSkin).toBe(DEFAULT_SKIN);
    });
});

describe('tank mods', () => {
    it('go on the tank on screen, can be worn on another tank, and undo puts the old one back', () => {
        const k = keeper();
        k.progress.coins = 100_000;
        k.buyMod('whiteSand');
        const second = k.buyMod('pinkSand')!;
        expect(k.tank.mods.sand).toBe('pinkSand');
        k.undo(second);
        expect(k.tank.mods.sand).toBe('whiteSand');
        expect(k.progress.mods).toEqual(['whiteSand']);
        expect(k.wearMod('sand', 'pinkSand')).toBe(false);
        expect(k.wearMod('back', 'whiteSand')).toBe(false);
        expect(k.wearMod('sand', null)).toBe(true);
        expect(k.tank.mods.sand).toBeUndefined();
    });

    it('a mod on a tank that is not owned comes off on load', () => {
        const k = keeper();
        k.tank.mods.back = 'kelp';
        expect(sanitizeProgress(JSON.parse(JSON.stringify(k.progress)), NOW)!.tanks[0].mods).toEqual({});
    });

    it('cost 300 × 1.5^i in order', () => {
        expect(SOLD_MODS.map(modPrice).slice(0, 3)).toEqual([300, 450, 680]);
    });
});

describe('the aquarium hall', () => {
    /** A keeper with the first `parts` parts built. */
    const built = (parts: number) => {
        const k = keeper();
        k.progress.hall = { built: parts, paid: 0 };
        return k;
    };

    it('parts cost 20,000 × 1.6^i, rounded like every price', () => {
        expect([0, 1, 2].map(hallPartPrice)).toEqual([20000, 32000, 51000]);
    });

    it('takes any amount; a full part is built and the rest runs on into the next', () => {
        const k = keeper();
        k.progress.coins = 30000;
        expect(k.investInHall(5000)).toEqual([]);
        expect(k.progress.hall).toEqual({ built: 0, paid: 5000 });
        expect(k.investInHall(25000).map((p) => p.id)).toEqual(['entrance']);
        expect(k.progress.hall).toEqual({ built: 1, paid: 10000 });
        expect(k.progress.coins).toBe(0);
    });

    it('never takes more than the player has, nor anything once every part is built', () => {
        const k = keeper();
        k.progress.coins = 100;
        k.investInHall(5000);
        expect(k.progress.hall.paid).toBe(100);
        const done = built(HALL_PARTS.length);
        done.progress.coins = 5000;
        expect(done.investInHall(5000)).toEqual([]);
        expect(done.progress.coins).toBe(5000);
    });

    it('a built part gives its keepsake, its theme, its light; the last one brings the winged whale', () => {
        const k = keeper();
        k.progress.coins = 1_000_000;
        expect(k.buyTank('jelly', '', [])).toBeNull();
        expect(k.wearMod('light', 'abyss')).toBe(false);
        k.progress.hall = { built: partIndex('dome') + 1, paid: 0 };
        expect(k.claimUnlocks(new Date(NOW)).map((g) => g.id)).toEqual(expect.arrayContaining(['hall_sign', 'giant_shell']));
        expect(k.wearMod('light', 'abyss')).toBe(true);
        expect(k.buyTank('jelly', '', [])).not.toBeNull();
        expect(k.progress.owned.winged_whale).toBeUndefined();
        k.progress.hall = { built: HALL_PARTS.length, paid: 0 };
        k.claimUnlocks(new Date(NOW));
        expect(k.progress.owned.winged_whale).toBe(1);
    });

    it('a theme, light or song the hall has not given yet comes off on load', () => {
        const k = built(HALL_PARTS.length);
        k.tank.theme = 'sunset';
        k.tank.mods.light = 'show';
        k.progress.settings.song = 'theater';
        const raw = JSON.parse(JSON.stringify(k.progress));
        raw.hall = { built: 0, paid: 0 };
        const loaded = sanitizeProgress(raw, NOW)!;
        expect(loaded.tanks[0].theme).toBe('reef');
        expect(loaded.tanks[0].mods).toEqual({});
        expect(loaded.settings.song).toBe('harbor');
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

describe('the 統計 page', () => {
    it('counts every coin fish earned, here and while away, and keeps it when coins are spent', () => {
        const k = keeper();
        const here = k.eat(5).coins;
        const away = k.settleAway(NOW + HOUR)!.coins;
        k.progress.coins = SPECIAL_FEEDS[0].price;
        expect(k.buyFeed(SPECIAL_FEEDS[0].id)).not.toBeNull();
        expect(k.progress.feats.earned).toBeCloseTo(here + away);
    });
});
