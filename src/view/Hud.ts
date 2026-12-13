import Phaser from 'phaser';
import { COIN_KEY, TIMING, UI_FONT } from '../config';
import { ECONOMY } from '../core/economy';
import { formatCoins } from '../core/format';
import { FISH_GLYPH_KEY } from './hudArt';

// Sizes in CSS px.
const EDGE = 8;
const PILL_HEIGHT = 40;
const PILL_PADDING = 14;
const PILL_GAP = 8;
const PILL_MIN_WIDTH = 120;
const PILL_RING = 3;
const PILL_RIM = 3;
const COIN_ICON = 30;
const VALUE_SIZE = 24;
const SMALL_VALUE_SIZE = 18;
const LEVEL_SIZE = 52;
const LEVEL_TRACK = 5;
const FISH_ICON = 22;
/** The fish count's gap under the level ring, when the top row has no room for it beside the ring. */
const FISH_DROP_GAP = 4;
/** The widest the fish count gets: whether the top row has room is decided on this, so it doesn't flip as fish come. */
const WIDEST_FISH_COUNT = `${ECONOMY.capacityMax}/${ECONOMY.capacityMax}`;
const COMBO_SIZE = 40;
const POP_SIZE = 20;
/** Below the pills, clear of them even at the pop's largest. */
const COMBO_TOP = 96;
const SPARKS = 50;

// The pills match the settings panel and the board tray: navy ring, white rim, aqua face.
const RING_COLOR = 0x0b5f8a;
const RIM_COLOR = 0xffffff;
const FACE_COLOR = 0x1f9fd0;
const TRACK_COLOR = 0x0b4f75;
const PROGRESS_COLOR = 0x8be35f;
const OUTLINE = '#0b4f75';
const GOLD_FILL = ['#fff7b0', '#ffc93c', '#ff8c1a'];
const GOLD_OUTLINE = '#7a2e00';
const POP_OUTLINE = '#8a4b00';

/** How long the combo stays after the last group, then how long it takes to fade. */
const COMBO_HOLD = 900;
const COMBO_FADE = 400;
const POP_SCALE = 1.6;
/** Coins earned within this long join one bigger coin (docs/core-design.md「介面」). */
const COIN_MERGE_MS = 1000;
const COIN_FLIGHT_MS = 600;
const COIN_MAX_GROWTH = 1.8;
/** The ring's flash when the level-up medal lands in it. */
const RING_FLASH_MS = 380;
const RING_FLASH_GROWTH = 1.9;
const RING_FLASH_COLOR = 0xfff3b0;

interface Pill {
    g: Phaser.GameObjects.Graphics;
    x: number;
    y: number;
    w: number;
    h: number;
}

interface CoinBurst {
    coin: Phaser.GameObjects.Image;
    label: Phaser.GameObjects.Text;
    amount: number;
}

/** The gold celebration lettering (COMBO, a new friend): `size` in CSS px. */
/** The navy-ringed aqua pill that numbers sit on (docs/visual-style.md「數字放進數字牌」). */
export function drawPill(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, px: number) {
    const ring = PILL_RING * px;
    const inner = ring + PILL_RIM * px;
    const faceH = h - 2 * inner;
    const glossInset = inner + faceH * 0.4;
    return g
        .clear()
        .fillStyle(RING_COLOR)
        .fillRoundedRect(x, y, w, h, h / 2)
        .fillStyle(RIM_COLOR)
        .fillRoundedRect(x + ring, y + ring, w - 2 * ring, h - 2 * ring, h / 2 - ring)
        .fillStyle(FACE_COLOR)
        .fillRoundedRect(x + inner, y + inner, w - 2 * inner, faceH, faceH / 2)
        .fillStyle(0xffffff, 0.25)
        .fillRoundedRect(x + glossInset, y + inner + faceH * 0.1, w - 2 * glossInset, faceH * 0.35, (faceH * 0.35) / 2);
}

/** The coin counter's sizes, for other screens that show the balance the same way. */
export const COIN_PILL = { height: PILL_HEIGHT, padding: PILL_PADDING, gap: PILL_GAP, minWidth: PILL_MIN_WIDTH, icon: COIN_ICON, value: VALUE_SIZE, outline: OUTLINE };

