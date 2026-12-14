import { type Response, expect, test } from './fixtures';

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
    // The question is "did anything fail once every download is over", and the background batch has no end
    // the page can see; offline, every file comes from the service worker's cache, so the quiet is the end.
    // eslint-disable-next-line playwright/no-networkidle
    await page.waitForLoadState('networkidle');
    expect(failed).toEqual([]);
    expect(responses.find((r) => r.url().endsWith(BACKGROUND_FILE))?.fromServiceWorker()).toBe(true);
});
