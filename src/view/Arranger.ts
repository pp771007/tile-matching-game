// Arranging the tank (docs/core-design.md「布置」): the board's tray turns into a drawer of what is owned
// but not placed. Drag from the drawer into the tank to place, drag from the tank onto the drawer to put
// away, drag a decoration along the sand to move it, tap one for its tools.

import Phaser from 'phaser';
import { UI_FONT, decorTextureKey, fishTextureKey } from '../config';
import { DECORATIONS, KIND_ART, SPECIES, decorationById, speciesById } from '../core/content';
import { type Keeper, type ShopKind, freeSandSpot } from '../core/keeper';
import { type PlacedDecor, decorInDrawer, inDrawer } from '../core/progress';
import type { Aquarium, TankFish } from './Aquarium';
import { BoardView } from './BoardView';
import { ARRANGE_TOOLS, type ArrangeTool, arrangeToolKey } from './arrangeArt';

export interface ArrangerHooks {
    /** Something was placed, moved or put away: save, and update the fish count. */
    changed(): void;
    /** 完成 was pressed. */
    done(): void;
}

// Sizes in CSS px on a phone, where the drawer's inside is about DRAWER_W × DRAWER_H. A bigger drawer scales
// everything up, as the board's orbs grow with their region, so a desktop drawer is not a few small cards in a corner.
const DRAWER_W = 350;
const DRAWER_H = 290;
const HEADER_H = 50;
const TAB_W = 92;
const TAB_H = 42;
const TAB_GAP = 8;
const TAB_ART = 30;
const DONE_W = 88;
const DONE_H = 40;
const LIP = 4;
const CELL = 72;
const CELL_GAP = 8;
const CELL_RADIUS = 14;
const CELL_ART_SHARE = 0.78;
const LABEL_SIZE = 18;
const BADGE_SIZE = 14;
const HINT_SIZE = 17;
const TOOL_CHIP = 54;
const TOOL_GAP = 8;
const TOOL_LABEL = 14;
const TOAST_SIZE = 22;
/** A press that moves less than this is a tap. */
const DRAG_START = 10;
/** A carried thing is drawn this see-through, so the spot under it shows. */
const CARRY_ALPHA = 0.85;
const TOAST_MS = 1100;
const POP_MS = 200;

const NAVY = 0x0b5f8a;
const OUTLINE = '#0b4f75';
const CARD_FACE = 0xf4fcff;
const CARD_BORDER = 0xbfe9f7;
const CARD_LIP = 0x9fd3e6;
const TAB_FACE = 0xffffff;
const TAB_FACE_ON = 0x1f9fd0;
const GREEN_FACE = 0x3cbf5a;
const GREEN_LIP = 0x1d7a37;
const DROP_GLOW = 0xffd166;

const TOOL_LABELS: Record<ArrangeTool, string> = { flip: '翻面', back: '往後', forward: '往前', store: '收回' };
const KIND_LABELS: Record<ShopKind, string> = { fish: '魚', decor: '裝飾' };
const KINDS: readonly ShopKind[] = ['fish', 'decor'];

interface Item {
    kind: ShopKind;
    id: string;
    count: number;
}

interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

const inside = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

type Gesture =
    | { kind: 'none' }
    | { kind: 'cell'; item: Item; x: number; y: number }
    | { kind: 'scroll'; x: number; scroll: number }
    | { kind: 'carry'; what: ShopKind; id: string; ghost: Phaser.GameObjects.Image; fromTank: boolean }
    | { kind: 'decor'; placed: PlacedDecor; x: number; y: number; moved: boolean };

