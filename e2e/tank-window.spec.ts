import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 720 } });

/** The small window's picture, as a PNG data URL; null while it is closed. */
const tankWindowPicture = (page: import('@playwright/test').Page) =>
    page.evaluate(() => {
        const win = (window as unknown as { documentPictureInPicture: { window: Window | null } }).documentPictureInPicture.window;
        return win?.document.querySelector('canvas')?.toDataURL() ?? null;
    });

// docs/core-design.md「看魚」小窗: from watching the tank on a computer, the tank goes into a small window that
// keeps swimming; going back closes it.
test('the small window shows the tank swimming, and going back closes it', async ({ page }, testInfo) => {
    await page.goto('./');
    await expect(page.locator('#loading')).toHaveCount(0);
    await page.locator('#game canvas').click();
    await page.locator('#coachSkip').click();
    await page.locator('#viewButton').click();
    await page.locator('#pipButton').click();

    await expect.poll(() => tankWindowPicture(page)).not.toBeNull();
    const first = await tankWindowPicture(page);
    await expect.poll(() => tankWindowPicture(page)).not.toBe(first);
    await page.screenshot({ path: testInfo.outputPath('opener.png') });

    // The buttons faded as the window opened; a tap brings them back.
    await page.locator('#game canvas').click();
    await page.locator('#backButton').click();
    await expect.poll(() => tankWindowPicture(page)).toBeNull();
    await expect(page.locator('#viewButton')).toBeVisible();
});
