import Phaser from 'phaser';
import { FOOD_KEY, decorTextureKey, feedTextureKey, fishTextureKey, tankLayerKey } from '../config';
import type { FeedId, Light } from '../core/content';
import { type Sky, skyAt } from '../core/daylight';
import { GLOW_TEXTURE_SIZE, LIGHT_LOOKS, type LightLook, SKY_LOOKS, lightTextureKey, paintGlows, skyTextureKey } from './lightArt';
import {
    type Band,
    type Decoration,
    type Motion,
    type Rig,
    type RigPart,
    type Species,
    type TankLook,
    decorationById,
    rigParts,
    speciesById,
} from '../core/content';
import type { ShopKind } from '../core/keeper';
import { SETTLE_EASE, type Step, settleMs } from '../core/gesture';
import type { PlacedDecor } from '../core/progress';

/** A tank beside this one, for while the finger drags: `id` names it, `look` is its plain picture (a texture key), if ready. */
export interface BesideTank {
    id: number;
    look: string | null;
}

// How the tank looks and moves (docs/core-design.md「魚的動作」). Purely visual: it reports which
// pellet got eaten and the scene turns that into coins.

const BUBBLE_COUNT = 30;
/** A frame gap longer than this (tab was hidden) is skipped, not simulated. */
const MAX_FRAME_SECONDS = 1;
/** Pellets in the tank at once (docs/core-design.md「起始數值」); more feed makes the newest one bigger. */
export const MAX_PELLETS = 12;

/** Body wave: tail beats per second at cruise, swing as a share of the body, stiff share from the head. */
interface Bend {
    beat: number;
    amp: number;
    stiff: number;
    /** Upright creatures: the wave runs down the body instead of along it. */
    vertical?: boolean;
}
const BENDS: Partial<Record<Motion, Bend>> = {
    swim: { beat: 2.6, amp: 0.11, stiff: 0.35 },
    big: { beat: 1.4, amp: 0.14, stiff: 0.3 },
    hover: { beat: 5, amp: 0.04, stiff: 0.55 },
    seahorse: { beat: 1.3, amp: 0.09, stiff: 0.5, vertical: true },
};
const SEGMENTS = 18;
/** How far along the body the wave travels, in radians from head to tail. */
const WAVE_LENGTH = 4.2;
/** Facing goes from one side to the other in about 1 / TURN_RATE × 2 seconds. */
const TURN_RATE = 4.5;
/** A turning body narrows only this far, then flips, so it never becomes a sliver. */
const TURN_MIN_WIDTH = 0.4;
/** How quickly the velocity eases toward where the creature wants to go, per second. */
const ACCEL = 1.6;
const CHASE_ACCEL = 4;
/** Cruise speed per unit of species speed, as a share of the tank width per second. */
const CRUISE_SHARE = 0.045;
const CHASE_SPEED = 2.2;
/**
 * Swimmers notice food anywhere in the tank (as fish in a real tank do, and feed left on the sand
 * must not lie there forever); every one of them rushes the nearest. Floor walkers only see what
 * has landed within this share of the tank width.
 */
const FLOOR_SIGHT = 0.3;
const CHEW_SECONDS = 0.8;
/** Chance of resting a moment on reaching each wander point, and for how long. */
const REST_CHANCE = 0.35;
const REST_MIN = 0.8;
const REST_SPREAD = 1.6;
/** Bodies push apart when closer than this share of their summed radii. */
const PERSONAL_SPACE = 0.55;
/** Pellet size: one pellet of `PELLET_BASE_PORTIONS` is a plain pellet; bigger ones grow slowly. */
/**
 * The front frame's side posts (reef-frame.webp: 56 of 1024 px) cover this share of the width on
 * each side. Nothing in the water goes behind them: the tank is seen straight on.
 */
const GLASS_SIDE_SHARE = 0.055;
/** A fish of size 1 is this share of the tank wide; decorations of size 1 likewise. */
const FISH_WIDTH_SHARE = 0.1;
const FISH_RADIUS_SHARE = FISH_WIDTH_SHARE / 2;
const DECOR_WIDTH_SHARE = 0.1;
/** A bought fish is let in from above the water: it falls this long, fast at first, slowed by the water. */
const ARRIVE_DROP_MS = 1100;
/** Where it starts, as a share of the tank height: behind the top rim, out of sight. */
const ARRIVE_FROM_SHARE = 0.03;
const PELLET_SHARE = 0.04;
const PELLET_BASE_PORTIONS = 3;
const PELLET_MIN_GROWTH = 0.8;
const PELLET_MAX_GROWTH = 2;
const PELLET_FALL_SHARE = 0.1;
/** Decorations stand this far below the sand line (share of the tank height), so they sit in the sand, not on it. */
const DECOR_SINK_SHARE = 0.025;
/** Special feed tricks (docs/core-design.md「其他花金幣的地方」), seconds. */
const TRICK_SECONDS: Record<FeedId, number> = { star: 0.9, bubble: 2.2, rainbow: 3.2, moon: 3.2 };
/** A star spin: this many turns. */
const SPIN_TURNS = 1;
/** A leap rushes up at this many times cruise speed. */
const LEAP_SPEED = 3.2;
/** Rainbow: hue turns per second, and a sparkle this often. */
const RAINBOW_HUE_RATE = 0.9;
const RAINBOW_SPARKLE_SECONDS = 0.12;
/** Moonlight over the whole tank after moon feed is scattered: how dark, and how long, seconds. */
/** A breathing light dims to this share of its glow at the bottom of a breath. */
const LIGHT_PULSE_LOW = 0.55;
const MOON_SHADE = 0.42;
const MOON_COLOR = 0x23306e;
const MOON_SECONDS = 9;
const MOON_FADE_SECONDS = 1.4;
const MOON_MOTES = 26;
/** A moon-fed fish glows this pale blue. */
const MOON_GLOW = 0xd8ecff;
/** A special pellet is drawn this much bigger than a plain one of the same size, so it reads. */
const SPECIAL_PELLET_SCALE = 1.5;
/** A tapped creature darts off at this many times its cruise speed. */
const POKE_DART = 2.5;
/** A tapped decoration rocks this far either way, twice, over this long. */
const WIGGLE_DEG = 6;
const WIGGLE_MS = 360;
/** A bought decoration sinks from the surface, then settles with a little squash. */
const DECOR_DROP_MS = 650;
const DECOR_SETTLE_MS = 160;
const DECOR_SQUASH = 0.88;
/** Crab limbs, in radians: legs swing while walking; claws lift in turn, and snap toward the mouth on a bite. */
const LEG_SWING = 0.22;
const LEG_BEAT = 9;
const CLAW_LIFT = 0.28;
const CLAW_LIFT_RATE = 1.2;
const CLAW_BITE = 0.5;
const CLAW_SNAPS = 3;

type Body = Phaser.GameObjects.Rope | Phaser.GameObjects.Image | Phaser.GameObjects.Container;

