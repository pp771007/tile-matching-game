import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });

// Phaser's ScaleManager.setZoom writes the canvas' CSS size from the *old*
// game size, and resize() only rewrites it when zoom != 1. So when the pixel
// ratio drops to 1 (window dragged to a plain monitor, browser zoom reset)
// together with a size change, the old frame was stretched across the window.
test('canvas follows the window when the pixel ratio drops to 1', async ({ page }) => {
    await page.goto('./');
    const canvas = page.locator('#game canvas');
    await expect(canvas).toHaveCount(1);

    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 420, height: 720, deviceScaleFactor: 1, mobile: false });

    // The window minus the 5px border on each side, drawn at 1 pixel per CSS pixel.
    await expect
        .poll(() => canvas.evaluate((c: HTMLCanvasElement) => [c.width, c.height, c.clientWidth, c.clientHeight]))
        .toEqual([410, 710, 410, 710]);
});
