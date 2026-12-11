import Phaser from 'phaser';
import { AQUARIUM_BG_KEY, type Band, FOOD_KEY, type FishSpec, fishTextureKey } from '../config';

const BUBBLE_COUNT = 30;
/** Fish only notice food within this share of the tank width. */
const FOOD_SIGHT = 0.1;
const EAT_TICKS = 10;
const EAT_DURATION = 3000;
const EAT_PULSE = 1.2;
/** A frame gap longer than this (tab was hidden) is skipped, not simulated. */
const MAX_FRAME_SECONDS = 1;

interface Fish {
    sprite: Phaser.GameObjects.Image;
    spec: FishSpec;
    baseScale: number;
    speedY: number;
    eating: boolean;
}

interface Bubble {
    shape: Phaser.GameObjects.Arc;
    /** Radius in CSS pixels; bigger bubbles rise more slowly. */
    size: number;
    originX: number;
    elapsed: number;
}

interface Food {
    sprite: Phaser.GameObjects.Image;
    eaten: boolean;
}

/** The fish tank half of the screen. Purely decorative: it reacts to food, nothing else. */
export class Aquarium {
    private readonly layer: Phaser.GameObjects.Container;
    private readonly background: Phaser.GameObjects.Image;
    /** Between the background and the bubbles, so fish that arrive late still swim behind bubbles. */
    private readonly fishLayer: Phaser.GameObjects.Container;
    private readonly fish: Fish[] = [];
    private readonly bubbles: Bubble[];
    private food: Food[] = [];
    private width = 1;
    private height = 1;
    /** Device pixels per CSS pixel. */
    private px = 1;

    constructor(private readonly scene: Phaser.Scene) {
        this.layer = scene.add.container(0, 0);
        this.background = scene.add.image(0, 0, AQUARIUM_BG_KEY).setOrigin(0, 0);
        this.fishLayer = scene.add.container(0, 0);
        this.layer.add([this.background, this.fishLayer]);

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

    private swimSpeed(fish: Fish) {
        return this.width * 0.0008 * fish.spec.speed * 60;
    }

    layout(x: number, y: number, width: number, height: number, px: number) {
        const oldWidth = this.width;
        const oldHeight = this.height;
        this.layer.setPosition(x, y);
        this.width = width;
        this.height = height;
        this.px = px;
        this.background.setDisplaySize(width, height);

        for (const fish of this.fish) this.place(fish);

        for (const bubble of this.bubbles) {
            bubble.shape.setRadius(bubble.size * px);
            this.restartBubble(bubble);
        }

        const foodSize = this.foodSize();
        for (const food of this.food) {
            food.sprite.setPosition((food.sprite.x / oldWidth) * width, (food.sprite.y / oldHeight) * height);
            food.sprite.setDisplaySize(foodSize, foodSize);
        }
    }

    /** Puts a fish in once its art has loaded. */
    addFish(spec: FishSpec) {
        const sprite = this.scene.add.image(0, 0, fishTextureKey(spec.file)).setFlipX(Math.random() < 0.5);
        this.fishLayer.add(sprite);
        const fish = { sprite, spec, baseScale: 1, speedY: 0, eating: false };
        this.fish.push(fish);
        this.place(fish);
    }

    /** Sizes a fish to the tank and drops it somewhere in its band. */
    private place(fish: Fish) {
        fish.baseScale = ((this.width * 0.1) / fish.sprite.frame.width) * fish.spec.size;
        if (!fish.eating) fish.sprite.setScale(fish.baseScale);
        const [minY, maxY] = this.band(fish.spec.band);
        fish.sprite.setPosition(this.randomX(), minY + Math.random() * (maxY - minY));
        fish.speedY = fish.spec.band === 'floor' ? 0 : (Math.random() - 0.5) * this.swimSpeed(fish) * 0.02;
    }

    private foodSize() {
        return Math.min(this.width, this.height) * 0.04;
    }

    private restartBubble(bubble: Bubble) {
        bubble.originX = Math.random() * this.width;
        bubble.elapsed = 0;
        bubble.shape.setPosition(bubble.originX, this.bottom);
    }

    dropFood() {
        if (!this.scene.textures.exists(FOOD_KEY)) return; // still downloading
        const size = this.foodSize();
        const sprite = this.scene.add.image(this.randomX(), this.top, FOOD_KEY).setDisplaySize(size, size);
        this.layer.add(sprite);
        this.food.push({ sprite, eaten: false });
    }

    update(deltaMs: number) {
        const dt = deltaMs / 1000;
        if (dt > MAX_FRAME_SECONDS) return;
        this.updateFood(dt);
        for (const fish of this.fish) this.updateFish(fish, dt);
        this.updateBubbles(deltaMs);
    }

    private updateFood(dt: number) {
        const fallSpeed = this.height * 0.1;
        for (const food of this.food) {
            if (food.eaten) continue;
            food.sprite.y = Math.min(this.bottom, food.sprite.y + fallSpeed * dt);
        }
    }

    private nearestFood(fish: Fish): Food | null {
        let nearest: Food | null = null;
        let best = this.width * FOOD_SIGHT;
        for (const food of this.food) {
            if (food.eaten) continue;
            const d = Phaser.Math.Distance.Between(fish.sprite.x, fish.sprite.y, food.sprite.x, food.sprite.y);
            if (d < best) {
                best = d;
                nearest = food;
            }
        }
        return nearest;
    }

    private updateFish(fish: Fish, dt: number) {
        if (fish.eating) return;
        const s = fish.sprite;
        const food = this.nearestFood(fish);
        if (food) {
            const dx = food.sprite.x - s.x;
            const dy = food.sprite.y - s.y;
            const distance = Math.hypot(dx, dy);
            if (distance > 5 * this.px) {
                const step = fish.spec.speed * dt * 60 * this.px;
                s.x += (dx / distance) * step;
                if (fish.spec.band !== 'floor') s.y += (dy / distance) * step;
                s.setFlipX(dx > 0);
            } else {
                this.eat(fish, food);
            }
            return;
        }

        // The art faces left; flipped means swimming right.
        s.x += (s.flipX ? 1 : -1) * this.swimSpeed(fish) * dt;
        if (s.x < this.side) {
            s.x = this.side;
            s.setFlipX(true);
        } else if (s.x > this.width - this.side) {
            s.x = this.width - this.side;
            s.setFlipX(false);
        }

        if (fish.spec.band === 'floor') return;
        const [minY, maxY] = this.band(fish.spec.band);
        if (s.y < minY) fish.speedY = Math.abs(fish.speedY);
        else if (s.y > maxY) fish.speedY = -Math.abs(fish.speedY);
        s.y += fish.speedY * dt * 60;
    }

    private eat(fish: Fish, food: Food) {
        fish.eating = true;
        food.eaten = true;
        const foodScaleX = food.sprite.scaleX;
        const foodScaleY = food.sprite.scaleY;
        let tick = 0;
        this.scene.time.addEvent({
            delay: EAT_DURATION / EAT_TICKS,
            repeat: EAT_TICKS - 1,
            startAt: EAT_DURATION / EAT_TICKS,
            callback: () => {
                tick++;
                const left = (EAT_TICKS - tick) / EAT_TICKS;
                food.sprite.setScale(foodScaleX * left, foodScaleY * left);
                fish.sprite.setScale(fish.baseScale * (tick % 2 === 1 ? EAT_PULSE : 1));
                if (tick < EAT_TICKS) return;
                fish.eating = false;
                fish.sprite.setScale(fish.baseScale);
                food.sprite.destroy();
                this.food = this.food.filter((f) => f !== food);
            },
        });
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
}