export function goldText(text: Phaser.GameObjects.Text, size: number, px: number) {
    text.setFontSize(size * px)
        .setStroke(GOLD_OUTLINE, (size / 5) * px)
        .setShadow(0, 3 * px, 'rgba(0, 0, 0, 0.4)', 2 * px, true, true);
    // The gradient lives in the text's own canvas, so it follows the font size.
    const fill = text.context.createLinearGradient(0, 0, 0, text.height);
    GOLD_FILL.forEach((color, i) => fill.addColorStop(i / (GOLD_FILL.length - 1), color));
    return text.setFill(fill);
}

/**
 * Coins, the tank's level and fish count, combo and level-up pops, drawn in the game canvas
 * rather than as page text: page text grows with the phone's system font size while the
 * canvas doesn't, and the two end up on top of each other (CLAUDE.md「介面」).
 */
export class Hud {
    private readonly root: Phaser.GameObjects.Container;
    private readonly coinPill: Pill;
    private readonly coinIcon: Phaser.GameObjects.Image;
    private readonly coinValue: Phaser.GameObjects.Text;
    private readonly level: Phaser.GameObjects.Graphics;
    private readonly levelValue: Phaser.GameObjects.Text;
    private readonly fishPill: Pill;
    private readonly fishIcon: Phaser.GameObjects.Image;
    private readonly fishValue: Phaser.GameObjects.Text;
    private readonly combo: Phaser.GameObjects.Text;
    private readonly ringFlash: Phaser.GameObjects.Arc;
    private width = 1;
    private height = 1;
    private px = 1;
    /** Where the page's buttons on the tank's left end (setLeftInset): the coin counter keeps clear of them. */
    private leftInset = 0;
    /** No room in the top row for the fish count beside the ring: it sits under the ring instead. */
    private fishBelowRing = false;
    private coins = 0;
    /** Coins already counted but still flying: the counter shows them when they land. */
    private inFlight = 0;
    private burst: CoinBurst | null = null;
    private levelState = { level: 1, progress: 0 };
    /** While the level-up medal is on its way the ring keeps the old level, full; while the plate is, the old room for fish. */
    private heldLevel: number | null = null;
    private heldCapacity: number | null = null;
    private fishCount = { fish: 0, capacity: 0 };
    private comboFade: Phaser.Time.TimerEvent | null = null;

    constructor(private readonly scene: Phaser.Scene) {
        const text = (color = '#ffffff') => scene.add.text(0, 0, '', { fontFamily: UI_FONT, color });
        this.coinPill = { g: scene.add.graphics(), x: 0, y: 0, w: 0, h: 0 };
        this.coinIcon = scene.add.image(0, 0, COIN_KEY);
        this.coinValue = text().setOrigin(0, 0.5);
        this.fishPill = { g: scene.add.graphics(), x: 0, y: 0, w: 0, h: 0 };
        this.fishIcon = scene.add.image(0, 0, FISH_GLYPH_KEY);
        this.fishValue = text().setOrigin(0, 0.5);
        this.level = scene.add.graphics();
        this.levelValue = text().setOrigin(0.5);
        this.root = scene.add.container(0, 0, [
            this.coinPill.g,
            this.coinIcon,
            this.coinValue,
            this.fishPill.g,
            this.fishIcon,
            this.fishValue,
            this.level,
            this.levelValue,
        ]);
        this.combo = text().setOrigin(0.5).setAlpha(0);
        this.ringFlash = scene.add.circle(0, 0, 1).setStrokeStyle(1, RING_FLASH_COLOR).setAlpha(0);
    }

    setVisible(visible: boolean) {
        this.root.setVisible(visible);
        this.combo.setVisible(visible);
    }

    /** `width`, `height`: the tank's, which the HUD sits over. */
    layout(width: number, height: number, px: number) {
        this.width = width;
        this.height = height;
        this.px = px;
        this.coinValue.setFontSize(VALUE_SIZE * px).setStroke(OUTLINE, 5 * px);
        this.fishValue.setFontSize(SMALL_VALUE_SIZE * px).setStroke(OUTLINE, 4 * px);
        this.levelValue.setFontSize(SMALL_VALUE_SIZE * px).setStroke(OUTLINE, 4 * px);
        this.coinIcon.setDisplaySize(COIN_ICON * px, COIN_ICON * px);
        const fishH = (FISH_ICON * px * this.fishIcon.height) / this.fishIcon.width;
        this.fishIcon.setDisplaySize(FISH_ICON * px, fishH);
        goldText(this.combo, COMBO_SIZE, px).setPosition(width / 2, COMBO_TOP * px);
        this.drawLevel();
        this.drawCoins();
    }

