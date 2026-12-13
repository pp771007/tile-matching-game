// The row under the tank that moves between tanks (docs/core-design.md「介面」): arrows, a dot per tank,
// and a "+" that leads to buying another. It sits on the tank's dark base, clear of the button rail on the right.
// On arriving at a tank its name shows on a plate above the row for a moment; the plate, or the dot of the
// tank on screen, opens 我的魚缸.

import Phaser from 'phaser';
import { UI_FONT } from '../config';
import { MESSAGE_MIN_MS, readMs, reducedMotion } from '../motion';

export interface TankSwitcherHooks {
    show(index: number): void;
    /** One tank over; the tanks go round. */
    step(dir: 1 | -1): void;
    buy(): void;
    /** 我的魚缸: every tank, to rename, reorder or go to. */
    list(): void;
}

// Sizes in CSS px.
const PILL_H = 36;
const SLOT = 30;
const PAD = 8;
const RING = 3;
const RIM = 3;
const DOT = 5;
const DOT_ON = 7;
const PLUS = 10;
const CHEVRON = 6;
/** The pill's centre, as a share of the tank height: on the frame's dark base below the sand. */
const BASE_Y = 0.955;

const RING_COLOR = 0x0b5f8a;
const RIM_COLOR = 0xffffff;
const FACE_COLOR = 0x1f9fd0;
const OFF_ALPHA = 0.55;
const PLUS_FACE = 0x3cbf5a;

/** The name plate: text size, room around it, gap above the row. CSS px. */
const NAME_SIZE = 17;
const NAME_PAD_X = 14;
const NAME_H = 30;
const NAME_GAP = 6;
const NAME_FADE_MS = 300;
/** Typed names may hold characters the game's own font leaves out: the page's fallbacks draw those. */
const NAME_FONT = `${UI_FONT}, 'Microsoft JhengHei', 'PingFang TC', sans-serif`;
const NAME_OUTLINE = '#0b4f75';

type Slot = { kind: 'prev' } | { kind: 'next' } | { kind: 'tank'; index: number } | { kind: 'buy' };

export class TankSwitcher {
    private readonly g: Phaser.GameObjects.Graphics;
    private slots: { slot: Slot; x: number }[] = [];
    private top = 0;
    private px = 1;
    private width = 1;
    private height = 1;
    private count = 1;
    private current = 0;
    private canBuy = true;

    private readonly plate: Phaser.GameObjects.Graphics;
    private readonly name: Phaser.GameObjects.Text;
    private nameTimer: Phaser.Time.TimerEvent | null = null;

    constructor(
        private readonly scene: Phaser.Scene,
        private readonly hooks: TankSwitcherHooks,
    ) {
        this.g = scene.add.graphics();
        this.plate = scene.add.graphics().setAlpha(0);
        this.name = scene.add.text(0, 0, '', { fontFamily: NAME_FONT, color: '#ffffff' }).setOrigin(0.5).setAlpha(0);
    }

    /** Shows the tank's name above the row for long enough to read it, then fades. */
    showName(name: string) {
        const { scene, px } = this;
        this.nameTimer?.remove();
        scene.tweens.killTweensOf([this.plate, this.name]);
        this.name.setText(name).setFontSize(NAME_SIZE * px).setStroke(NAME_OUTLINE, 5 * px);
        this.drawPlate();
        this.plate.setAlpha(1);
        this.name.setAlpha(1);
        if (!reducedMotion()) {
            this.name.setScale(0.8);
            scene.tweens.add({ targets: this.name, scale: 1, duration: NAME_FADE_MS, ease: 'Back.easeOut' });
        }
        this.nameTimer = scene.time.delayedCall(Math.max(MESSAGE_MIN_MS, readMs(name)), () => {
            this.nameTimer = null;
            scene.tweens.add({ targets: [this.plate, this.name], alpha: 0, duration: NAME_FADE_MS });
        });
    }

    private get nameShown() {
        return this.g.visible && this.name.alpha > 0;
    }

    private drawPlate() {
        const px = this.px;
        const w = this.name.width + 2 * NAME_PAD_X * px;
        const h = NAME_H * px;
        const cx = this.width / 2;
        const cy = this.top - NAME_GAP * px - h / 2;
        this.name.setPosition(cx, cy);
        this.plate
            .clear()
            .fillStyle(RING_COLOR)
            .fillRoundedRect(cx - w / 2, cy - h / 2, w, h, h / 2)
            .fillStyle(FACE_COLOR)
            .fillRoundedRect(cx - w / 2 + RING * px, cy - h / 2 + RING * px, w - 2 * RING * px, h - 2 * RING * px, h / 2 - RING * px);
        this.plateRect = new Phaser.Geom.Rectangle(cx - w / 2, cy - h / 2, w, h);
    }

