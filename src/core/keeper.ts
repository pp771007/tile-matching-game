// Applies the money and growth rules to a player's progress. No drawing and no storage:
// the scene calls in when something happens on screen and saves `progress` afterwards.

import {
    DEFAULT_SKIN,
    FEED_PACK,
    type FeedId,
    type ModSlot,
    type OrbSkin,
    modById,
    modPrice,
    skinPrice,
    STARTING_DECOR,
    STARTING_FISH,
    type ShopKind,
    type TankTheme,
    decorationById,
    decorationPrice,
    feedById,
    speciesPrice,
    speciesById,
} from './content';
import { type HallPart, invest, openThemes, ownsMod } from './hall';
import { ECONOMY, addXp, canAfford, coinsPerPortion, fishCapacity, idlePortions, nextTankPrice, shareIdleFeed } from './economy';
import type { Color } from './board';
import { type PlacedDecor, type Progress, type TankState, cleanTankName, decorInDrawer, defaultTankName, inDrawer, itemKey } from './progress';
import { dueUnlocks, inShop } from './unlocks';

const MS_PER_MINUTE = 60_000;
/** Shorter absences than this end without a "while you were away" report. */
export const AWAY_REPORT_MIN_MS = MS_PER_MINUTE;

export interface EatResult {
    coins: number;
    levelsGained: number;
    /** Species that came out of the drawer because the tank grew. */
    joined: string[];
}

export interface AwayReport {
    awayMs: number;
    portions: number;
    coins: number;
}

export type { ShopKind } from './content';

/** The first of something that just unlocked, given free and put where a purchase would go. */
export type Gift =
    | { kind: 'fish'; id: string; placedIn: number | null }
    | { kind: 'decor'; id: string; placed: PlacedDecor };

/** Anything the shop sells piece by piece: what goes into a tank, a pack of special feed, or a tank mod. */
export type Purchase = TankPurchase | { kind: 'feed'; id: FeedId; price: number } | ModPurchase;

/** A tank mod, put straight on the tank on screen. */
export interface ModPurchase {
    kind: 'mod';
    id: string;
    price: number;
    tank: number;
    /** What the slot had before, put back by undo. */
    was: string | undefined;
}

/** A fish or a decoration: it goes into a tank. */
export type TankPurchase =
    | {
          kind: 'fish';
          id: string;
          price: number;
          /** Tank the new fish swam into, or null when it went to the drawer (tank full). */
          placedIn: number | null;
      }
    | {
          kind: 'decor';
          id: string;
          price: number;
          placedIn: number;
          /** The very decoration set down, so undo takes that one away. */
          placed: PlacedDecor;
      };

/**
 * Where on the sand a decoration may stand, as shares of the tank width. The right end stays
 * clear: the shop and auto-play buttons sit over it.
 */
export const SAND_LEFT = 0.08;
export const SAND_RIGHT = 0.8;

/** The spot on the sand farthest from every decoration already there: either end, or midway between two. */
export function freeSandSpot(taken: readonly number[]): number {
    if (taken.length === 0) return (SAND_LEFT + SAND_RIGHT) / 2;
    const xs = [...taken].sort((a, b) => a - b);
    const candidates = [SAND_LEFT, SAND_RIGHT, ...xs.slice(1).map((x, i) => (x + xs[i]) / 2)];
    const room = (x: number) => Math.min(...xs.map((t) => Math.abs(t - x)));
    return candidates.reduce((best, x) => (room(x) > room(best) ? x : best));
}

export class Keeper {
    /** The on-screen tank's share of idle feed, not yet dropped into it. */
    private idleBudget = 0;

    constructor(readonly progress: Progress) {}

    get tank(): TankState {
        return this.progress.tanks[this.progress.currentTank];
    }

    private highestLevel() {
        return Math.max(...this.progress.tanks.map((t) => t.level));
    }

    /** A fish in the tank on screen ate a pellet: the coins and experience are earned now. */
    eat(portions: number): EatResult {
        const coins = portions * coinsPerPortion(this.progress.tanks);
        this.earn(coins);
        const levelsGained = addXp(this.tank, portions, this.highestLevel());
        const joined = levelsGained > 0 ? this.fillFromDrawer(this.tank) : [];
        return { coins, levelsGained, joined };
    }