    /** `x`: the right edge of the buttons down the tank's left, in tank coordinates. */
    setLeftInset(x: number) {
        this.leftInset = x;
        this.drawLevel();
    }

    /** The bottom of the level ring and the fish count, in tank coordinates: the buttons on the right start below it. */
    rightColumnBottom() {
        return Math.max((EDGE + LEVEL_SIZE) * this.px, this.fishPill.y + this.fishPill.h);
    }

    private drawPill(pill: Pill, x: number, y: number, w: number, h: number) {
        Object.assign(pill, { x, y, w, h });
        drawPill(pill.g, x, y, w, h, this.px);
    }

    // ---- coins ---------------------------------------------------------

    setCoins(coins: number) {
        this.coins = coins;
        this.drawCoins();
    }

    private drawCoins() {
        const px = this.px;
        this.coinValue.setText(formatCoins(Math.max(0, this.coins - this.inFlight)));
        const h = PILL_HEIGHT * px;
        const content = COIN_ICON * px + PILL_GAP * px + this.coinValue.width;
        const w = Math.max(PILL_MIN_WIDTH * px, content + 2 * PILL_PADDING * px);
        // Centred over the tank, unless that runs into what's beside it on narrow screens; never under the left buttons.
        const right = this.fishBelowRing ? this.width - (EDGE + LEVEL_SIZE) * px : this.fishPill.x;
        const x = Math.max(this.leftInset + PILL_GAP * px, Math.min(this.width / 2 - w / 2, right - PILL_GAP * px - w));
        const y = EDGE * px;
        this.drawPill(this.coinPill, x, y, w, h);
        const left = x + w / 2 - content / 2;
        this.coinIcon.setPosition(left + (COIN_ICON * px) / 2, y + h / 2);
        this.coinValue.setPosition(left + COIN_ICON * px + PILL_GAP * px, y + h / 2);
    }

    /**
     * A fish spat out `amount` coins at (x, y) in tank coordinates. They pop up with "+N" and fly
     * to the counter; coins within COIN_MERGE_MS join one bigger coin.
     */
    earn(amount: number, x: number, y: number) {
        this.inFlight += amount;
        this.drawCoins();
        if (this.burst) {
            const b = this.burst;
            b.amount += amount;
            b.label.setText(`+${formatCoins(b.amount)}`);
            const grow = Math.min(COIN_MAX_GROWTH, 1 + Math.log10(b.amount) * 0.3);
            this.scene.tweens.add({ targets: b.coin, scale: b.coin.getData('scale') * grow * 1.2, yoyo: true, duration: 90 });
            return;
        }
        const px = this.px;
        const coin = this.scene.add.image(x, y, COIN_KEY).setDisplaySize(COIN_ICON * 0.8 * px, COIN_ICON * 0.8 * px);
        coin.setData('scale', coin.scale);
        const label = this.scene.add
            .text(x, y - COIN_ICON * px * 0.7, `+${formatCoins(amount)}`, { fontFamily: UI_FONT, color: '#fff3b0' })
            .setOrigin(0.5)
            .setFontSize(POP_SIZE * px)
            .setStroke(POP_OUTLINE, 5 * px);
        const burst: CoinBurst = { coin, label, amount };
        this.burst = burst;
        this.scene.tweens.add({ targets: [coin, label], y: `-=${14 * px}`, duration: 300, ease: 'Back.easeOut' });
        this.scene.time.delayedCall(COIN_MERGE_MS, () => {
            this.burst = null;
            this.scene.tweens.add({ targets: label, alpha: 0, y: `-=${10 * px}`, duration: 300, onComplete: () => label.destroy() });
            this.scene.tweens.add({
                targets: coin,
                x: this.coinIcon.x,
                y: this.coinIcon.y,
                scale: this.coinIcon.scale,
                duration: COIN_FLIGHT_MS,
                ease: 'Cubic.easeIn',
                onComplete: () => {
                    coin.destroy();
                    this.land(burst.amount);
                },
            });
        });
    }

