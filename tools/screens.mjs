// Walks the whole game and shoots every screen and state into .scratch/screens/, for a look at the
// game as a whole rather than at the one piece just changed (CLAUDE.md「視覺品質」).
//   node tools/screens.mjs [url]     url defaults to the dev server, http://localhost:5199/
// Each shot is taken at phone size and again with the system text enlarged (the text-zoom test's phone);
// the landscape phone and the desktop get the main screen.
import { chromium } from '@playwright/test';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const URL_ = process.argv[2] ?? 'http://localhost:5199/';
const OUT = fileURLToPath(new URL('../.scratch/screens/', import.meta.url));
const PHONE = { width: 390, height: 760 };
/** The text-zoom test's phone (e2e/text-zoom.spec.ts): the harshest case we design for. */
const SMALL_PHONE = { width: 360, height: 620 };
const TEXT_ZOOM = 1.8;
const LANDSCAPE = { width: 760, height: 390 };
const DESKTOP = { width: 1280, height: 800 };
/** How long the game's pictures take to arrive while the loading screen is shot. */
const SLOW_ART_MS = 5000;
/** The splash's own pictures, preloaded by index.html and so not held: the loading screen is shot as players see it. */
const SPLASH_ART = [...readFileSync(new URL('../index.html', import.meta.url), 'utf-8')
    .matchAll(/<link rel="preload" as="image" href="([^"]+)">/g)].map((m) => m[1]);
/** Into the slow load: the splash is up, its own pictures and font have arrived. */
const LOADING_SHOT_MS = 1500;
const SETTLE_MS = 700;
const HOUR_MS = 3_600_000;
/** Lv.1 needs 200 portions (docs/core-design.md); this tank is a few bites short and has feed waiting. */
const NEAR_LEVEL_UP = { level: 1, xp: 196, pellets: [6, 6] };

// Empties the folder rather than removing it: a shell sitting in it would make removal fail.
mkdirSync(OUT, { recursive: true });
for (const file of readdirSync(OUT)) rmSync(OUT + file, { recursive: true, force: true });

const fish = ['clownfish', 'clownfish', 'hermit_crab', 'sardine'];
const decor = [{ id: 'seaweed', x: 0.22, flip: false }, { id: 'rock', x: 0.62, flip: false }];
const midGame = (over = {}) => ({
    version: 1,
    coins: over.coins ?? 300,
    tanks: [{ theme: 'reef', level: 3, xp: 40, fish, pellets: [], decor, ...over.tank }, ...(over.moreTanks ?? [])],
    currentTank: over.currentTank ?? 0,
    // A few of each kind in the drawer, for the arranging screen.
    owned: { clownfish: 2, hermit_crab: 1, sardine: 1, goldfish: 2, octopus: 1 },
    waiting: [],
    ownedDecor: { seaweed: 1, rock: 1, coral: 1, castle: 1 },
    lastSeen: Date.now() - (over.awayMs ?? 0),
});

async function seed(page, progress) {
    await page.goto(new URL('favicon.ico', URL_).href);
    await page.evaluate(async (json) => {
        const db = await new Promise((resolve, reject) => {
            const r = indexedDB.open('tile-matching-aquarium', 1);
            r.onupgradeneeded = () => r.result.createObjectStore('save');
            r.onsuccess = () => resolve(r.result);
            r.onerror = () => reject(r.error);
        });
        await new Promise((resolve) => {
            const put = db.transaction('save', 'readwrite').objectStore('save').put(json, 'progress');
            put.onsuccess = resolve;
        });
        db.close();
    }, JSON.stringify(progress));
}

/** Same trick as the text-zoom test: every px font size and the root size grow, boxes don't. */
async function zoomText(page) {
    await page.evaluate((zoom) => {
        for (const sheet of document.styleSheets) {
            for (const rule of sheet.cssRules) {
                const size = rule instanceof CSSStyleRule ? rule.style.fontSize : '';
                if (size.endsWith('px')) rule.style.fontSize = `${parseFloat(size) * zoom}px`;
            }
        }
        document.documentElement.style.fontSize = `${16 * zoom}px`;
    }, TEXT_ZOOM);
}

const browser = await chromium.launch();

async function open(viewport, { progress, zoom = false, slowArt = false } = {}) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 2 });
    if (progress) await seed(page, progress);
    if (slowArt) {
        await page.route('**/images/**', async (route) => {
            const url = decodeURIComponent(route.request().url());
            if (!SPLASH_ART.some((href) => url.endsWith(href))) await new Promise((r) => setTimeout(r, SLOW_ART_MS));
            await route.continue();
        });
    }
    await page.goto(URL_, { waitUntil: slowArt ? 'domcontentloaded' : 'load' });
    if (!slowArt) await page.waitForSelector('#loading', { state: 'detached' });
    if (zoom) await zoomText(page);
    return page;
}

const shot = async (page, name) => {
    await page.waitForTimeout(SETTLE_MS);
    await page.screenshot({ path: `${OUT}${name}.png` });
};
/** A second tank, freshwater, on screen. */
const TWO_TANKS = {
    moreTanks: [{ theme: 'fresh', level: 2, xp: 0, fish: ['goldfish', 'goldfish'], pellets: [], decor: [{ id: 'coral', x: 0.4, flip: false }] }],
    currentTank: 1,
};

/**
 * Where the "+" under a portrait tank is, with one tank: the board takes (width − 40) × 5/6 + 40 px
 * (at most half the height), the row sits at 95.5% of the tank, and the "+" is the second of two 30 px slots.
 */
function newTankPlus({ width, height }) {
    const tankH = height - Math.min(((width - 40) * 5) / 6 + 40, height / 2);
    return { x: width / 2 + 15, y: tankH * 0.955 };
}

