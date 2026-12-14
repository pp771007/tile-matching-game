import Phaser from 'phaser';
import { COIN_KEY, UI_FONT, comboSoundKey, COMBO_SOUND_COUNT, fishTextureKey, hallImageUrl, tankLayerKey, tankLayerUrl } from '../config';
import { speciesById } from '../core/content';
import { formatCoins } from '../core/format';
import { BOARDWALK_DECK, BOARDWALK_PLANKS, HALL_LOTS, HALL_PARTS, type HallPart, type LotShape, VISITORS, hallPartPrice } from '../core/hall';
import type { Keeper } from '../core/keeper';
import { COIN_PILL, drawPill, goldText } from './Hud';
import { cue } from '../audio/Sfx';
import { PageDrag, type Step, stepRound } from '../core/gesture';
import { SHARED_AXIS_MS, SHARED_AXIS_SLIDE, STANDARD_EASE, readMs, reducedMotion } from '../motion';
import { UnlockBanner } from './UnlockBanner';
import { uiScale } from '../screenSplit';
import { DEEP_SEA, OUTLINE, TEXT_OUTLINE } from './palette';

// The aquarium hall (docs/core-design.md「海洋館」): a seaside lot with ten plots along a boardwalk.
// Built parts stand there with visitors strolling between them; the one being built is a ghost in a
// dashed outline with its progress, the later ones fainter ghosts. A built part with a collection
// opens to its windows: what has been collected swims there, the rest is a dark shape.

export interface HallHooks {
    keeper: Keeper;
    /** The part being built was tapped: the sheet to put coins in. */
    invest(part: HallPart): void;
    /** The hall's pictures have arrived and it is on screen, taking taps. */
    shown(): void;
}

export const HALL_SCENE = 'hall';
export const hallTextureKey = (file: string) => `hall-${file}`;

// Sizes in CSS px.
const EDGE = 8;
/** Room at the top for the back button and the coin counter. */
const TOP = 72;
const LABEL_SIZE = 15;
const LABEL_ROOM = 24;
const BAR_H = 10;
const BAR_ROOM = 16;
const PLOT_PAD = 6;
const DASH = 9;
const DASH_GAP = 6;
/** How thick the boardwalk is drawn, and how wide the deck at each door. */
const PATH_W = 24;
const DECK_W = 34;
/** How far down each lot picture its beach begins, where the water ends (measured on the pictures). */
const LOT_BEACH_SHARE: Record<LotShape, number> = { tall: 0.084, wide: 0.11 };
const VISITOR_H_MAP = 34;
const VISITOR_H_HALL = 64;
const VISITOR_SPEED = 34;
const FLOOR_H = 86;
const WINDOW_GAP = 14;
/** A window's shape: at most this much wider than tall, and at least 1 / WINDOW_TALLEST as tall as wide. */
const WINDOW_WIDEST = 1.35;
const WINDOW_TALLEST = 1.1;
const WINDOW_RADIUS = 12;
const TITLE_SIZE = 28;
const COUNT_SIZE = 18;
const GIFT_SIZE = 20;

/** Faintness of a part not built yet: the one being built, then those after it. */
const GHOST_NEXT = 0.5;
const GHOST_LATER = 0.2;
const OUTLINE_NEXT = 0.95;
const OUTLINE_LATER = 0.45;

const BAR_FILL = 0x8be35f;
const GHOST = 0xffffff;
const SILHOUETTE = 0x12304a;
const WALL_TOP = 0x0c3550;
const WALL_BOTTOM = 0x061a2a;
const WINDOW_GLOW = 0x6fd6ff;
const FLOOR = 0x0b2c44;
const FLOOR_FAR = 0x123f5e;
const FLOOR_LINE = 0x2a6f96;
/** Under a species not collected that the shop sells: no condition, just not bought yet. */
const NOT_YET = '商店買得到';
const HINT_SIZE = 13;
/**
 * A name or hint shrinks to stay on one line, down to this; only past it does it wrap. 11 is the smallest
 * text style in Apple's Human Interface Guidelines (Caption 2).
 */
const LABEL_MIN_SIZE = 11;
const DUST = 0xf3e1c0;

