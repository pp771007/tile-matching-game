// The money and growth rules from docs/core-design.md ("飼料與金幣", "缸", "起始數值").
// The rules are settled; the numbers in ECONOMY are starting values to tune.

export const ECONOMY = {
    /** Feed portions per minute while auto-play is on or the game is closed, shared by every tank with fish. */
    idlePerMinute: 1.5,
    offlineCapHours: 8,
    /** Each combo after the first adds this share of the cleared orbs. */
    comboBonus: 0.1,
    /** Coins one portion is worth: base + perLevel × (sum of tank levels − 1). */
    coinBase: 1,
    coinPerLevel: 0.1,
    /** Portions to go from level n to n+1: base × growth^(n−1). */
    xpBase: 200,
    xpGrowth: 1.35,
    /** Fish a tank holds: base + level, capped for frame rate. */
    capacityBase: 3,
    capacityMax: 30,
    /** The second tank costs `tankPriceFirst`, each after that `tankPriceGrowth` times the one before. */
    tankPriceFirst: 3000,
    tankPriceGrowth: 2.7,
    tankMax: 6,
} as const;

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;

/**
 * Coins add up in fractions (1.1 per portion), and 5.1 − 2.1 comes out as 2.999…. Every whole-coin
 * reading of a balance (what the counter shows, what the player can afford) allows this much, so
 * the two always agree. Far below a coin, far above floating-point error at any balance reached.
 */
export const COIN_SLACK = 1e-6;

/** Whole coins in a balance, the way the player sees it. */
export const wholeCoins = (coins: number) => Math.floor(coins + COIN_SLACK);

export const canAfford = (coins: number, price: number) => wholeCoins(coins) >= price;

export interface TankGrowth {
    level: number;
    /** Portions eaten toward the next level. */
    xp: number;
}

/** Feed from one cleared group: orbs × (1 + 10% per combo after the first). */
export function feedFromClear(orbs: number, combo: number): number {
    return orbs * (1 + ECONOMY.comboBonus * (combo - 1));
}

export function coinsPerPortion(tanks: readonly TankGrowth[]): number {
    const levels = tanks.reduce((sum, t) => sum + t.level, 0);
    return ECONOMY.coinBase + ECONOMY.coinPerLevel * (levels - 1);
}

export function xpToNextLevel(level: number): number {
    return ECONOMY.xpBase * ECONOMY.xpGrowth ** (level - 1);
}

export function fishCapacity(level: number): number {
    return Math.min(ECONOMY.capacityMax, ECONOMY.capacityBase + level);
}

/** Price of buying tank number `count + 1` when `count` are owned, or null at the limit. */
export function nextTankPrice(count: number): number | null {
    if (count >= ECONOMY.tankMax) return null;
    return Math.round(ECONOMY.tankPriceFirst * ECONOMY.tankPriceGrowth ** (count - 1));
}

/**
 * Credits `portions` eaten in `tank`. A tank behind the highest one catches up: its experience is
 * multiplied by (highest level ÷ its level), so a new tank never means starting slowly from scratch.
 * The multiplier is fixed for the whole call; returns how many levels the tank gained.
 */
export function addXp(tank: TankGrowth, portions: number, highestLevel: number): number {
    let xp = tank.xp + portions * (Math.max(highestLevel, tank.level) / tank.level);
    let gained = 0;
    while (xp >= xpToNextLevel(tank.level)) {
        xp -= xpToNextLevel(tank.level);
        tank.level++;
        gained++;
    }
    tank.xp = xp;
    return gained;
}

/**
 * Idle portions owed for the time since `lastSeen`, capped at the offline limit.
 * A clock turned back gives nothing; nothing else is guarded.
 */
export function idlePortions(lastSeen: number, now: number): number {
    if (now <= lastSeen) return 0;
    const minutes = Math.min((now - lastSeen) / MS_PER_MINUTE, ECONOMY.offlineCapHours * MINUTES_PER_HOUR);
    return minutes * ECONOMY.idlePerMinute;
}

/** Splits idle feed evenly over the tanks that have fish; tanks without fish get none. */
export function shareIdleFeed(portions: number, fishPerTank: readonly number[]): number[] {
    const fed = fishPerTank.filter((n) => n > 0).length;
    return fishPerTank.map((n) => (n > 0 && fed > 0 ? portions / fed : 0));
}
