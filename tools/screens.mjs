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
/**
 * Every page starts at noon on a fixed day and its clock runs on from there, so the shots are the same
 * whenever this runs: no night-only gift popping up over another screen, and saves are "last seen" right then.
 */
const NOON = new Date(2026, 5, 1, 12).getTime();
/** Lv.1 needs 200 portions (docs/core-design.md); this tank is a few bites short and has feed waiting. */
const NEAR_LEVEL_UP = { level: 1, xp: 196, pellets: [6, 6] };
/** The feed lies on the sand wherever it fell, so a fish reaches it after anything from 2 to 6 s; ample room. */
const LEVEL_UP_WAIT_MS = 20_000;
const POLL_MS = 250;
const LEVEL_UP_SHOTS = 8;
const LEVEL_UP_SHOT_GAP_MS = 400;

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
    lastSeen: NOON - (over.awayMs ?? 0),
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

/** Waits until the game has saved the first tank at `level`. */
async function waitForSavedLevel(page, level) {
    const deadline = Date.now() + LEVEL_UP_WAIT_MS;
    for (;;) {
        const saved = await page.evaluate(async () => {
            const db = await new Promise((resolve, reject) => {
                const r = indexedDB.open('tile-matching-aquarium', 1);
                r.onsuccess = () => resolve(r.result);
                r.onerror = () => reject(r.error);
            });
            const text = await new Promise((resolve) => {
                const get = db.transaction('save').objectStore('save').get('progress');
                get.onsuccess = () => resolve(get.result);
            });
            db.close();
            return JSON.parse(text).tanks[0].level;
        });
        if (saved >= level) return;
        if (Date.now() > deadline) throw new Error(`no level ${level} after ${LEVEL_UP_WAIT_MS} ms (saved: ${saved})`);
        await page.waitForTimeout(POLL_MS);
    }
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
    await page.clock.install({ time: NOON });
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

/**
 * A fish's name tag (nameTag.ts): the fish swim, so taps go across the tank's open water, row by row, until
 * one hits a fish, a few times over as they move. The water between the button columns, under the coin plate,
 * on a phone held upright.
 */
async function tapAFish(page, viewport) {
    const STEP = 0.04;
    const ROUNDS = 3;
    for (let round = 0; round < ROUNDS; round++) {
        for (let y = 0.14; y < 0.46; y += STEP) {
            for (let x = 0.34; x < 0.68; x += STEP) {
                await page.mouse.click(viewport.width * x, viewport.height * y);
                if (await page.locator('#nameTag').isVisible()) return true;
            }
        }
    }
    return false;
}

/**
 * The drawer's 改裝 tab, drawn in the canvas (view/Arranger.ts): the third of three tabs that share the
 * width 完成 leaves, along the top of the board's tray.
 */
const MODS_TAB = { [PHONE.width]: { x: 222, y: 471 }, [SMALL_PHONE.width]: { x: 220, y: 360 } };
/**
 * The middle of plot i on the hall's lot (view/HallScene.ts): the canvas is the page less a 5 px border,
 * 72 px are kept at the top and 8 px round the edge; the plots snake up from the bottom, two across on
 * a phone and five on a wide screen, the building in the upper part of each.
 */
function hallPlot({ width, height }, i) {
    const w = width - 10;
    const h = height - 10;
    const cols = w > h ? 5 : 2;
    const cw = (w - 16) / cols;
    const ch = (h - 80) / (10 / cols);
    const row = Math.floor(i / cols);
    const col = row % 2 === 0 ? i % cols : cols - 1 - (i % cols);
    return { x: 5 + 8 + col * cw + cw / 2, y: 5 + h - 8 - (row + 1) * ch + ch * 0.4 };
}
/** Four parts built and coins in the fifth; a collection that fills some windows and not others. */
const halfHall = () => ({
    ...midGame({ coins: 60000 }),
    owned: { clownfish: 2, hermit_crab: 1, sardine: 1, goldfish: 2, octopus: 1, shark: 1, sea_turtle: 1, whale: 1 },
    hall: { built: 4, paid: 30000 },
});
/**
 * Every part built: two songs to choose, the hall's themes and lights in the drawer. Its gifts were handed
 * out long ago, so no "new friend" pops up over the screen being shot.
 */
const fullHall = () => ({
    ...midGame(),
    hall: { built: 10, paid: 0 },
    mods: ['kelp'],
    unlocked: ['fish:winged_whale', 'decor:hall_sign', 'decor:giant_shell', 'decor:teacup_house'],
});

/** A tank wearing a backboard and the neon light, with more mods owned for the drawer. */
const MODDED = { mods: ['kelp', 'deep', 'whiteSand', 'gold', 'neon', 'moon', 'warm'], tank: { mods: { back: 'kelp', light: 'neon', frame: 'gold' } } };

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
    if (await tapAFish(page, viewport)) await shot(page, `04b-name-tag${suffix}`);
    else console.log(`04b-name-tag${suffix}: no fish was hit, no shot`);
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
    await page.locator('#tankPage [data-close]').click();
    // 我的魚缸: the dot of the tank on screen, one slot left of the "+".
    await page.mouse.click(plus.x - 30, plus.y);
    await shot(page, `15b-my-tanks${suffix}`);
    await page.close();

    // One tap short of the treasure chest's unlock: the tap brings the pearl clam.
    page = await open(viewport, { progress: { ...midGame({ tank: { decor: [{ id: 'treasure_chest', x: 0.45, flip: false }] } }), feats: { taps: { 'decor:treasure_chest': 9 } } }, zoom });
    await startPlaying(page);
    const chest = chestAt(viewport);
    await page.mouse.click(chest.x, chest.y);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}18-unlock${suffix}.png` });
    // The gift waits for a tap, then flies to its place.
    await page.mouse.click(chest.x, chest.y);
    await page.waitForTimeout(SETTLE_MS);
    await page.locator('#shopButton').click();
    await page.locator('[data-shop-kind="decor"]').click();
    await shot(page, `19-shop-unlocked${suffix}`);
    await page.close();

    // Special feed: the shop page, the window of what's left, and moonlight over the tank.
    page = await open(viewport, { progress: { ...midGame({ coins: 2400 }), feeds: { star: 3, moon: 1 } }, zoom });
    await startPlaying(page);
    await page.locator('#shopButton').click();
    await page.locator('[data-shop-kind="feed"]').click();
    await shot(page, `20-shop-feed${suffix}`);
    await page.locator('#shopPage [data-close]').click();
    await page.locator('#feedButton').click();
    await shot(page, `21-feed-window${suffix}`);
    await page.locator('#feedList .feed-card').last().click();
    await page.waitForTimeout(3500);
    await shot(page, `22-moonlight${suffix}`);
    await page.close();

    // Orb skins: the look page, the confirm sheet, the board in the new skin, and settings to switch back.
    page = await open(viewport, { progress: midGame({ coins: 5000 }), zoom });
    await startPlaying(page);
    await page.locator('#shopButton').click();
    await page.locator('[data-shop-kind="look"]').click();
    await shot(page, `23-shop-look${suffix}`);
    await page.locator('#shopList .look-section:last-child .shop-item button').first().click();
    await shot(page, `24-skin-sheet${suffix}`);
    await page.locator('#buySkinButton').click();
    await shot(page, `25-skin-bought${suffix}`);
    await page.locator('#shopPage [data-close]').click();
    await page.waitForTimeout(800);
    await shot(page, `26-board-jelly${suffix}`);
    await page.locator('#settingsButton').click();
    await shot(page, `27-settings-skins${suffix}`);
    await page.close();

    // Tank mods: a tank wearing some, and the drawer's 改裝 page to switch them.
    page = await open(viewport, { progress: { ...midGame({ tank: MODDED.tank }), mods: MODDED.mods }, zoom });
    await startPlaying(page);
    await shot(page, `28-modded-tank${suffix}`);
    await page.locator('#arrangeButton').click();
    await page.waitForTimeout(SETTLE_MS);
    await page.mouse.click(MODS_TAB[viewport.width].x, MODS_TAB[viewport.width].y);
    await shot(page, `29-drawer-mods${suffix}`);
    await page.close();

    // The aquarium hall: the lot half built, the sheet for the next part, a hall's windows, the lot finished.
    page = await open(viewport, { progress: halfHall(), zoom });
    await startPlaying(page);
    await page.locator('#hallButton').click();
    await shot(page, `30-hall${suffix}`);
    let at = hallPlot(viewport, 4);
    await page.mouse.click(at.x, at.y);
    await shot(page, `31-hall-sheet${suffix}`);
    await page.locator('#hallPage [data-close]').click();
    at = hallPlot(viewport, 1);
    await page.mouse.click(at.x, at.y);
    await shot(page, `32-hall-tunnel${suffix}`);
    await page.close();

    page = await open(viewport, { progress: fullHall(), zoom });
    await startPlaying(page);
    await page.locator('#hallButton').click();
    await shot(page, `33-hall-finished${suffix}`);
    await page.locator('#backButton').click();
    // Watching the tank, its buttons up.
    await page.locator('#viewButton').click();
    await shot(page, `33b-viewing${suffix}`);
    await page.locator('#backButton').click();
    await page.locator('#settingsButton').click();
    await shot(page, `34-settings-songs${suffix}`);
    await page.locator('#settingsPage [data-close]').click();
    await page.locator('#arrangeButton').click();
    await page.waitForTimeout(SETTLE_MS);
    await page.mouse.click(MODS_TAB[viewport.width].x, MODS_TAB[viewport.width].y);
    await shot(page, `35-drawer-themes${suffix}`);
    await page.close();

    // When a fish reaches the feed is up to where it swims, so the level is gained while watching the tank:
    // the celebration waits until play is back (ui.tankCovered), and leaving with Esc starts it on cue.
    page = await open(viewport, { progress: midGame({ tank: NEAR_LEVEL_UP }), zoom });
    await startPlaying(page);
    await page.locator('#viewButton').click();
    await waitForSavedLevel(page, NEAR_LEVEL_UP.level + 1);
    await page.keyboard.press('Escape');
    for (let i = 0; i < LEVEL_UP_SHOTS; i++) {
        await page.waitForTimeout(LEVEL_UP_SHOT_GAP_MS);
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

    const hall = await open(viewport, { progress: halfHall() });
    await startPlaying(hall);
    await hall.locator('#hallButton').click();
    await shot(hall, `${name}-hall`);
    const at = hallPlot(viewport, 1);
    await hall.mouse.click(at.x, at.y);
    await shot(hall, `${name}-hall-tunnel`);
    await hall.close();
}

await browser.close();
console.log(`screens written to ${OUT}`);