export class Arranger {
    private readonly layer: Phaser.GameObjects.Container;
    private readonly chrome: Phaser.GameObjects.Graphics;
    private readonly cells: Phaser.GameObjects.Container;
    /** Clips the scrolling cells to the grid; an external mask lines up with the camera, so it is placed in world coordinates (as the board's). */
    private readonly cellClip: Phaser.GameObjects.Rectangle;
    private readonly hint: Phaser.GameObjects.Text;
    private readonly tabLabels: Phaser.GameObjects.Text[];
    private readonly tabArt: Phaser.GameObjects.Image[][];
    private readonly doneLabel: Phaser.GameObjects.Text;
    private readonly tools: Phaser.GameObjects.Container;
    private toolFor: PlacedDecor | null = null;
    private kind: ShopKind = 'fish';
    private scroll = 0;
    private gesture: Gesture = { kind: 'none' };
    private px = 1;
    private tank: Rect = { x: 0, y: 0, w: 1, h: 1 };
    private drawer: Rect = { x: 0, y: 0, w: 1, h: 1 };
    private grid: Rect = { x: 0, y: 0, w: 1, h: 1 };
    private tabRects: Rect[] = [];
    private doneRect: Rect = { x: 0, y: 0, w: 0, h: 0 };
    private toolRects: { tool: ArrangeTool; rect: Rect }[] = [];
    private items: Item[] = [];
    private dropGlow = false;

    constructor(
        private readonly scene: Phaser.Scene,
        private readonly keeper: Keeper,
        private readonly aquarium: Aquarium,
        private readonly hooks: ArrangerHooks,
    ) {
        const text = (color = '#ffffff') => scene.add.text(0, 0, '', { fontFamily: UI_FONT, color }).setOrigin(0.5);
        this.chrome = scene.add.graphics();
        this.cells = scene.add.container(0, 0);
        this.cellClip = new Phaser.GameObjects.Rectangle(scene, 0, 0, 1, 1, 0xffffff).setOrigin(0, 0);
        this.cells.enableFilters();
        this.cells.filters!.external.addMask(this.cellClip);
        this.hint = text('#0b5f8a');
        this.tabLabels = KINDS.map((k) => text().setText(KIND_LABELS[k]));
        this.tabArt = KINDS.map((k) => KIND_ART[k].map(() => scene.add.image(0, 0, '__DEFAULT')));
        this.doneLabel = text().setText('完成');
        this.tools = scene.add.container(0, 0);
        this.layer = scene.add.container(0, 0, [this.chrome, ...this.tabArt.flat(), ...this.tabLabels, this.doneLabel, this.cells, this.hint]);
        this.layer.setVisible(false);
        this.tools.setVisible(false);
    }

    /** Redraws an open drawer: pictures load after play starts and arrive one by one, and the tank on screen can change. */
    refresh() {
        if (this.active) this.render();
    }

    get active() {
        return this.layer.visible;
    }

    /** Opens the drawer on this tab. */
    showKind(kind: ShopKind) {
        this.kind = kind;
        this.scroll = 0;
        if (this.active) this.render();
    }

    /** The "完成" button, in scene px. */
    get doneButton(): Rect {
        return this.doneRect;
    }

    /** The first card in the open drawer, in scene px, or null when the drawer is empty. */
    get firstCell(): Rect | null {
        return this.items.length > 0 ? this.cellRect(0) : null;
    }

    setActive(on: boolean) {
        this.layer.setVisible(on);
        this.hideTools();
        this.scroll = 0;
        if (on) this.render();
    }

    /** `tank` and the board's region (which the drawer takes), in scene px. */
    layout(tank: Rect, region: Rect, cssPx: number) {
        this.tank = tank;
        const inset = BoardView.TRAY_INSET * cssPx;
        this.drawer = region;
        const inner = { x: region.x + inset, y: region.y + inset, w: region.w - 2 * inset, h: region.h - 2 * inset };
        const px = Math.max(cssPx, Math.min(inner.w / DRAWER_W, inner.h / DRAWER_H));
        this.px = px;
        const header = HEADER_H * px;
        this.grid = { x: inner.x, y: inner.y + header, w: inner.w, h: inner.h - header };
        this.tabRects = KINDS.map((_, i) => ({ x: inner.x + i * (TAB_W + TAB_GAP) * px, y: inner.y, w: TAB_W * px, h: TAB_H * px }));
        this.doneRect = { x: inner.x + inner.w - DONE_W * px, y: inner.y, w: DONE_W * px, h: DONE_H * px };
        this.cellClip.setPosition(this.grid.x, this.grid.y).setSize(this.grid.w, this.grid.h);
        this.hint.setFontSize(HINT_SIZE * px).setWordWrapWidth(this.grid.w * 0.9);
        if (this.active) this.render();
    }

