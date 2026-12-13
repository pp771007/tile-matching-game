// Arranging the tank (docs/core-design.md「布置」): the board's tray turns into a drawer of what is owned
// but not placed. Drag from the drawer into the tank to place, drag from the tank onto the drawer to put
// away, drag a decoration along the sand to move it, tap one for its tools. The 改裝 page lists the open
// themes and the mods owned, each group starting a column of its own; a tap puts one on, a tap on the mod
// that is on takes it off.

import Phaser from 'phaser';
import { UI_FONT, decorTextureKey, fishTextureKey } from '../config';
import {
    DECORATIONS,
    KIND_ART,
    MOD_SLOTS,
    type ModSlot,
    SPECIES,
    TANK_LOOKS,
    TANK_MODS,
    type Light,
    type TankLook,
    type TankTheme,
    decorationById,
    dressedLook,
    modById,
    modsWith,
    speciesById,
    tankLight,
} from '../core/content';
import { openThemes, ownsMod } from '../core/hall';
import { lookArtTextures } from './lookArt';
import { cue } from '../audio/Sfx';
import { readMs } from '../motion';
import { tankPreviewTexture } from './tankPreview';
import { type Keeper, type ShopKind, freeSandSpot } from '../core/keeper';
import { type PlacedDecor, decorInDrawer, inDrawer } from '../core/progress';
import type { Aquarium, TankFish } from './Aquarium';
import { BoardView } from './BoardView';
import { ARRANGE_TOOLS, type ArrangeTool, arrangeToolKey } from './arrangeArt';
import { AQUA_FACE, DEEP_SEA, DEEP_SEA_TEXT, TEXT_OUTLINE } from './palette';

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
/** The widest a tab gets; on a narrow phone the tabs share what 完成 leaves. */
const TAB_W = 84;
const TAB_H = 42;
const TAB_GAP = 6;
const TAB_ART = 30;
/** Space between a tab's edge and its picture or word. */
const TAB_PAD = 6;
const DONE_W = 70;
const DONE_H = 40;
const LIP = 4;
const CELL = 72;
const CELL_GAP = 8;
const CELL_RADIUS = 14;
const CELL_ART_SHARE = 0.78;
const LABEL_SIZE = 18;
const BADGE_SIZE = 14;
const CAPTION_SIZE = 13;
/** A mod card's preview, as shares of the card: a tank is wider than tall. */
const PREVIEW_W_SHARE = 0.86;
const PREVIEW_H_SHARE = 0.6;
const HINT_SIZE = 17;
const TOOL_CHIP = 54;
const TOOL_GAP = 8;
const TOOL_LABEL = 14;
const TOAST_SIZE = 22;
/** A press that moves less than this is a tap. */
const DRAG_START = 10;
/** A carried thing is drawn this see-through, so the spot under it shows. */
const CARRY_ALPHA = 0.85;
/** A toast stays up to be read (motion.ts readMs), then rises and fades over this long. */
const TOAST_FADE_MS = 400;
const POP_MS = 200;

const CARD_FACE = 0xf4fcff;
const CARD_BORDER = 0xbfe9f7;
const CARD_LIP = 0x9fd3e6;
const TAB_FACE = 0xffffff;
const GREEN_FACE = 0x3cbf5a;
const GREEN_LIP = 0x1d7a37;
const DROP_GLOW = 0xffd166;
/** The ring round the mod that is on. */
const IN_USE = 0xffc928;

const TOOL_LABELS: Record<ArrangeTool, string> = { flip: '翻面', back: '往後', forward: '往前', store: '收回' };
/** The drawer's pages: what goes into a tank, and the mods. */
type Page = ShopKind | 'mods';
const PAGE_LABELS: Record<Page, string> = { fish: '魚', decor: '裝飾', mods: '改裝' };
const PAGES: readonly Page[] = ['fish', 'decor', 'mods'];

/** Where a card of the 改裝 page sits: its group's columns run on from the group before. */
interface Spot {
    col: number;
    row: number;
}

