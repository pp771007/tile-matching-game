import Phaser from 'phaser';
import { GameScene } from './GameScene';
import './style.css';

/** Room for the canvas' 5px white border on each side. */
const BORDER = 10;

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
    scene: [GameScene],
});

window.addEventListener('resize', () => {
    const ratio = window.devicePixelRatio || 1;
    const { width, height } = cssSize();
    if (game.scale.zoom !== 1 / ratio) game.scale.setZoom(1 / ratio);
    game.scale.resize(width * ratio, height * ratio);
    // ScaleManager.resize only writes the CSS size when zoom != 1, so on a
    // devicePixelRatio-1 screen the canvas would keep its old CSS size.
    game.canvas.style.width = `${width}px`;
    game.canvas.style.height = `${height}px`;
});
