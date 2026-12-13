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
/** How far ahead of the page's clock to pause it: past any runner's lag, short of the undo bar's 5 s. */
const PAUSE_AHEAD_MS = 1000;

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

const SCREEN = { x: 0, y: 0, width: 360, height: 620 };
/** Where the tank ends and the board begins: the board takes (360 − 40) × 5/6 + 40 px of the height. */
const TANK_BOTTOM = SCREEN.height - Math.min(((SCREEN.width - 40) * 5) / 6 + 40, SCREEN.height / 2);
/** A day-time start for the page's clock (core/unlocks.ts: night brings a fish of its own). */
const NOON = new Date(2026, 0, 1, 12);

// Every page starts at noon and its clock runs on from there. At night the night-only fish arrives
// mid-test and its window covers the buttons; the CI machines keep UTC, so their night falls in the
// middle of a Taiwan day.
test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: NOON });
});

/** The window fits the screen, never scrolls sideways, and its first and last rows can be reached. */
async function expectReachable(page: Page, dialog: string, first: string, last: string) {
    const outer = await box(page, dialog);
    expectInside(outer, SCREEN);
    const body = page.locator(`${dialog} .panel-body`);
    expect(await body.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    expectInside(await box(page, first), outer);
    await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
    const scrolled = await box(page, `${dialog} .panel-body`);
    expectInside(await box(page, last), scrolled);
}

/** Starts from a save whose last visit was `hoursAgo` ago, so the game opens with the "welcome back" window. */
/** A save last seen `hoursAgo`, with `over` laid on top of a one-fish tank. */
async function seedSave(page: Page, hoursAgo: number, over: object = {}) {
    // Written from a page of the same site without the game, so nothing saves over it.
    await page.goto('./favicon.ico');
    await page.evaluate(async ({ ms, over }) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open('tile-matching-aquarium', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('save');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        const now = Date.now();
        const tank = { theme: 'reef', level: 1, xp: 0, fish: ['clownfish'], pellets: [] };
        const progress = { version: 1, coins: 0, tanks: [tank], currentTank: 0, owned: { clownfish: 1 }, lastSeen: now - ms, ...over };
        await new Promise((resolve) => {
            const put = db.transaction('save', 'readwrite').objectStore('save').put(JSON.stringify(progress), 'progress');
            put.onsuccess = resolve;
        });
        db.close();
    }, { ms: hoursAgo * 3_600_000, over });
}

test('settings stay reachable with enlarged system text', async ({ page }, testInfo) => {
    await page.goto('./');
    await expect(page.locator('#loading')).toHaveCount(0);
    await zoomText(page);
    await page.screenshot({ path: testInfo.outputPath('title.png') });
    // Play controls wait for the game to start: buying from the title screen would skip it.
    await expect(page.locator('#shopButton')).toBeHidden();

    // The first tap leaves the title screen and a new game starts with the tutorial.
    await page.locator('#game canvas').click();
    await expect(page.locator('#coachLine')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('tutorial.png') });
    expectInside(await box(page, '#coachLine'), SCREEN);
    expectInside(await box(page, '#coachSkip'), SCREEN);
    await page.locator('#coachSkip').click();
    await expect(page.locator('#coach')).toBeHidden();
    await expect(page.locator('#settingsButton')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('main.png') });
    // The right-hand buttons stay in the tank: what does not fit goes to a second column, not onto the board.
    for (const button of await page.locator('#rail > :visible').all()) {
        expect((await button.boundingBox())!.y + (await button.boundingBox())!.height).toBeLessThanOrEqual(TANK_BOTTOM);
    }

    await page.locator('#settingsButton').click();
    // Show every optional row so the dialog is as tall as it ever gets.
    await page.evaluate(() => {
        for (const id of ['updateButton', 'installButton']) document.getElementById(id)!.hidden = false;
    });
    await page.screenshot({ path: testInfo.outputPath('settings.png') });
    await expectReachable(page, '#settingsPage', '#settingsPage h2', '#versionLabel');
    // A row's name is one word: it is not broken over two lines (自動轉 / 珠速度).
    expect(
        await page.locator('label[for="autoPlaySpeed"]').evaluate((el) => el.getBoundingClientRect().height < 2 * parseFloat(getComputedStyle(el).fontSize)),
    ).toBe(true);
    // A volume slider squeezed between its name and its switch drops under them, as long as the speed's.
    const speedWidth = (await box(page, '#autoPlaySpeed')).width;
    for (const id of ['#musicVolume', '#sfxVolume', '#ambientVolume']) expect((await box(page, id)).width).toBeCloseTo(speedWidth, 0);
    await page.locator('#settingsPage [data-close]').click();

    // The shop, with a purchase made so the undo bar is showing too.
    await page.locator('#shopButton').click();
    await page.locator('.shop-item button:not([disabled])').first().click();
    await expect(page.locator('#undoBar')).toBeVisible();
    // The bar hides itself after a few seconds; a slow runner would measure it gone. The pause must
    // land in the page's future even after the round trip, yet well before the bar's timer.
    const pauseTime = await page.evaluate((ahead) => Date.now() + ahead, PAUSE_AHEAD_MS);
    await page.clock.pauseAt(pauseTime);
    await page.screenshot({ path: testInfo.outputPath('shop.png') });
    // The whole last card: the dearest items unlock later and show a hint where the button goes.
    await expectReachable(page, '#shopPage', '#shopPage h2', '#shopList .shop-item:last-child');
    expectInside(await box(page, '#undoButton'), await box(page, '#shopPage'));

    await page.locator('[data-shop-kind="decor"]').click();
    await expect(page.locator('[data-shop-kind="decor"]')).toHaveAttribute('aria-selected', 'true');
    await page.screenshot({ path: testInfo.outputPath('shop-decor.png') });
    await expectReachable(page, '#shopPage', '.shop-tabs', '#shopList .shop-item:last-child');
});