    private land(amount: number) {
        this.inFlight = Math.max(0, this.inFlight - amount);
        this.drawCoins();
        this.scene.tweens.killTweensOf(this.coinValue);
        this.coinValue.setScale(1.25);
        this.scene.tweens.add({ targets: this.coinValue, scale: 1, duration: 250, ease: 'Back.easeOut' });
    }

    /** Coins already in the total that the counter shouldn't show until `collect`. */
    hold(amount: number) {
        this.inFlight += amount;
        this.drawCoins();
    }

    /** Held coins handed over (the return screen's 收下): one shower from the middle of the tank. */
    collect(amount: number) {
        const count = Math.min(12, Math.max(3, Math.round(Math.log10(amount + 1) * 4)));
        for (let i = 0; i < count; i++) {
            const coin = this.scene.add
                .image(this.width / 2, this.height * 0.5, COIN_KEY)
                .setDisplaySize(COIN_ICON * this.px, COIN_ICON * this.px);
            const spread = (Math.random() - 0.5) * this.width * 0.5;
            this.scene.tweens.chain({
                targets: coin,
                tweens: [
                    { x: coin.x + spread, y: coin.y - Math.random() * this.height * 0.2, duration: 300, ease: 'Quad.easeOut' },
                    { x: this.coinIcon.x, y: this.coinIcon.y, duration: COIN_FLIGHT_MS, delay: i * 60, ease: 'Cubic.easeIn' },
                ],
                onComplete: () => {
                    coin.destroy();
                    if (i === count - 1) this.land(amount);
                },
            });
        }
    }

    // ---- the tank's level and fish -------------------------------------

    /** `progress`: 0–1 toward the next level. */
    setTank(level: number, progress: number, fish: number, capacity: number) {
        this.levelState = { level, progress };
        this.fishCount = { fish, capacity };
        this.drawLevel();
    }

    private drawLevel() {
        const px = this.px;
        const size = LEVEL_SIZE * px;
        const r = size / 2;
        const cx = this.width - EDGE * px - r;
        const cy = EDGE * px + r;
        const track = LEVEL_TRACK * px;
        const start = -Math.PI / 2;
        this.level
            .clear()
            .fillStyle(RING_COLOR)
            .fillCircle(cx, cy, r)
            .lineStyle(track, TRACK_COLOR)
            .beginPath()
            .arc(cx, cy, r - track / 2 - PILL_RING * px * 0.5, 0, Math.PI * 2)
            .strokePath();
        const progress = this.heldLevel === null ? this.levelState.progress : 1;
        if (progress > 0) {
            this.level
                .lineStyle(track, PROGRESS_COLOR)
                .beginPath()
                .arc(cx, cy, r - track / 2 - PILL_RING * px * 0.5, start, start + Math.PI * 2 * progress)
                .strokePath();
        }
        const faceR = r - track - PILL_RING * px;
        this.level
            .fillStyle(RIM_COLOR)
            .fillCircle(cx, cy, faceR)
            .fillStyle(FACE_COLOR)
            .fillCircle(cx, cy, faceR - PILL_RIM * px)
            .fillStyle(0xffffff, 0.25)
            .fillEllipse(cx, cy - faceR * 0.45, faceR * 1.1, faceR * 0.5);
        this.levelValue.setText(`Lv${this.heldLevel ?? this.levelState.level}`).setPosition(cx, cy);
        this.levelValue.setScale(Math.min(1, (faceR * 1.7) / this.levelValue.width));

        const pillWidth = () => FISH_ICON * px + PILL_GAP * 0.6 * px + this.fishValue.width + 2 * PILL_PADDING * 0.8 * px;
        this.fishValue.setText(WIDEST_FISH_COUNT);
        const widest = pillWidth();
        this.fishValue.setText(`${this.fishCount.fish}/${this.heldCapacity ?? this.fishCount.capacity}`);
        const h = PILL_HEIGHT * 0.8 * px;
        const w = pillWidth();
        // The top row holds the left buttons, the coin counter at its narrowest, the fish count and the ring.
        const row = this.leftInset + PILL_GAP * px + PILL_MIN_WIDTH * px + PILL_GAP * px + widest + PILL_GAP * 0.5 * px;
        this.fishBelowRing = row > cx - r;
        const x = this.fishBelowRing ? Math.min(cx - w / 2, this.width - EDGE * px - w) : cx - r - PILL_GAP * 0.5 * px - w;
        const y = this.fishBelowRing ? cy + r + FISH_DROP_GAP * px : cy - h / 2;
        this.drawPill(this.fishPill, x, y, w, h);
        this.fishIcon.setPosition(x + PILL_PADDING * 0.8 * px + (FISH_ICON * px) / 2, y + h / 2);
        this.fishValue.setPosition(x + PILL_PADDING * 0.8 * px + FISH_ICON * px + PILL_GAP * 0.6 * px, y + h / 2);
        // The fish count's width moves the coin counter's room.
        this.drawCoins();
    }