/** Timeline, ms. */
const BUILD_GROW_MS = 520;
const DUST_MS = 700;
/** What a finished part gives stays up to be read (motion.ts readMs), then rises and fades over this long. */
const GIFT_FADE_MS = 600;
const PULSE_MS = 900;
const WAIT_MIN_MS = 1200;
const WAIT_MAX_MS = 3200;
const BOB_MS = 260;
const SWIM_MS = 4200;
const MAX_VISITORS = 8;
/** Where a visitor stops around a door: this far to either side, and this far in front of the building's base. */
const STAND_SPREAD = 24;
const STAND_FRONT_MIN = 3;
const STAND_FRONT_MAX = 10;

interface Plot {
    part: HallPart;
    /** Where the building stands: bottom centre and the box it fits in. */
    box: Phaser.Geom.Rectangle;
}

interface Point {
    x: number;
    y: number;
}

interface Walker {
    sprite: Phaser.GameObjects.Image;
    height: number;
    /** Where it goes next: the points it passes through, the last one where it stops. */
    next: (w: Walker) => Point[];
    /** On the lot: the door it is at, so the next walk follows the boardwalk from there. */
    door: number;
    timer?: Phaser.Time.TimerEvent;
}

export class HallScene extends Phaser.Scene {
    private hooks!: HallHooks;
    /** One CSS px of the interface, which grows with the screen (screenSplit.ts uiScale). */
    private px = 1;
    /** One CSS px of the page: for turning pointer positions into the CSS px gestures are measured in. */
    private cssPx = 1;
    private map!: Phaser.GameObjects.Container;
    private exhibit: Phaser.GameObjects.Container | null = null;
    private plots: Plot[] = [];
    private walkers: Walker[] = [];
    /** The map in three layers: outlines under, buildings and visitors in the middle sorted by where they stand, names over. */
    private under!: Phaser.GameObjects.Container;
    private actors!: Phaser.GameObjects.Container;
    private over!: Phaser.GameObjects.Container;
    private coinPill!: Phaser.GameObjects.Graphics;
    private coinIcon!: Phaser.GameObjects.Image;
    private coinValue!: Phaser.GameObjects.Text;
    private shownCoins = -1;
    private banner!: UnlockBanner;
    /** A build is being celebrated: taps wait. */
    private busy = false;
    /** A press in a hall's windows, which a swipe turns to the next hall (core/gesture.ts). */
    private press: PageDrag | null = null;

    constructor() {
        super(HALL_SCENE);
    }

    init(hooks: HallHooks) {
        this.hooks = hooks;
        this.exhibit = null;
        this.busy = false;
    }

    preload() {
        for (const file of [...Object.values(HALL_LOTS), BOARDWALK_PLANKS, BOARDWALK_DECK, ...HALL_PARTS.map((p) => p.file), ...VISITORS]) {
            if (!this.textures.exists(hallTextureKey(file))) this.load.image(hallTextureKey(file), hallImageUrl(file));
        }
        for (const p of HALL_PARTS) {
            const back = p.exhibit?.back;
            if (back && !this.textures.exists(tankLayerKey(back))) this.load.image(tankLayerKey(back), tankLayerUrl(back));
        }
    }

