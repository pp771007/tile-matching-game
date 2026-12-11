import Phaser from 'phaser';
import { AQUARIUM_BG_KEY, FOOD_KEY, fishTextureKey } from '../config';
import { type Band, type Motion, type Species, speciesById } from '../core/content';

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
const PELLET_SHARE = 0.04;
const PELLET_BASE_PORTIONS = 3;
const PELLET_MIN_GROWTH = 0.8;
const PELLET_MAX_GROWTH = 2;
const PELLET_FALL_SHARE = 0.1;

type Body = Phaser.GameObjects.Rope | Phaser.GameObjects.Image;

interface Creature {
    species: Species;
    obj: Body;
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
    chew: number;
    /** 1 at a bite, easing to 0: the quick squash. */
    lunge: number;
    pulse: number;
    leaving: boolean;
}

interface Pellet {
    sprite: Phaser.GameObjects.Image;
    portions: number;
    eaten: boolean;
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

/** The fish tank half of the screen. */
export class Aquarium {
    private readonly layer: Phaser.GameObjects.Container;
    private readonly background: Phaser.GameObjects.Image;
    /** Between the background and the bubbles, so fish that arrive late still swim behind bubbles. */
    private readonly fishLayer: Phaser.GameObjects.Container;
    private readonly pelletLayer: Phaser.GameObjects.Container;
    private creatures: Creature[] = [];
    /** Species waiting for their art to finish loading. */
    private waiting: string[] = [];
    private readonly bubbles: Bubble[];
    private pellets: Pellet[] = [];
    private width = 1;
    private height = 1;
    /** Device pixels per CSS pixel. */
    private px = 1;

    constructor(
        private readonly scene: Phaser.Scene,
        private readonly hooks: AquariumHooks,
    ) {
        this.layer = scene.add.container(0, 0);
        this.background = scene.add.image(0, 0, AQUARIUM_BG_KEY).setOrigin(0, 0);
        this.fishLayer = scene.add.container(0, 0);
        this.pelletLayer = scene.add.container(0, 0);
        this.layer.add([this.background, this.pelletLayer, this.fishLayer]);

        this.bubbles = Array.from({ length: BUBBLE_COUNT }, () => {
            const size = 2 + Math.random() * 3;
            const shape = scene.add.circle(0, 0, size, 0xffffff, 0.5);
            this.layer.add(shape);
            return { shape, size, originX: 0, elapsed: 0 };
        });
    }