    /** Moves fish waiting for room into a tank that has some, first bought first. */
    private fillFromDrawer(tank: TankState): string[] {
        const room = Math.max(0, fishCapacity(tank.level) - tank.fish.length);
        const joined = this.progress.waiting.splice(0, room);
        tank.fish.push(...joined);
        return joined;
    }

    /**
     * Idle feed while the game is open, shared by every tank with fish. The on-screen tank's share
     * waits in a budget for the scene to drop; other tanks keep theirs as a pellet to eat later.
     */
    accrueIdle(ms: number) {
        const portions = (ms / MS_PER_MINUTE) * ECONOMY.idlePerMinute;
        const shares = shareIdleFeed(portions, this.progress.tanks.map((t) => t.fish.length));
        shares.forEach((share, i) => {
            if (share === 0) return;
            if (i === this.progress.currentTank) {
                this.idleBudget += share;
                return;
            }
            const pellets = this.progress.tanks[i].pellets;
            if (pellets.length === 0) pellets.push(share);
            else pellets[pellets.length - 1] += share;
        });
    }

    get idleWaiting(): number {
        return this.idleBudget;
    }

    /** Hands over the idle feed gathered so far, to drop as a pellet. */
    takeIdle(): number {
        const portions = this.idleBudget;
        this.idleBudget = 0;
        return portions;
    }

    /**
     * Records the feed of the tank on screen for the save: the pellets lying in it, plus the idle
     * feed still waiting to fall. Only a record: the waiting feed still falls in from the top later.
     */
    syncPellets(onScreen: readonly number[]) {
        this.tank.pellets = [...onScreen, ...(this.idleBudget > 0 ? [this.idleBudget] : [])];
    }

    /**
     * Settles the time since the game last ran: idle feed for that time plus every pellet left
     * in a tank with fish counts as eaten. A short absence (a glance at another tab) settles
     * nothing and returns null, so the feed on screen stays where it was. Call syncPellets first:
     * the idle feed still waiting is eaten as part of the recorded pellets.
     */
    settleAway(now: number): AwayReport | null {
        const awayMs = Math.max(0, now - this.progress.lastSeen);
        if (awayMs < AWAY_REPORT_MIN_MS) {
            this.progress.lastSeen = Math.max(this.progress.lastSeen, now);
            return null;
        }
        const idle = shareIdleFeed(idlePortions(this.progress.lastSeen, now), this.progress.tanks.map((t) => t.fish.length));
        this.progress.lastSeen = now;
        const rate = coinsPerPortion(this.progress.tanks);
        const highest = this.highestLevel();
        let portions = 0;
        this.progress.tanks.forEach((tank, i) => {
            const eaten = idle[i] + (tank.fish.length > 0 ? tank.pellets.reduce((a, b) => a + b, 0) : 0);
            if (eaten === 0) return;
            if (tank.fish.length > 0) {
                tank.pellets = [];
                if (i === this.progress.currentTank) this.idleBudget = 0;
            }
            if (addXp(tank, eaten, highest) > 0) this.fillFromDrawer(tank);
            portions += eaten;
        });
        const coins = portions * rate;
        this.earn(coins);
        return { awayMs, portions, coins };
    }

    private earn(coins: number) {
        this.progress.coins += coins;
        this.progress.feats.earned += coins;
    }

    /** Time the game was played, frame by frame. */
    playFor(ms: number) {
        this.progress.feats.playMs += ms;
    }

    markSeen(now: number) {
        this.progress.lastSeen = now;
    }

    // ---- unlocks (docs/core-design.md「解鎖條件」) ------------------------

    /** A group the player cleared by hand; auto-play's moves are not recorded. */
    recordClear(combo: number, orbs: number, color: Color) {
        const f = this.progress.feats;
        f.bestCombo = Math.max(f.bestCombo, combo);
        f.bestGroup = Math.max(f.bestGroup, orbs);
        f.cleared[color] += orbs;
    }

    recordTap(kind: ShopKind, id: string) {
        const key = itemKey(kind, id);
        this.progress.feats.taps[key] = (this.progress.feats.taps[key] ?? 0) + 1;
    }

