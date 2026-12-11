import { type Response, expect, test } from '@playwright/test';

/** One of the files fetched in the background after the first screen (GameScene.loadRest). */
const BACKGROUND_FILE = 'sounds/combo8.mp3';

test('after one visit the game opens offline, art and sounds included', async ({ page, context }) => {
    await page.goto('./');
    // The offline copy is complete once the service worker is active: it installs only when every file arrived.
    await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
    });

    await context.setOffline(true);
    const failed: string[] = [];
    const responses: Response[] = [];
    page.on('requestfailed', (r) => failed.push(decodeURI(r.url())));
    page.on('response', (r) => responses.push(r));
    await page.reload();

    await expect(page.locator('#loading')).toHaveCount(0);
    await page.waitForLoadState('networkidle');
    expect(failed).toEqual([]);
    expect(responses.find((r) => r.url().endsWith(BACKGROUND_FILE))?.fromServiceWorker()).toBe(true);
});
