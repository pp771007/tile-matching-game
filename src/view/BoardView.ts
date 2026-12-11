import Phaser from 'phaser';
import {
    type Board,
    COLS,
    type Pos,
    ROWS,
    applyGravity,
    clearGroups,
    createInitialBoard,
    findMatchGroups,
    refill,
} from '../core/board';
import { solve } from '../core/solver';
import { ORB_SETS, TIMING, orbTextureKey } from '../config';

export interface BoardHooks {
    /** One combo group starts disappearing. */
    onGroupCleared(combo: number): void;
    /** Orbs matched in one wave of clears. */
    onScore(orbs: number): void;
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

export class BoardView {
    private readonly layer: Phaser.GameObjects.Container;
    private readonly checker: Phaser.GameObjects.Graphics;
    private board: Board;
    private sprites: (Sprite | null)[][];
    private state: State = 'idle';
    private cell = 1;
    private combo = 0;
    private pendingReset = false;

    private drag: { sprite: Sprite; at: Pos; offsetX: number; offsetY: number } | null = null;

    autoPlay = false;
    autoPlaySpeed = 3;
    magicDrop = false;

    constructor(
        private readonly scene: Phaser.Scene,
        private readonly hooks: BoardHooks,
        private orbSet: number,
    ) {
        this.layer = scene.add.container(0, 0);
        this.checker = scene.add.graphics();
        this.layer.add(this.checker);
        this.board = createInitialBoard(Math.random);
        this.sprites = this.board.map((row, r) => row.map((color, c) => this.createSprite(r, c, color!)));
    }

    get container() {
        return this.layer;
    }

    private center(index: number) {
        return index * this.cell + this.cell / 2;
    }

    private createSprite(row: number, col: number, color: number): Sprite {
        const sprite = this.scene.add.image(this.center(col), this.center(row), orbTextureKey(ORB_SETS[this.orbSet][color]));
        sprite.setDisplaySize(this.cell, this.cell);
        this.layer.add(sprite);
        return sprite;
    }

    layout(x: number, y: number, width: number, height: number) {
        this.layer.setPosition(x, y);
        this.cell = Math.min(width / COLS, height / ROWS);
        this.checker.clear();
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                this.checker.fillStyle((r + c) % 2 === 0 ? 0xc8c8c8 : 0x969696, 0.3);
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
        this.hooks.onScore(groups.reduce((n, g) => n + g.length, 0));

        const groupSprites = groups.map((g) => g.map((p) => this.sprites[p.row][p.col]!));
        clearGroups(this.board, groups);
        for (const g of groups) for (const p of g) this.sprites[p.row][p.col] = null;

        groupSprites.forEach((sprites, i) =>
            this.scene.time.delayedCall(i * TIMING.groupGap, () => this.vanish(sprites)),
        );
        this.scene.time.delayedCall(groups.length * TIMING.groupGap + TIMING.afterClear, () => this.fall());
    }

    private vanish(sprites: Sprite[]) {
        this.combo++;
        this.hooks.onGroupCleared(this.combo);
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
        const spawns = refill(this.board, Math.random, this.magicDrop);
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
        if (this.pendingReset) {
            this.pendingReset = false;
            this.rebuild();
        }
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

    /** Switches orb art; waits for the board to settle first. */
    setOrbSet(orbSet: number) {
        this.orbSet = orbSet;
        if (this.state === 'idle') this.rebuild();
        else this.pendingReset = true;
    }

    private rebuild() {
        for (const row of this.sprites) for (const sprite of row) sprite?.destroy();
        this.board = createInitialBoard(Math.random);
        this.sprites = this.board.map((row, r) => row.map((color, c) => this.createSprite(r, c, color!)));
    }
}