    /**
     * Gives the first of each thing whose condition has come true, into the tank on screen like a
     * purchase. Something the player already owns just stays in the shop, with nothing to give.
     */
    claimUnlocks(now: Date): Gift[] {
        const p = this.progress;
        const gifts: Gift[] = [];
        for (const { kind, id } of dueUnlocks(p, now)) {
            const key = itemKey(kind, id);
            p.unlocked.push(key);
            const owned = kind === 'fish' ? p.owned : p.ownedDecor;
            if ((owned[id] ?? 0) > 0) continue;
            owned[id] = 1;
            p.unseen.push(key);
            if (kind === 'fish') {
                const fits = this.hasRoom(this.tank);
                if (fits) this.tank.fish.push(id);
                else p.waiting.push(id);
                gifts.push({ kind, id, placedIn: fits ? p.currentTank : null });
            } else {
                const placed = { id, x: freeSandSpot(this.tank.decor.map((d) => d.x)), flip: false };
                insertBySize(this.tank.decor, placed);
                gifts.push({ kind, id, placed });
            }
        }
        return gifts;
    }

    /** The shop was opened: what unlocked has been seen. */
    seeUnlocks() {
        this.progress.unseen = [];
    }

    // ---- the new-player tutorial (docs/core-design.md「新手教學」) ----------

    /** A gift of the tutorial, given once: a fish swims into the tank, a decoration waits in the drawer to be placed. */
    giveStarter(kind: ShopKind, id: string): boolean {
        const p = this.progress;
        const owned = kind === 'fish' ? p.owned : p.ownedDecor;
        if ((owned[id] ?? 0) > 0) return false;
        owned[id] = 1;
        if (kind === 'fish') {
            if (this.hasRoom(this.tank)) this.tank.fish.push(id);
            else p.waiting.push(id);
        }
        return true;
    }

    /** Skipping hands over every gift, the decorations already standing on the sand. */
    skipTutorial() {
        for (const id of STARTING_FISH) this.giveStarter('fish', id);
        for (const id of STARTING_DECOR) {
            this.giveStarter('decor', id);
            if (decorInDrawer(this.progress, id) > 0) {
                insertBySize(this.tank.decor, { id, x: freeSandSpot(this.tank.decor.map((d) => d.x)), flip: false });
            }
        }
        this.progress.tutorial = 'done';
    }

    // ---- tanks (docs/core-design.md「缸」) -------------------------------

    /**
     * Puts another tank on screen. `onScreen` is the feed lying in the one being left: it stays
     * there as pellets, with the idle feed that had not fallen yet, to be eaten when it is back.
     */
    switchTank(index: number, onScreen: readonly number[]) {
        if (index < 0 || index >= this.progress.tanks.length) throw new Error(`no tank ${index}`);
        this.syncPellets(onScreen);
        this.idleBudget = 0;
        this.progress.currentTank = index;
    }

    renameTank(index: number, name: string) {
        const tank = this.progress.tanks[index];
        tank.name = cleanTankName(name, tank.name);
    }

    /** Moves tank `from` to place `to`; the tank on screen stays on screen. */
    moveTank(from: number, to: number) {
        const tanks = this.progress.tanks;
        if (from < 0 || from >= tanks.length || to < 0 || to >= tanks.length) throw new Error(`no move ${from} → ${to}`);
        const current = tanks[this.progress.currentTank];
        const [moved] = tanks.splice(from, 1);
        tanks.splice(to, 0, moved);
        this.progress.currentTank = tanks.indexOf(current);
    }

    /** What the next tank costs, or null when every tank there can be is owned. */
    get nextTankPrice(): number | null {
        return nextTankPrice(this.progress.tanks.length);
    }

    /**
     * Buys a new, empty tank of this theme and puts it on screen. Fish waiting for room swim into it.
     * Returns the new tank's index, or null when it cannot be afforded or there are already as many as can be.
     */
    buyTank(theme: TankTheme, name: string, onScreen: readonly number[]): number | null {
        const price = this.nextTankPrice;
        if (price === null || !canAfford(this.progress.coins, price) || !openThemes(this.progress.hall).includes(theme)) return null;
        this.progress.coins -= price;
        const tank: TankState = {
            name: cleanTankName(name, defaultTankName(this.progress.tanks.length + 1)),
            theme,
            level: 1,
            xp: 0,
            fish: [],
            pellets: [],
            decor: [],
            mods: {},
        };
        this.progress.tanks.push(tank);
        this.fillFromDrawer(tank);
        this.switchTank(this.progress.tanks.length - 1, onScreen);
        return this.progress.currentTank;
    }

