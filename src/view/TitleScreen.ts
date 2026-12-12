import Phaser from 'phaser';
import { UI_FONT } from '../config';
import { COLOR_COUNT } from '../core/board';
import { orbTextureKey } from './orbArt';
import type { OrbSkin } from '../core/content';

const TITLE = '轉珠水族箱';
const START_LABEL = '開始遊戲';
const BUTTON_KEY = 'title-start-button';
// The button is painted once at this size (device px) and scaled to fit the screen.
const BUTTON_W = 520;
const BUTTON_H = 150;
/** The darker strip under the button face, its "thickness". */
const BUTTON_LIP = 14;
const BUTTON_BORDER = 10;
const FADE_MS = 300;
/** Where the title sits, as a share of the tank's height: high enough that everything under it floats in
    the water rather than over the sand, where it would cover the decorations and the crabs. */
const TITLE_Y_SHARE = 0.26;
const BOB_MS = 1800;

const TITLE_FILL = ['#fff7b0', '#ffc93c', '#ff8c1a'];
const TITLE_INNER_STROKE = '#ffffff';
const TITLE_OUTER_STROKE = '#0b3d63';
const BUTTON_FACE = ['#8be35f', '#2fa84f'];
const BUTTON_DARK = '#1f7a37';
const BUTTON_TEXT_STROKE = '#1f6b33';
const SHADE_COLOR = 0x062a45;
const SHADE_ALPHA = 0.55;

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
}

/** A raised, glossy green pill: white rim, gradient face, a lip underneath. */
function paintButton(scene: Phaser.Scene) {
    if (scene.textures.exists(BUTTON_KEY)) return;
    const texture = scene.textures.createCanvas(BUTTON_KEY, BUTTON_W, BUTTON_H)!;
    const ctx = texture.getContext();
    const faceH = BUTTON_H - BUTTON_LIP;

    pill(ctx, 0, BUTTON_LIP, BUTTON_W, faceH);
    ctx.fillStyle = BUTTON_DARK;
    ctx.fill();

    pill(ctx, 0, 0, BUTTON_W, faceH);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    const inner = faceH - 2 * BUTTON_BORDER;
    const face = ctx.createLinearGradient(0, BUTTON_BORDER, 0, BUTTON_BORDER + inner);
    face.addColorStop(0, BUTTON_FACE[0]);
    face.addColorStop(1, BUTTON_FACE[1]);
    pill(ctx, BUTTON_BORDER, BUTTON_BORDER, BUTTON_W - 2 * BUTTON_BORDER, inner);
    ctx.fillStyle = face;
    ctx.fill();

    // Gloss on the upper half of the face.
    const glossInset = BUTTON_BORDER + inner * 0.25;
    pill(ctx, glossInset, BUTTON_BORDER + inner * 0.08, BUTTON_W - 2 * glossInset, inner * 0.38);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.fill();

    texture.refresh();
}

/** Covers the running game until the first tap, which browsers also require before sound can play. */
export class TitleScreen {
    private readonly root: Phaser.GameObjects.Container;
    private readonly shade: Phaser.GameObjects.Rectangle;
    /** Two copies of the title: the back one carries the dark outer outline, the front one the fill and white rim. */
    private readonly titleBack: Phaser.GameObjects.Text;
    private readonly titleFront: Phaser.GameObjects.Text;
    private readonly orbs: Phaser.GameObjects.Image[];
    private readonly button: Phaser.GameObjects.Image;
    private readonly label: Phaser.GameObjects.Text;
    private titleY = 0;
    private orbsY = 0;
    private orbSize = 0;
    private buttonScale = 1;

