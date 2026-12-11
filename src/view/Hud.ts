import Phaser from 'phaser';
import { TIMING, UI_FONT } from '../config';

const FONT_SIZE = 24;
const SCORE_TOP = 2;
const COMBO_TOP = 30;
const SPARKS = 50;

/**
 * Score and combo, drawn in the game canvas rather than as page text: page text
 * grows with the phone's system font size while the canvas doesn't, and the two
 * lines ended up on top of each other.
 */
export class Hud {
    private readonly score: Phaser.GameObjects.Text;
    private readonly text: Phaser.GameObjects.Text;
    private px = 1;

    constructor(private readonly scene: Phaser.Scene) {
        this.score = scene.add.text(0, 0, '', { fontFamily: UI_FONT, color: '#ffffff' }).setOrigin(0.5, 0);
        this.text = scene.add.text(0, 0, 'COMBO: 0', { fontFamily: UI_FONT, color: '#ffffff' }).setOrigin(0.5, 0);
    }

    setVisible(visible: boolean) {
        this.score.setVisible(visible);
        this.text.setVisible(visible);
    }

    setScore(value: number) {
        this.score.setText(`分數: ${value}`);
    }

    layout(width: number, px: number) {
        this.px = px;
        this.score.setPosition(width / 2, SCORE_TOP * px).setFontSize(FONT_SIZE * px);
        this.text
            .setPosition(width / 2, COMBO_TOP * px)
            .setFontSize(FONT_SIZE * px)
            .setStroke('#000000', 4 * px)
            .setShadow(2 * px, 2 * px, 'rgba(0,0,0,0.5)', 0, true, true);
    }

    show(combo: number) {
        this.text.setText(`COMBO: ${combo}`).setScale(1.5);
        this.scene.tweens.add({ targets: this.text, scale: 1, duration: TIMING.comboPop, ease: 'Elastic.easeOut' });
        this.fireworks();
    }

    private fireworks() {
        const { x, y } = this.text;
        for (let i = 0; i < SPARKS; i++) {
            const color = Phaser.Display.Color.HSLToColor(Math.random(), 1, 0.5).color;
            const spark = this.scene.add.circle(x, y, (2 + Math.random() * 3) * this.px, color);
            const angle = Math.random() * Math.PI * 2;
            const reach = (1 + Math.random() * 3) * 50 * this.px;
            this.scene.tweens.add({
                targets: spark,
                x: x + Math.cos(angle) * reach,
                y: y + Math.sin(angle) * reach,
                alpha: 0,
                scale: 0,
                duration: 1000 + Math.random() * 500,
                ease: 'Circ.easeOut',
                onComplete: () => spark.destroy(),
            });
        }
    }
}