    /**
     * Buys one fish or decoration, into the tank on screen: a fish swims in (or waits in the
     * drawer when the tank is full), a decoration stands on the emptiest stretch of sand.
     */
    buy(kind: ShopKind, id: string): TankPurchase | null {
        if (!inShop(this.progress, kind, id)) return null;
        return kind === 'fish' ? this.buyFish(id) : this.buyDecor(id);
    }

    private buyFish(id: string): TankPurchase | null {
        const species = speciesById(id);
        if (!species) throw new Error(`unknown species ${id}`);
        const price = speciesPrice(species);
        if (!canAfford(this.progress.coins, price)) return null;
        this.progress.coins -= price;
        this.progress.owned[id] = (this.progress.owned[id] ?? 0) + 1;
        const tank = this.tank;
        const fits = this.hasRoom(tank);
        if (fits) tank.fish.push(id);
        else this.progress.waiting.push(id);
        return { kind: 'fish', id, price, placedIn: fits ? this.progress.currentTank : null };
    }

    private hasRoom(tank: TankState) {
        return tank.fish.length < fishCapacity(tank.level);
    }

    private buyDecor(id: string): TankPurchase | null {
        const decoration = decorationById(id);
        if (!decoration) throw new Error(`unknown decoration ${id}`);
        const price = decorationPrice(decoration);
        if (!canAfford(this.progress.coins, price)) return null;
        this.progress.coins -= price;
        this.progress.ownedDecor[id] = (this.progress.ownedDecor[id] ?? 0) + 1;
        const placed = { id, x: freeSandSpot(this.tank.decor.map((d) => d.x)), flip: false };
        insertBySize(this.tank.decor, placed);
        return { kind: 'decor', id, price, placedIn: this.progress.currentTank, placed };
    }

    /** An orb skin, for good, put on the board at once. No undo: the confirm sheet came first. */
    buySkin(skin: OrbSkin): boolean {
        const p = this.progress;
        const price = skinPrice(skin);
        if (skin === DEFAULT_SKIN || p.skins.includes(skin) || !canAfford(p.coins, price)) return false;
        p.coins -= price;
        p.skins.push(skin);
        p.settings.orbSkin = skin;
        return true;
    }

    /** A tank mod, for good, put on the tank on screen at once. */
    buyMod(id: string): ModPurchase | null {
        const mod = modById(id);
        if (!mod) throw new Error(`unknown mod ${id}`);
        const p = this.progress;
        const price = modPrice(mod);
        if (mod.hall || p.mods.includes(id) || !canAfford(p.coins, price)) return null;
        p.coins -= price;
        p.mods.push(id);
        const was = this.tank.mods[mod.slot];
        this.tank.mods[mod.slot] = id;
        return { kind: 'mod', id, price, tank: p.currentTank, was };
    }

    /** Puts an owned mod on the tank on screen, or with null takes the slot back to the theme's own. */
    wearMod(slot: ModSlot, id: string | null): boolean {
        if (id === null) {
            delete this.tank.mods[slot];
            return true;
        }
        const mod = modById(id);
        if (!mod || mod.slot !== slot || !ownsMod(this.progress.mods, this.progress.hall, mod)) return false;
        this.tank.mods[slot] = id;
        return true;
    }

    /** Gives the tank on screen another open theme: its own pictures, with its mods still on top. */
    setTheme(theme: TankTheme): boolean {
        if (!openThemes(this.progress.hall).includes(theme)) return false;
        this.tank.theme = theme;
        return true;
    }

    // ---- the aquarium hall (docs/core-design.md「海洋館」) ---------------

    /** Puts coins into the hall; returns the parts that this finished. Their gifts come with claimUnlocks. */
    investInHall(coins: number): HallPart[] {
        const p = this.progress;
        const { taken, finished } = invest(p.hall, Math.min(coins, p.coins));
        p.coins -= taken;
        return finished;
    }

    /** A pack of special feed. */
    buyFeed(id: FeedId): Purchase | null {
        const feed = feedById(id);
        if (!feed) throw new Error(`unknown feed ${id}`);
        if (!canAfford(this.progress.coins, feed.price)) return null;
        this.progress.coins -= feed.price;
        this.progress.feeds[id] = (this.progress.feeds[id] ?? 0) + FEED_PACK;
        return { kind: 'feed', id, price: feed.price };
    }