    private plateRect = new Phaser.Geom.Rectangle();

    setVisible(on: boolean) {
        this.g.setVisible(on);
        this.plate.setVisible(on);
        this.name.setVisible(on);
    }

    layout(width: number, height: number, px: number) {
        Object.assign(this, { width, height, px });
        this.draw();
        if (this.name.text) {
            this.name.setFontSize(NAME_SIZE * px).setStroke(NAME_OUTLINE, 5 * px);
            this.drawPlate();
        }
    }

    /** Where tank `index`'s dot is, for a gift that went to that tank to fly to. */
    tankDot(index: number) {
        const hit = this.slots.find((s) => s.slot.kind === 'tank' && s.slot.index === index);
        return hit ? { x: hit.x, y: this.top + (PILL_H * this.px) / 2 } : null;
    }

    /** `canBuy` is false once every tank there can be is owned: the "+" goes. */
    set(count: number, current: number, canBuy: boolean) {
        Object.assign(this, { count, current, canBuy });
        this.draw();
    }

    private draw() {
        const px = this.px;
        const slots: Slot[] = [];
        if (this.count > 1) slots.push({ kind: 'prev' });
        for (let i = 0; i < this.count; i++) slots.push({ kind: 'tank', index: i });
        if (this.canBuy) slots.push({ kind: 'buy' });
        if (this.count > 1) slots.push({ kind: 'next' });
        const w = slots.length * SLOT * px + 2 * PAD * px;
        const h = PILL_H * px;
        const x0 = (this.width - w) / 2;
        const cy = this.height * BASE_Y;
        this.top = cy - h / 2;
        this.slots = slots.map((slot, i) => ({ slot, x: x0 + PAD * px + (i + 0.5) * SLOT * px }));

        const g = this.g.clear();
        const ring = RING * px;
        const inner = ring + RIM * px;
        g.fillStyle(RING_COLOR).fillRoundedRect(x0, this.top, w, h, h / 2);
        g.fillStyle(RIM_COLOR).fillRoundedRect(x0 + ring, this.top + ring, w - 2 * ring, h - 2 * ring, h / 2 - ring);
        g.fillStyle(FACE_COLOR).fillRoundedRect(x0 + inner, this.top + inner, w - 2 * inner, h - 2 * inner, h / 2 - inner);
        for (const { slot, x } of this.slots) {
            if (slot.kind === 'tank') {
                const on = slot.index === this.current;
                if (on) g.fillStyle(RING_COLOR).fillCircle(x, cy, (DOT_ON + 1.5) * px);
                g.fillStyle(0xffffff, on ? 1 : OFF_ALPHA).fillCircle(x, cy, (on ? DOT_ON : DOT) * px);
            } else if (slot.kind === 'buy') {
                g.fillStyle(RING_COLOR).fillCircle(x, cy, (PLUS + 2) * px);
                g.fillStyle(PLUS_FACE).fillCircle(x, cy, PLUS * px);
                g.fillStyle(0xffffff);
                g.fillRoundedRect(x - 6 * px, cy - 1.75 * px, 12 * px, 3.5 * px, 1.5 * px);
                g.fillRoundedRect(x - 1.75 * px, cy - 6 * px, 3.5 * px, 12 * px, 1.5 * px);
            } else {
                const dir = slot.kind === 'prev' ? -1 : 1;
                const c = CHEVRON * px;
                g.lineStyle(4 * px, 0xffffff);
                g.beginPath();
                g.moveTo(x - (dir * c) / 2, cy - c);
                g.lineTo(x + (dir * c) / 2, cy);
                g.lineTo(x - (dir * c) / 2, cy + c);
                g.strokePath();
            }
        }
    }

    /** Returns true when the press was on the row. */
    pointerDown(x: number, y: number): boolean {
        if (this.nameShown && this.plateRect.contains(x, y)) {
            this.hooks.list();
            return true;
        }
        if (!this.g.visible || y < this.top || y > this.top + PILL_H * this.px) return false;
        const hit = this.slots.find((s) => Math.abs(s.x - x) <= (SLOT * this.px) / 2);
        if (!hit) return false;
        const { slot } = hit;
        if (slot.kind === 'buy') this.hooks.buy();
        else if (slot.kind === 'tank') {
            if (slot.index !== this.current) this.hooks.show(slot.index);
            else this.hooks.list();
        } else this.hooks.step(slot.kind === 'prev' ? -1 : 1);
        return true;
    }
}
