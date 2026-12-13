import Phaser from 'phaser';
import { GameScene } from './GameScene';
import { HallScene } from './view/HallScene';
import { UI_FONT } from './config';
import { newGame, parseProgress } from './core/progress';
import { SaveStore } from './saveStore';
import { bindAppSection } from './pwa';
import './style.css';

bindAppSection();

// Canvas text is drawn with whatever font is ready at that moment and isn't redrawn
// when ours arrives, so wait for it. A failed download falls back to system fonts.
const faces = await document.fonts.load(`16px ${UI_FONT}`).catch((error: unknown) => {
    console.warn('UI font failed to load', error);
    return null;
});
if (faces?.length === 0) throw new Error(`no @font-face named ${UI_FONT}: check src/style.css`);

// The save is read before the game starts, so every part of it sees the real progress from its first frame.
const store = await SaveStore.open();
const saved = await store.load();
const now = Date.now();
const progress = (saved !== null && parseProgress(saved, now)) || newGame(now);

/** Room for the white frame round the canvas on both sides: --frame in style.css, loaded by now (the font above is declared there). */
const FRAME = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--frame'));
if (Number.isNaN(FRAME)) throw new Error('no --frame on :root: check src/style.css');
const BORDER = 2 * FRAME;

function cssSize() {
    return { width: window.innerWidth - BORDER, height: window.innerHeight - BORDER };
}

// The game works in device pixels and is shown at 1/devicePixelRatio zoom,
// so orbs and text stay sharp on high-density phone screens.
const dpr = window.devicePixelRatio || 1;
const initial = cssSize();

const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    transparent: true,
    width: initial.width * dpr,
    height: initial.height * dpr,
    scale: { mode: Phaser.Scale.NONE, zoom: 1 / dpr },
    // Only the first scene starts; the hall is launched over it when opened.
    scene: [new GameScene(store, progress), new HallScene()],
});

window.addEventListener('resize', () => {
    const ratio = window.devicePixelRatio || 1;
    const { width, height } = cssSize();
    if (game.scale.zoom !== 1 / ratio) game.scale.setZoom(1 / ratio);
    game.scale.resize(width * ratio, height * ratio);
    // setZoom writes the CSS size from the old game size, and resize only
    // rewrites it when zoom != 1: dropping to ratio 1 would keep a stale size.
    // Guarded by e2e/resize.spec.ts.
    game.canvas.style.width = `${width}px`;
    game.canvas.style.height = `${height}px`;
});
