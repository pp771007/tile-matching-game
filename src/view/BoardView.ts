import Phaser from 'phaser';
import {
    type Board,
    COLS,
    type Color,
    type Pos,
    ROWS,
    applyGravity,
    clearGroups,
    createInitialBoard,
    findMatchGroups,
    refill,
} from '../core/board';
import { type SolverOptions, follow, simplestMatch, solve } from '../core/solver';
import { TIMING } from '../config';
import { orbTextureKey } from './orbArt';
import { DEEP_SEA, RIM } from './palette';
import type { OrbSkin } from '../core/content';
import type { DragDemo, DragTimeline } from '../coach';

export interface BoardHooks {
    /** One combo group of `orbs` orbs of `color` starts disappearing; `auto` when auto-play made the move. */
    onGroupCleared(combo: number, orbs: number, color: Color, auto: boolean): void;
    onSwap(): void;
}

/**
 * idle: waiting for a drag (or the next auto-play move).
 * dragging: the player holds an orb.
 * resolving: clearing, falling and refilling; no input.
 * autoMoving: auto-play is walking its path.
 */
type State = 'idle' | 'dragging' | 'resolving' | 'autoMoving';

type Sprite = Phaser.GameObjects.Image;

/** The tutorial's demo drag: a few steps, so a new player can follow it. */
const DEMO_SOLVER: SolverOptions = { maxSteps: 3, beamWidth: 120 };
/** The demo's orbs fade out just before going back to where they are, and in there. */
const DEMO_FADE_MS = 150;
/** The line the demo makes swells once, pointing it out. */
const DEMO_PULSE_SCALE = 1.15;

interface Point {
    x: number;
    y: number;
}

// The tray matches the windows (src/style.css .panel): navy ring, white rim, light aqua face.
const TRAY_MARGIN = 6;
const TRAY_RING = 4;
const TRAY_RIM = 4;
const TRAY_PADDING = 6;
const TRAY_RADIUS = 20;
const TRAY_FILL_COLOR = 0xc9f1fc;
const CELL_LIGHT: [number, number] = [0xffffff, 0.6];
const CELL_DARK: [number, number] = [0x8fd3ea, 0.45];

export class BoardView {
    /** Behind the cells, outside the clipped layer. */
    private readonly tray: Phaser.GameObjects.Graphics;
    private readonly layer: Phaser.GameObjects.Container;
    private readonly checker: Phaser.GameObjects.Graphics;
    /** The cells' area; the layer is masked to it. */
    private readonly clip: Phaser.GameObjects.Rectangle;
    private board: Board;
    private sprites: (Sprite | null)[][];
    private state: State = 'idle';
    private cell = 1;
    private combo = 0;
    /** The move being resolved was made by auto-play. */
    private movedByAutoPlay = false;

    private drag: { sprite: Sprite; at: Pos; offsetX: number; offsetY: number } | null = null;
    /** The orbs the tutorial's demo drag has moved, to put back. */
    private shown: Sprite[] = [];

    autoPlay = false;
    autoPlaySpeed = 3;

    constructor(
        private readonly scene: Phaser.Scene,
        private readonly hooks: BoardHooks,
        private skin: OrbSkin,
    ) {
        this.tray = scene.add.graphics();
        this.layer = scene.add.container(0, 0);
        this.checker = scene.add.graphics();
        this.layer.add(this.checker);
        // New orbs start above the board and fall in: only what's inside the cells shows,
        // so they slide out from under the tray's edge instead of being drawn over it.
        // An external mask lines up with the camera, so the clip rectangle is placed in world coordinates.
        this.clip = new Phaser.GameObjects.Rectangle(scene, 0, 0, 1, 1, 0xffffff).setOrigin(0, 0);
        this.layer.enableFilters();
        this.layer.filters!.external.addMask(this.clip);
        this.board = createInitialBoard(Math.random);
        this.sprites = this.board.map((row, r) => row.map((color, c) => this.createSprite(r, c, color!)));
    }

    get container() {
        return this.layer;
    }

    /** The cells, in scene px. */
    get cellsRect() {
        return { x: this.layer.x, y: this.layer.y, w: this.cell * COLS, h: this.cell * ROWS };
    }