    private get top() {
        return this.height * 0.15;
    }
    private get bottom() {
        return this.height - this.height * 0.16;
    }
    private get side() {
        return this.width * 0.05;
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

    private randomX() {
        return this.side + Math.random() * (this.width - 2 * this.side);
    }

    private randomY(band: Band) {
        const [lo, hi] = this.band(band);
        return lo + Math.random() * (hi - lo);
    }

    layout(x: number, y: number, width: number, height: number, px: number) {
        const oldWidth = this.width;
        const oldHeight = this.height;
        this.layer.setPosition(x, y);
        this.width = width;
        this.height = height;
        this.px = px;
        this.background.setDisplaySize(width, height);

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
    }

    // ---- creatures -----------------------------------------------------

    private scaleFor(c: { species: Species; obj: Body }) {
        return ((this.width * 0.1) / c.obj.frame.width) * c.species.size;
    }

    /** Replaces everyone in the tank; species whose art is still loading join when it arrives. */
    setFish(ids: readonly string[]) {
        for (const c of this.creatures) c.obj.destroy();
        this.creatures = [];
        this.waiting = [];
        for (const id of ids) this.addFish(id, false);
    }

    /** Call when a texture finishes loading. */
    textureReady() {
        const waiting = this.waiting;
        this.waiting = [];
        for (const id of waiting) this.addFish(id, false);
    }

    /** `swimIn`: arrives from beyond the side of the tank, like a newly bought fish. */
    addFish(id: string, swimIn = true) {
        const species = speciesById(id);
        if (!species) throw new Error(`unknown species ${id}`);
        const key = fishTextureKey(species.file);
        if (!this.scene.textures.exists(key)) {
            this.waiting.push(id);
            return;
        }
        const bend = BENDS[species.motion];
        const obj: Body = bend
            ? new Phaser.GameObjects.Rope(this.scene, 0, 0, key, undefined, SEGMENTS, !bend.vertical)
            : new Phaser.GameObjects.Image(this.scene, 0, 0, key);
        this.fishLayer.add(obj);
        const face = Math.random() < 0.5 ? -1 : 1;
        const fromLeft = Math.random() < 0.5;
        const c: Creature = {
            species,
            obj,
            bend,
            baseScale: 1,
            x: swimIn ? (fromLeft ? -this.width * 0.1 : this.width * 1.1) : this.randomX(),
            y: this.randomY(species.band),
            vx: 0,
            vy: 0,
            face: swimIn ? (fromLeft ? 1 : -1) : face,
            faceNow: swimIn ? (fromLeft ? 1 : -1) : face,
            phase: Math.random() * Math.PI * 2,
            t: Math.random() * 10,
            target: swimIn ? { x: this.randomX(), y: this.randomY(species.band) } : null,
            rest: 0,
            chew: 0,
            lunge: 0,
            pulse: Math.random(),
            leaving: false,
        };
        c.baseScale = this.scaleFor(c);
        this.creatures.push(c);
        this.draw(c, 0, 0);
    }

    /** Takes one fish of the species out (an undone purchase): it fades away. */
    removeFish(id: string) {
        const waitingAt = this.waiting.lastIndexOf(id);
        if (waitingAt >= 0) {
            this.waiting.splice(waitingAt, 1);
            return;
        }
        const c = [...this.creatures].reverse().find((f) => f.species.id === id && !f.leaving);
        if (!c) return;
        c.leaving = true;
        this.scene.tweens.add({
            targets: c.obj,
            alpha: 0,
            duration: 300,
            onComplete: () => {
                c.obj.destroy();
                this.creatures = this.creatures.filter((f) => f !== c);
            },
        });
    }

    private cruise(c: Creature) {
        return this.width * CRUISE_SHARE * c.species.speed;
    }

    private radius(c: Creature) {
        return this.width * 0.05 * c.species.size;
    }

    private onFloor(c: Creature) {
        return c.species.band === 'floor';
    }

    private updateCreature(c: Creature, dt: number) {
        c.t += dt;
        c.chew = Math.max(0, c.chew - dt);
        c.lunge = Math.max(0, c.lunge - dt * 3);
        const floor = this.onFloor(c);
        const chases = c.species.motion !== 'jelly' && !c.leaving;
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
                c.target = { x: this.randomX(), y: this.randomY(c.species.band) };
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
        if (floor) c.y = this.bottom;

        this.tryToEat(c);
        if (Math.abs(c.vx) > 4 * this.px) c.face = Math.sign(c.vx);
        c.faceNow += Phaser.Math.Clamp(c.face - c.faceNow, -TURN_RATE * dt, TURN_RATE * dt);
        this.draw(c, dt, Math.hypot(c.vx, c.vy) / this.cruise(c));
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
        if (c.chew > 0 || c.leaving) return;
        const reach = Math.max(8 * this.px, this.radius(c) * 0.35);
        const pellet = this.nearestPellet(c.x, c.y, reach, false);
        if (!pellet) return;
        pellet.eaten = true;
        c.chew = CHEW_SECONDS;
        c.lunge = 1;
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
                const step = moving ? Math.abs(Math.sin(c.t * 9)) : 0;
                o.setPosition(c.x, c.y - step * 3 * px).setScale(sx, sy).setRotation(moving ? Math.sin(c.t * 9) * 0.07 : 0);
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

    private makePellet(portions: number, x: number, y: number) {
        const p: Pellet = { sprite: this.scene.add.image(x, y, FOOD_KEY), portions, eaten: false };
        this.pelletLayer.add(p.sprite);
        this.sizePellet(p);
        this.pellets.push(p);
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
        this.makePellet(portions, this.randomX(), this.top);
        return true;
    }

    /** Feed left from last time, already lying on the sand. */
    restorePellets(portions: readonly number[]) {
        for (const p of portions) this.makePellet(p, this.randomX(), this.bottom);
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

    /** The tank levelled up: a burst of bubbles from the sand. */
    celebrate() {
        for (const bubble of this.bubbles) {
            bubble.elapsed = Math.random() * bubble.size * 2000;
        }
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
    }
}
