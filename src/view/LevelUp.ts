import Phaser from 'phaser';
import { UI_FONT } from '../config';
import { MESSAGE_MIN_MS } from '../motion';
import { FISH_GLYPH_KEY } from './hudArt';
import { PLATE_H, PLATE_W } from './levelUpArt';
import { TEXT_OUTLINE } from './palette';

// The tank grew (docs/core-design.md「介面」, docs/visual-style.md「動態」): the tank lights up from the
// surface, bubbles rush up from the sand, a medal with the new level pops in the middle over turning
// rays with gold twinkles, then the medal flies into the level ring and the "fish +1" plate into the
// fish count. About a second, and nothing here takes input.

/** Sizes in CSS px. */
const MEDAL_MAX = 150;
const MEDAL_SHARE = 0.34;
/** Low enough to clear the combo count above it. */
const MEDAL_Y_SHARE = 0.5;
const LEVEL_TEXT_SHARE = 0.3;
const PLATE_TEXT = 24;
const SPARKLES = 22;
const SPARKLE_SIZE = 30;
const BUBBLES = 34;
const BUBBLE_MIN = 12;
const BUBBLE_MAX = 26;
const BEAMS = 4;
const BEAM_ALPHA = 0.45;
/** Rays across this many medal widths. */
const RAYS_SPAN = 2.4;

/** Timeline, ms. */
const POP_MS = 260;
const FLASH_IN_MS = 120;
const FLASH_OUT_MS = 520;
const FLASH_ALPHA = 0.1;
const BEAM_MS = 900;
const RAYS_TURN_DEG = 50;
/** The medal and "+1" stay up for the shortest message time (motion.ts) before flying to the HUD: about 2.5 s in all. */
const FLY_AT_MS = MESSAGE_MIN_MS;
const FLY_MS = 300;
/** The plate leaves a little after the medal, so the two don't fly as one lump. */
const PLATE_LAG_MS = 90;

export interface LevelUpTargets {
    /** The level ring: centre and diameter. */
    ring: { x: number; y: number; size: number };
    /** The fish count plate: centre and height. */
    fish: { x: number; y: number; size: number };
}

export class LevelUp {
    private readonly flash: Phaser.GameObjects.Rectangle;
    private readonly beams: Phaser.GameObjects.Image[];
    private readonly rays: Phaser.GameObjects.Image;
    private readonly medal: Phaser.GameObjects.Container;
    private readonly medalArt: Phaser.GameObjects.Image;
    private readonly level: Phaser.GameObjects.Text;
    private readonly plate: Phaser.GameObjects.Container;
    private readonly plateArt: Phaser.GameObjects.Image;
    private readonly plateFish: Phaser.GameObjects.Image;
    private readonly plateText: Phaser.GameObjects.Text;
    private readonly sparkles: Phaser.GameObjects.Particles.ParticleEmitter;
    private readonly bubbles: Phaser.GameObjects.Particles.ParticleEmitter;
    private width = 1;
    private height = 1;
    private px = 1;
    private medalSize = 1;
    private plateHeight = 1;

