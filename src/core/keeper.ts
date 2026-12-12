// Applies the money and growth rules to a player's progress. No drawing and no storage:
// the scene calls in when something happens on screen and saves `progress` afterwards.

import { decorationById, decorationPrice, speciesPrice, speciesById } from './content';
import { ECONOMY, addXp, canAfford, coinsPerPortion, fishCapacity, idlePortions, shareIdleFeed } from './economy';
import { type PlacedDecor, type Progress, type TankState, inDrawer } from './progress';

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

export type ShopKind = 'fish' | 'decor';

export type Purchase =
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
        this.progress.coins += coins;
        const levelsGained = addXp(this.tank, portions, this.highestLevel());
        const joined = levelsGained > 0 ? this.fillFromDrawer(this.tank) : [];
        return { coins, levelsGained, joined };
    }

    /** Moves drawer fish into a tank that has room. */
    private fillFromDrawer(tank: TankState): string[] {
        const joined: string[] = [];
        for (const id of Object.keys(this.progress.owned)) {
            while (tank.fish.length < fishCapacity(tank.level) && inDrawer(this.progress, id) > 0) {
                tank.fish.push(id);
                joined.push(id);
            }
        }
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
        this.progress.coins += coins;
        return { awayMs, portions, coins };
    }

    markSeen(now: number) {
        this.progress.lastSeen = now;
    }

    /**
     * Buys one fish or decoration, into the tank on screen: a fish swims in (or waits in the
     * drawer when the tank is full), a decoration stands on the emptiest stretch of sand.
     */
    buy(kind: ShopKind, id: string): Purchase | null {
        return kind === 'fish' ? this.buyFish(id) : this.buyDecor(id);
    }

    private buyFish(id: string): Purchase | null {
        const species = speciesById(id);
        if (!species) throw new Error(`unknown species ${id}`);
        const price = speciesPrice(species);
        if (!canAfford(this.progress.coins, price)) return null;
        this.progress.coins -= price;
        this.progress.owned[id] = (this.progress.owned[id] ?? 0) + 1;
        const tank = this.tank;
        const fits = tank.fish.length < fishCapacity(tank.level);
        if (fits) tank.fish.push(id);
        return { kind: 'fish', id, price, placedIn: fits ? this.progress.currentTank : null };
    }

    private buyDecor(id: string): Purchase | null {
        const decoration = decorationById(id);
        if (!decoration) throw new Error(`unknown decoration ${id}`);
        const price = decorationPrice(decoration);
        if (!canAfford(this.progress.coins, price)) return null;
        this.progress.coins -= price;
        this.progress.ownedDecor[id] = (this.progress.ownedDecor[id] ?? 0) + 1;
        const placed = { id, x: freeSandSpot(this.tank.decor.map((d) => d.x)) };
        this.tank.decor.push(placed);
        return { kind: 'decor', id, price, placedIn: this.progress.currentTank, placed };
    }

    /** Takes a purchase back: the coins return and the fish or decoration leaves. */
    undo(purchase: Purchase) {
        this.progress.coins += purchase.price;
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
    }
}