/** A card in the drawer: some of a fish or decoration, or on the 改裝 page a theme or a mod. */
type Item =
    | { kind: ShopKind; id: string; count: number }
    | ({ kind: 'theme'; theme: TankTheme } & Spot)
    | ({ kind: 'mod'; slot: ModSlot; id: string } & Spot);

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
    private kind: Page = 'fish';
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
        this.hint = text(DEEP_SEA_TEXT);
        this.tabLabels = PAGES.map((k) => text().setText(PAGE_LABELS[k]));
        this.tabArt = PAGES.map(() => [0, 1].map(() => scene.add.image(0, 0, '__DEFAULT')));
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
    showKind(kind: Page) {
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
        const tabW = Math.min(TAB_W * px, (inner.w - (DONE_W + PAGES.length * TAB_GAP) * px) / PAGES.length);
        this.tabRects = PAGES.map((_, i) => ({ x: inner.x + i * (tabW + TAB_GAP * px), y: inner.y, w: tabW, h: TAB_H * px }));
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
        const mods = this.kind === 'mods';
        if (this.items.length === 0) {
            this.hint
                .setText(mods ? '在商店「改裝」買' : '缸裡的東西拖到這裡收起來')
                .setOrigin(0.5)
                .setPosition(cx, this.grid.y + this.grid.h / 2)
                .setVisible(true);
            return;
        }
        // The lowest card: on the mods page the last one may sit at the top of its column.
        const bottom = Math.max(...this.items.map((_, i) => this.cellRect(i)).map((r) => r.y + r.h));
        const room = this.grid.y + this.grid.h - (bottom + LIP * this.px);
        this.hint
            .setText(mods ? '點一下換上，再點一下拿掉' : '拖進缸裡擺放，拖回這裡收起來')
            .setOrigin(0.5, 1)
            .setPosition(cx, this.grid.y + this.grid.h - 4 * this.px)
            .setVisible(this.fits() && room > HINT_SIZE * this.px * 2);
    }

    private drawerItems(): Item[] {
        const p = this.keeper.progress;
        if (this.kind === 'fish') {
            return SPECIES.map((s) => ({ kind: 'fish' as const, id: s.id, count: inDrawer(p, s.id) })).filter((i) => i.count > 0);
        }
        if (this.kind === 'mods') {
            // Themes, then each layer with a mod owned. A group starts a new column and fills it down before
            // the next, so a layer's choices stay together; more columns than fit scroll sideways.
            const rows = this.rows();
            const groups = [
                openThemes(p.hall).map((theme) => ({ kind: 'theme' as const, theme })),
                ...MOD_SLOTS.map((slot) => TANK_MODS.filter((m) => m.slot === slot && ownsMod(p.mods, p.hall, m)).map((m) => ({ kind: 'mod' as const, slot, id: m.id }))),
            ];
            let col = 0;
            return groups.flatMap((group) => {
                const placed = group.map((item, i) => ({ ...item, col: col + Math.floor(i / rows), row: i % rows }));
                col += Math.ceil(group.length / rows);
                return placed;
            });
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

    /** Columns the cards take when they scroll sideways. */
    private usedColumns() {
        const placed = this.items.flatMap((item) => ('col' in item ? [item.col] : []));
        return placed.length > 0 ? Math.max(...placed) + 1 : Math.ceil(this.items.length / this.rows());
    }

    /** Everything fits on one screen: it reads left to right, top to bottom. More than that scrolls sideways, column by column. */
    private fits() {
        if (this.kind === 'mods') return this.usedColumns() <= this.columns();
        return this.items.length <= this.rows() * this.columns();
    }

    private maxScroll() {
        if (this.fits()) return 0;
        const step = (CELL + CELL_GAP) * this.px;
        return Math.max(0, this.usedColumns() * step - CELL_GAP * this.px - this.grid.w);
    }

    private cellRect(index: number): Rect {
        const step = (CELL + CELL_GAP) * this.px;
        const rows = this.rows();
        const used = rows * step - CELL_GAP * this.px;
        const top = this.grid.y + Math.max(0, (this.grid.h - used) / 2);
        const item = this.items[index];
        const [col, row] =
            'col' in item
                ? [item.col, item.row]
                : this.fits()
                  ? [index % this.columns(), Math.floor(index / this.columns())]
                  : [Math.floor(index / rows), index % rows];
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
        const lookArt = lookArtTextures(this.scene.textures);
        PAGES.forEach((k, i) => {
            const r = this.tabRects[i];
            const on = k === this.kind;
            this.card(g, r, on ? AQUA_FACE : TAB_FACE, DEEP_SEA, DEEP_SEA, 12 * px, on);
            const sink = on ? (LIP - 1) * px : 0;
            // A tab narrowed for a small phone shrinks what is on it alike, so the picture and word don't touch.
            const fit = r.w / (TAB_W * px);
            const artX = r.x + TAB_PAD * px + TAB_ART * px * fit * 0.5;
            const cy = r.y + r.h / 2 + sink;
            this.tabArt[i].forEach((img, j) => {
                const key =
                    k === 'fish' ? fishTextureKey(speciesById(KIND_ART.fish[j])!.file) : k === 'decor' ? decorTextureKey(KIND_ART.decor[j]) : lookArt[j];
                if (!key || !this.scene.textures.exists(key)) return img.setVisible(false);
                img.setTexture(key).setVisible(true);
                const size = TAB_ART * px * fit * 0.75;
                img.setScale(size / Math.max(img.frame.width, img.frame.height));
                img.setPosition(artX + (j === 0 ? -5 : 5) * px * fit, cy + (j === 0 ? -5 : 5) * px);
            });
            this.tabLabels[i]
                .setFontSize(LABEL_SIZE * px * fit)
                .setStroke(TEXT_OUTLINE, on ? 4 * px : 0)
                .setColor(on ? '#ffffff' : DEEP_SEA_TEXT)
                .setOrigin(1, 0.5)
                .setPosition(r.x + r.w - TAB_PAD * px, cy);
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
            this.cells.add(g);
            if (item.kind === 'mod') {
                const tank = this.keeper.tank;
                const mods = modsWith(tank.mods, item.slot, item.id);
                this.drawLookCell(g, r, dressedLook(tank.theme, mods), tankLight(mods), modById(item.id)!.name, tank.mods[item.slot] === item.id);
                return;
            }
            if (item.kind === 'theme') {
                const tank = this.keeper.tank;
                this.drawLookCell(g, r, dressedLook(item.theme, tank.mods), tankLight(tank.mods), TANK_LOOKS[item.theme].name, tank.theme === item.theme);
                return;
            }
            this.card(g, r, CARD_FACE, CARD_BORDER, CARD_LIP, CELL_RADIUS * px);
            const key = this.textureOf(item.kind, item.id);
            if (this.scene.textures.exists(key)) {
                const img = this.scene.add.image(r.x + r.w / 2, r.y + r.h / 2, key);
                img.setScale((r.w * CELL_ART_SHARE) / Math.max(img.frame.width, img.frame.height));
                this.cells.add(img);
            }
            const badge = this.scene.add
                .text(r.x + r.w - 3 * px, r.y + 3 * px, `×${item.count}`, { fontFamily: UI_FONT, color: '#ffffff', backgroundColor: DEEP_SEA_TEXT })
                .setOrigin(1, 0)
                .setFontSize(BADGE_SIZE * px)
                .setPadding(5 * px, 1 * px, 5 * px, 1 * px);
            this.cells.add(badge);
        });
    }

    /** The tank on screen as it would look with this one on, its name under it, and a ring when it is on. */
    private drawLookCell(g: Phaser.GameObjects.Graphics, r: Rect, look: TankLook, light: Light | null, name: string, on: boolean) {
        const px = this.px;
        this.card(g, r, CARD_FACE, on ? IN_USE : CARD_BORDER, on ? IN_USE : CARD_LIP, CELL_RADIUS * px);
        if (on) g.lineStyle(3 * px, IN_USE).strokeRoundedRect(r.x - 2 * px, r.y - 2 * px, r.w + 4 * px, r.h + 4 * px, (CELL_RADIUS + 2) * px);
        const key = tankPreviewTexture(this.scene.textures, look, light);
        const pw = r.w * PREVIEW_W_SHARE;
        const ph = r.h * PREVIEW_H_SHARE;
        if (key) this.cells.add(this.scene.add.image(r.x + r.w / 2, r.y + 5 * px + ph / 2, key).setDisplaySize(pw, ph));
        this.cells.add(
            this.scene.add
                .text(r.x + r.w / 2, r.y + r.h - 5 * px, name, { fontFamily: UI_FONT, color: DEEP_SEA_TEXT })
                .setOrigin(0.5, 1)
                .setFontSize(CAPTION_SIZE * px),
        );
    }

    /** Puts a mod on the tank on screen, or takes it off when it is already on (the layer goes back to its own). */
    private toggleMod(slot: ModSlot, id: string) {
        if (this.keeper.wearMod(slot, this.keeper.tank.mods[slot] === id ? null : id)) this.showLook();
    }

    private chooseTheme(theme: TankTheme) {
        if (this.keeper.setTheme(theme)) this.showLook();
    }

    private showLook() {
        const tank = this.keeper.tank;
        this.aquarium.setLook(dressedLook(tank.theme, tank.mods));
        this.aquarium.setLight(tankLight(tank.mods));
        this.afterChange();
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
            this.card(g, rect, CARD_FACE, DEEP_SEA, DEEP_SEA, 12 * px);
            const icon = this.scene.add.image(rect.x + rect.w / 2, rect.y + rect.h / 2, arrangeToolKey(tool));
            icon.setDisplaySize(chip * 0.7, chip * 0.7);
            const name = this.scene.add
                .text(rect.x + rect.w / 2, rect.y + rect.h + 3 * px, TOOL_LABELS[tool], { fontFamily: UI_FONT, color: '#ffffff' })
                .setOrigin(0.5, 0)
                .setFontSize(TOOL_LABEL * px)
                .setStroke(TEXT_OUTLINE, 4 * px);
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
            cue('tap');
            this.useTool(hitTool.tool, this.toolFor);
            return true;
        }
        this.hideTools();
        if (inside(this.doneRect, x, y)) {
            cue('tap');
            this.hooks.done();
            return true;
        }
        const tab = this.tabRects.findIndex((r) => inside(r, x, y));
        if (tab >= 0) {
            this.kind = PAGES[tab];
            cue('tab');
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
            } else if (-dy > DRAG_START * this.px && (g.item.kind === 'fish' || g.item.kind === 'decor')) {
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
            if (g.item.kind === 'mod') this.toggleMod(g.item.slot, g.item.id);
            else if (g.item.kind === 'theme') this.chooseTheme(g.item.theme);
            else this.place(g.item.kind, g.item.id, null);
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
            .setStroke(TEXT_OUTLINE, 6 * px);
        this.scene.tweens.add({ targets: text, y: at.y - 30 * px, alpha: { from: 1, to: 0 }, delay: readMs(message), duration: TOAST_FADE_MS, onComplete: () => text.destroy() });
    }

    private afterChange() {
        this.render();
        this.hooks.changed();
    }
}