    /** Scatters one special pellet; false when none is left. */
    useFeed(id: FeedId): boolean {
        const p = this.progress;
        if ((p.feeds[id] ?? 0) <= 0) return false;
        p.feeds[id]!--;
        p.feats.fed[id] = (p.feats.fed[id] ?? 0) + 1;
        return true;
    }

    /** Takes a purchase back: the coins return and the fish, decoration or feed leaves. */
    undo(purchase: Purchase) {
        this.progress.coins += purchase.price;
        if (purchase.kind === 'feed') {
            this.progress.feeds[purchase.id] = Math.max(0, (this.progress.feeds[purchase.id] ?? 0) - FEED_PACK);
            return;
        }
        if (purchase.kind === 'mod') {
            removeLast(this.progress.mods, purchase.id);
            const slot = modById(purchase.id)!.slot;
            const mods = this.progress.tanks[purchase.tank].mods;
            if (purchase.was) mods[slot] = purchase.was;
            else delete mods[slot];
            return;
        }
        if (purchase.kind === 'decor') {
            this.progress.ownedDecor[purchase.id]--;
            const decor = this.progress.tanks[purchase.placedIn].decor;
            const at = decor.indexOf(purchase.placed);
            if (at >= 0) decor.splice(at, 1);
            return;
        }
        this.progress.owned[purchase.id]--;
        const placed = purchase.placedIn === null ? null : this.progress.tanks[purchase.placedIn];
        const at = placed ? placed.fish.lastIndexOf(purchase.id) : -1;
        if (placed && at >= 0) placed.fish.splice(at, 1);
        else removeLast(this.progress.waiting, purchase.id);
    }

    // ---- arranging (docs/core-design.md「布置」) ------------------------

    /** Puts one fish of this species from the drawer into the tank on screen. False when none is left or the tank is full. */
    placeFish(id: string): boolean {
        if (inDrawer(this.progress, id) <= 0 || !this.hasRoom(this.tank)) return false;
        this.tank.fish.push(id);
        removeLast(this.progress.waiting, id);
        return true;
    }

    /** Takes one fish of this species out of the tank on screen into the drawer, where it stays. */
    storeFish(id: string): boolean {
        return removeLast(this.tank.fish, id);
    }

    /** Sets one decoration from the drawer on the sand of the tank on screen. */
    placeDecor(id: string, x: number): PlacedDecor | null {
        if (decorInDrawer(this.progress, id) <= 0) return null;
        const placed = { id, x: sandX(x), flip: false };
        insertBySize(this.tank.decor, placed);
        return placed;
    }

    moveDecor(placed: PlacedDecor, x: number) {
        placed.x = sandX(x);
    }

    flipDecor(placed: PlacedDecor) {
        placed.flip = !placed.flip;
    }

    /** Moves a decoration one step toward the front (+1) or the back (−1). False when it is already there. */
    layerDecor(placed: PlacedDecor, step: 1 | -1): boolean {
        const decor = this.tank.decor;
        const at = decor.indexOf(placed);
        const to = at + step;
        if (at < 0 || to < 0 || to >= decor.length) return false;
        [decor[at], decor[to]] = [decor[to], decor[at]];
        return true;
    }

    storeDecor(placed: PlacedDecor): boolean {
        const at = this.tank.decor.indexOf(placed);
        if (at < 0) return false;
        this.tank.decor.splice(at, 1);
        return true;
    }
}

/**
 * A new decoration goes behind every smaller one, so a ship never hides a shell. The player can
 * change the order afterwards (layerDecor).
 */
function insertBySize(decor: PlacedDecor[], placed: PlacedDecor) {
    const size = (d: PlacedDecor) => decorationById(d.id)!.size;
    const at = decor.findIndex((d) => size(d) < size(placed));
    decor.splice(at < 0 ? decor.length : at, 0, placed);
}

/** Decorations stand only where the sand is open (SAND_LEFT..SAND_RIGHT). */
const sandX = (x: number) => Math.min(SAND_RIGHT, Math.max(SAND_LEFT, x));

function removeLast(list: string[], id: string): boolean {
    const at = list.lastIndexOf(id);
    if (at < 0) return false;
    list.splice(at, 1);
    return true;
}