    /** Where the level-up medal and plate land: centres and sizes, in tank coordinates. */
    levelTargets() {
        const size = LEVEL_SIZE * this.px;
        const ring = { x: this.width - EDGE * this.px - size / 2, y: EDGE * this.px + size / 2, size };
        const f = this.fishPill;
        return { ring, fish: { x: f.x + f.w / 2, y: f.y + f.h / 2, size: f.h } };
    }

    /** The tank grew from `level` (holding `capacity` fish): both stay on show until the medal and plate land. */
    holdLevel(level: number, capacity: number) {
        this.heldLevel ??= level;
        this.heldCapacity ??= capacity;
        this.drawLevel();
    }

    /** The medal landed: the ring takes the new level with a flash. */
    levelArrived() {
        this.heldLevel = null;
        this.drawLevel();
        const ring = this.levelTargets().ring;
        this.scene.tweens.killTweensOf([this.ringFlash, this.levelValue]);
        this.ringFlash
            .setPosition(ring.x, ring.y)
            .setRadius(ring.size / 2)
            .setStrokeStyle(5 * this.px, RING_FLASH_COLOR)
            .setScale(1)
            .setAlpha(1);
        this.scene.tweens.add({ targets: this.ringFlash, scale: RING_FLASH_GROWTH, alpha: 0, duration: RING_FLASH_MS, ease: 'Quad.easeOut' });
        const levelScale = this.levelValue.scale;
        this.levelValue.setScale(levelScale * 1.5);
        this.scene.tweens.add({ targets: this.levelValue, scale: levelScale, duration: 300, ease: 'Back.easeOut' });
    }

    /** The "fish +1" plate landed: the fish count shows the new room and bumps. */
    fishArrived() {
        this.heldCapacity = null;
        this.drawLevel();
        this.scene.tweens.killTweensOf(this.fishValue);
        this.fishValue.setScale(1.4);
        this.scene.tweens.add({ targets: this.fishValue, scale: 1, duration: 300, ease: 'Back.easeOut' });
    }

    // ---- combo ---------------------------------------------------------

    /** Pops up on each combo group and fades once the chain has stopped. */
    show(combo: number) {
        this.comboFade?.remove();
        this.scene.tweens.killTweensOf(this.combo);
        this.combo.setText(`${combo} COMBO`).setAlpha(1).setScale(POP_SCALE);
        this.scene.tweens.add({ targets: this.combo, scale: 1, duration: TIMING.comboPop, ease: 'Elastic.easeOut' });
        this.comboFade = this.scene.time.delayedCall(COMBO_HOLD, () =>
            this.scene.tweens.add({ targets: this.combo, alpha: 0, duration: COMBO_FADE }),
        );
        this.fireworks(this.combo.x, this.combo.y);
    }

    private fireworks(x: number, y: number) {
        for (let i = 0; i < SPARKS; i++) {
            const color = Phaser.Display.Color.HSLToColor(Math.random(), 1, 0.5).color;
            const spark = this.scene.add.circle(x, y, (2 + Math.random() * 3) * this.px, color);
            const angle = Math.random() * Math.PI * 2;
            const reach = (1 + Math.random() * 3) * 50 * this.px;
            this.scene.tweens.add({
                targets: spark,
                x: x + Math.cos(angle) * reach,
                y: y + Math.sin(angle) * reach,
                alpha: 0,
                scale: 0,
                duration: 1000 + Math.random() * 500,
                ease: 'Circ.easeOut',
                onComplete: () => spark.destroy(),
            });
        }
    }
}