    constructor(private readonly scene: Phaser.Scene) {
        this.flash = scene.add.rectangle(0, 0, 1, 1, 0xfff6d0, 0).setOrigin(0, 0).setBlendMode(Phaser.BlendModes.ADD);
        this.beams = Array.from({ length: BEAMS }, () =>
            scene.add.image(0, 0, 'levelup-beam').setOrigin(0.5, 0).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD),
        );
        this.bubbles = scene.add.particles(0, 0, 'levelup-bubble', { emitting: false });
        // Normal blending: added onto the teal water, gold turns lime.
        this.rays = scene.add.image(0, 0, 'levelup-rays').setAlpha(0);
        this.medalArt = scene.add.image(0, 0, 'levelup-medal');
        this.level = scene.add.text(0, 0, '', { fontFamily: UI_FONT, color: '#ffffff' }).setOrigin(0.5);
        this.medal = scene.add.container(0, 0, [this.medalArt, this.level]).setVisible(false);
        this.plateArt = scene.add.image(0, 0, 'levelup-plate');
        this.plateFish = scene.add.image(0, 0, FISH_GLYPH_KEY);
        this.plateText = scene.add.text(0, 0, '', { fontFamily: UI_FONT, color: '#ffffff' }).setOrigin(0, 0.5);
        this.plate = scene.add.container(0, 0, [this.plateArt, this.plateFish, this.plateText]).setVisible(false);
        // Above the medal: twinkles start at its rim and would otherwise vanish behind it.
        this.sparkles = scene.add.particles(0, 0, 'levelup-sparkle', { emitting: false });
    }

    /** `width`, `height`: the tank's. */
    layout(width: number, height: number, px: number) {
        this.width = width;
        this.height = height;
        this.px = px;
        this.flash.setSize(width, height);
        this.medalSize = Math.min(MEDAL_MAX * px, Math.min(width, height) * MEDAL_SHARE);
        const m = this.medalSize;
        this.medalArt.setDisplaySize(m, m);
        this.rays.setDisplaySize(m * RAYS_SPAN, m * RAYS_SPAN);
        this.level
            .setFontSize(m * LEVEL_TEXT_SHARE)
            .setStroke(TEXT_OUTLINE, m * 0.06)
            .setShadow(0, m * 0.025, 'rgba(0, 0, 0, 0.35)', 0, true, false);

        const plateW = m * 0.95;
        this.plateHeight = (plateW * PLATE_H) / PLATE_W;
        this.plateArt.setDisplaySize(plateW, this.plateHeight);
        const fishW = this.plateHeight * 0.75;
        this.plateFish.setDisplaySize(fishW, (fishW * this.plateFish.height) / this.plateFish.width);
        this.plateText.setFontSize(PLATE_TEXT * px).setStroke(TEXT_OUTLINE, 5 * px);
        this.beams.forEach((beam, i) => {
            const x = width * (0.18 + (0.64 * i) / (BEAMS - 1));
            beam.setPosition(x, 0).setDisplaySize(width * 0.16, height * 0.95).setRotation((i % 2 ? -1 : 1) * 0.12);
        });
    }

    /**
     * Plays the celebration for reaching `level` with room for `extraFish` more. `onLevel` runs when the
     * medal reaches the ring, `onFish` when the plate reaches the fish count (right away if there's no plate).
     */
    play(level: number, extraFish: number, targets: LevelUpTargets, onLevel: () => void, onFish: () => void) {
        const { scene, px } = this;
        const cx = this.width / 2;
        const cy = this.height * MEDAL_Y_SHARE;
        scene.tweens.killTweensOf([this.flash, this.rays, this.medal, this.plate, ...this.beams]);

        // The tank lights up from the surface.
        this.flash.setAlpha(0);
        scene.tweens.chain({
            targets: this.flash,
            tweens: [
                { alpha: FLASH_ALPHA, duration: FLASH_IN_MS, ease: 'Quad.easeOut' },
                { alpha: 0, duration: FLASH_OUT_MS, ease: 'Quad.easeIn' },
            ],
        });
        this.beams.forEach((beam, i) =>
            scene.tweens.add({ targets: beam, alpha: { from: 0, to: BEAM_ALPHA }, yoyo: true, duration: BEAM_MS / 2, delay: i * 40, ease: 'Sine.easeInOut' }),
        );

        // Bubbles rush up from the sand across the whole tank.
        this.bubbles.setConfig({
            emitting: false,
            x: { min: this.width * 0.04, max: this.width * 0.96 },
            y: this.height * 0.86,
            speedY: { min: -this.height * 0.75, max: -this.height * 1.1 },
            speedX: { min: -20 * px, max: 20 * px },
            scale: { min: (BUBBLE_MIN * px) / 64, max: (BUBBLE_MAX * px) / 64 },
            alpha: { start: 1, end: 0.2 },
            lifespan: { min: 700, max: 1100 },
        });
        this.bubbles.explode(BUBBLES);

        // Rays turn behind the medal.
        const raysScale = (this.medalSize * RAYS_SPAN) / this.rays.width;
        this.rays.setPosition(cx, cy).setAlpha(0).setScale(raysScale * 0.6).setAngle(0);
        scene.tweens.add({ targets: this.rays, scale: raysScale, alpha: 1, duration: POP_MS, ease: 'Back.easeOut' });
        scene.tweens.add({ targets: this.rays, angle: RAYS_TURN_DEG, duration: FLY_AT_MS + FLY_MS, ease: 'Linear' });
        scene.tweens.add({ targets: this.rays, alpha: 0, delay: FLY_AT_MS - 100, duration: FLY_MS });

        // The medal pops in the middle, the plate just under it.
        this.level.setText(`Lv.${level}`);
        this.level.setScale(Math.min(1, (this.medalSize * 0.78) / this.level.width));
        this.medal.setPosition(cx, cy).setScale(0.6).setAlpha(1).setVisible(true);
        scene.tweens.add({ targets: this.medal, scale: 1, duration: POP_MS, ease: 'Back.easeOut' });
        if (extraFish > 0) {
            this.plateText.setText(`+${extraFish}`);
            const content = this.plateFish.displayWidth + 4 * px + this.plateText.width;
            this.plateFish.setPosition(-content / 2 + this.plateFish.displayWidth / 2, 0);
            this.plateText.setPosition(-content / 2 + this.plateFish.displayWidth + 4 * px, 0);
            this.plate.setPosition(cx, cy + this.medalSize * 0.55).setScale(0).setVisible(true);
            scene.tweens.add({ targets: this.plate, scale: 1, delay: POP_MS * 0.5, duration: POP_MS, ease: 'Back.easeOut' });
            scene.tweens.add({
                targets: this.plate,
                x: targets.fish.x,
                y: targets.fish.y,
                scale: targets.fish.size / this.plateHeight,
                delay: FLY_AT_MS + PLATE_LAG_MS,
                duration: FLY_MS,
                ease: 'Cubic.easeIn',
                onComplete: () => {
                    this.plate.setVisible(false);
                    onFish();
                },
            });
        } else {
            onFish();
        }

        // Gold twinkles burst out from the medal's rim.
        this.sparkles.setConfig({
            emitting: false,
            emitZone: { type: 'edge', source: new Phaser.Geom.Circle(0, 0, this.medalSize * 0.42), quantity: SPARKLES },
            speed: { min: 220 * px, max: 480 * px },
            angle: { min: 0, max: 360 },
            gravityY: 300 * px,
            scale: { start: (SPARKLE_SIZE * px) / 64, end: 0 },
            rotate: { start: 0, end: 180 },
            lifespan: { min: 600, max: 900 },
        });
        this.sparkles.explode(SPARKLES, cx, cy);

        // Then the medal flies into the level ring.
        scene.tweens.add({
            targets: this.medal,
            x: targets.ring.x,
            y: targets.ring.y,
            scale: targets.ring.size / this.medalSize,
            delay: FLY_AT_MS,
            duration: FLY_MS,
            ease: 'Cubic.easeIn',
            onComplete: () => {
                this.medal.setVisible(false);
                onLevel();
            },
        });
    }
}