    create() {
        this.map = this.add.container();
        this.coinPill = this.add.graphics();
        this.coinIcon = this.add.image(0, 0, COIN_KEY);
        this.coinValue = this.add.text(0, 0, '', { fontFamily: UI_FONT, color: '#ffffff' }).setOrigin(0, 0.5);
        this.banner = new UnlockBanner(this);
        this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
            // A finished building on show takes the tap that sends it to its plot (the hall is busy meanwhile).
            if (this.banner.waiting) {
                this.banner.release();
                this.press = null;
                return;
            }
            this.press = this.exhibit ? new PageDrag(p.x / this.cssPx, p.y / this.cssPx, p.event.timeStamp) : null;
        });
        for (const key of ['keydown-ENTER', 'keydown-SPACE']) this.input.keyboard?.on(key, () => this.banner.release());
        this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.press?.move(p.x / this.cssPx, p.y / this.cssPx, p.event.timeStamp));
        this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.release(p));
        this.input.keyboard?.on('keydown-LEFT', () => this.stepRoom(-1));
        this.input.keyboard?.on('keydown-RIGHT', () => this.stepRoom(1));
        this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this));
        this.layout();
        this.hooks.shown();
    }

    update() {
        if (this.hooks.keeper.progress.coins !== this.shownCoins) this.drawCoins();
    }

    /** The back button: out of a hall's windows to the lot, or off the lot. False when there is nowhere further back here. */
    back(): boolean {
        if (this.busy) return true;
        if (!this.exhibit) return false;
        this.closeExhibit();
        return true;
    }

    /** Coins were put in: the progress moves, and each part they finished is built in turn. */
    invested(finished: readonly HallPart[]) {
        if (finished.length === 0) {
            this.drawMap();
            return;
        }
        this.busy = true;
        const [first, ...rest] = finished;
        this.build(first, () => (rest.length > 0 ? this.invested(rest) : (this.busy = false)));
    }

    private get built() {
        return this.hooks.keeper.progress.hall.built;
    }

    private layout() {
        this.cssPx = 1 / this.scale.zoom;
        this.px = uiScale(this.scale.width / this.cssPx, this.scale.height / this.cssPx) * this.cssPx;
        this.banner.layout(this.scale.width, this.scale.height, this.px);
        this.drawMap();
        if (this.exhibit) this.openExhibit(this.exhibit.getData('part') as HallPart);
        this.shownCoins = -1;
    }

    // ---- the coin counter, as in the tank --------------------------------

    private drawCoins() {
        const px = this.px;
        const coins = this.hooks.keeper.progress.coins;
        this.shownCoins = coins;
        this.coinValue.setText(formatCoins(coins)).setFontSize(COIN_PILL.value * px).setStroke(COIN_PILL.outline, 5 * px);
        this.coinIcon.setDisplaySize(COIN_PILL.icon * px, COIN_PILL.icon * px);
        const h = COIN_PILL.height * px;
        const content = COIN_PILL.icon * px + COIN_PILL.gap * px + this.coinValue.width;
        const w = Math.max(COIN_PILL.minWidth * px, content + 2 * COIN_PILL.padding * px);
        const x = this.scale.width / 2 - w / 2;
        const y = EDGE * px;
        drawPill(this.coinPill, x, y, w, h, px);
        const left = x + w / 2 - content / 2;
        this.coinIcon.setPosition(left + (COIN_PILL.icon * px) / 2, y + h / 2);
        this.coinValue.setPosition(left + COIN_PILL.icon * px + COIN_PILL.gap * px, y + h / 2);
        // Inside a hall its name takes the top; the balance is for the lot, where coins are put in.
        for (const o of [this.coinPill, this.coinIcon, this.coinValue]) this.children.bringToTop(o.setVisible(!this.exhibit));
    }

    // ---- the lot -----------------------------------------------------------

    /** Ten plots in a snake from the bottom (the entrance) to the top: two across on a phone, five on a wide screen. */
    private placePlots() {
        const { width, height } = this.scale;
        const px = this.px;
        const cols = width > height ? 5 : 2;
        const rows = HALL_PARTS.length / cols;
        const area = new Phaser.Geom.Rectangle(EDGE * px, TOP * px, width - 2 * EDGE * px, height - (TOP + EDGE) * px);
        const cw = area.width / cols;
        const ch = area.height / rows;
        this.plots = HALL_PARTS.map((part, i) => {
            const row = Math.floor(i / cols);
            const across = i % cols;
            const col = row % 2 === 0 ? across : cols - 1 - across;
            const x = area.x + col * cw;
            const y = area.bottom - (row + 1) * ch;
            const pad = PLOT_PAD * px;
            return { part, box: new Phaser.Geom.Rectangle(x + pad, y + pad, cw - 2 * pad, ch - 2 * pad - (LABEL_ROOM + BAR_ROOM) * px) };
        });
    }

    private drawMap() {
        const px = this.px;
        const { width, height } = this.scale;
        this.map.removeAll(true);
        this.stopWalkers();
        this.placePlots();

        // The picture covers the screen, and the beach fills everything under the top bar so no plot stands in
        // the water: the shore sits at the bar's edge, or higher where the picture's strip of sea is shorter
        // than the bar.
        const shape: LotShape = width > height ? 'wide' : 'tall';
        const beach = LOT_BEACH_SHARE[shape];
        const lot = this.add.image(width / 2, 0, hallTextureKey(HALL_LOTS[shape])).setOrigin(0.5, 0);
        const scale = Math.max(width / lot.width, height / lot.height, (height - TOP * px) / ((1 - beach) * lot.height));
        lot.setScale(scale).setY(Math.min(0, TOP * px - beach * lot.height * scale));
        this.map.add(lot);

        // The boardwalk from plot to plot, in building order: planks repeating along each straight stretch,
        // turned to run its way, and a round deck at every door covering the joins.
        const doors = this.plots.map((p) => new Phaser.Math.Vector2(p.box.centerX, p.box.bottom));
        const thick = PATH_W * px;
        const planks = this.textures.get(hallTextureKey(BOARDWALK_PLANKS)).getSourceImage();
        doors.slice(1).forEach((to, i) => {
            const from = doors[i];
            const walk = this.add.tileSprite((from.x + to.x) / 2, (from.y + to.y) / 2, Phaser.Math.Distance.BetweenPoints(from, to), thick, hallTextureKey(BOARDWALK_PLANKS));
            walk.setTileScale(thick / planks.height).setRotation(Phaser.Math.Angle.BetweenPoints(from, to));
            this.map.add(walk);
        });
        for (const d of doors) {
            const deck = this.add.image(d.x, d.y, hallTextureKey(BOARDWALK_DECK));
            this.map.add(deck.setScale((DECK_W * px) / deck.width));
        }
        this.under = this.add.container();
        this.actors = this.add.container();
        this.over = this.add.container();
        this.map.add([this.under, this.actors, this.over]);

        this.plots.forEach((plot, i) => this.drawPlot(plot, i));
        if (this.built > 0) {
            const built = doors.slice(0, this.built);
            this.startWalkers(
                this.actors,
                VISITOR_H_MAP,
                (w) => {
                    w.door = Phaser.Math.Between(0, built.length - 1);
                    return built[w.door];
                },
                (w) => alongBoardwalk(w, built),
            );
        }
        this.actors.sort('y');
        this.children.bringToTop(this.map);
        if (this.exhibit) this.children.bringToTop(this.exhibit);
        this.drawCoins();
    }

    private drawPlot(plot: Plot, index: number) {
        const px = this.px;
        const { box, part } = plot;
        const built = index < this.built;
        const building = this.add.image(box.centerX, box.bottom, hallTextureKey(part.file)).setOrigin(0.5, 1);
        building.setScale(Math.min(box.width / building.width, box.height / building.height));
        building.setData('part', part.id);
        if (!built) {
            const next = index === this.built;
            building.setTint(GHOST).setTintMode(Phaser.TintModes.FILL).setAlpha(next ? GHOST_NEXT : GHOST_LATER);
            const outline = this.add.graphics();
            dashedRect(outline, box, 3 * px, DASH * px, DASH_GAP * px, next ? OUTLINE_NEXT : OUTLINE_LATER);
            this.under.add(outline);
            if (next) this.tweens.add({ targets: outline, alpha: 0.45, duration: PULSE_MS, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        }
        this.actors.add(building);

        const label = this.add
            .text(box.centerX, box.bottom + (LABEL_ROOM / 2 + 2) * px, part.name, { fontFamily: UI_FONT, color: '#ffffff' })
            .setOrigin(0.5)
            .setFontSize(LABEL_SIZE * px)
            .setStroke(TEXT_OUTLINE, 5 * px)
            .setAlpha(built || index === this.built ? 1 : 0.75);
        this.over.add(label);

        if (index === this.built) {
            const paid = this.hooks.keeper.progress.hall.paid;
            const w = Math.min(box.width, 120 * px);
            const x = box.centerX - w / 2;
            const y = box.bottom + (LABEL_ROOM + 3) * px;
            const bar = this.add.graphics();
            bar.fillStyle(0xffffff).fillRoundedRect(x - 2 * px, y - 2 * px, w + 4 * px, (BAR_H + 4) * px, ((BAR_H + 4) / 2) * px);
            bar.fillStyle(OUTLINE).fillRoundedRect(x, y, w, BAR_H * px, (BAR_H / 2) * px);
            const share = paid / hallPartPrice(index);
            if (share > 0) bar.fillStyle(BAR_FILL).fillRoundedRect(x, y, Math.max(BAR_H * px, w * share), BAR_H * px, (BAR_H / 2) * px);
            this.over.add(bar);
        }
    }

    private release(p: Phaser.Input.Pointer) {
        const press = this.press;
        this.press = null;
        if (!press?.dragging) {
            this.tap(p.x, p.y);
            return;
        }
        const step = press.end(p.x / this.cssPx, this.scale.width / this.cssPx);
        if (step !== 0) this.stepRoom(step);
    }

    /** The halls with windows that are built, in the lot's order: the ones a swipe goes through. */
    private get rooms(): HallPart[] {
        return HALL_PARTS.slice(0, this.built).filter((p) => p.exhibit);
    }

    /** From one hall's windows to the next built one's; they go round, as the tanks do. */
    private stepRoom(step: Step) {
        if (!this.exhibit || this.busy || document.querySelector('dialog[open]')) return;
        const rooms = this.rooms;
        if (rooms.length < 2) return;
        const at = rooms.indexOf(this.exhibit.getData('part') as HallPart);
        cue('swish');
        this.openExhibit(rooms[stepRound(at, step, rooms.length)], step);
    }

    private tap(x: number, y: number) {
        if (this.busy || this.exhibit) return;
        const index = this.plots.findIndex((p) => Phaser.Geom.Rectangle.Contains(p.box, x, y) || inLabel(p, x, y, this.px));
        if (index < 0) return;
        const part = this.plots[index].part;
        if (index === this.built) this.hooks.invest(part);
        else if (index < this.built) {
            if (part.exhibit) {
                cue('open');
                this.openExhibit(part);
            }
            else this.showGift(this.plots[index]);
        }
    }

    // ---- building a part ---------------------------------------------------

    /** The building pops up in the middle, flies to its plot, grows out of the ground in a puff of sand, and says what it gives. */
    private build(part: HallPart, done: () => void) {
        const plot = this.plots.find((p) => p.part === part)!;
        this.drawMap();
        const standing = this.actors.list.find((o) => o instanceof Phaser.GameObjects.Image && o.getData('part') === part.id) as Phaser.GameObjects.Image;
        standing.setVisible(false);
        if (this.cache.audio.exists(comboSoundKey(COMBO_SOUND_COUNT))) this.sound.play(comboSoundKey(COMBO_SOUND_COUNT));
        this.banner.play({
            texture: hallTextureKey(part.file),
            title: '蓋好了！',
            name: part.name,
            landing: () => ({ x: plot.box.centerX, y: plot.box.bottom - standing.displayHeight / 2, width: standing.displayWidth }),
            onLanded: () => {
                const full = standing.scaleY;
                standing.setVisible(true).setScale(standing.scaleX, full * 0.2);
                this.tweens.add({ targets: standing, scaleY: full, duration: BUILD_GROW_MS, ease: 'Back.easeOut' });
                this.dust(plot.box.centerX, plot.box.bottom, plot.box.width);
                this.showGift(plot, done);
            },
        });
    }

    private dust(x: number, y: number, width: number) {
        const px = this.px;
        for (let i = 0; i < 12; i++) {
            const r = Phaser.Math.Between(6, 13) * px;
            const puff = this.add.circle(x + Phaser.Math.FloatBetween(-0.4, 0.4) * width, y, r, DUST);
            this.tweens.add({
                targets: puff,
                x: puff.x + Phaser.Math.FloatBetween(-0.35, 0.35) * width,
                y: y - Phaser.Math.Between(10, 40) * px,
                scale: 1.8,
                alpha: 0,
                duration: DUST_MS,
                ease: 'Cubic.easeOut',
                onComplete: () => puff.destroy(),
            });
        }
    }

    /** What a part gave, rising over it for a moment. */
    private showGift(plot: Plot, done?: () => void) {
        const px = this.px;
        const gift = this.add
            .text(plot.box.centerX, plot.box.centerY, `送你 ${plot.part.gives}`, { fontFamily: UI_FONT, color: '#ffffff', align: 'center' })
            .setOrigin(0.5)
            .setFontSize(GIFT_SIZE * px)
            .setStroke(TEXT_OUTLINE, 6 * px)
            .setWordWrapWidth(Math.max(plot.box.width * 1.3, 150 * px), true);
        gift.setX(Phaser.Math.Clamp(gift.x, gift.width / 2 + EDGE * px, this.scale.width - gift.width / 2 - EDGE * px));
        gift.setScale(0.5);
        this.tweens.add({ targets: gift, scale: 1, duration: 240, ease: 'Back.easeOut' });
        this.tweens.add({
            targets: gift,
            y: gift.y - 30 * px,
            alpha: 0,
            delay: readMs(gift.text),
            duration: GIFT_FADE_MS,
            onComplete: () => {
                gift.destroy();
                done?.();
            },
        });
    }

    // ---- a hall's windows --------------------------------------------------

    /** `step`: coming from the hall beside, which stays under the new one while it comes in from that side. */
    private openExhibit(part: HallPart, step: Step | null = null) {
        const px = this.px;
        const { width, height } = this.scale;
        const exhibit = part.exhibit!;
        const leaving = step !== null && !reducedMotion() ? this.exhibit : null;
        if (!leaving) this.exhibit?.destroy();
        this.stopWalkers();
        const box = this.add.container();
        box.setData('part', part);
        this.exhibit = box;

        // A dark hall, as aquariums are: the light comes from the windows.
        const wall = this.add.graphics();
        wall.fillGradientStyle(WALL_TOP, WALL_TOP, WALL_BOTTOM, WALL_BOTTOM, 1).fillRect(0, 0, width, height);
        box.add(wall);

        const owned = this.hooks.keeper.progress.owned;
        const have = exhibit.species.filter((id) => (owned[id] ?? 0) > 0).length;
        const title = goldText(this.add.text(width / 2, (TOP - 14) * px, part.name, { fontFamily: UI_FONT }).setOrigin(0.5, 1), TITLE_SIZE, px);
        const count = this.add
            .text(width / 2, (TOP - 12) * px, `${have} / ${exhibit.species.length}`, { fontFamily: UI_FONT, color: '#ffffff' })
            .setOrigin(0.5, 0)
            .setFontSize(COUNT_SIZE * px)
            .setStroke(TEXT_OUTLINE, 5 * px);
        box.add([title, count]);

        // The windows, as large as fit between the title and the floor: every number of columns is tried,
        // and the one with the biggest windows wins, whatever the screen's shape and the exhibit's size.
        const n = exhibit.species.length;
        const top = (TOP + COUNT_SIZE + 10) * px;
        const floorY = height - FLOOR_H * px;
        const gap = WINDOW_GAP * px;
        const label = (LABEL_ROOM + HINT_SIZE + 4) * px;
        const grid = (cols: number) => {
            const rows = Math.ceil(n / cols);
            const cellW = (width - 2 * EDGE * px - (cols - 1) * gap) / cols;
            const cellH = (floorY - top - gap - rows * gap) / rows;
            const winW = Math.min(cellW, (cellH - label) * WINDOW_WIDEST);
            const winH = Math.min(cellH - label, winW / WINDOW_TALLEST);
            return { cols, cellW, cellH, winW, winH };
        };
        const { cols, cellW, cellH, winW, winH } = Array.from({ length: n }, (_, i) => grid(i + 1)).reduce((best, g) =>
            g.winW * g.winH > best.winW * best.winH ? g : best,
        );
        const fronts: { x: number; y: number }[] = [];
        exhibit.species.forEach((id, i) => {
            const row = Math.floor(i / cols);
            const inRow = Math.min(cols, n - row * cols);
            // Each window stands in the middle of its cell, and its name may use the cell's whole width.
            const rowW = inRow * cellW + (inRow - 1) * gap;
            const x = width / 2 - rowW / 2 + (i % cols) * (cellW + gap) + (cellW - winW) / 2;
            const y = top + row * (cellH + gap) + (cellH - winH - label) / 2;
            this.drawWindow(box, exhibit.back, id, (owned[id] ?? 0) > 0, x, y, winW, winH, cellW);
            fronts.push({ x: x + winW / 2, y: floorY + FLOOR_H * px * 0.55 });
        });

        const floor = this.add.graphics();
        floor.fillGradientStyle(FLOOR, FLOOR, FLOOR_FAR, FLOOR_FAR, 1).fillRect(0, floorY, width, height - floorY);
        floor.fillStyle(FLOOR_LINE).fillRect(0, floorY, width, 3 * px);
        box.add(floor);
        const spots = fronts.concat([
            { x: -VISITOR_H_HALL * px, y: fronts[0].y },
            { x: width + VISITOR_H_HALL * px, y: fronts[0].y },
        ]);
        const visitors = this.add.container();
        box.add(visitors);
        this.startWalkers(
            visitors,
            VISITOR_H_HALL,
            () => Phaser.Utils.Array.GetRandom(spots),
            () => [Phaser.Utils.Array.GetRandom(spots)],
        );
        this.children.bringToTop(box);
        if (leaving) {
            box.setPosition(step! * SHARED_AXIS_SLIDE * px, 0).setAlpha(0);
            this.tweens.add({ targets: box, x: 0, alpha: 1, duration: SHARED_AXIS_MS, ease: STANDARD_EASE, onComplete: () => leaving.destroy() });
        }
        this.drawCoins();
    }

    /**
     * One window of the hall: the hall's water behind glass, and the species swimming in it if collected,
     * otherwise its dark shape and how to get it.
     */
    private drawWindow(box: Phaser.GameObjects.Container, backFile: string, id: string, have: boolean, x: number, y: number, w: number, h: number, labelW: number) {
        const px = this.px;
        const species = speciesById(id)!;
        const r = WINDOW_RADIUS * px;
        const glow = this.add.graphics();
        glow.fillStyle(WINDOW_GLOW, 0.18).fillRoundedRect(x - 14 * px, y - 14 * px, w + 28 * px, h + 28 * px, r + 14 * px);
        glow.fillStyle(WINDOW_GLOW, 0.18).fillRoundedRect(x - 7 * px, y - 7 * px, w + 14 * px, h + 14 * px, r + 7 * px);
        box.add(glow);
        // The middle of the water picture, cut to the window's shape; the frame on top hides the square corners.
        const water = this.add.image(x + w / 2, y + h / 2, tankLayerKey(backFile));
        const scale = Math.max(w / water.width, h / water.height);
        const cw = w / scale;
        const ch = h / scale;
        water.setCrop((water.width - cw) / 2, (water.height - ch) / 2, cw, ch).setScale(scale);
        box.add(water);
        const g = this.add.graphics();
        g.fillStyle(0xffffff, 0.2).fillRoundedRect(x + w * 0.08, y + h * 0.06, w * 0.5, h * 0.08, h * 0.04);
        g.lineStyle(8 * px, DEEP_SEA).strokeRoundedRect(x - 2 * px, y - 2 * px, w + 4 * px, h + 4 * px, r);
        g.lineStyle(3 * px, 0xffffff).strokeRoundedRect(x + 1 * px, y + 1 * px, w - 2 * px, h - 2 * px, r - 2 * px);
        box.add(g);

        const fish = this.add.image(x + w / 2, y + h / 2, fishTextureKey(species.file));
        const fit = Math.min((w * 0.68) / fish.width, (h * 0.68) / fish.height);
        fish.setScale(fit);
        box.add(fish);
        if (have) {
            // Swims across its window and back, turning at each end (the art faces left).
            const reach = Math.max(0, (w - fish.displayWidth) / 2 - 6 * px);
            fish.x -= reach * 0.5;
            this.tweens.add({
                targets: fish,
                x: fish.x + reach,
                duration: SWIM_MS,
                yoyo: true,
                repeat: -1,
                ease: 'Sine.easeInOut',
                onYoyo: () => fish.setFlipX(false),
                onRepeat: () => fish.setFlipX(true),
            });
            fish.setFlipX(true);
            this.tweens.add({ targets: fish, y: fish.y - 5 * px, duration: SWIM_MS / 3, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        } else {
            fish.setTint(SILHOUETTE).setTintMode(Phaser.TintModes.FILL).setAlpha(0.85);
            box.add(goldText(this.add.text(x + w / 2, y + h / 2, '?', { fontFamily: UI_FONT }).setOrigin(0.5), Math.min(w, h) * 0.3 / px, px));
        }
        const name = this.add
            .text(x + w / 2, y + h + 8 * px, have ? species.name : (species.unlock?.hint ?? NOT_YET), {
                fontFamily: UI_FONT,
                color: have ? '#ffffff' : '#bfe9ff',
                align: 'center',
            })
            .setOrigin(0.5, 0)
            .setStroke(TEXT_OUTLINE, 5 * px);
        // Chinese wraps at any character, which can cut a word in two: shrink to one line first.
        const size = (have ? LABEL_SIZE : HINT_SIZE) * px;
        name.setFontSize(size);
        if (name.width > labelW) name.setFontSize(Math.max(LABEL_MIN_SIZE * px, (size * labelW) / name.width));
        box.add(name.setWordWrapWidth(labelW, true));
    }

    private closeExhibit() {
        cue('close');
        this.stopWalkers();
        this.exhibit?.destroy();
        this.exhibit = null;
        this.drawMap();
    }

    // ---- visitors ----------------------------------------------------------

    /**
     * Visitors wander, a little hop in each step, and stand a while where they stop. `layer` is sorted by
     * where things stand (their feet), so whatever is nearer is drawn in front: a visitor walking up behind
     * a building is hidden by it, one at its door is in front. Only feet-anchored things go in `layer`.
     */
    private startWalkers(layer: Phaser.GameObjects.Container, height: number, start: (w: Walker) => Point, next: (w: Walker) => Point[]) {
        const count = Math.min(MAX_VISITORS, Math.max(2, this.built));
        for (let i = 0; i < count; i++) {
            const file = VISITORS[i % VISITORS.length];
            const sprite = this.add.image(0, 0, hallTextureKey(file)).setOrigin(0.5, 1);
            sprite.setScale((height * this.px) / sprite.height);
            const walker: Walker = { sprite, height, next, door: 0 };
            const at = this.standingNear(start(walker));
            sprite.setPosition(at.x, at.y);
            layer.add(sprite);
            this.walkers.push(walker);
            walker.timer = this.time.delayedCall(Phaser.Math.Between(0, WAIT_MAX_MS), () => this.walk(walker));
        }
        layer.sort('y');
    }

    /** A spot just in front of `p`: visitors stop around a door, not on it, and in front of what stands there. */
    private standingNear(p: Point): Point {
        return { x: p.x + Phaser.Math.Between(-STAND_SPREAD, STAND_SPREAD) * this.px, y: p.y + Phaser.Math.Between(STAND_FRONT_MIN, STAND_FRONT_MAX) * this.px };
    }

    private walk(w: Walker) {
        if (!w.sprite.active) return;
        const points = w.next(w);
        points[points.length - 1] = this.standingNear(points[points.length - 1]);
        this.walkThrough(w, points, 0);
    }

    private walkThrough(w: Walker, points: Point[], i: number) {
        if (!w.sprite.active) return;
        if (i === points.length) {
            w.timer = this.time.delayedCall(Phaser.Math.Between(WAIT_MIN_MS, WAIT_MAX_MS), () => this.walk(w));
            return;
        }
        const { x, y } = points[i];
        const distance = Phaser.Math.Distance.Between(w.sprite.x, w.sprite.y, x, y);
        w.sprite.setFlipX(x > w.sprite.x);
        const duration = (distance / (VISITOR_SPEED * this.px)) * 1000;
        const baseScale = (w.height * this.px) / w.sprite.height;
        this.tweens.add({ targets: w.sprite, scaleY: baseScale * 0.94, duration: BOB_MS, yoyo: true, repeat: Math.max(0, Math.round(duration / (2 * BOB_MS)) - 1) });
        this.tweens.add({
            targets: w.sprite,
            x,
            y,
            duration,
            onUpdate: () => w.sprite.parentContainer?.sort('y'),
            onComplete: () => {
                w.sprite.setScale(baseScale);
                this.walkThrough(w, points, i + 1);
            },
        });
    }

    private stopWalkers() {
        for (const w of this.walkers) {
            w.timer?.remove();
            this.tweens.killTweensOf(w.sprite);
            w.sprite.destroy();
        }
        this.walkers = [];
    }
}

/** The doors from where the visitor is to a random one, one after another along the boardwalk. */
function alongBoardwalk(w: Walker, doors: Point[]): Point[] {
    const to = Phaser.Math.Between(0, doors.length - 1);
    const step = to >= w.door ? 1 : -1;
    const points: Point[] = [];
    for (let i = w.door + step; step > 0 ? i <= to : i >= to; i += step) points.push(doors[i]);
    w.door = to;
    return points.length > 0 ? points : [doors[to]];
}

/** Whether (x, y) is on a plot's name, which is tappable too. */
function inLabel(plot: Plot, x: number, y: number, px: number) {
    const { box } = plot;
    return x >= box.x && x <= box.right && y >= box.bottom && y <= box.bottom + (LABEL_ROOM + BAR_ROOM) * px;
}

/** A rounded-corner-free dashed outline: Phaser draws no dashes itself. */
function dashedRect(g: Phaser.GameObjects.Graphics, r: Phaser.Geom.Rectangle, width: number, dash: number, gap: number, alpha: number) {
    g.lineStyle(width, 0xffffff, alpha);
    const corners = [
        [r.left, r.top],
        [r.right, r.top],
        [r.right, r.bottom],
        [r.left, r.bottom],
        [r.left, r.top],
    ];
    for (let i = 0; i < 4; i++) {
        const [x1, y1] = corners[i];
        const [x2, y2] = corners[i + 1];
        const length = Math.hypot(x2 - x1, y2 - y1);
        for (let d = 0; d < length; d += dash + gap) {
            const a = d / length;
            const b = Math.min(length, d + dash) / length;
            g.lineBetween(x1 + (x2 - x1) * a, y1 + (y2 - y1) * a, x1 + (x2 - x1) * b, y1 + (y2 - y1) * b);
        }
    }
}