    /**
     * A move that makes a match, for the tutorial, in scene px: the path to drag along, the orbs the held one
     * lines up with where they are now, the cell size, and the move played on the orbs themselves. The orbs it
     * only pushes aside are not partners: lit in other colours, they would muddle "three of a colour". Empty
     * while orbs are moving.
     */
    demo(): { path: Point[]; partners: Point[]; cell: number; orbs?: DragDemo['orbs'] } {
        if (this.state !== 'idle') return { path: [], partners: [], cell: this.cell };
        const path = simplestMatch(this.board, DEMO_SOLVER.maxSteps) ?? solve(this.board, DEMO_SOLVER);
        const lined = findMatchGroups(follow(this.board, path)).flat();
        // Where each orb of the board after the move is now: the same drag, on positions.
        const from = follow(
            this.board.map((row, r) => row.map((_, c) => r * COLS + c)),
            path,
        ).map((row) => row.map((i): Pos => ({ row: Math.floor(i! / COLS), col: i! % COLS })));
        const partners = new Map<string, Pos>();
        for (const q of lined) {
            const p = from[q.row][q.col];
            if (p.row !== path[0].row || p.col !== path[0].col) partners.set(`${p.row},${p.col}`, p);
        }
        const point = (p: Pos) => ({ x: this.layer.x + this.center(p.col), y: this.layer.y + this.center(p.row) });
        return {
            path: path.map(point),
            partners: [...partners.values()].map(point),
            cell: this.cell,
            orbs: this.demoOrbs(path, lined),
        };
    }

    /**
     * A demo drag on the orbs, posed for a moment of its timeline: the held orb goes along the path and those
     * it passes slide into the cell it left, as in a real drag; the line it makes swells; then they go back.
     * Posed from the arrow's own clock, not timed on the scene's, so the two cannot drift apart when frames
     * drop (the scene's clock caps a slow frame's step). The board itself is untouched.
     */
    private demoOrbs(path: Pos[], lined: Pos[]) {
        const spots = this.sprites.map((row) => [...row]);
        const held = spots[path[0].row][path[0].col]!;
        const pushes: { sprite: Sprite; from: Pos; to: Pos; at: number }[] = [];
        for (let i = 1; i < path.length; i++) {
            const [a, b] = [path[i - 1], path[i]];
            const sprite = spots[b.row][b.col]!;
            [spots[a.row][a.col], spots[b.row][b.col]] = [sprite, held];
            // As in a real drag, it gives way once the held orb is halfway into its cell.
            pushes.push({ sprite, from: b, to: a, at: i - 0.5 });
        }
        const line = lined.map((p) => spots[p.row][p.col]!);
        const moved = [held, ...pushes.map((p) => p.sprite)];
        const place = (sprite: Sprite, from: Pos, to: Pos, share: number) =>
            sprite.setPosition(this.center(from.col + (to.col - from.col) * share), this.center(from.row + (to.row - from.row) * share));
        const share = (t: number, from: number, length: number) => Phaser.Math.Clamp((t - from) / length, 0, 1);
        return {
            pose: (t: number, at: DragTimeline) => {
                this.shown = [...moved, ...line];
                this.layer.bringToTop(held);
                if (t >= at.reset) {
                    this.putBack(moved);
                    for (const sprite of moved) sprite.setAlpha(share(t, at.reset, DEMO_FADE_MS));
                    return;
                }
                // The held orb: cell by cell along the path.
                const k = Phaser.Math.Clamp((t - at.lift) / at.step, 0, path.length - 1);
                const i = Math.min(Math.floor(k), path.length - 2);
                place(held, path[i], path[i + 1], k - i);
                for (const p of pushes) place(p.sprite, p.from, p.to, Phaser.Math.Easing.Sine.InOut(share(t, at.lift + p.at * at.step, TIMING.swap)));
                const swell = at.reset - DEMO_FADE_MS - at.land;
                const size = this.cell * (1 + (DEMO_PULSE_SCALE - 1) * Math.sin(Math.PI * share(t, at.land, swell)));
                for (const sprite of line) sprite.setDisplaySize(size, size);
                for (const sprite of moved) sprite.setAlpha(1 - share(t, at.reset - DEMO_FADE_MS, DEMO_FADE_MS));
            },
            reset: () => this.endDemo(),
        };
    }

    /** Stops a demo drag, the orbs straight back where they are. */
    private endDemo() {
        this.putBack(this.shown);
        this.shown = [];
    }

    /** These orbs at rest in their own cells. */
    private putBack(sprites: Sprite[]) {
        this.sprites.forEach((row, r) =>
            row.forEach((sprite, c) => {
                if (!sprite || !sprites.includes(sprite)) return;
                sprite.setPosition(this.center(c), this.center(r)).setDisplaySize(this.cell, this.cell).setAlpha(1);
            }),
        );
    }

    private center(index: number) {
        return index * this.cell + this.cell / 2;
    }

    /** Puts every orb in this skin; its pictures must be loaded. */
    setSkin(skin: OrbSkin) {
        this.skin = skin;
        this.sprites.forEach((row, r) => row.forEach((sprite) => sprite?.setTexture(orbTextureKey(skin, this.board[r][this.sprites[r].indexOf(sprite)]!))));
    }