    // ---- drawing -------------------------------------------------------

    private render() {
        this.items = this.drawerItems();
        this.scroll = Phaser.Math.Clamp(this.scroll, 0, this.maxScroll());
        this.drawChrome();
        this.drawCells();
        this.showHint();
    }

    /** How to use the drawer, where there is room for it: alone when it is empty, under the cells when they leave space. */
    private showHint() {
        const cx = this.grid.x + this.grid.w / 2;
        if (this.items.length === 0) {
            this.hint.setText('缸裡的東西拖到這裡收起來').setOrigin(0.5).setPosition(cx, this.grid.y + this.grid.h / 2).setVisible(true);
            return;
        }
        const last = this.cellRect(this.items.length - 1);
        const room = this.grid.y + this.grid.h - (last.y + last.h + LIP * this.px);
        this.hint
            .setText('拖進缸裡擺放，拖回這裡收起來')
            .setOrigin(0.5, 1)
            .setPosition(cx, this.grid.y + this.grid.h - 4 * this.px)
            .setVisible(this.fits() && room > HINT_SIZE * this.px * 2);
    }

    private drawerItems(): Item[] {
        const p = this.keeper.progress;
        if (this.kind === 'fish') {
            return SPECIES.map((s) => ({ kind: 'fish' as const, id: s.id, count: inDrawer(p, s.id) })).filter((i) => i.count > 0);
        }
        return DECORATIONS.map((d) => ({ kind: 'decor' as const, id: d.id, count: decorInDrawer(p, d.id) })).filter((i) => i.count > 0);
    }

    private rows() {
        const step = (CELL + CELL_GAP) * this.px;
        return Math.max(1, Math.floor((this.grid.h + CELL_GAP * this.px) / step));
    }

    /** Cells across the drawer without scrolling. */
    private columns() {
        const step = (CELL + CELL_GAP) * this.px;
        return Math.max(1, Math.floor((this.grid.w + CELL_GAP * this.px) / step));
    }

    /** Everything fits on one screen: it reads left to right, top to bottom. More than that scrolls sideways, column by column. */
    private fits() {
        return this.items.length <= this.rows() * this.columns();
    }

    private maxScroll() {
        if (this.fits()) return 0;
        const step = (CELL + CELL_GAP) * this.px;
        const cols = Math.ceil(this.items.length / this.rows());
        return Math.max(0, cols * step - CELL_GAP * this.px - this.grid.w);
    }

    private cellRect(index: number): Rect {
        const step = (CELL + CELL_GAP) * this.px;
        const rows = this.rows();
        const used = rows * step - CELL_GAP * this.px;
        const top = this.grid.y + Math.max(0, (this.grid.h - used) / 2);
        const [col, row] = this.fits() ? [index % this.columns(), Math.floor(index / this.columns())] : [Math.floor(index / rows), index % rows];
        return { x: this.grid.x + col * step - this.scroll, y: top + row * step, w: CELL * this.px, h: CELL * this.px };
    }

    /** A raised card: a darker lip under a bordered face. */
    private card(g: Phaser.GameObjects.Graphics, r: Rect, face: number, border: number, lip: number, radius: number, pressed = false) {
        const px = this.px;
        const sink = pressed ? (LIP - 1) * px : 0;
        g.fillStyle(lip).fillRoundedRect(r.x, r.y + LIP * px, r.w, r.h, radius);
        g.fillStyle(border).fillRoundedRect(r.x, r.y + sink, r.w, r.h, radius);
        g.fillStyle(face).fillRoundedRect(r.x + 2 * px, r.y + sink + 2 * px, r.w - 4 * px, r.h - 4 * px, radius - 2 * px);
    }