/**
 * The "+" under the tank, drawn in the canvas. On this screen the board takes (360 − 40) × 5/6 + 40 px
 * of the height, leaving a 313 px tank; the row sits at 95.5% of it, and with one tank the "+" is
 * the second of two 30 px slots centred on the screen.
 */
const NEW_TANK_PLUS = { x: 195, y: 299 };
/** The dot of the tank on screen, one slot left of the "+": it opens 我的魚缸. */
const TANK_DOT = { x: 165, y: 299 };

test('the new-tank window and 我的魚缸 fit with enlarged system text', async ({ page }, testInfo) => {
    await page.goto('./');
    await expect(page.locator('#loading')).toHaveCount(0);
    await zoomText(page);
    await page.locator('#game canvas').click();
    // The play buttons come out once the title has faded; the row under the tank answers from then on.
    await expect(page.locator('#shopButton')).toBeVisible();
    await page.locator('#coachSkip').click();
    await page.mouse.click(NEW_TANK_PLUS.x, NEW_TANK_PLUS.y);
    await expect(page.locator('#tankPage')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('new-tank.png') });
    await expectReachable(page, '#tankPage', '#tankPage h2', '#buyTankButton');
    await page.locator('#tankPage [data-close]').click();
    await page.mouse.click(TANK_DOT.x, TANK_DOT.y);
    await expect(page.locator('#tanksPage')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('my-tanks.png') });
    await expectReachable(page, '#tanksPage', '#tanksPage h2', '#tankList .move-button.down');
});

test('the feed and look pages and their windows fit with enlarged system text', async ({ page }, testInfo) => {
    await seedSave(page, 0, { coins: 5000, feeds: { star: 3, moon: 1 } });
    await page.goto('./');
    await expect(page.locator('#loading')).toHaveCount(0);
    await zoomText(page);
    await page.locator('#game canvas').click();
    await expect(page.locator('#feedButton')).toBeVisible();

    await page.locator('#shopButton').click();
    await page.locator('[data-shop-kind="feed"]').click();
    await page.screenshot({ path: testInfo.outputPath('shop-feed.png') });
    await expectReachable(page, '#shopPage', '.shop-tabs', '#shopList .shop-item:last-child');
    await page.locator('[data-shop-kind="look"]').click();
    await page.screenshot({ path: testInfo.outputPath('shop-look.png') });
    await expectReachable(page, '#shopPage', '.shop-tabs', '#shopList .look-section:last-child .shop-item:last-child');
    await page.locator('#shopList .look-section:last-child .shop-item button').first().click();
    await expect(page.locator('#skinPage')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('skin-sheet.png') });
    await expectReachable(page, '#skinPage', '#skinPage h2', '#buySkinButton');
    await page.locator('#skinPage [data-close]').click();
    await page.locator('#shopPage [data-close]').click();

    await page.locator('#feedButton').click();
    await expect(page.locator('#feedPage')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('feed.png') });
    await expectReachable(page, '#feedPage', '#feedPage h2', '.feed-card:last-child');
});

test('the aquarium hall and its sheet fit with enlarged system text', async ({ page }, testInfo) => {
    await seedSave(page, 0, { coins: 30000, tutorial: 'done' });
    await page.goto('./');
    await expect(page.locator('#loading')).toHaveCount(0);
    await zoomText(page);
    await page.locator('#game canvas').click();
    await page.locator('#hallButton').click();
    await expect(page.locator('#backButton')).toBeVisible();
    expectInside(await box(page, '#backButton'), SCREEN);
    // The first plot, bottom left of the lot (view/HallScene.ts): the canvas sits 5 px in, 8 px kept at the edge.
    const plotW = (SCREEN.width - 10 - 16) / 2;
    const plotH = (SCREEN.height - 10 - 80) / 5;
    await page.mouse.click(5 + 8 + plotW / 2, SCREEN.height - 5 - 8 - plotH * 0.6);
    await expect(page.locator('#hallPage')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('hall-sheet.png') });
    await expectReachable(page, '#hallPage', '#hallPage h2', '#investButton');
});

test('watching the tank keeps its back and photo buttons on screen with enlarged system text', async ({ page }, testInfo) => {
    await seedSave(page, 0, { tutorial: 'done' });
    await page.goto('./');
    await expect(page.locator('#loading')).toHaveCount(0);
    await zoomText(page);
    await page.locator('#game canvas').click();
    await page.locator('#viewButton').click();
    await expect(page.locator('#backButton')).toBeVisible();
    await expect(page.locator('#photoButton')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('viewing.png') });
    const back = await box(page, '#backButton');
    const photo = await box(page, '#photoButton');
    expectInside(back, SCREEN);
    expectInside(photo, SCREEN);
    expect(back.x + back.width).toBeLessThan(photo.x);
});

test('the welcome-back window fits with enlarged system text', async ({ page }, testInfo) => {
    await seedSave(page, 3);
    await page.goto('./');
    await expect(page.locator('#loading')).toHaveCount(0);
    await zoomText(page);
    await page.locator('#game canvas').click();
    await expect(page.locator('#awayPage')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('away.png') });
    await expectReachable(page, '#awayPage', '#awayPage h2', '#collectButton');
});