/** The moving pieces of a creature drawn from a rig, each [left, right]. */
interface Limbs {
    legs: Phaser.GameObjects.Image[];
    claws: Phaser.GameObjects.Image[];
}

interface Creature {
    species: Species;
    obj: Body;
    /** Width of the whole picture before scaling: what `size` is measured against. */
    artWidth: number;
    limbs: Limbs | null;
    bend: Bend | undefined;
    baseScale: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    /** +1 swimming right, −1 left; `faceNow` eases toward it. The art faces left. */
    face: number;
    faceNow: number;
    phase: number;
    t: number;
    target: { x: number; y: number } | null;
    rest: number;
    /** Still falling in from above after being bought: it wiggles but neither steers nor eats. */
    arriving: boolean;
    chew: number;
    /** 1 at a bite, easing to 0: the quick squash. */
    lunge: number;
    pulse: number;
    trick: Trick | null;
}

/** Tints a creature, a rigged one part by part; null takes the tint off. */
function tintBody(obj: Body, color: number | null) {
    const parts = obj instanceof Phaser.GameObjects.Container ? obj.list : [obj];
    for (const part of parts) {
        if (part instanceof Phaser.GameObjects.Rope) part.setColors(color ?? undefined);
        else if (part instanceof Phaser.GameObjects.Image) {
            if (color === null) part.clearTint();
            else part.setTint(color);
        }
    }
}

interface Pellet {
    sprite: Phaser.GameObjects.Image;
    portions: number;
    eaten: boolean;
    /** A special feed pellet: the fish that eats it does its trick. */
    feed: FeedId | null;
}

/** What a fish does after eating a special pellet, and how far along (seconds). */
interface Trick {
    feed: FeedId;
    t: number;
    /** Leaping: reached the surface and splashed. */
    splashed: boolean;
}

interface Bubble {
    shape: Phaser.GameObjects.Arc;
    /** Radius in CSS pixels; bigger bubbles rise more slowly. */
    size: number;
    originX: number;
    elapsed: number;
}

export interface AquariumHooks {
    /** A pellet was eaten at (x, y) in scene coordinates. */
    onEat(portions: number, x: number, y: number): void;
}

/** A creature in the tank, as arranging sees it. */
export interface TankFish {
    readonly species: Species;
}

/** A decoration in the tank; `img` is null while its art is loading. */
interface DecorShown {
    placed: PlacedDecor;
    decoration: Decoration;
    img: Phaser.GameObjects.Image | null;
}

/** The fish tank half of the screen. */
export class Aquarium {
    private readonly layer: Phaser.GameObjects.Container;
    /** The tank's own pictures (docs/core-design.md「缸」): back panel and sand behind everything, the frame in front. */
    private readonly back: Phaser.GameObjects.Image;
    private readonly sand: Phaser.GameObjects.Image;
    private readonly frame: Phaser.GameObjects.Image;
    /** Between the background and the bubbles, so fish that arrive late still swim behind bubbles. */
    private readonly fishLayer: Phaser.GameObjects.Container;
    private readonly pelletLayer: Phaser.GameObjects.Container;
    private readonly decorLayer: Phaser.GameObjects.Container;
    private decor: DecorShown[] = [];
    private creatures: Creature[] = [];
    /** Species waiting for their art to finish loading. */
    private waiting: string[] = [];
    private readonly bubbles: Bubble[];
    private pellets: Pellet[] = [];
    private readonly moonShade: Phaser.GameObjects.Rectangle;
    /** The tank's light mod: a colour over the water and glows added on top (view/lightArt.ts). */
    private readonly lightTint: Phaser.GameObjects.Rectangle;
    private readonly lightGlow: Phaser.GameObjects.Image;
    private light: Light | null = null;
    private lightTime = 0;
    /** The hour's light (core/daylight.ts), on a tank without a light mod: a colour and the two looks it is between. */
    private readonly skyTint: Phaser.GameObjects.Rectangle;
    private readonly skyGlows: [Phaser.GameObjects.Image, Phaser.GameObjects.Image];
    private dayNight = true;
    private readonly moonMotes: Phaser.GameObjects.Particles.ParticleEmitter;
    private readonly sparkles: Phaser.GameObjects.Particles.ParticleEmitter;
    private readonly splash: Phaser.GameObjects.Particles.ParticleEmitter;
    /** Seconds of moonlight left. */
    private moonLeft = 0;
    /** The tank's place on screen (layout), which a slide moves away from and back to. */
    private layerX = 0;
    /** Each tank's picture as it was last left, by tank: what shows beside this one while the finger drags. */
    private readonly shots = new Map<number, Phaser.GameObjects.RenderTexture>();
    /** The tank being pushed off, while it settles. */
    private leavingShot: Phaser.GameObjects.RenderTexture | null = null;
    /** The tank beside, while the finger drags: a kept picture, or a plain look centred on its place. */
    private beside: Phaser.GameObjects.RenderTexture | Phaser.GameObjects.Image | null = null;
    private besideId: number | null = null;
    private besideCentered = false;
    /** Keeps the moving pictures inside the tank's rectangle. */
    private clip: Phaser.GameObjects.Rectangle | null = null;
    private slideTween: Phaser.Tweens.Tween | null = null;
    private width = 1;
    private height = 1;
    /** Device pixels per CSS pixel. */
    private px = 1;