    private drawChrome() {
        const g = this.chrome.clear();
        const px = this.px;
        KINDS.forEach((k, i) => {
            const r = this.tabRects[i];
            const on = k === this.kind;
            this.card(g, r, on ? TAB_FACE_ON : TAB_FACE, NAVY, NAVY, 12 * px, on);
            const sink = on ? (LIP - 1) * px : 0;
            const artX = r.x + 10 * px + TAB_ART * px * 0.5;
            const cy = r.y + r.h / 2 + sink;
            this.tabArt[i].forEach((img, j) => {
                const key = k === 'fish' ? fishTextureKey(speciesById(KIND_ART.fish[j])!.file) : decorTextureKey(KIND_ART.decor[j]);
                if (!this.scene.textures.exists(key)) return img.setVisible(false);
                img.setTexture(key).setVisible(true);
                const size = TAB_ART * px * 0.75;
                img.setScale(size / Math.max(img.frame.width, img.frame.height));
                img.setPosition(artX + (j === 0 ? -5 : 5) * px, cy + (j === 0 ? -5 : 5) * px);
            });
            this.tabLabels[i]
                .setFontSize(LABEL_SIZE * px)
                .setStroke(OUTLINE, on ? 4 * px : 0)
                .setColor(on ? '#ffffff' : '#0b5f8a')
                .setPosition(r.x + r.w - 26 * px, cy);
        });
        const d = this.doneRect;
        this.card(g, d, GREEN_FACE, 0xffffff, GREEN_LIP, d.h / 2);
        this.doneLabel.setFontSize(LABEL_SIZE * px).setStroke('#1d6b30', 4 * px).setPosition(d.x + d.w / 2, d.y + d.h / 2);
        if (this.dropGlow) g.lineStyle(4 * px, DROP_GLOW).strokeRoundedRect(this.grid.x - 4 * px, this.grid.y - 4 * px, this.grid.w + 8 * px, this.grid.h + 8 * px, 16 * px);
    }

    private drawCells() {
        this.cells.removeAll(true);
        const px = this.px;
        this.items.forEach((item, i) => {
            const r = this.cellRect(i);
            if (r.x + r.w < this.grid.x || r.x > this.grid.x + this.grid.w) return;
            const g = this.scene.add.graphics();
            this.card(g, r, CARD_FACE, CARD_BORDER, CARD_LIP, CELL_RADIUS * px);
            this.cells.add(g);
            const key = this.textureOf(item.kind, item.id);
            if (this.scene.textures.exists(key)) {
                const img = this.scene.add.image(r.x + r.w / 2, r.y + r.h / 2, key);
                img.setScale((r.w * CELL_ART_SHARE) / Math.max(img.frame.width, img.frame.height));
                this.cells.add(img);
            }
            const badge = this.scene.add
                .text(r.x + r.w - 3 * px, r.y + 3 * px, `×${item.count}`, { fontFamily: UI_FONT, color: '#ffffff', backgroundColor: '#0b5f8a' })
                .setOrigin(1, 0)
                .setFontSize(BADGE_SIZE * px)
                .setPadding(5 * px, 1 * px, 5 * px, 1 * px);
            this.cells.add(badge);
        });
    }

    /** The whole-creature picture (crabs move in parts in the tank, but show whole here). */
    private textureOf(kind: ShopKind, id: string) {
        return kind === 'fish' ? fishTextureKey(speciesById(id)!.file) : decorTextureKey(id);
    }

    // ---- tools for a tapped decoration ---------------------------------

