import { describe, expect, it } from 'vitest';
import { SPECIES, STARTING_FISH, roundPrice, speciesById, speciesPrice } from './content';

describe('species table', () => {
    it('never reuses an id or a price slot', () => {
        expect(new Set(SPECIES.map((s) => s.id)).size).toBe(SPECIES.length);
        expect(new Set(SPECIES.map((s) => s.priceSlot)).size).toBe(SPECIES.length);
    });

    it('gives the starting fish from the table', () => {
        for (const id of STARTING_FISH) expect(speciesById(id)).toBeDefined();
    });

    it('prices bigger slots higher', () => {
        const prices = [...SPECIES].sort((a, b) => a.priceSlot - b.priceSlot).map(speciesPrice);
        expect(prices).toEqual([...prices].sort((a, b) => a - b));
    });
});

describe('roundPrice', () => {
    it('rounds small prices to fives and large ones to two digits', () => {
        expect(roundPrice(36)).toBe(35);
        expect(roundPrice(1234)).toBe(1200);
        expect(roundPrice(13_150)).toBe(13_000);
    });
});
