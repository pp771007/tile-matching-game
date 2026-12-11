// Applies the money and growth rules to a player's progress. No drawing and no storage:
// the scene calls in when something happens on screen and saves `progress` afterwards.

import { speciesPrice, speciesById } from './content';
import { ECONOMY, addXp, canAfford, coinsPerPortion, fishCapacity, idlePortions, shareIdleFeed } from './economy';
import { type Progress, type TankState, inDrawer } from './progress';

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

export interface Purchase {
    speciesId: string;
    price: number;
    /** Tank the new fish swam into, or null when it went to the drawer (tank full). */
    placedIn: number | null;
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
     * Settles the time since the game last ran: idle feed for that time plus every pellet left
     * in a tank with fish counts as eaten. A short absence (a glance at another tab) settles
     * nothing and returns null, so the feed on screen stays where it was.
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
            if (tank.fish.length > 0) tank.pellets = [];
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

    /** Buys one fish; it swims into the tank on screen, or waits in the drawer when the tank is full. */
    buy(speciesId: string): Purchase | null {
        const species = speciesById(speciesId);
        if (!species) throw new Error(`unknown species ${speciesId}`);
        const price = speciesPrice(species);
        if (!canAfford(this.progress.coins, price)) return null;
        this.progress.coins -= price;
        this.progress.owned[speciesId] = (this.progress.owned[speciesId] ?? 0) + 1;
        const tank = this.tank;
        const fits = tank.fish.length < fishCapacity(tank.level);
        if (fits) tank.fish.push(speciesId);
        return { speciesId, price, placedIn: fits ? this.progress.currentTank : null };
    }

    /** Takes a purchase back: the coins return and the fish leaves. */
    undo(purchase: Purchase) {
        this.progress.coins += purchase.price;
        this.progress.owned[purchase.speciesId]--;
        const placed = purchase.placedIn === null ? null : this.progress.tanks[purchase.placedIn];
        const at = placed ? placed.fish.lastIndexOf(purchase.speciesId) : -1;
        if (placed && at >= 0) placed.fish.splice(at, 1);
    }
}