    private showTools(placed: PlacedDecor) {
        const top = this.aquarium.decorTop(placed);
        if (!top) return;
        this.toolFor = placed;
        this.tools.removeAll(true);
        const px = this.px;
        const chip = TOOL_CHIP * px;
        const gap = TOOL_GAP * px;
        const label = TOOL_LABEL * px * 1.4;
        const total = ARRANGE_TOOLS.length * chip + (ARRANGE_TOOLS.length - 1) * gap;
        const x0 = Phaser.Math.Clamp(top.x - total / 2, this.tank.x + gap, this.tank.x + this.tank.w - total - gap);
        const y0 = Phaser.Math.Clamp(top.y - chip - label - gap, this.tank.y + gap, this.tank.y + this.tank.h - chip - label);
        this.toolRects = ARRANGE_TOOLS.map((tool, i) => ({ tool, rect: { x: x0 + i * (chip + gap), y: y0, w: chip, h: chip } }));
        const g = this.scene.add.graphics();
        this.tools.add(g);
        for (const { tool, rect } of this.toolRects) {
            this.card(g, rect, CARD_FACE, NAVY, NAVY, 12 * px);
            const icon = this.scene.add.image(rect.x + rect.w / 2, rect.y + rect.h / 2, arrangeToolKey(tool));
            icon.setDisplaySize(chip * 0.7, chip * 0.7);
            const name = this.scene.add
                .text(rect.x + rect.w / 2, rect.y + rect.h + 3 * px, TOOL_LABELS[tool], { fontFamily: UI_FONT, color: '#ffffff' })
                .setOrigin(0.5, 0)
                .setFontSize(TOOL_LABEL * px)
                .setStroke(OUTLINE, 4 * px);
            this.tools.add([icon, name]);
        }
        this.tools.setVisible(true).setScale(1);
        this.scene.children.bringToTop(this.tools);
    }

    private hideTools() {
        this.toolFor = null;
        this.toolRects = [];
        this.tools.setVisible(false);
    }

    private useTool(tool: ArrangeTool, placed: PlacedDecor) {
        const k = this.keeper;
        if (tool === 'flip') k.flipDecor(placed);
        else if (tool === 'store') k.storeDecor(placed);
        else k.layerDecor(placed, tool === 'forward' ? 1 : -1);
        this.aquarium.setDecor(k.tank.decor);
        if (tool === 'store') this.hideTools();
        else this.showTools(placed);
        this.afterChange();
    }

    // ---- input ---------------------------------------------------------

    /** Returns true when arranging took the press. */
    pointerDown(x: number, y: number): boolean {
        if (!this.active) return false;
        const hitTool = this.toolRects.find((t) => inside(t.rect, x, y));
        if (hitTool && this.toolFor) {
            this.useTool(hitTool.tool, this.toolFor);
            return true;
        }
        this.hideTools();
        if (inside(this.doneRect, x, y)) {
            this.hooks.done();
            return true;
        }
        const tab = this.tabRects.findIndex((r) => inside(r, x, y));
        if (tab >= 0) {
            this.kind = KINDS[tab];
            this.scroll = 0;
            this.render();
            return true;
        }
        if (inside(this.grid, x, y)) {
            const index = this.items.findIndex((_, i) => inside(this.cellRect(i), x, y));
            this.gesture = index >= 0 ? { kind: 'cell', item: this.items[index], x, y } : { kind: 'scroll', x, scroll: this.scroll };
            return true;
        }
        if (inside(this.tank, x, y)) {
            const fish = this.aquarium.fishAt(x, y);
            if (fish) {
                this.pickUpFish(fish, x, y);
                return true;
            }
            const placed = this.aquarium.decorAt(x, y);
            if (placed) this.gesture = { kind: 'decor', placed, x, y, moved: false };
        }
        return true;
    }

    pointerMove(x: number, y: number) {
        const g = this.gesture;
        if (g.kind === 'cell') {
            const dx = x - g.x;
            const dy = y - g.y;
            if (Math.abs(dx) > DRAG_START * this.px && Math.abs(dx) > Math.abs(dy)) {
                this.gesture = { kind: 'scroll', x: g.x, scroll: this.scroll };
                this.pointerMove(x, y);
            } else if (-dy > DRAG_START * this.px) {
                this.carry(g.item.kind, g.item.id, x, y, false);
            }
        } else if (g.kind === 'scroll') {
            this.scroll = Phaser.Math.Clamp(g.scroll - (x - g.x), 0, this.maxScroll());
            this.drawCells();
        } else if (g.kind === 'carry') {
            g.ghost.setPosition(x, y);
            this.glowDrawer(inside(this.drawer, x, y));
        } else if (g.kind === 'decor') {
            if (!g.moved && Math.hypot(x - g.x, y - g.y) > DRAG_START * this.px) g.moved = true;
            if (g.moved) {
                this.aquarium.showDecorAt(g.placed, x);
                this.glowDrawer(inside(this.drawer, x, y));
            }
        }
    }

