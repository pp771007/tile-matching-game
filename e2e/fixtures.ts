import { test as base } from '@playwright/test';

export { expect, type Page, type Response } from '@playwright/test';

/** A day-time start for the page's clock (core/unlocks.ts: night brings a fish of its own). */
const NOON = new Date(2026, 0, 1, 12);

/**
 * Every spec imports `test` from here. Each page starts at noon and its clock runs on from there: at night
 * the night-only fish arrives, and its window takes the next tap and covers the buttons. The CI machines
 * keep UTC, so their night falls in the middle of a Taiwan day.
 */
export const test = base.extend<{ dayTime: void }>({
    dayTime: [
        async ({ page }, use) => {
            await page.clock.install({ time: NOON });
            await use();
        },
        { auto: true },
    ],
});
