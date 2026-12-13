import { describe, expect, it } from 'vitest';
import { PageDrag, stepRound } from './gesture';

const WIDTH = 390;

/** A finger that goes from x 300 to `toX` in `ms`, in even steps every 16 ms, and lets go there. */
function drag(toX: number, ms: number) {
    const d = new PageDrag(300, 200, 0);
    const steps = Math.max(1, Math.round(ms / 16));
    for (let i = 1; i <= steps; i++) d.move(300 + ((toX - 300) * i) / steps, 200, (ms * i) / steps);
    return d;
}

describe('PageDrag', () => {
    it('a quick flick turns the page, however short', () => {
        expect(drag(240, 80).end(240, WIDTH)).toBe(1);
        expect(drag(360, 80).end(360, WIDTH)).toBe(-1);
    });

    it('a flick that stops before letting go is no flick', () => {
        const d = drag(240, 80);
        d.move(240, 200, 400);
        expect(d.end(240, WIDTH)).toBe(0);
    });

    it('a slow drag turns only past most of the page, however long it took', () => {
        expect(drag(150, 1500).end(150, WIDTH)).toBe(0);
        expect(drag(30, 3000).end(30, WIDTH)).toBe(1);
    });

    it('a finger that stays put is a tap, and up and down is no page turn', () => {
        expect(drag(304, 200).isTap).toBe(true);
        const d = new PageDrag(300, 200, 0);
        d.move(310, 300, 60);
        expect(d.end(310, WIDTH)).toBe(0);
    });
});

describe('stepRound', () => {
    it('goes round past either end', () => {
        expect(stepRound(2, 1, 3)).toBe(0);
        expect(stepRound(0, -1, 3)).toBe(2);
    });
});