    constructor(
        private readonly scene: Phaser.Scene,
        skin: OrbSkin,
    ) {
        paintButton(scene);
        this.shade = scene.add.rectangle(0, 0, 1, 1, SHADE_COLOR, SHADE_ALPHA).setOrigin(0, 0);
        const titleStyle = { fontFamily: UI_FONT, color: '#ffffff' };
        this.titleBack = scene.add.text(0, 0, TITLE, titleStyle).setOrigin(0.5);
        this.titleFront = scene.add.text(0, 0, TITLE, titleStyle).setOrigin(0.5);
        this.orbs = Array.from({ length: COLOR_COUNT }, (_, color) => scene.add.image(0, 0, orbTextureKey(skin, color)));
        this.button = scene.add.image(0, 0, BUTTON_KEY);
        this.label = scene.add.text(0, 0, START_LABEL, { fontFamily: UI_FONT, color: '#ffffff' }).setOrigin(0.5);
        this.root = scene.add.container(0, 0, [
            this.shade,
            this.titleBack,
            this.titleFront,
            ...this.orbs,
            this.button,
            this.label,
        ]);
    }

    /**
     * The shade covers the whole screen; the title, orbs and button sit inside the tank (`tankW` × `tankH`,
     * from the top left), so in landscape they don't straddle the seam between the tank and the board.
     */
    layout(width: number, height: number, tankW: number, tankH: number, px: number) {
        const cssW = tankW / px;
        const cssH = tankH / px;
        const centerX = tankW / 2;
        const titleSize = Math.min(110, cssW * 0.15, cssH * 0.13) * px;
        this.orbSize = Math.min(72, cssW * 0.13, cssH * 0.11) * px;
        const buttonW = Math.min(320, cssW * 0.62, cssH * 0.45) * px;
        this.buttonScale = buttonW / BUTTON_W;
        const buttonH = BUTTON_H * this.buttonScale;
        const gap = Math.min(36, cssH * 0.05) * px;

        this.titleY = tankH * TITLE_Y_SHARE;
        this.orbsY = this.titleY + titleSize * 1.05 + this.orbSize / 2;
        const buttonY = this.orbsY + this.orbSize / 2 + gap + buttonH / 2;

        this.shade.setSize(width, height);

        this.titleBack
            .setFontSize(titleSize)
            .setStroke(TITLE_OUTER_STROKE, titleSize * 0.3)
            .setShadow(0, titleSize * 0.08, 'rgba(0, 0, 0, 0.45)', titleSize * 0.06, true, true)
            .setX(centerX);
        this.titleFront
            .setFontSize(titleSize)
            .setStroke(TITLE_INNER_STROKE, titleSize * 0.18)
            .setX(centerX);
        // The gradient lives in the text's own canvas, so it is rebuilt whenever the text is resized.
        const fill = this.titleFront.context.createLinearGradient(0, 0, 0, this.titleFront.height);
        TITLE_FILL.forEach((color, i) => fill.addColorStop(i / (TITLE_FILL.length - 1), color));
        this.titleFront.setFill(fill);

        const spacing = this.orbSize * 1.15;
        this.orbs.forEach((orb, i) => {
            orb.setDisplaySize(this.orbSize, this.orbSize).setX(centerX + (i - (this.orbs.length - 1) / 2) * spacing);
        });

        this.button.setPosition(centerX, buttonY).setScale(this.buttonScale);
        // Centred on the face, which sits above the lip.
        this.label
            .setPosition(centerX, buttonY - (BUTTON_LIP / 2) * this.buttonScale)
            .setFontSize(buttonH * 0.4)
            .setStroke(BUTTON_TEXT_STROKE, buttonH * 0.05);
        this.update(this.scene.time.now);
    }

    /** Gentle idle motion: the title floats, the orbs bob one after another, the button breathes. */
    update(time: number) {
        const phase = (time / BOB_MS) * Math.PI * 2;
        const titleY = this.titleY + Math.sin(phase) * this.orbSize * 0.08;
        this.titleBack.setY(titleY);
        this.titleFront.setY(titleY);
        this.orbs.forEach((orb, i) => orb.setY(this.orbsY + Math.sin(phase * 1.5 - i * 0.7) * this.orbSize * 0.12));
        const pulse = 1 + Math.sin(phase * 1.2) * 0.04;
        this.button.setScale(this.buttonScale * pulse);
        this.label.setScale(pulse);
    }

    dismiss(onGone: () => void) {
        this.scene.tweens.add({
            targets: this.root,
            alpha: 0,
            duration: FADE_MS,
            onComplete: () => {
                this.root.destroy();
                onGone();
            },
        });
    }
}
