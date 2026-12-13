import Phaser from 'phaser';
import { UI_FONT } from '../config';
import { readMs, reducedMotion } from '../motion';
import { goldText } from './Hud';
import { TEXT_OUTLINE } from './palette';

// Something unlocked (docs/core-design.md「解鎖條件」): its picture pops in the middle of the tank over
// turning rays with gold twinkles, "新朋友！" above and its name below. It is a gift, so it stays until the
// player taps (a reward screen, not a toast: a gift that leaves by itself is easily missed while auto-play
// runs). Then the picture flies to where it now lives: into this tank, to another tank's dot, or to the
// arranging drawer. Several at once wait their turn.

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
const FLY_MS = 320;
/** The rays turn this far each... */
const RAYS_TURN_DEG = 60;
/** ...this long, for as long as the gift waits. */
const RAYS_TURN_MS = 1600;
/** Once it has been up long enough to read, the picture breathes: it is waiting for a tap. */
const BREATHE_SCALE = 1.06;
const BREATHE_MS = 700;
/** Between one gift leaving and the next popping up. */
const NEXT_GAP_MS = 200;

export interface Celebration {
    texture: string;
    /** "新朋友！" or "新裝飾！". */
    title: string;
    name: string;
    /** Where the picture ends, and how wide: asked as it leaves, since the screen may have changed meanwhile. */
    landing: () => { x: number; y: number; width: number };
    onLanded: () => void;
}

export class UnlockBanner {
    private readonly rays: Phaser.GameObjects.Image;
    private readonly picture: Phaser.GameObjects.Image;
    private readonly title: Phaser.GameObjects.Text;
    private readonly name: Phaser.GameObjects.Text;
    private readonly sparkles: Phaser.GameObjects.Particles.ParticleEmitter;
    private width = 1;
    private height = 1;
    private px = 1;
    private readonly queue: Celebration[] = [];
    private showing: Celebration | null = null;
    private idle: (() => void)[] = [];
    private breathe: Phaser.Time.TimerEvent | null = null;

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

    /** A gift is up, waiting for the tap that sends it on. */
    get waiting() {
        return this.showing !== null;
    }

    /** Shows `c` now, or after the ones already waiting. */
    play(c: Celebration) {
        this.queue.push(c);
        if (!this.showing) this.next();
    }

    /** Runs `then` once every gift has been tapped away (right away if there are none). */
    afterAll(then: () => void) {
        if (this.showing) this.idle.push(then);
        else then();
    }

    /** The tap: the gift flies to where it lives. */
    release() {
        const c = this.showing;
        if (!c) return;
        const { scene } = this;
        this.breathe?.remove();
        this.breathe = null;
        for (const o of [this.rays, this.picture, this.title, this.name]) scene.tweens.killTweensOf(o);
        scene.tweens.add({ targets: this.rays, alpha: 0, duration: FLY_MS });
        for (const t of [this.title, this.name]) {
            scene.tweens.add({ targets: t, alpha: 0, duration: FLY_MS, onComplete: () => t.setVisible(false) });
        }
        const to = c.landing();
        scene.tweens.add({
            targets: this.picture,
            x: to.x,
            y: to.y,
            scale: to.width / this.picture.frame.width,
            duration: FLY_MS,
            ease: 'Cubic.easeIn',
            onComplete: () => {
                this.picture.setVisible(false);
                c.onLanded();
                this.showing = null;
                if (this.queue.length > 0) scene.time.delayedCall(NEXT_GAP_MS, () => this.next());
                else for (const then of this.idle.splice(0)) then();
            },
        });
    }

    private next() {
        const c = this.queue.shift();
        if (!c) return;
        this.showing = c;
        const { scene, px } = this;
        const still = reducedMotion();
        const cx = this.width / 2;
        const cy = this.height * PICTURE_Y_SHARE;
        const size = Math.min(PICTURE_MAX * px, Math.min(this.width, this.height) * PICTURE_SHARE);
        for (const o of [this.rays, this.sparkles, this.picture, this.title, this.name]) scene.children.bringToTop(o);

        const raysScale = (size * RAYS_SPAN) / this.rays.width;
        this.rays.setPosition(cx, cy).setScale(raysScale * 0.6).setAlpha(0).setAngle(0);
        scene.tweens.add({ targets: this.rays, scale: raysScale, alpha: 1, duration: POP_MS, ease: 'Back.easeOut' });
        if (!still) scene.tweens.add({ targets: this.rays, angle: RAYS_TURN_DEG, duration: RAYS_TURN_MS, ease: 'Linear', repeat: -1 });

        this.picture.setTexture(c.texture).setVisible(true).setAlpha(1);
        const fit = size / Math.max(this.picture.frame.width, this.picture.frame.height);
        this.picture.setPosition(cx, cy).setScale(fit * 0.5);
        scene.tweens.add({ targets: this.picture, scale: fit, duration: POP_MS, ease: 'Back.easeOut' });

        goldText(this.title.setText(c.title), TITLE_SIZE, px).setPosition(cx, cy - size * 0.62).setScale(0.5).setVisible(true).setAlpha(1);
        this.name.setText(c.name).setFontSize(NAME_SIZE * px).setStroke(TEXT_OUTLINE, 6 * px).setPosition(cx, cy + size * 0.5 + NAME_SIZE * px);
        this.name.setScale(0.5).setVisible(true).setAlpha(1);
        for (const t of [this.title, this.name]) scene.tweens.add({ targets: t, scale: 1, duration: POP_MS, ease: 'Back.easeOut' });

        if (!still) {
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
            this.breathe = scene.time.delayedCall(readMs(c.title, c.name), () => {
                scene.tweens.add({ targets: this.picture, scale: fit * BREATHE_SCALE, duration: BREATHE_MS, ease: 'Sine.easeInOut', yoyo: true, repeat: -1 });
            });
        }
    }
}