/** The treasure chest at 0.45 of the tank width, on the sand of a portrait tank (see newTankPlus). */
function chestAt({ width, height }) {
    const tankH = height - Math.min(((width - 40) * 5) / 6 + 40, height / 2);
    return { x: width * 0.45, y: tankH * 0.845 };
}

const startPlaying = async (page) => {
    await page.locator('#game canvas').click();
    await page.waitForTimeout(SETTLE_MS);
};

for (const [suffix, viewport, zoom] of [['', PHONE, false], ['-zoom', SMALL_PHONE, true]]) {
    let page = await open(viewport, { slowArt: true });
    await page.waitForTimeout(LOADING_SHOT_MS);
    await page.screenshot({ path: `${OUT}01-loading${suffix}.png` });
    await page.close();

    page = await open(viewport, { zoom });
    await shot(page, `02-title-new-game${suffix}`);
    await startPlaying(page);
    await shot(page, `03-tutorial-drag${suffix}`);
    await page.locator('#coachSkip').click();
    await shot(page, `03-main-new-game${suffix}`);
    await page.close();

    // The tutorial's later steps, from a save part way through: the gifts are in, a decoration is placed.
    page = await open(viewport, { progress: { ...midGame({ coins: 70, tank: { level: 1, fish: ['clownfish', 'hermit_crab', 'starfish'], decor: [] } }), tutorial: 'arrange' }, zoom });
    await startPlaying(page);
    await shot(page, `03-tutorial-arrange${suffix}`);
    await page.close();
    page = await open(viewport, { progress: { ...midGame({ coins: 70, tank: { level: 1, fish: ['clownfish', 'hermit_crab', 'starfish'] } }), tutorial: 'shop' }, zoom });
    await startPlaying(page);
    await shot(page, `03-tutorial-shop${suffix}`);
    await page.locator('#shopButton').click();
    await shot(page, `03-tutorial-shop-open${suffix}`);
    await page.close();

    page = await open(viewport, { progress: midGame(), zoom });
    await startPlaying(page);
    await shot(page, `04-main-mid-game${suffix}`);
    await page.locator('#settingsButton').click();
    await shot(page, `05-settings${suffix}`);
    // Every optional row at once, as a phone browser that can't install by itself shows them.
    await page.evaluate(() => {
        for (const id of ['updateButton', 'installButton', 'installSteps', 'installNote']) document.getElementById(id).hidden = false;
        document.getElementById('installSteps').innerHTML = '<li>點下方的「分享」</li><li>選「加入主畫面」</li>';
        document.getElementById('installNote').textContent = '要先用瀏覽器開啟';
    });
    await shot(page, `05-settings-all-rows${suffix}`);
    await page.locator('#settingsPage [data-close]').click();
    await page.locator('#shopButton').click();
    await shot(page, `06-shop-fish${suffix}`);
    await page.locator('.shop-item button:not([disabled])').first().click();
    await shot(page, `07-shop-bought${suffix}`);
    await page.locator('.shop-item button:not([disabled])').first().click();
    await page.locator('.shop-item button:not([disabled])').first().click();
    await shot(page, `08-shop-tank-full${suffix}`);
    await page.locator('[data-shop-kind="decor"]').click();
    await shot(page, `09-shop-decor${suffix}`);
    await page.locator('#shopPage [data-close]').click();
    await page.waitForTimeout(2000);
    await shot(page, `10-after-shopping${suffix}`);
    await page.close();

    page = await open(viewport, { progress: midGame({ awayMs: 3 * HOUR_MS }), zoom });
    await startPlaying(page);
    await shot(page, `11-welcome-back${suffix}`);
    await page.close();

    page = await open(viewport, { progress: midGame(), zoom });
    await startPlaying(page);
    await page.locator('#arrangeButton').click();
    await shot(page, `13-arrange${suffix}`);
    await page.close();

    page = await open(viewport, { progress: midGame(TWO_TANKS), zoom });
    await startPlaying(page);
    await shot(page, `14-second-tank${suffix}`);
    await page.close();

    page = await open(viewport, { progress: midGame({ coins: 3200 }), zoom });
    await startPlaying(page);
    const plus = newTankPlus(viewport);
    await page.mouse.click(plus.x, plus.y);
    await shot(page, `15-new-tank${suffix}`);
    await page.close();

    // One tap short of the treasure chest's unlock: the tap brings the pearl clam.
    page = await open(viewport, { progress: { ...midGame({ tank: { decor: [{ id: 'treasure_chest', x: 0.45, flip: false }] } }), feats: { taps: { 'decor:treasure_chest': 9 } } }, zoom });
    await startPlaying(page);
    const chest = chestAt(viewport);
    await page.mouse.click(chest.x, chest.y);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}18-unlock${suffix}.png` });
    await page.waitForTimeout(2500);
    await page.locator('#shopButton').click();
    await page.locator('[data-shop-kind="decor"]').click();
    await shot(page, `19-shop-unlocked${suffix}`);
    await page.close();

    page = await open(viewport, { progress: midGame({ tank: NEAR_LEVEL_UP }), zoom });
    await startPlaying(page);
    for (let i = 0; i < 8; i++) {
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${OUT}12-level-up${suffix}-${i}.png` });
    }
    await page.close();
}

for (const [name, viewport] of [['16-landscape', LANDSCAPE], ['17-desktop', DESKTOP]]) {
    const page = await open(viewport, { progress: midGame(TWO_TANKS) });
    await shot(page, `${name}-title`);
    await startPlaying(page);
    await shot(page, name);
    await page.locator('#arrangeButton').click();
    await shot(page, `${name}-arrange`);
    await page.close();
}

await browser.close();
console.log(`screens written to ${OUT}`);
