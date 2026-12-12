import Phaser from 'phaser';
import { UI_FONT } from '../config';
import { goldText } from './Hud';

// Something unlocked (docs/core-design.md「解鎖條件」): its picture pops in the middle of the tank over
// turning rays with gold twinkles, "新朋友！" above and its name below, then the picture shrinks down to
// where it will be (a fish swims in from there, a decoration stands there). Takes no input.

/** Sizes in CSS px. */
const PICTURE_MAX = 150;
const PICTURE_SHARE = 0.36;
const PICTURE_Y_SHARE = 0.48;
const TITLE_SIZE = 34;
const NAME_SIZE = 24;
const RAYS_SPAN = 2.2;
const SPARKLES = 22;
const SPARKLE_SIZE = 30;

/** Timeline, ms. */
const POP_MS = 260;
const HOLD_MS = 1300;
const FLY_MS = 320;
const RAYS_TURN_DEG = 60;
/** Between two unlocks that came at once. */
export const UNLOCK_GAP_MS = HOLD_MS + FLY_MS + 200;

const TEXT_OUTLINE = '#0b4f75';

export class UnlockBanner {
    private readonly rays: Phaser.GameObjects.Image;
    private readonly picture: Phaser.GameObjects.Image;
    private readonly title: Phaser.GameObjects.Text;
    private readonly name: Phaser.GameObjects.Text;
    private readonly sparkles: Phaser.GameObjects.Particles.ParticleEmitter;
    private width = 1;
    private height = 1;
    private px = 1;

    constructor(private readonly scene: Phaser.Scene) {
        this.rays = scene.add.image(0, 0, 'levelup-rays').setAlpha(0);
        this.picture = scene.add.image(0, 0, '__DEFAULT').setVisible(false);
        this.title = scene.add.text(0, 0, '', { fontFamily: UI_FONT }).setOrigin(0.5).setVisible(false);
        this.name = scene.add.text(0, 0, '', { fontFamily: UI_FONT, color: '#ffffff' }).setOrigin(0.5).setVisible(false);
        this.sparkles = scene.add.particles(0, 0, 'levelup-sparkle', { emitting: false });
    }

    /** `width`, `height`: the tank's. */
    layout(width: number, height: number, px: number) {
        Object.assign(this, { width, height, px });
    }

    /**
     * Celebrates `name` (picture `texture`) arriving. `title` is "新朋友！" or "新裝飾！"; the picture
     * ends at `landing`, `landingWidth` wide, and `onLanded` runs there.
     */
    play(texture: string, title: string, name: string, landing: { x: number; y: number }, landingWidth: number, onLanded: () => void) {
        const { scene, px } = this;
        const cx = this.width / 2;
        const cy = this.height * PICTURE_Y_SHARE;
        const size = Math.min(PICTURE_MAX * px, Math.min(this.width, this.height) * PICTURE_SHARE);
        for (const o of [this.rays, this.picture, this.title, this.name]) scene.tweens.killTweensOf(o);
        for (const o of [this.rays, this.sparkles, this.picture, this.title, this.name]) scene.children.bringToTop(o);

        const raysScale = (size * RAYS_SPAN) / this.rays.width;
        this.rays.setPosition(cx, cy).setScale(raysScale * 0.6).setAlpha(0).setAngle(0);
        scene.tweens.add({ targets: this.rays, scale: raysScale, alpha: 1, duration: POP_MS, ease: 'Back.easeOut' });
        scene.tweens.add({ targets: this.rays, angle: RAYS_TURN_DEG, duration: HOLD_MS + FLY_MS, ease: 'Linear' });
        scene.tweens.add({ targets: this.rays, alpha: 0, delay: HOLD_MS, duration: FLY_MS });

        this.picture.setTexture(texture).setVisible(true).setAlpha(1);
        const fit = size / Math.max(this.picture.frame.width, this.picture.frame.height);
        this.picture.setPosition(cx, cy).setScale(fit * 0.5);
        scene.tweens.add({ targets: this.picture, scale: fit, duration: POP_MS, ease: 'Back.easeOut' });

        goldText(this.title.setText(title), TITLE_SIZE, px).setPosition(cx, cy - size * 0.62).setScale(0.5).setVisible(true).setAlpha(1);
        this.name.setText(name).setFontSize(NAME_SIZE * px).setStroke(TEXT_OUTLINE, 6 * px).setPosition(cx, cy + size * 0.5 + NAME_SIZE * px);
        this.name.setScale(0.5).setVisible(true).setAlpha(1);
        for (const t of [this.title, this.name]) {
            scene.tweens.add({ targets: t, scale: 1, duration: POP_MS, ease: 'Back.easeOut' });
            scene.tweens.add({ targets: t, alpha: 0, delay: HOLD_MS, duration: FLY_MS, onComplete: () => t.setVisible(false) });
        }

        this.sparkles.setConfig({
            emitting: false,
            emitZone: { type: 'edge', source: new Phaser.Geom.Circle(0, 0, size * 0.45), quantity: SPARKLES },
            speed: { min: 220 * px, max: 480 * px },
            angle: { min: 0, max: 360 },
            gravityY: 300 * px,
            scale: { start: (SPARKLE_SIZE * px) / 64, end: 0 },
            rotate: { start: 0, end: 180 },
            lifespan: { min: 600, max: 900 },
        });
        this.sparkles.explode(SPARKLES, cx, cy);

        scene.tweens.add({
            targets: this.picture,
            x: landing.x,
            y: landing.y,
            scale: landingWidth / this.picture.frame.width,
            delay: HOLD_MS,
            duration: FLY_MS,
            ease: 'Cubic.easeIn',
            onComplete: () => {
                this.picture.setVisible(false);
                onLanded();
            },
        });
    }
}
