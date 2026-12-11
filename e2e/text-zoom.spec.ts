import { type Page, expect, test } from '@playwright/test';

// The harshest phone we design for: 360 CSS px wide is the narrow end of phones,
// 620 tall is one with the browser's page zoom at 150%. Passing here passes on
// anything wider or taller.
test.use({ viewport: { width: 360, height: 620 }, deviceScaleFactor: 2.25, isMobile: true, hasTouch: true });

// The system "font size" setting in in-app browsers (LINE) grows text by up to
// 1.8x while boxes keep their size, and ignores text-size-adjust. Desktop
// Chromium has no such switch, so scale every px font size by hand.
const TEXT_ZOOM = 1.8;
const DEFAULT_FONT_PX = 16;

async function zoomText(page: Page) {
    await page.evaluate(
        ({ zoom, base }) => {
            for (const sheet of document.styleSheets) {
                for (const rule of sheet.cssRules) {
                    const size = rule instanceof CSSStyleRule ? rule.style.fontSize : '';
                    if (size.endsWith('px')) (rule as CSSStyleRule).style.fontSize = `${parseFloat(size) * zoom}px`;
                }
            }
            document.documentElement.style.fontSize = `${base * zoom}px`;
        },
        { zoom: TEXT_ZOOM, base: DEFAULT_FONT_PX },
    );
}

async function box(page: Page, selector: string) {
    const b = await page.locator(selector).boundingBox();
    if (!b) throw new Error(`${selector} is not visible`);
    return b;
}

function expectInside(inner: { x: number; y: number; width: number; height: number }, outer: typeof inner) {
    expect(inner.x).toBeGreaterThanOrEqual(outer.x - 1);
    expect(inner.y).toBeGreaterThanOrEqual(outer.y - 1);
    expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width + 1);
    expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height + 1);
}

test('settings stay reachable with enlarged system text', async ({ page }, testInfo) => {
    await page.goto('./');
    await expect(page.locator('#loading')).toHaveCount(0);
    await zoomText(page);
    await page.screenshot({ path: testInfo.outputPath('title.png') });

    // The first tap leaves the title screen and brings out the game's buttons.
    await page.locator('#game canvas').click();
    await expect(page.locator('#settingsButton')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('main.png') });

    await page.locator('#settingsButton').click();
    // Show every optional row so the dialog is as tall as it ever gets.
    await page.evaluate(() => {
        for (const id of ['updateButton', 'installButton']) document.getElementById(id)!.hidden = false;
    });
    await page.screenshot({ path: testInfo.outputPath('settings.png') });

    const screen = { x: 0, y: 0, width: 360, height: 620 };
    const dialog = await box(page, '#settingsPage');
    expectInside(dialog, screen);
    expect(await page.locator('#settingsPage').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

    // The first row at the top, and the last row once the dialog itself is scrolled down.
    expectInside(await box(page, '#settingsPage h2'), dialog);
    await page.locator('#settingsPage').evaluate((el) => (el.scrollTop = el.scrollHeight));
    expectInside(await box(page, '#versionLabel'), dialog);
});
