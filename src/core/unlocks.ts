// When things that are not in the shop from the start turn up (docs/core-design.md「解鎖條件」).
// Pure rules: the keeper records the feats and hands out the gifts.

import { DECORATIONS, SPECIES, type ShopKind, type Unlock } from './content';
import { partBuilt } from './hall';
import { type Progress, itemKey } from './progress';

/** Local hours the night lasts: from NIGHT_FROM o'clock until NIGHT_UNTIL o'clock the next morning. */
export const NIGHT_FROM = 19;
export const NIGHT_UNTIL = 6;

export const isNight = (now: Date) => now.getHours() >= NIGHT_FROM || now.getHours() < NIGHT_UNTIL;

export interface Lockable {
    kind: ShopKind;
    id: string;
    unlock: Unlock;
}

/** Everything that has an unlock condition. */
export const LOCKABLE: readonly Lockable[] = [
    ...SPECIES.flatMap((s) => (s.unlock ? [{ kind: 'fish' as const, id: s.id, unlock: s.unlock }] : [])),
    ...DECORATIONS.flatMap((d) => (d.unlock ? [{ kind: 'decor' as const, id: d.id, unlock: d.unlock }] : [])),
];

export function conditionMet(u: Unlock, p: Progress, now: Date): boolean {
    const f = p.feats;
    switch (u.kind) {
        case 'tankLevel':
            return p.tanks.some((t) => t.level >= u.level);
        case 'combo':
            return f.bestCombo >= u.combo;
        case 'sameColor':
            return f.bestGroup >= u.orbs;
        case 'colorTotal':
            return f.cleared[u.color] >= u.orbs;
        case 'decorInTank':
            return p.tanks.some((t) => t.decor.some((d) => d.id === u.decor));
        case 'night':
            return isNight(now);
        case 'tapFish':
            return (f.taps[itemKey('fish', u.species)] ?? 0) >= u.taps;
        case 'tapDecor':
            return (f.taps[itemKey('decor', u.decor)] ?? 0) >= u.taps;
        case 'feed':
            return (f.fed[u.feed] ?? 0) > 0;
        case 'hall':
            return partBuilt(p.hall, u.part);
    }
}

/**
 * In the shop: no condition, or the condition came true once. Owning one counts too, so nothing
 * the player has ever had disappears from the shop.
 */
export function inShop(p: Progress, kind: ShopKind, id: string): boolean {
    const lock = LOCKABLE.find((l) => l.kind === kind && l.id === id);
    if (!lock) return true;
    const owned = kind === 'fish' ? p.owned[id] : p.ownedDecor[id];
    return p.unlocked.includes(itemKey(kind, id)) || (owned ?? 0) > 0;
}

/** Conditions that have come true since the last look, not yet rewarded. */
export function dueUnlocks(p: Progress, now: Date): Lockable[] {
    return LOCKABLE.filter((l) => !p.unlocked.includes(itemKey(l.kind, l.id)) && conditionMet(l.unlock, p, now));
}
