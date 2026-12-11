import Phaser from 'phaser';
import {
    AQUARIUM_BG_KEY,
    COMBO_SOUND_COUNT,
    FISH,
    FOOD_KEY,
    ORB_SETS,
    SWAP_SOUND_KEY,
    comboSoundKey,
    fishTextureKey,
    orbTextureKey,
} from './config';
import { type SaveData, loadSave, writeSave } from './core/save';
import { bindUi } from './ui';
import { Aquarium } from './view/Aquarium';
import { BoardView } from './view/BoardView';
import { ComboHud } from './view/ComboHud';

/** Combo sounds climb 1→8, then walk back down 7→2, and repeat. */
function comboSound(combo: number) {
    const cycle = 2 * COMBO_SOUND_COUNT;
    const t = (combo - 1) % cycle;
    return comboSoundKey(t < COMBO_SOUND_COUNT ? t + 1 : cycle - t);
}

export class GameScene extends Phaser.Scene {
    private save!: SaveData;
    private aquarium!: Aquarium;
    private board!: BoardView;
    private hud!: ComboHud;
    private startOverlay: Phaser.GameObjects.Container | null = null;

    constructor() {
        super('game');
    }

    preload() {
        for (const image of ORB_SETS.flat()) this.load.image(orbTextureKey(image), `images/珠/${image}.png`);
        for (const fish of FISH) this.load.image(fishTextureKey(fish.file), `images/水族/${fish.file}`);
        this.load.image(AQUARIUM_BG_KEY, 'images/水族/箱.jpeg');
        this.load.image(FOOD_KEY, 'images/飼料/1.png');
        this.load.audio(SWAP_SOUND_KEY, 'sounds/change.mp3');
        for (let i = 1; i <= COMBO_SOUND_COUNT; i++) this.load.audio(comboSoundKey(i), `sounds/combo${i}.mp3`);
    }

    create() {
        this.save = loadSave(localStorage);
        this.aquarium = new Aquarium(this);
        this.board = new BoardView(
            this,
            {
                onGroupCleared: (combo) => {
                    this.hud.show(combo);
                    this.aquarium.dropFood();
                    this.sound.play(comboSound(combo));
                },
                onScore: (orbs) => {
                    this.save.score += orbs;
                    this.persist();
                    ui.setScore(this.save.score);
                },
                onSwap: () => this.sound.play(SWAP_SOUND_KEY),
            },
            this.save.orbSet,
        );
        this.board.autoPlaySpeed = this.save.autoPlaySpeed;
        this.hud = new ComboHud(this);
        this.startOverlay = this.createStartOverlay();

        const ui = bindUi(this.save, {
            onOrbSet: (set) => {
                this.save.orbSet = set;
                this.persist();
                this.board.setOrbSet(set);
            },
            onMagicDrop: (on) => (this.board.magicDrop = on),
            onAutoPlaySpeed: (speed) => {
                this.save.autoPlaySpeed = speed;
                this.persist();
                this.board.autoPlaySpeed = speed;
            },
            onAutoPlay: (on) => this.board.setAutoPlay(on),
        });
        ui.setScore(this.save.score);

        this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
            if (this.startOverlay) {
                this.startOverlay.destroy();
                this.startOverlay = null;
                return;
            }
            this.board.pointerDown(p.x, p.y);
        });
        this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.board.pointerMove(p.x, p.y));
        this.input.on('pointerup', () => this.board.pointerUp());
        this.input.on('pointerupoutside', () => this.board.pointerUp());

        this.scale.on(Phaser.Scale.Events.RESIZE, () => this.layout());
        this.layout();
    }

    private persist() {
        writeSave(localStorage, this.save);
    }

    private createStartOverlay() {
        const shade = this.add.rectangle(0, 0, 1, 1, 0x000000, 0.5).setOrigin(0, 0);
        const label = this.add.text(0, 0, '點擊開始遊戲', { fontFamily: 'Arial', color: '#ffffff' }).setOrigin(0.5);
        return this.add.container(0, 0, [shade, label]);
    }

    /** Landscape: tank left, board right. Portrait: tank on top, board below. */
    private layout() {
        const { width, height } = this.scale;
        const px = 1 / this.scale.zoom;
        const landscape = width > height;
        const half = landscape ? { w: width / 2, h: height } : { w: width, h: height / 2 };
        const boardX = landscape ? width / 2 : 0;
        const boardY = landscape ? 0 : height / 2;

        this.aquarium.layout(0, 0, half.w, half.h, px);
        this.board.layout(boardX, boardY, half.w, half.h);
        this.hud.layout(width, px);

        if (this.startOverlay) {
            const [shade, label] = this.startOverlay.list as [Phaser.GameObjects.Rectangle, Phaser.GameObjects.Text];
            this.startOverlay.setPosition(boardX, boardY);
            shade.setSize(half.w, half.h);
            label.setPosition(half.w / 2, half.h / 2).setFontSize(36 * px);
        }
    }

    update(_time: number, delta: number) {
        this.aquarium.update(delta);
    }
}
