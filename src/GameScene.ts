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
import { COLS, ROWS } from './core/board';
import { type SaveData, VOLUME_MAX, loadSave, writeSave } from './core/save';
import { Music } from './audio/Music';
import { registerServiceWorker } from './pwa';
import { bindUi, hideLoading, showGameControls, showLoadingProgress } from './ui';
import { Aquarium } from './view/Aquarium';
import { BoardView } from './view/BoardView';
import { Hud } from './view/Hud';
import { TitleScreen } from './view/TitleScreen';

/** Landscape: the tank is at least this share of the screen height wide. */
const TANK_MIN_WIDTH_SHARE = 0.75;
/** Portrait: the board takes at most this share of the screen height. */
const BOARD_MAX_HEIGHT_SHARE = 0.5;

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
    private hud!: Hud;
    private title: TitleScreen | null = null;
    /** Null when the browser has no Web Audio and Phaser fell back to <audio>. */
    private music: Music | null = null;

    constructor() {
        super('game');
    }

    private loadOrbSet(set: number) {
        for (const image of ORB_SETS[set]) {
            const key = orbTextureKey(image);
            if (!this.textures.exists(key)) this.load.image(key, `images/珠/${image}.webp`);
        }
    }

    /** Only what the first screen needs: about a tenth of the art. The rest follows in loadRest. */
    preload() {
        this.save = loadSave(localStorage);
        this.loadOrbSet(this.save.orbSet);
        this.load.image(AQUARIUM_BG_KEY, 'images/水族/箱.webp');
        this.load.on(Phaser.Loader.Events.PROGRESS, showLoadingProgress);
    }

    private loadRest() {
        this.load.off(Phaser.Loader.Events.PROGRESS, showLoadingProgress);
        const fishByKey = new Map(FISH.map((spec) => [fishTextureKey(spec.file), spec]));
        this.load.on(Phaser.Loader.Events.FILE_COMPLETE, (key: string) => {
            const spec = fishByKey.get(key);
            if (spec) this.aquarium.addFish(spec);
        });
        for (const spec of FISH) this.load.image(fishTextureKey(spec.file), `images/水族/${spec.file}`);
        this.load.image(FOOD_KEY, 'images/飼料/1.webp');
        this.load.audio(SWAP_SOUND_KEY, 'sounds/change.mp3');
        for (let i = 1; i <= COMBO_SOUND_COUNT; i++) this.load.audio(comboSoundKey(i), `sounds/combo${i}.mp3`);
        ORB_SETS.forEach((_, set) => this.loadOrbSet(set));
        this.load.once(Phaser.Loader.Events.COMPLETE, registerServiceWorker);
        this.load.start();
    }

    private playSound(key: string) {
        if (this.cache.audio.exists(key)) this.sound.play(key);
    }

    /** Sound effects go through Phaser's master volume; the music has its own gain straight to the speakers. */
    private applySound() {
        this.sound.volume = this.save.sfxOn ? this.save.sfxVolume / VOLUME_MAX : 0;
        if (!this.music) return;
        this.music.setVolume(this.save.musicVolume / VOLUME_MAX);
        if (this.save.musicOn) this.music.start();
        else this.music.stop();
    }

    /** Runs `then` once every orb image of `set` is in, right away if it already is. */
    private whenOrbSetLoaded(set: number, then: () => void) {
        const ready = () => ORB_SETS[set].every((image) => this.textures.exists(orbTextureKey(image)));
        if (ready()) {
            then();
            return;
        }
        const check = () => {
            if (!ready()) return;
            this.load.off(Phaser.Loader.Events.FILE_COMPLETE, check);
            then();
        };
        this.load.on(Phaser.Loader.Events.FILE_COMPLETE, check);
    }

    create() {
        hideLoading();
        this.aquarium = new Aquarium(this);
        this.board = new BoardView(
            this,
            {
                onGroupCleared: (combo) => {
                    this.hud.show(combo);
                    this.aquarium.dropFood();
                    this.playSound(comboSound(combo));
                },
                onScore: (orbs) => {
                    this.save.score += orbs;
                    this.persist();
                    this.hud.setScore(this.save.score);
                },
                onSwap: () => this.playSound(SWAP_SOUND_KEY),
            },
            this.save.orbSet,
        );
        this.board.autoPlaySpeed = this.save.autoPlaySpeed;
        this.board.magicDrop = this.save.magicDrop;
        this.hud = new Hud(this);
        this.hud.setScore(this.save.score);
        this.hud.setVisible(false);
        this.title = new TitleScreen(this, ORB_SETS[this.save.orbSet]);

        // Starts right away; the browser keeps it silent until the first tap unlocks audio.
        if (this.sound instanceof Phaser.Sound.WebAudioSoundManager) {
            this.music = new Music(this.sound.context, this.sound.context.destination);
        }
        this.applySound();

        bindUi(this.save, {
            onOrbSet: (set) => {
                this.save.orbSet = set;
                this.persist();
                this.whenOrbSetLoaded(set, () => {
                    this.board.setOrbSet(set);
                    this.title?.setOrbSet(ORB_SETS[set]);
                });
            },
            onMagicDrop: (on) => {
                this.save.magicDrop = on;
                this.persist();
                this.board.magicDrop = on;
            },
            onAutoPlaySpeed: (speed) => {
                this.save.autoPlaySpeed = speed;
                this.persist();
                this.board.autoPlaySpeed = speed;
            },
            onAutoPlay: (on) => this.board.setAutoPlay(on),
            onSound: (channel, on, volume, settled) => {
                if (channel === 'music') {
                    this.save.musicOn = on;
                    this.save.musicVolume = volume;
                } else {
                    this.save.sfxOn = on;
                    this.save.sfxVolume = volume;
                }
                this.applySound();
                if (!settled) return;
                this.persist();
                // Let the player hear the new effects level.
                if (channel === 'sfx' && on) this.playSound(comboSound(1));
            },
        });

        this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
            if (this.title) {
                this.title.dismiss(() => {
                    this.hud.setVisible(true);
                    showGameControls();
                });
                this.title = null;
                return;
            }
            this.board.pointerDown(p.x, p.y);
        });
        this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.board.pointerMove(p.x, p.y));
        this.input.on('pointerup', () => this.board.pointerUp());
        this.input.on('pointerupoutside', () => this.board.pointerUp());

        this.scale.on(Phaser.Scale.Events.RESIZE, () => this.layout());
        this.layout();
        this.loadRest();
    }

    private persist() {
        writeSave(localStorage, this.save);
    }

    /**
     * Landscape: tank left, board right. Portrait: tank on top, board below.
     * The board's region is sized from its own 6:5 shape and the tank takes the rest,
     * so the board fills its side instead of leaving a gap; the limits keep the
     * square tank picture from being squeezed too thin.
     */
    private layout() {
        const { width, height } = this.scale;
        const px = 1 / this.scale.zoom;
        const tray = 2 * BoardView.TRAY_INSET * px;
        let tank: { w: number; h: number };
        let boardX = 0;
        let boardY = 0;
        if (width > height) {
            const boardW = Math.min(((height - tray) * COLS) / ROWS + tray, width - height * TANK_MIN_WIDTH_SHARE);
            tank = { w: width - boardW, h: height };
            boardX = tank.w;
        } else {
            const boardH = Math.min(((width - tray) * ROWS) / COLS + tray, height * BOARD_MAX_HEIGHT_SHARE);
            tank = { w: width, h: height - boardH };
            boardY = tank.h;
        }

        this.aquarium.layout(0, 0, tank.w, tank.h, px);
        this.board.layout(boardX, boardY, width - boardX, height - boardY, px);
        this.hud.layout(tank.w, px);
        this.title?.layout(width, height, px);
    }

    update(time: number, delta: number) {
        this.aquarium.update(delta);
        this.title?.update(time);
    }
}
