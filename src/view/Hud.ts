import Phaser from 'phaser';
import { TIMING, UI_FONT } from '../config';

// Sizes in CSS px.
const BADGE_TOP = 8;
const BADGE_HEIGHT = 40;
const BADGE_PADDING = 16;
const BADGE_GAP = 8;
const BADGE_MIN_WIDTH = 150;
const BADGE_RING = 3;
const BADGE_RIM = 3;
const LABEL_SIZE = 16;
const VALUE_SIZE = 26;
const COMBO_SIZE = 40;
/** Below the badge, clear of it even at the pop's largest. */
const COMBO_TOP = 90;
const SPARKS = 50;

// The badge matches the settings panel and the board tray: navy ring, white rim, aqua face.
const RING_COLOR = 0x0b5f8a;
const RIM_COLOR = 0xffffff;
const FACE_COLOR = 0x1f9fd0;
const OUTLINE = '#0b4f75';
const LABEL_COLOR = '#e8fbff';
const COMBO_FILL = ['#fff7b0', '#ffc93c', '#ff8c1a'];
const COMBO_OUTLINE = '#7a2e00';

/** How long the combo stays after the last group, then how long it takes to fade. */
const COMBO_HOLD = 900;
const COMBO_FADE = 400;
const COMBO_POP_SCALE = 1.6;

/**
 * Score and combo, drawn in the game canvas rather than as page text: page text
 * grows with the phone's system font size while the canvas doesn't, and the two
 * ended up on top of each other.
 */
export class Hud {
    private readonly badge: Phaser.GameObjects.Graphics;
    private readonly label: Phaser.GameObjects.Text;
    private readonly value: Phaser.GameObjects.Text;
    private readonly combo: Phaser.GameObjects.Text;
    private centerX = 0;
    private px = 1;
    private comboFade: Phaser.Time.TimerEvent | null = null;

    constructor(private readonly scene: Phaser.Scene) {
        this.badge = scene.add.graphics();
        this.label = scene.add.text(0, 0, '分數', { fontFamily: UI_FONT, color: LABEL_COLOR }).setOrigin(0, 0.5);
        this.value = scene.add.text(0, 0, '0', { fontFamily: UI_FONT, color: '#ffffff' }).setOrigin(0, 0.5);
        this.combo = scene.add.text(0, 0, '', { fontFamily: UI_FONT, color: '#ffffff' }).setOrigin(0.5).setAlpha(0);
    }

    setVisible(visible: boolean) {
        this.badge.setVisible(visible);
        this.label.setVisible(visible);
        this.value.setVisible(visible);
        this.combo.setVisible(visible);
    }

    setScore(score: number) {
        this.value.setText(String(score));
        this.drawBadge();
    }

    /** `width` is the tank's: the HUD sits centred over it. */
    layout(width: number, px: number) {
        this.px = px;
        this.centerX = width / 2;
        this.label.setFontSize(LABEL_SIZE * px).setStroke(OUTLINE, 3 * px);
        this.value.setFontSize(VALUE_SIZE * px).setStroke(OUTLINE, 5 * px);
        this.combo
            .setPosition(this.centerX, COMBO_TOP * px)
            .setFontSize(COMBO_SIZE * px)
            .setStroke(COMBO_OUTLINE, 8 * px)
            .setShadow(0, 3 * px, 'rgba(0, 0, 0, 0.4)', 2 * px, true, true);
        // The gradient lives in the text's own canvas, so it follows the font size.
        const fill = this.combo.context.createLinearGradient(0, 0, 0, this.combo.height);
        COMBO_FILL.forEach((color, i) => fill.addColorStop(i / (COMBO_FILL.length - 1), color));
        this.combo.setFill(fill);
        this.drawBadge();
    }

    /** A pill that grows with the number, centred over the tank. */
    private drawBadge() {
        const px = this.px;
        const h = BADGE_HEIGHT * px;
        const content = this.label.width + BADGE_GAP * px + this.value.width;
        const w = Math.max(BADGE_MIN_WIDTH * px, content + 2 * BADGE_PADDING * px);
        const x = this.centerX - w / 2;
        const y = BADGE_TOP * px;
        const ring = BADGE_RING * px;
        const inner = ring + BADGE_RIM * px;

        this.badge.clear();
        this.badge.fillStyle(RING_COLOR).fillRoundedRect(x, y, w, h, h / 2);
        this.badge.fillStyle(RIM_COLOR).fillRoundedRect(x + ring, y + ring, w - 2 * ring, h - 2 * ring, h / 2 - ring);
        const faceH = h - 2 * inner;
        this.badge.fillStyle(FACE_COLOR).fillRoundedRect(x + inner, y + inner, w - 2 * inner, faceH, faceH / 2);
        // Gloss on the upper half of the face.
        const glossInset = inner + faceH * 0.4;
        this.badge
            .fillStyle(0xffffff, 0.25)
            .fillRoundedRect(x + glossInset, y + inner + faceH * 0.1, w - 2 * glossInset, faceH * 0.35, (faceH * 0.35) / 2);

        const left = this.centerX - content / 2;
        const middle = y + h / 2;
        this.label.setPosition(left, middle);
        this.value.setPosition(left + this.label.width + BADGE_GAP * px, middle);
    }

    /** Pops up on each combo group and fades once the chain has stopped. */
    show(combo: number) {
        this.comboFade?.remove();
        this.scene.tweens.killTweensOf(this.combo);
        this.combo.setText(`${combo} COMBO`).setAlpha(1).setScale(COMBO_POP_SCALE);
        this.scene.tweens.add({ targets: this.combo, scale: 1, duration: TIMING.comboPop, ease: 'Elastic.easeOut' });
        this.comboFade = this.scene.time.delayedCall(COMBO_HOLD, () =>
            this.scene.tweens.add({ targets: this.combo, alpha: 0, duration: COMBO_FADE }),
        );
        this.fireworks();
    }

    private fireworks() {
        const { x, y } = this.combo;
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