    private createSprite(row: number, col: number, color: number): Sprite {
        const sprite = this.scene.add.image(this.center(col), this.center(row), orbTextureKey(this.skin, color));
        sprite.setDisplaySize(this.cell, this.cell);
        this.layer.add(sprite);
        return sprite;
    }

    /** While arranging, the drawer takes the tray: the orbs and their checkerboard step aside. */
    setCellsVisible(on: boolean) {
        this.layer.setVisible(on);
    }

    /** Watching the tank puts the whole board away, tray and all. */
    setVisible(on: boolean) {
        this.tray.setVisible(on);
        this.layer.setVisible(on);
    }

    /** Room the tray takes around the cells, in CSS px: gap to the region edge, then the rim. */
    static readonly TRAY_INSET = TRAY_MARGIN + TRAY_RING + TRAY_RIM + TRAY_PADDING;

    /**
     * Fills the region with a tray and centres the cells in it, so a region that
     * doesn't match the board's 6:5 shape shows tray, not empty page.
     */
    layout(x: number, y: number, width: number, height: number, px: number) {
        const inset = BoardView.TRAY_INSET * px;
        this.cell = Math.min((width - 2 * inset) / COLS, (height - 2 * inset) / ROWS);
        const boardW = this.cell * COLS;
        const boardH = this.cell * ROWS;
        const left = (width - boardW) / 2;
        const top = (height - boardH) / 2;
        this.layer.setPosition(x + left, y + top);
        this.clip.setPosition(x + left, y + top).setSize(boardW, boardH);

        const margin = TRAY_MARGIN * px;
        const trayX = x + margin;
        const trayY = y + margin;
        const trayW = width - 2 * margin;
        const trayH = height - 2 * margin;
        const ring = TRAY_RING * px;
        const rim = TRAY_RIM * px;
        const radius = TRAY_RADIUS * px;
        const inner = ring + rim;
        this.tray
            .clear()
            .fillStyle(DEEP_SEA)
            .fillRoundedRect(trayX, trayY, trayW, trayH, radius)
            .fillStyle(RIM)
            .fillRoundedRect(trayX + ring, trayY + ring, trayW - 2 * ring, trayH - 2 * ring, radius - ring)
            .fillStyle(TRAY_FILL_COLOR)
            .fillRoundedRect(trayX + inner, trayY + inner, trayW - 2 * inner, trayH - 2 * inner, radius - inner);

        this.checker.clear();
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                const [color, alpha] = (r + c) % 2 === 0 ? CELL_LIGHT : CELL_DARK;
                this.checker.fillStyle(color, alpha);
                this.checker.fillRect(c * this.cell, r * this.cell, this.cell, this.cell);
            }
        }
        this.sprites.forEach((row, r) =>
            row.forEach((sprite, c) => {
                if (!sprite) return;
                this.scene.tweens.killTweensOf(sprite);
                sprite.setPosition(this.center(c), this.center(r)).setDisplaySize(this.cell, this.cell);
            }),
        );
    }

    // ---- player input -------------------------------------------------

    pointerDown(x: number, y: number) {
        if (this.state !== 'idle' || this.autoPlay) return;
        const lx = x - this.layer.x;
        const ly = y - this.layer.y;
        const at = { row: Math.floor(ly / this.cell), col: Math.floor(lx / this.cell) };
        if (!this.inside(at)) return;
        const sprite = this.sprites[at.row][at.col]!;
        this.state = 'dragging';
        this.layer.bringToTop(sprite);
        this.drag = { sprite, at, offsetX: sprite.x - lx, offsetY: sprite.y - ly };
    }

    pointerMove(x: number, y: number) {
        const drag = this.drag;
        if (this.state !== 'dragging' || !drag) return;
        const half = this.cell / 2;
        const nx = Phaser.Math.Clamp(x - this.layer.x + drag.offsetX, half, COLS * this.cell - half);
        const ny = Phaser.Math.Clamp(y - this.layer.y + drag.offsetY, half, ROWS * this.cell - half);
        drag.sprite.setPosition(nx, ny);
        const to = { row: Math.floor(ny / this.cell), col: Math.floor(nx / this.cell) };
        if (to.row === drag.at.row && to.col === drag.at.col) return;
        this.swap(drag.at, to, drag.sprite);
        drag.at = to;
    }

    pointerUp() {
        const drag = this.drag;
        if (this.state !== 'dragging' || !drag) return;
        this.drag = null;
        this.state = 'resolving';
        this.combo = 0;
        this.movedByAutoPlay = false;
        this.scene.tweens.add({
            targets: drag.sprite,
            x: this.center(drag.at.col),
            y: this.center(drag.at.row),
            duration: TIMING.snap,
            ease: 'Sine.easeOut',
        });
        this.scene.time.delayedCall(TIMING.snap, () => this.resolve());
    }

    private inside(p: Pos) {
        return p.row >= 0 && p.row < ROWS && p.col >= 0 && p.col < COLS;
    }

    /** Swaps two cells; `held` is the orb under the player's finger, which is not animated. */
    private swap(a: Pos, b: Pos, held?: Sprite) {
        const board = this.board;
        [board[a.row][a.col], board[b.row][b.col]] = [board[b.row][b.col], board[a.row][a.col]];
        const sa = this.sprites[a.row][a.col]!;
        const sb = this.sprites[b.row][b.col]!;
        this.sprites[a.row][a.col] = sb;
        this.sprites[b.row][b.col] = sa;
        for (const [sprite, p] of [[sb, a], [sa, b]] as const) {
            if (sprite === held) continue;
            this.scene.tweens.add({
                targets: sprite,
                x: this.center(p.col),
                y: this.center(p.row),
                duration: TIMING.swap,
                ease: 'Sine.easeInOut',
            });
        }
        this.hooks.onSwap();
    }

    // ---- clear, fall, refill --------------------------------------------
    // The sequence is driven by timers, not tween callbacks: a window resize
    // kills running tweens, and the board must keep going regardless.

    private resolve() {
        const groups = findMatchGroups(this.board);
        if (groups.length === 0) {
            this.settle();
            return;
        }
        this.state = 'resolving';

        const groupSprites = groups.map((g) => g.map((p) => this.sprites[p.row][p.col]!));
        const colors = groups.map((g) => this.board[g[0].row][g[0].col]!);
        clearGroups(this.board, groups);
        for (const g of groups) for (const p of g) this.sprites[p.row][p.col] = null;

        groupSprites.forEach((sprites, i) =>
            this.scene.time.delayedCall(i * TIMING.groupGap, () => this.vanish(sprites, colors[i])),
        );
        this.scene.time.delayedCall(groups.length * TIMING.groupGap + TIMING.afterClear, () => this.fall());
    }

    private vanish(sprites: Sprite[], color: Color) {
        this.combo++;
        this.hooks.onGroupCleared(this.combo, sprites.length, color, this.movedByAutoPlay);
        for (const sprite of sprites) {
            this.scene.tweens.chain({
                targets: sprite,
                tweens: [
                    { scaleX: sprite.scaleX * 1.5, scaleY: sprite.scaleY * 1.5, alpha: 0.8, duration: TIMING.clearGrow },
                    { scaleX: 0, scaleY: 0, alpha: 0, duration: TIMING.clearShrink },
                ],
                onComplete: () => sprite.destroy(),
            });
        }
    }

    private fall() {
        const falls = applyGravity(this.board);
        for (const f of falls) {
            const sprite = this.sprites[f.fromRow][f.col]!;
            this.sprites[f.fromRow][f.col] = null;
            this.sprites[f.toRow][f.col] = sprite;
            this.scene.tweens.add({ targets: sprite, y: this.center(f.toRow), duration: TIMING.fall, ease: 'Bounce.easeOut' });
        }
        this.after(falls.length > 0, () => this.fill());
    }

    private fill() {
        // Super drop comes back as the rainbow orb in step 2 (docs/core-design.md「設定」).
        const spawns = refill(this.board, Math.random, false);
        for (const s of spawns) {
            const sprite = this.createSprite(s.row, s.col, s.color);
            sprite.y -= this.cell * 2;
            this.sprites[s.row][s.col] = sprite;
            this.scene.tweens.add({ targets: sprite, y: this.center(s.row), duration: TIMING.fall, ease: 'Bounce.easeOut' });
        }
        this.after(spawns.length > 0, () => this.resolve());
    }

    private after(animated: boolean, next: () => void) {
        if (animated) this.scene.time.delayedCall(TIMING.fall, next);
        else next();
    }

    private settle() {
        this.state = 'idle';
        if (this.autoPlay) this.scene.time.delayedCall(0, () => this.autoMove());
    }

    // ---- auto play and settings -----------------------------------------

    setAutoPlay(on: boolean) {
        this.autoPlay = on;
        if (on && this.state === 'idle') this.autoMove();
    }

    private autoMove() {
        if (this.state !== 'idle' || !this.autoPlay) return;
        this.state = 'autoMoving';
        this.combo = 0;
        this.movedByAutoPlay = true;
        const path = solve(this.board);
        const interval = 1000 / this.autoPlaySpeed;
        let i = 0;
        const step = () => {
            i++;
            if (i < path.length) {
                this.swap(path[i - 1], path[i]);
                this.scene.time.delayedCall(interval, step);
            } else {
                this.resolve();
            }
        };
        step();
    }
}
