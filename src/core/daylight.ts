// The tank's light through the day (docs/core-design.md「缸」: 日夜跟著手機的時間). The night is the same one
// the night-only fish keep (unlocks.ts), so the water has gone dark by the time they come.

import { NIGHT_FROM, NIGHT_UNTIL } from './unlocks';

export type Sky = 'night' | 'dawn' | 'day' | 'dusk';

/** Hours either side of the night's edges over which the light turns. */
const TWILIGHT_HOURS = 0.5;
/** Dawn has faded into the plain day by this hour; the evening glow starts from it, and is warmest at the next. */
const DAY_FROM = 8;
const DUSK_FROM = 17;
const DUSK_PEAK = 18;
const HOURS_A_DAY = 24;

/** The light at each hour; between two of them it blends from one to the next. In order through one day. */
const SKY_KEYS: readonly { hour: number; sky: Sky }[] = [
    { hour: NIGHT_UNTIL - TWILIGHT_HOURS, sky: 'night' },
    { hour: NIGHT_UNTIL + TWILIGHT_HOURS, sky: 'dawn' },
    { hour: DAY_FROM, sky: 'day' },
    { hour: DUSK_FROM, sky: 'day' },
    { hour: DUSK_PEAK, sky: 'dusk' },
    { hour: NIGHT_FROM + TWILIGHT_HOURS, sky: 'night' },
];

export interface SkyBlend {
    from: Sky;
    to: Sky;
    /** 0 is all `from`, 1 all `to`, eased so the change starts and ends gently. */
    t: number;
}

/** The light in the tank at `now`, by the phone's own clock. */
export function skyAt(now: Date): SkyBlend {
    const hour = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    const n = SKY_KEYS.length;
    for (let i = 0; i < n; i++) {
        const a = SKY_KEYS[i];
        const b = SKY_KEYS[(i + 1) % n];
        // The last span runs through midnight to the first key of the next day.
        const end = b.hour + (i === n - 1 ? HOURS_A_DAY : 0);
        const at = hour < a.hour ? hour + HOURS_A_DAY : hour;
        if (at >= a.hour && at < end) {
            const linear = (at - a.hour) / (end - a.hour);
            return { from: a.sky, to: b.sky, t: linear * linear * (3 - 2 * linear) };
        }
    }
    throw new Error(`no sky for hour ${hour}`);
}