    pointerUp(x: number, y: number) {
        const g = this.gesture;
        this.gesture = { kind: 'none' };
        this.glowDrawer(false);
        const k = this.keeper;
        if (g.kind === 'cell') {
            // A tap puts it straight in, as a drag to the middle of the tank would.
            this.place(g.item.kind, g.item.id, null);
        } else if (g.kind === 'carry') {
            g.ghost.destroy();
            if (inside(this.drawer, x, y) || !inside(this.tank, x, y)) {
                if (g.fromTank) k.storeFish(g.id);
            } else if (g.fromTank) {
                this.aquarium.addFishAt(g.id, x, y);
                return;
            } else {
                this.place(g.what, g.id, { x, y });
                return;
            }
            this.afterChange();
        } else if (g.kind === 'decor') {
            if (!g.moved) {
                this.showTools(g.placed);
                return;
            }
            if (inside(this.drawer, x, y)) k.storeDecor(g.placed);
            else k.moveDecor(g.placed, this.aquarium.shareX(x));
            this.aquarium.setDecor(k.tank.decor);
            this.afterChange();
        }
    }

    /** Into the tank on screen: at a point, or where there is room when `at` is null. */
    private place(kind: ShopKind, id: string, at: { x: number; y: number } | null) {
        const k = this.keeper;
        if (kind === 'fish') {
            if (!k.placeFish(id)) {
                this.toast('缸滿了', at ?? { x: this.tank.x + this.tank.w / 2, y: this.tank.y + this.tank.h / 2 });
                return;
            }
            if (at) this.aquarium.addFishAt(id, at.x, at.y);
            else this.aquarium.addFish(id);
        } else {
            const share = at ? this.aquarium.shareX(at.x) : freeSandSpot(k.tank.decor.map((d) => d.x));
            const placed = k.placeDecor(id, share);
            if (!placed) return;
            this.aquarium.setDecor(k.tank.decor);
        }
        this.afterChange();
    }

    private pickUpFish(fish: TankFish, x: number, y: number) {
        this.aquarium.takeFish(fish);
        this.carry('fish', fish.species.id, x, y, true);
    }

    private carry(what: ShopKind, id: string, x: number, y: number, fromTank: boolean) {
        const size = what === 'fish' ? speciesById(id)!.size : decorationById(id)!.size;
        const ghost = this.scene.add.image(x, y, this.textureOf(what, id)).setAlpha(CARRY_ALPHA);
        ghost.setScale(this.aquarium.widthFor(what, size) / ghost.frame.width);
        this.scene.tweens.add({ targets: ghost, scale: { from: ghost.scale * 0.8, to: ghost.scale }, duration: POP_MS, ease: 'Back.easeOut' });
        this.gesture = { kind: 'carry', what, id, ghost, fromTank };
    }

    private glowDrawer(on: boolean) {
        if (on === this.dropGlow) return;
        this.dropGlow = on;
        this.drawChrome();
    }

    private toast(message: string, at: { x: number; y: number }) {
        const px = this.px;
        const text = this.scene.add
            .text(at.x, at.y, message, { fontFamily: UI_FONT, color: '#ffffff' })
            .setOrigin(0.5)
            .setFontSize(TOAST_SIZE * px)
            .setStroke(OUTLINE, 6 * px);
        this.scene.tweens.add({ targets: text, y: at.y - 30 * px, alpha: { from: 1, to: 0 }, delay: TOAST_MS / 2, duration: TOAST_MS / 2, onComplete: () => text.destroy() });
    }

    private afterChange() {
        this.render();
        this.hooks.changed();
    }
}
