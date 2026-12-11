import type { Board, Rng } from './board';

/** Digits are colors, '.' is empty. */
export function parse(rows: string[]): Board {
    return rows.map((r) => [...r].map((ch) => (ch === '.' ? null : Number(ch))));
}

/** mulberry32: a small repeatable random source for tests. */
export function seeded(seed: number): Rng {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
