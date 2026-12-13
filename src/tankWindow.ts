// 小窗 (docs/core-design.md「看魚」): the tank in a small window that floats over every other window, through
// the browser's Document Picture-in-Picture (Chrome and Edge on a computer). The window shows a copy of the
// tank's part of the game canvas, made each frame right after the game draws it.
//
// While it is open the window drives the game's frames: the page may be hidden behind other windows, and a
// hidden page gets no animation frames, but the floating window always does. The game's own loop sleeps
// meanwhile (Phaser's TimeStep.sleep / wake), so each frame is stepped once.

import type Phaser from 'phaser';

/** The browser's Document Picture-in-Picture API; not in TypeScript's DOM types yet. */
interface DocumentPictureInPicture {
    requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
}

const api = () => (window as unknown as { documentPictureInPicture?: DocumentPictureInPicture }).documentPictureInPicture;

/** CSS px: the window's width when it opens; its height follows the tank's shape. The player can resize it. */
const OPEN_WIDTH = 400;
/** Behind the tank while the window is a different shape from it: the tank's deep water. */
const BACKDROP = '#0b3550';

/** A part of the game canvas, in canvas px. */
export interface CanvasArea {
    x: number;
    y: number;
    w: number;
    h: number;
}

export class TankWindow {
    private win: Window | null = null;
    private frame = 0;

    /** False where the browser has no floating windows for pages (phones, Firefox, Safari). */
    static get supported() {
        return api() !== undefined;
    }

    get open() {
        return this.win !== null;
    }

    /** Opens the window over the tank `area` shows; `closed` is called however it ends. Needs a tap or click. */
    async show(game: Phaser.Game, area: () => CanvasArea, closed: () => void) {
        if (this.win) return;
        const first = area();
        const win = await api()!.requestWindow({ width: OPEN_WIDTH, height: Math.round((OPEN_WIDTH * first.h) / first.w) });
        this.win = win;
        win.document.title = document.title;
        const body = win.document.body;
        body.style.cssText = `margin: 0; overflow: hidden; background: ${BACKDROP};`;
        const canvas = win.document.createElement('canvas');
        canvas.style.cssText = 'display: block; width: 100vw; height: 100vh;';
        body.append(canvas);
        const ctx = canvas.getContext('2d')!;

        game.loop.sleep();
        const step = () => {
            game.loop.tick();
            copy(ctx, game.canvas, area(), win.devicePixelRatio);
            this.frame = win.requestAnimationFrame(step);
        };
        this.frame = win.requestAnimationFrame(step);

        win.addEventListener('pagehide', () => {
            win.cancelAnimationFrame(this.frame);
            this.win = null;
            game.loop.wake();
            closed();
        });
    }

    /** Closes the window (the player left watching the tank); `closed` follows. */
    close() {
        this.win?.close();
    }
}

/** The tank, filling the window without stretching: what does not fit the window's shape is cut off evenly. */
function copy(ctx: CanvasRenderingContext2D, source: HTMLCanvasElement, area: CanvasArea, dpr: number) {
    const canvas = ctx.canvas;
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }
    const scale = Math.max(w / area.w, h / area.h);
    const sw = w / scale;
    const sh = h / scale;
    ctx.drawImage(source, area.x + (area.w - sw) / 2, area.y + (area.h - sh) / 2, sw, sh, 0, 0, w, h);
}