    constructor(
        private readonly scene: Phaser.Scene,
        private look: TankLook,
        light: Light | null,
        private readonly hooks: AquariumHooks,
    ) {
        this.layer = scene.add.container(0, 0);
        this.back = scene.add.image(0, 0, tankLayerKey(look.back)).setOrigin(0, 0);
        this.sand = scene.add.image(0, 0, tankLayerKey(look.sand)).setOrigin(0, 0);
        this.frame = scene.add.image(0, 0, tankLayerKey(look.frame)).setOrigin(0, 0);
        this.fishLayer = scene.add.container(0, 0);
        this.pelletLayer = scene.add.container(0, 0);
        this.decorLayer = scene.add.container(0, 0);
        this.layer.add([this.back, this.sand, this.decorLayer, this.pelletLayer, this.fishLayer]);

        this.moonMotes = scene.add.particles(0, 0, 'levelup-bubble', { emitting: false });
        this.sparkles = scene.add.particles(0, 0, 'levelup-sparkle', { emitting: false });
        this.splash = scene.add.particles(0, 0, 'levelup-bubble', { emitting: false });
        this.layer.add([this.sparkles, this.splash]);
        this.bubbles = Array.from({ length: BUBBLE_COUNT }, () => {
            const size = 2 + Math.random() * 3;
            const shape = scene.add.circle(0, 0, size, 0xffffff, 0.5);
            this.layer.add(shape);
            return { shape, size, originX: 0, elapsed: 0 };
        });
        // In front of everything in the water: fish swim behind the glass, not over it.
        this.layer.add(this.frame);
        // Lights go over the whole tank, frame included: the frame's posts and its corners of sand stand
        // right beside the water, and left unlit they read as a strip the light missed.
        this.moonShade = scene.add.rectangle(0, 0, 1, 1, MOON_COLOR, 0).setOrigin(0, 0).setBlendMode(Phaser.BlendModes.MULTIPLY);
        this.lightTint = scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0).setOrigin(0, 0).setBlendMode(Phaser.BlendModes.MULTIPLY);
        this.lightGlow = scene.add.image(0, 0, '__DEFAULT').setOrigin(0, 0).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
        this.skyTint = scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0).setOrigin(0, 0).setBlendMode(Phaser.BlendModes.MULTIPLY);
        const skyGlow = () => scene.add.image(0, 0, '__DEFAULT').setOrigin(0, 0).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
        this.skyGlows = [skyGlow(), skyGlow()];
        // The moon's specks are light themselves: over its shade, not dimmed by it.
        this.layer.add([this.moonShade, this.skyTint, ...this.skyGlows, this.moonMotes, this.lightTint, this.lightGlow]);
        this.setLight(light);
    }

    /**
     * The tank follows a finger dragging it sideways by `offset`, and the tank beside it on that side
     * comes in after it: `besideOf(1)` is the next one (it comes from the right), `besideOf(-1)` the one before.
     */
    drag(offset: number, besideOf: (step: Step) => BesideTank) {
        if (this.slideTween) this.endSlide();
        this.clipToTank();
        const step: Step = offset < 0 ? 1 : -1;
        const want = besideOf(step);
        if (this.besideId !== want.id) this.showBeside(want);
        this.layer.x = this.layerX + offset;
        if (this.beside) this.beside.x = this.layer.x + step * this.width + (this.besideCentered ? this.width / 2 : 0);
    }

    /**
     * The finger let go: `step` 0 springs the tank back; otherwise `swap` puts the tank beside in and
     * both settle where the drag left them, at the speed the finger let go (`velocity`, CSS px per ms).
     * `leaving` names the tank going off, whose picture is kept to show beside it next time.
     */
    release(step: Step | 0, velocity: number, leaving: number, swap: () => void) {
        const offset = this.layer.x - this.layerX;
        const speed = velocity * this.px;
        if (step === 0) {
            this.settle(-offset, speed, [this.layer, ...(this.beside ? [this.beside] : [])]);
            return;
        }
        const from = this.layer.x + step * this.width;
        this.hideBeside();
        this.turn(from, speed, leaving, swap);
    }

    /**
     * Changes tank without a finger (the switcher, an arrow key): `swap` puts the new tank in, which comes
     * in from the side of `step` while the one `leaving` is pushed off the other.
     */
    slideTo(step: Step, leaving: number, swap: () => void) {
        this.endSlide();
        this.clipToTank();
        this.turn(this.layerX + step * this.width, 0, leaving, swap);
    }

    /** The tank `leaving` is pictured where it stands, the new one swapped in at `from`, and both settle. */
    private turn(from: number, speed: number, leaving: number, swap: () => void) {
        const old = this.shoot(leaving);
        old.setPosition(this.layer.x, this.layer.y).setVisible(true);
        this.scene.children.moveAbove(old, this.layer);
        this.mask(old);
        this.leavingShot = old;
        swap();
        this.layer.x = from;
        this.settle(this.layerX - from, speed, [this.layer, old]);
    }

    /** Moves `targets` by `distance` to rest, the way a page settles (core/gesture.ts settleMs), then tidies up. */
    private settle(distance: number, speed: number, targets: Phaser.GameObjects.Components.Transform[]) {
        const starts = targets.map((t) => t.x);
        this.slideTween = this.scene.tweens.addCounter({
            from: 0,
            to: 1,
            duration: settleMs(distance, this.width, speed),
            ease: SETTLE_EASE,
            onUpdate: (tween) => {
                const t = tween.getValue() ?? 0;
                targets.forEach((target, i) => (target.x = starts[i] + distance * t));
            },
            onComplete: () => this.endSlide(),
        });
    }

    /** The tank's picture as it stands, at rest, kept as the picture of tank `id` for showing beside it. */
    private shoot(id: number): Phaser.GameObjects.RenderTexture {
        let shot = this.shots.get(id);
        if (!shot) {
            shot = this.scene.add.renderTexture(0, 0, this.width, this.height).setOrigin(0, 0).setVisible(false);
            this.shots.set(id, shot);
        }
        shot.clear();
        // The tank's clip is placed on screen, not in the picture: drawn without it.
        const clipped = this.layer.renderFilters;
        this.layer.renderFilters = false;
        shot.draw(this.layer, -this.layer.x, -this.layer.y).render();
        this.layer.renderFilters = clipped;
        return shot;
    }

    /** The tank beside, as its kept picture, or else its plain look; nothing if neither is ready. */
    private showBeside(want: BesideTank) {
        this.hideBeside();
        this.besideId = want.id;
        const shot = this.shots.get(want.id);
        if (shot) this.beside = shot.setVisible(true);
        else if (want.look) {
            // Its look is a small picture of another shape: cover the tank with it, cut to the tank's edges.
            const image = this.scene.add.image(0, 0, want.look);
            const scale = Math.max(this.width / image.width, this.height / image.height);
            const w = this.width / scale;
            const h = this.height / scale;
            image.setCrop((image.width - w) / 2, (image.height - h) / 2, w, h).setScale(scale);
            image.setOrigin(0.5, 0.5);
            this.beside = image;
            this.besideCentered = true;
        }
        if (!this.beside) return;
        this.beside.y = this.layer.y + (this.besideCentered ? this.height / 2 : 0);
        this.scene.children.moveAbove(this.beside, this.layer);
        this.mask(this.beside);
    }

    private hideBeside() {
        if (this.beside) {
            this.beside.filters!.external.clear();
            if (this.besideCentered) this.beside.destroy();
            else this.beside.setVisible(false);
        }
        this.beside = null;
        this.besideId = null;
        this.besideCentered = false;
    }

    /** Keeps the tank and whatever slides beside it inside the tank's rectangle: in landscape the board sits right next to it. */
    private clipToTank() {
        if (this.clip) return;
        this.clip = new Phaser.GameObjects.Rectangle(this.scene, this.layerX, this.layer.y, this.width, this.height, 0xffffff).setOrigin(0, 0);
        this.mask(this.layer);
    }

    private mask(target: Phaser.GameObjects.Container | Phaser.GameObjects.RenderTexture | Phaser.GameObjects.Image) {
        target.enableFilters();
        target.filters!.external.addMask(this.clip!);
    }

    /** Puts everything at rest: a settle still running ends where it was going. */
    private endSlide() {
        this.slideTween?.stop();
        this.slideTween = null;
        this.hideBeside();
        if (this.leavingShot) {
            this.leavingShot.filters!.external.clear();
            this.leavingShot.setVisible(false);
            this.leavingShot = null;
        }
        if (this.clip) {
            this.layer.filters!.external.clear();
            this.clip.destroy();
            this.clip = null;
        }
        this.layer.x = this.layerX;
    }

    /** A drag let go of while something else took the screen (a window opened): back to rest at once. */
    cancelDrag() {
        this.endSlide();
    }

    /** Puts a light mod on the tank, or none. */
    setLight(light: Light | null) {
        this.light = light;
        this.lightTime = 0;
        if (!light) {
            this.lightTint.setFillStyle(0xffffff, 0);
            this.lightGlow.setVisible(false);
            return;
        }
        const look = LIGHT_LOOKS[light];
        this.lightTint.setFillStyle(look.tint, look.tintAlpha);
        this.lightGlow.setTexture(this.glowTexture(lightTextureKey(light), look)).setDisplaySize(this.width, this.height).setAlpha(look.glowAlpha).setVisible(true);
    }

    private glowTexture(key: string, look: LightLook) {
        if (!this.scene.textures.exists(key)) this.scene.textures.addCanvas(key, paintGlows(look, GLOW_TEXTURE_SIZE, GLOW_TEXTURE_SIZE));
        return key;
    }

    /** The setting 日夜變化: off, the tank stays in the plain day. */
    setDayNight(on: boolean) {
        this.dayNight = on;
    }

    /** The hour's light, blended: the colours multiplied in mix as the light does, and each look's glows fade. */
    private updateSky() {
        const shown = this.dayNight && !this.light;
        const blend = skyAt(new Date());
        const weights: [Sky, number][] = shown
            ? [
                  [blend.from, 1 - blend.t],
                  [blend.to, blend.t],
              ]
            : [['day', 1]];
        const multiplier = [0, 0, 0];
        weights.forEach(([sky, weight], i) => {
            const glow = this.skyGlows[i];
            if (sky === 'day') {
                for (let c = 0; c < 3; c++) multiplier[c] += weight;
                glow?.setVisible(false);
                return;
            }
            const look = SKY_LOOKS[sky];
            const rgb = [(look.tint >> 16) & 0xff, (look.tint >> 8) & 0xff, look.tint & 0xff];
            for (let c = 0; c < 3; c++) multiplier[c] += weight * (1 - look.tintAlpha + (look.tintAlpha * rgb[c]) / 0xff);
            glow.setTexture(this.glowTexture(skyTextureKey(sky), look)).setDisplaySize(this.width, this.height).setAlpha(look.glowAlpha * weight).setVisible(weight > 0);
        });
        if (!shown) this.skyGlows[1].setVisible(false);
        const [r, g, b] = multiplier.map((m) => Math.round(m * 0xff));
        this.skyTint.setFillStyle((r << 16) | (g << 8) | b, 1);
    }

    private updateLight(dt: number) {
        if (!this.light) return;
        const look = LIGHT_LOOKS[this.light];
        if (!look.pulse) return;
        this.lightTime += dt;
        const breath = 0.5 + 0.5 * Math.sin((this.lightTime / look.pulse) * Math.PI * 2);
        this.lightGlow.setAlpha(look.glowAlpha * (LIGHT_PULSE_LOW + (1 - LIGHT_PULSE_LOW) * breath));
    }

    private get top() {
        return this.height * 0.15;
    }
    private get bottom() {
        return this.height - this.height * 0.16;
    }
    private get glass() {
        return this.width * GLASS_SIDE_SHARE;
    }

    private band(band: Band): [number, number] {
        const third = (this.bottom - this.top) / 3;
        switch (band) {
            case 'top':
                return [this.top, this.top + third];
            case 'middle':
                return [this.top + third, this.top + 2 * third];
            case 'lower':
                return [this.top + 2 * third, this.bottom];
            case 'floor':
                return [this.bottom, this.bottom];
            case 'anywhere':
                return [this.top, this.bottom];
        }
    }

    /** Where a creature's centre may go: its whole body stays inside the glass. */
    private swimRange(c: { species: Species }): [number, number] {
        const r = this.radius(c);
        return [this.glass + r, this.width - this.glass - r];
    }

    private swimX(c: { species: Species }) {
        const [lo, hi] = this.swimRange(c);
        return lo + Math.random() * (hi - lo);
    }

    /** Feed lands where an ordinary-sized fish can reach it. */
    private feedX() {
        const margin = this.glass + this.width * FISH_RADIUS_SHARE;
        return margin + Math.random() * (this.width - 2 * margin);
    }

    private randomY(band: Band) {
        const [lo, hi] = this.band(band);
        return lo + Math.random() * (hi - lo);
    }

    layout(x: number, y: number, width: number, height: number, px: number) {
        const oldWidth = this.width;
        const oldHeight = this.height;
        this.endSlide();
        if (width !== oldWidth || height !== oldHeight) this.forgetShots();
        this.layer.setPosition(x, y);
        this.layerX = x;
        this.width = width;
        this.height = height;
        this.px = px;
        for (const picture of [this.back, this.sand, this.frame]) picture.setDisplaySize(width, height);
        this.moonShade.setSize(width, height);
        this.lightTint.setSize(width, height);
        this.skyTint.setSize(width, height);
        if (this.light) this.lightGlow.setDisplaySize(width, height);

        for (const c of this.creatures) {
            c.baseScale = this.scaleFor(c);
            c.x = (c.x / oldWidth) * width;
            c.y = (c.y / oldHeight) * height;
            c.target = null;
        }
        for (const bubble of this.bubbles) {
            bubble.shape.setRadius(bubble.size * px);
            this.restartBubble(bubble);
        }
        for (const p of this.pellets) {
            p.sprite.setPosition((p.sprite.x / oldWidth) * width, (p.sprite.y / oldHeight) * height);
            this.sizePellet(p);
        }
        for (const d of this.decor) if (d.img) this.placeDecor(d.img, d);
    }

    /** The pictures kept of tanks for sliding between them, by place: stale once the size or the order changes. */
    forgetShots() {
        for (const shot of this.shots.values()) shot.destroy();
        this.shots.clear();
    }

    // ---- decorations ---------------------------------------------------

    /** Replaces the decorations; ones whose art is still loading appear when it arrives. */
    setDecor(list: readonly PlacedDecor[]) {
        for (const d of this.decor) d.img?.destroy();
        this.decor = list.map((placed): DecorShown => ({ placed, decoration: decorationById(placed.id)!, img: null }));
        this.showDecor();
    }

    /** A decoration just bought: it sinks from the surface onto its spot. */
    addDecor(placed: PlacedDecor) {
        const d: DecorShown = { placed, decoration: decorationById(placed.id)!, img: null };
        this.decor.push(d);
        this.showDecor();
        const img = d.img;
        if (!img) return;
        const restY = img.y;
        const scaleX = img.scaleX;
        const scaleY = img.scaleY;
        img.setY(this.top - img.displayHeight * 0.2);
        this.scene.tweens.chain({
            targets: img,
            tweens: [
                { y: restY, duration: DECOR_DROP_MS, ease: 'Quad.easeIn' },
                { scaleY: scaleY * DECOR_SQUASH, scaleX: scaleX / DECOR_SQUASH, duration: DECOR_SETTLE_MS / 2, yoyo: true, ease: 'Sine.easeOut' },
            ],
        });
    }

    /** Makes an image for each decoration whose art has loaded, stacked in the tank's order: first is furthest back. */
    private showDecor() {
        for (const d of this.decor) {
            const key = decorTextureKey(d.decoration.id);
            if (d.img || !this.scene.textures.exists(key)) continue;
            d.img = this.scene.add.image(0, 0, key).setOrigin(0.5, 1);
            this.decorLayer.add(d.img);
            this.placeDecor(d.img, d);
        }
        for (const d of this.decor) if (d.img) this.decorLayer.bringToTop(d.img);
    }

    private placeDecor(img: Phaser.GameObjects.Image, d: DecorShown) {
        const w = this.width * DECOR_WIDTH_SHARE * d.decoration.size;
        img.setDisplaySize(w, (w * img.height) / img.width).setFlipX(d.placed.flip);
        const x = Phaser.Math.Clamp(d.placed.x * this.width, this.glass + w / 2, this.width - this.glass - w / 2);
        img.setPosition(x, this.bottom + this.height * DECOR_SINK_SHARE);
    }

    // ---- creatures -----------------------------------------------------

    private scaleFor(c: Creature) {
        return ((this.width * FISH_WIDTH_SHARE) / c.artWidth) * c.species.size;
    }

    /** Replaces everyone in the tank; species whose art is still loading join when it arrives. */
    setFish(ids: readonly string[]) {
        for (const c of this.creatures) c.obj.destroy();
        this.creatures = [];
        this.waiting = [];
        for (const id of ids) this.addFish(id, false);
    }

    /** Another tank's theme; a picture still loading keeps the old one until it arrives. */
    setLook(look: TankLook) {
        this.look = look;
        this.showLook();
    }

    private showLook() {
        const layers: [Phaser.GameObjects.Image, string][] = [
            [this.back, this.look.back],
            [this.sand, this.look.sand],
            [this.frame, this.look.frame],
        ];
        for (const [picture, file] of layers) {
            const key = tankLayerKey(file);
            if (picture.texture.key !== key && this.scene.textures.exists(key)) picture.setTexture(key).setDisplaySize(this.width, this.height);
        }
    }

    /** Call when a texture finishes loading. */
    textureReady() {
        this.showLook();
        const waiting = this.waiting;
        this.waiting = [];
        for (const id of waiting) this.addFish(id, false);
        this.showDecor();
    }

    /** `dropIn`: falls in from above the water, like a newly bought fish. */
    addFish(id: string, dropIn = true) {
        const species = speciesById(id);
        if (!species) throw new Error(`unknown species ${id}`);
        const files = species.rig ? rigParts(species.rig).map((p) => p.file) : [species.file];
        if (!files.every((file) => this.scene.textures.exists(fishTextureKey(file)))) {
            this.waiting.push(id);
            return;
        }
        const key = fishTextureKey(species.file);
        const bend = BENDS[species.motion];
        const built = species.rig ? this.buildRig(species.rig) : null;
        const obj: Body = built
            ? built.obj
            : bend
              ? new Phaser.GameObjects.Rope(this.scene, 0, 0, key, undefined, SEGMENTS, !bend.vertical)
              : new Phaser.GameObjects.Image(this.scene, 0, 0, key);
        this.fishLayer.add(obj);
        const face = Math.random() < 0.5 ? -1 : 1;
        const landY = this.randomY(species.band);
        const c: Creature = {
            species,
            obj,
            artWidth: species.rig ? species.rig.canvas : (obj as Phaser.GameObjects.Image).frame.width,
            limbs: built?.limbs ?? null,
            bend,
            baseScale: 1,
            x: this.swimX({ species }),
            y: dropIn ? this.height * ARRIVE_FROM_SHARE : landY,
            vx: 0,
            vy: 0,
            face,
            faceNow: face,
            phase: Math.random() * Math.PI * 2,
            t: Math.random() * 10,
            target: null,
            rest: 0,
            arriving: dropIn,
            chew: 0,
            lunge: 0,
            pulse: Math.random(),
            trick: null,
        };
        c.baseScale = this.scaleFor(c);
        this.creatures.push(c);
        this.draw(c, 0, 0);
        if (dropIn) {
            this.scene.tweens.add({
                targets: c,
                y: landY,
                duration: ARRIVE_DROP_MS,
                ease: 'Cubic.easeOut',
                onComplete: () => {
                    c.arriving = false;
                },
            });
        }
    }

    // ---- arranging -----------------------------------------------------

    /** The front-most creature under a point in scene coordinates, or null. */
    fishAt(x: number, y: number): TankFish | null {
        const lx = x - this.layer.x;
        const ly = y - this.layer.y;
        for (let i = this.creatures.length - 1; i >= 0; i--) {
            const c = this.creatures[i];
            if (Math.hypot(c.x - lx, c.y - ly) <= this.radius(c)) return c;
        }
        return null;
    }

    /** Where a creature is on the scene, and how big; null once it has left this tank. */
    whereIs(fish: TankFish): { x: number; y: number; r: number } | null {
        const c = fish as Creature;
        if (!this.creatures.includes(c)) return null;
        return { x: this.layer.x + c.x, y: this.layer.y + c.y, r: this.radius(c) };
    }

    /** Lifts a creature out of the water (it is being carried). */
    takeFish(fish: TankFish) {
        const c = fish as Creature;
        c.obj.destroy();
        this.creatures = this.creatures.filter((o) => o !== c);
    }

    /** Lets a creature go at a point in scene coordinates, where it was set down. */
    addFishAt(id: string, x: number, y: number) {
        this.addFish(id, false);
        const c = this.creatures.at(-1);
        if (!c || c.species.id !== id) return;
        const [lo, hi] = this.swimRange(c);
        const [top, bottom] = this.band('anywhere');
        c.x = Phaser.Math.Clamp(x - this.layer.x, lo, hi);
        c.y = Phaser.Math.Clamp(y - this.layer.y, top, bottom);
        this.draw(c, 0, 0);
    }

    /** The front-most decoration under a point in scene coordinates, or null. */
    decorAt(x: number, y: number): PlacedDecor | null {
        for (let i = this.decor.length - 1; i >= 0; i--) {
            const img = this.decor[i].img;
            if (img?.getBounds().contains(x, y)) return this.decor[i].placed;
        }
        return null;
    }

    /** Moves a decoration's picture while it is dragged along the sand; x in scene coordinates. */
    showDecorAt(placed: PlacedDecor, x: number) {
        const d = this.decor.find((o) => o.placed === placed);
        if (!d?.img) return;
        const w = d.img.displayWidth;
        d.img.setX(Phaser.Math.Clamp(x - this.layer.x, this.glass + w / 2, this.width - this.glass - w / 2));
    }

    /** A decoration's top centre in scene coordinates, where its tools appear. */
    decorTop(placed: PlacedDecor): { x: number; y: number } | null {
        const img = this.decor.find((o) => o.placed === placed)?.img;
        return img ? { x: this.layer.x + img.x, y: this.layer.y + img.y - img.displayHeight } : null;
    }

    /** How wide a fish or decoration of this size is drawn in this tank. */
    widthFor(kind: ShopKind, size: number) {
        return this.width * (kind === 'fish' ? FISH_WIDTH_SHARE : DECOR_WIDTH_SHARE) * size;
    }

    /** Share of the tank width at a scene x. */
    shareX(x: number) {
        return (x - this.layer.x) / this.width;
    }

    // ---- taps (docs/core-design.md「解鎖條件」: tapping counts, and shows) ----

    /** A tapped creature startles: a quick squash and a dart away from the finger. */
    poke(fish: TankFish, x: number) {
        const c = fish as Creature;
        c.lunge = 1;
        const away = c.x >= x - this.layer.x ? 1 : -1;
        c.vx += away * this.cruise(c) * POKE_DART;
        c.vy -= this.cruise(c) * POKE_DART * 0.5;
        c.target = null;
        c.rest = 0;
    }

    /** A tapped decoration rocks on the sand. */
    wiggle(placed: PlacedDecor) {
        const img = this.decor.find((o) => o.placed === placed)?.img;
        if (!img || this.scene.tweens.isTweening(img)) return;
        this.scene.tweens.add({ targets: img, angle: { from: -WIGGLE_DEG, to: WIGGLE_DEG }, yoyo: true, repeat: 1, duration: WIGGLE_MS / 4, ease: 'Sine.easeInOut', onComplete: () => img.setAngle(0) });
    }

    /** Where a fish that is not drawn yet will start, in scene coordinates: the middle of the water. */
    get middle() {
        const [top, bottom] = this.band('anywhere');
        return { x: this.layer.x + this.width / 2, y: this.layer.y + (top + bottom) / 2 };
    }

    /** Where a placed decoration stands, in scene coordinates: its centre, half its height up from the sand. */
    standing(placed: PlacedDecor, width: number, aspect: number) {
        return { x: this.layer.x + placed.x * this.width, y: this.layer.y + this.bottom - (width * aspect) / 2 };
    }

    /** A creature in parts, centred on its canvas; each limb turns on its joint. */
    private buildRig(rig: Rig): { obj: Phaser.GameObjects.Container; limbs: Limbs } {
        const half = rig.canvas / 2;
        const piece = (part: RigPart) => {
            const img = new Phaser.GameObjects.Image(this.scene, 0, 0, fishTextureKey(part.file));
            img.setOrigin((part.jointX - part.x) / img.width, (part.jointY - part.y) / img.height);
            return img.setPosition(part.jointX - half, part.jointY - half);
        };
        const legs = rig.legs.map(piece);
        const claws = rig.claws.map(piece);
        const obj = new Phaser.GameObjects.Container(this.scene, 0, 0, [...legs, piece(rig.body), ...claws]);
        return { obj, limbs: { legs, claws } };
    }

    /** Legs step while walking; claws lift one after the other, and snap together on a bite. */
    private moveLimbs(limbs: Limbs, c: Creature, moving: boolean) {
        const swing = moving ? Math.sin(c.t * LEG_BEAT) * LEG_SWING : 0;
        limbs.legs[0].setRotation(swing);
        limbs.legs[1].setRotation(-swing);
        const wave = c.t * CLAW_LIFT_RATE;
        const bite = c.chew > 0 ? Math.abs(Math.sin((c.chew / CHEW_SECONDS) * Math.PI * CLAW_SNAPS)) * CLAW_BITE : 0;
        // Lifting turns the left claw anticlockwise and the right one clockwise, toward the mouth.
        limbs.claws[0].setRotation(-(Math.max(0, Math.sin(wave)) * CLAW_LIFT + bite));
        limbs.claws[1].setRotation(Math.max(0, Math.sin(wave + Math.PI)) * CLAW_LIFT + bite);
    }

    private cruise(c: Creature) {
        return this.width * CRUISE_SHARE * c.species.speed;
    }

    private radius(c: { species: Species }) {
        return this.width * FISH_RADIUS_SHARE * c.species.size;
    }

    private onFloor(c: Creature) {
        return c.species.band === 'floor';
    }

    private updateCreature(c: Creature, dt: number) {
        c.t += dt;
        if (c.arriving) {
            this.draw(c, dt, 1);
            return;
        }
        c.chew = Math.max(0, c.chew - dt);
        c.lunge = Math.max(0, c.lunge - dt * 3);
        if (c.trick && this.updateTrick(c, dt)) return;
        const floor = this.onFloor(c);
        const chases = c.species.motion !== 'jelly';
        const sight = floor ? this.width * FLOOR_SIGHT : Infinity;
        const food = chases && c.chew === 0 ? this.nearestPellet(c.x, c.y, sight, floor) : null;

        let goal: { x: number; y: number };
        let want = this.cruise(c);
        if (food) {
            goal = { x: food.sprite.x, y: food.sprite.y };
            want *= CHASE_SPEED;
            c.rest = 0;
        } else {
            if (c.rest > 0) {
                c.rest -= dt;
                want = 0;
            }
            if (!c.target || Math.hypot(c.target.x - c.x, c.target.y - c.y) < 12 * this.px) {
                c.target = { x: this.swimX(c), y: this.randomY(c.species.band) };
                if (Math.random() < REST_CHANCE) c.rest = REST_MIN + Math.random() * REST_SPREAD;
            }
            goal = c.target;
        }
        if (c.species.motion === 'crawl' && !food) want *= 0.3;

        // Ease the velocity toward the goal and arrive gently, instead of jumping to full speed.
        const dx = goal.x - c.x;
        const dy = floor ? 0 : goal.y - c.y;
        const d = Math.hypot(dx, dy) || 1;
        const slow = Math.min(1, d / (40 * this.px));
        const k = 1 - Math.exp(-(food ? CHASE_ACCEL : ACCEL) * dt);
        c.vx += ((dx / d) * want * slow - c.vx) * k;
        c.vy += ((dy / d) * want * slow * 0.6 - c.vy) * k;
        if (!floor) this.keepApart(c, dt);
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        const [left, right] = this.swimRange(c);
        if (c.x < left || c.x > right) {
            c.x = Phaser.Math.Clamp(c.x, left, right);
            c.vx = 0;
        }
        if (floor) c.y = this.bottom;

        this.tryToEat(c);
        if (Math.abs(c.vx) > 4 * this.px) c.face = Math.sign(c.vx);
        c.faceNow += Phaser.Math.Clamp(c.face - c.faceNow, -TURN_RATE * dt, TURN_RATE * dt);
        this.draw(c, dt, Math.hypot(c.vx, c.vy) / this.cruise(c));
        this.drawTrick(c);
    }

    private keepApart(c: Creature, dt: number) {
        for (const o of this.creatures) {
            if (o === c || this.onFloor(o)) continue;
            const ox = c.x - o.x;
            const oy = c.y - o.y;
            const od = Math.hypot(ox, oy) || 1;
            const room = (this.radius(c) + this.radius(o)) * PERSONAL_SPACE;
            if (od >= room) continue;
            const push = ((room - od) / room) * this.cruise(c) * 3 * dt;
            c.vx += (ox / od) * push;
            c.vy += (oy / od) * push;
        }
    }

    private tryToEat(c: Creature) {
        if (c.chew > 0) return;
        const reach = Math.max(8 * this.px, this.radius(c) * 0.35);
        const pellet = this.nearestPellet(c.x, c.y, reach, false);
        if (!pellet) return;
        pellet.eaten = true;
        c.chew = CHEW_SECONDS;
        c.lunge = 1;
        if (pellet.feed) this.startTrick(c, pellet.feed);
        this.hooks.onEat(pellet.portions, this.layer.x + c.x, this.layer.y + c.y - this.radius(c) * 0.6);
        this.scene.tweens.add({
            targets: pellet.sprite,
            scale: 0,
            duration: 200,
            onComplete: () => pellet.sprite.destroy(),
        });
        this.pellets = this.pellets.filter((p) => p !== pellet);
    }

    /** Positions and bends one creature. `effort`: speed relative to its cruise. */
    private draw(c: Creature, dt: number, effort: number) {
        const o = c.obj;
        const bite = Math.sin(c.lunge * Math.PI);
        const turnWidth = Math.max(TURN_MIN_WIDTH, Math.abs(c.faceNow)) * (c.faceNow >= 0 ? 1 : -1);
        const sx = -turnWidth * c.baseScale * (1 + bite * 0.12);
        const sy = c.baseScale * (1 - bite * 0.08);
        const px = this.px;
        const moving = effort > 0.1;

        switch (c.species.motion) {
            case 'jelly': {
                // Squeeze, push upward, drift down.
                c.pulse += dt * 0.9;
                const p = c.pulse % 1;
                const squeeze = p < 0.25 ? Math.sin((p / 0.25) * Math.PI) : 0;
                c.y += (p < 0.25 ? -22 : 5) * px * dt;
                const [lo, hi] = this.band(c.species.band);
                c.y = Phaser.Math.Clamp(c.y, lo, hi);
                o.setPosition(c.x, c.y).setScale(c.baseScale * (1 + squeeze * 0.1), c.baseScale * (1 - squeeze * 0.14));
                o.setRotation(Math.sin(c.t * 0.7) * 0.06);
                return;
            }
            case 'walk': {
                const step = moving ? Math.abs(Math.sin(c.t * LEG_BEAT)) : 0;
                o.setPosition(c.x, c.y - step * 3 * px).setScale(sx, sy);
                if (c.limbs) this.moveLimbs(c.limbs, c, moving);
                else o.setRotation(moving ? Math.sin(c.t * LEG_BEAT) * 0.07 : 0);
                return;
            }
            case 'crawl':
                o.setPosition(c.x, c.y).setScale(sx, sy).setRotation(Math.sin(c.t * 0.8) * 0.05);
                return;
        }

        const bend = c.bend!;
        c.phase += dt * Math.PI * 2 * bend.beat * (0.35 + 0.65 * Math.min(effort, 2.2));
        const rope = o as Phaser.GameObjects.Rope;
        const pts = rope.points;
        const size = bend.vertical ? rope.frame.width : rope.frame.height;
        const swing = bend.vertical ? 1 : 0.5 + 0.5 * Math.min(effort, 1.4);
        for (let i = 0; i < pts.length; i++) {
            const u = i / (pts.length - 1); // head (or top) to tail
            const along = Math.max(0, (u - bend.stiff) / (1 - bend.stiff));
            const offset = Math.sin(c.phase - u * WAVE_LENGTH) * bend.amp * size * along * along * swing;
            if (bend.vertical) pts[i].x = offset;
            else pts[i].y = offset;
        }
        rope.setDirty();

        if (bend.vertical) {
            o.setPosition(c.x, c.y + Math.sin(c.t * 1.6) * 4 * px).setScale(sx, sy);
            o.setRotation(Math.sin(c.t * 1.1) * 0.05 + (c.vx / px) * 0.002);
            return;
        }
        const tilt = Phaser.Math.Clamp(Math.atan2(c.vy, Math.abs(c.vx) + 20 * px), -0.35, 0.35);
        o.setPosition(c.x, c.y + Math.sin(c.t * 1.3) * 2 * px).setScale(sx, sy);
        o.setRotation(tilt * (c.faceNow >= 0 ? 1 : -1));
    }

    // ---- feed ----------------------------------------------------------

    private sizePellet(p: Pellet) {
        const growth = Phaser.Math.Clamp(Math.sqrt(p.portions / PELLET_BASE_PORTIONS), PELLET_MIN_GROWTH, PELLET_MAX_GROWTH);
        const size = Math.min(this.width, this.height) * PELLET_SHARE * growth;
        p.sprite.setDisplaySize(size, size);
    }

    private makePellet(portions: number, x: number, y: number, feed: FeedId | null = null) {
        const p: Pellet = { sprite: this.scene.add.image(x, y, feed ? feedTextureKey(feed) : FOOD_KEY), portions, eaten: false, feed };
        this.pelletLayer.add(p.sprite);
        this.sizePellet(p);
        if (feed) p.sprite.setScale(p.sprite.scaleX * SPECIAL_PELLET_SCALE);
        this.pellets.push(p);
    }

    /**
     * One special feed pellet falls in, worth one plain portion. Moon feed also brings moonlight over the
     * whole tank. False while its picture is still loading.
     */
    dropSpecial(feed: FeedId) {
        if (!this.scene.textures.exists(feedTextureKey(feed))) return false;
        this.makePellet(1, this.feedX(), this.top, feed);
        if (feed === 'moon') this.moonlight();
        return true;
    }

    private moonlight() {
        this.moonLeft = MOON_SECONDS;
        const { px } = this;
        this.moonMotes.setConfig({
            emitting: true,
            frequency: (MOON_SECONDS * 1000) / MOON_MOTES / 2,
            x: { min: this.glass, max: this.width - this.glass },
            y: { min: this.top, max: this.bottom },
            speedY: { min: -14 * px, max: -6 * px },
            speedX: { min: -6 * px, max: 6 * px },
            scale: { start: (7 * px) / 64, end: (3 * px) / 64 },
            alpha: { start: 0.9, end: 0, ease: 'Sine.easeIn' },
            tint: 0xfff3b0,
            blendMode: Phaser.BlendModes.ADD,
            lifespan: { min: 2200, max: 3600 },
        });
    }

    private updateMoon(dt: number) {
        if (this.moonLeft <= 0) return;
        this.moonLeft = Math.max(0, this.moonLeft - dt);
        const shown = MOON_SECONDS - this.moonLeft;
        const fade = Math.min(1, shown / MOON_FADE_SECONDS, this.moonLeft / MOON_FADE_SECONDS);
        this.moonShade.setFillStyle(MOON_COLOR, MOON_SHADE * fade);
        if (this.moonLeft === 0) this.moonMotes.stop();
    }

    // ---- special feed tricks ----------------------------------------------

    private startTrick(c: Creature, feed: FeedId) {
        c.trick = { feed, t: 0, splashed: false };
        c.chew = 0;
        if (feed === 'star') this.sparkleAt(c, 10);
    }

    private sparkleAt(c: Creature, count: number) {
        const { px } = this;
        this.sparkles.setConfig({
            emitting: false,
            speed: { min: 60 * px, max: 160 * px },
            angle: { min: 0, max: 360 },
            scale: { start: (18 * px) / 64, end: 0 },
            rotate: { start: 0, end: 180 },
            lifespan: { min: 400, max: 700 },
        });
        this.sparkles.explode(count, c.x, c.y);
    }

    /** Moves a creature through its trick; true while the trick steers it. */
    private updateTrick(c: Creature, dt: number): boolean {
        const trick = c.trick!;
        trick.t += dt;
        const done = trick.t >= TRICK_SECONDS[trick.feed];
        if (trick.feed === 'bubble' && !this.onFloor(c) && !trick.splashed) {
            // Up to the surface fast; a splash there, then back to swimming.
            const want = this.cruise(c) * LEAP_SPEED;
            const k = 1 - Math.exp(-CHASE_ACCEL * dt);
            c.vy += (-want - c.vy) * k;
            c.vx += (0 - c.vx) * k;
            c.y += c.vy * dt;
            if (c.y <= this.top) {
                c.y = this.top;
                trick.splashed = true;
                c.vy = want * 0.3;
                this.splashAt(c.x);
            }
            this.draw(c, dt, LEAP_SPEED);
            if (done) c.trick = null;
            return true;
        }
        if (trick.feed === 'rainbow' && Math.floor(trick.t / RAINBOW_SPARKLE_SECONDS) !== Math.floor((trick.t - dt) / RAINBOW_SPARKLE_SECONDS)) {
            this.sparkleAt(c, 1);
        }
        if (done) {
            c.trick = null;
            tintBody(c.obj, null);
        }
        return false;
    }

    private splashAt(x: number) {
        const { px } = this;
        this.splash.setConfig({
            emitting: false,
            speedY: { min: -260 * px, max: -120 * px },
            speedX: { min: -90 * px, max: 90 * px },
            gravityY: 600 * px,
            scale: { start: (12 * px) / 64, end: (4 * px) / 64 },
            alpha: { start: 1, end: 0 },
            lifespan: { min: 500, max: 800 },
        });
        this.splash.explode(14, x, this.top);
    }

    /** The trick's look on top of the creature's normal drawing. */
    private drawTrick(c: Creature) {
        const trick = c.trick;
        if (!trick) return;
        const share = trick.t / TRICK_SECONDS[trick.feed];
        switch (trick.feed) {
            case 'star':
                c.obj.setRotation(c.obj.rotation + Phaser.Math.Easing.Cubic.InOut(share) * Math.PI * 2 * SPIN_TURNS * (c.faceNow >= 0 ? 1 : -1));
                return;
            case 'bubble':
                // Floor creatures hop instead of leaping.
                if (this.onFloor(c)) c.obj.setY(c.obj.y - Math.sin(share * Math.PI) * this.radius(c) * 1.6);
                return;
            case 'rainbow':
                tintBody(c.obj, Phaser.Display.Color.HSVToRGB((trick.t * RAINBOW_HUE_RATE) % 1, 0.45, 1).color);
                return;
            case 'moon':
                tintBody(c.obj, MOON_GLOW);
                return;
        }
    }

    /** Feed falls in from the top; past MAX_PELLETS the newest pellet grows instead. */
    dropFeed(portions: number) {
        if (!this.scene.textures.exists(FOOD_KEY) || portions <= 0) return false;
        if (this.pellets.length >= MAX_PELLETS) {
            const newest = this.pellets[this.pellets.length - 1];
            newest.portions += portions;
            this.sizePellet(newest);
            return true;
        }
        this.makePellet(portions, this.feedX(), this.top);
        return true;
    }

    /** Feed left from last time, already lying on the sand. */
    restorePellets(portions: readonly number[]) {
        for (const p of portions) this.makePellet(p, this.feedX(), this.bottom);
    }

    clearPellets() {
        for (const p of this.pellets) p.sprite.destroy();
        this.pellets = [];
    }

    /** What is still uneaten, to keep in the save. */
    pelletPortions(): number[] {
        return this.pellets.map((p) => p.portions);
    }

    private nearestPellet(x: number, y: number, within: number, landedOnly: boolean): Pellet | null {
        let best = within;
        let found: Pellet | null = null;
        for (const p of this.pellets) {
            if (p.eaten || (landedOnly && p.sprite.y < this.bottom)) continue;
            const d = Math.hypot(p.sprite.x - x, p.sprite.y - y);
            if (d < best) {
                best = d;
                found = p;
            }
        }
        return found;
    }

    private updatePellets(dt: number) {
        const fall = this.height * PELLET_FALL_SHARE * dt;
        for (const p of this.pellets) p.sprite.y = Math.min(this.bottom, p.sprite.y + fall);
    }

    // ---- bubbles -------------------------------------------------------

    private restartBubble(bubble: Bubble) {
        bubble.originX = Math.random() * this.width;
        bubble.elapsed = 0;
        bubble.shape.setPosition(bubble.originX, this.bottom);
    }

    private updateBubbles(deltaMs: number) {
        const rise = this.bottom - this.top;
        for (const bubble of this.bubbles) {
            bubble.elapsed += deltaMs;
            const y = this.bottom - (rise / (bubble.size * 7000)) * bubble.elapsed;
            if (y <= this.top) {
                this.restartBubble(bubble);
                continue;
            }
            bubble.shape.setPosition(bubble.originX + Math.sin(bubble.elapsed * 0.001) * 0.5 * this.px, y);
        }
    }

    update(deltaMs: number) {
        const dt = deltaMs / 1000;
        if (dt > MAX_FRAME_SECONDS) return;
        this.updatePellets(dt);
        for (const c of this.creatures) this.updateCreature(c, dt);
        this.updateBubbles(deltaMs);
        this.updateMoon(dt);
        this.updateLight(dt);
        this.updateSky();
    }
}
