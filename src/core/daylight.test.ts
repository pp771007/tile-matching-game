import { describe, expect, test } from 'vitest';
import { skyAt } from './daylight';
import { NIGHT_FROM, NIGHT_UNTIL, isNight } from './unlocks';

const at = (hours: number, minutes = 0) => new Date(2026, 0, 1, hours, minutes);
const settled = (d: Date) => {
    const s = skyAt(d);
    return s.t === 0 ? s.from : s.t === 1 ? s.to : null;
};

describe('the light through the day', () => {
    test('midday is plain, midnight is night, and dawn and dusk come between', () => {
        expect(skyAt(at(12)).from).toBe('day');
        expect(skyAt(at(12)).to).toBe('day');
        expect(skyAt(at(0)).from).toBe('night');
        expect(skyAt(at(0)).to).toBe('night');
        expect(settled(at(NIGHT_UNTIL, 30))).toBe('dawn');
        expect(settled(at(18))).toBe('dusk');
    });

    // The night-only fish come when the water looks like night.
    test('the night-only fish come and go while the water is turning dark or light', () => {
        const dusk = skyAt(at(NIGHT_FROM));
        expect(isNight(at(NIGHT_FROM))).toBe(true);
        expect([dusk.from, dusk.to]).toEqual(['dusk', 'night']);
        expect(dusk.t).toBeGreaterThan(0.5);
        const dawn = skyAt(at(NIGHT_UNTIL));
        expect(isNight(at(NIGHT_UNTIL))).toBe(false);
        expect([dawn.from, dawn.to]).toEqual(['night', 'dawn']);
    });

    test('the light never jumps from one minute to the next', () => {
        const weight = (d: Date) => {
            const s = skyAt(d);
            const dark = (sky: string) => ({ night: 3, dusk: 1, dawn: 1, day: 0 })[sky]!;
            return dark(s.from) * (1 - s.t) + dark(s.to) * s.t;
        };
        for (let m = 0; m < 24 * 60; m++) {
            const step = Math.abs(weight(at(0, m + 1)) - weight(at(0, m)));
            expect(step, `at minute ${m}`).toBeLessThan(0.1);
        }
    });
});
