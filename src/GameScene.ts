import Phaser from 'phaser';
import {
    tankLayerKey,
    tankLayerUrl,
    COIN_KEY,
    COMBO_SOUND_COUNT,
    FOOD_KEY,
    SWAP_SOUND_KEY,
    comboSoundKey,
    decorImageUrl,
    decorTextureKey,
    feedTextureKey,
    fishTextureKey,
} from './config';
import { COLOR_COUNT } from './core/board';
import {
    DECORATIONS,
    DEFAULT_SKIN,
    type FeedId,
    type OrbSkin,
    SPECIAL_FEEDS,
    SPECIES,
    allTankPictures,
    decorationById,
    dressedLook,
    feedImageUrl,
    modsWith,
    rigParts,
    speciesById,
    tankLayers,
    tankLight,
} from './core/content';
import { feedFromClear, fishCapacity, xpToNextLevel } from './core/economy';
import { type AwayReport, type Gift, Keeper, type TankPurchase } from './core/keeper';
import { connectSfx, cue } from './audio/Sfx';
import { openLayer } from './backStack';
import { PageDrag, type Step, stepRound } from './core/gesture';
import { type Progress, VOLUME_MAX, parseProgress, serializeProgress } from './core/progress';
import { Ambience } from './audio/Ambience';
import { Music } from './audio/Music';
import { registerServiceWorker } from './pwa';
import type { SaveStore } from './saveStore';
import { applyUiScale, splitScreen, uiScale } from './screenSplit';
import { SOUND_CONTROLS, Ui, byId, hideLoading, markAllLoaded, placeRail, showGameControls, showLoadingProgress } from './ui';
import { Aquarium, type BesideTank, type TankFish } from './view/Aquarium';
import { NameTag, type TagAnchor } from './nameTag';
import { TankWindow } from './tankWindow';
import { Arranger } from './view/Arranger';
import { ARRANGE_TOOLS, arrangeToolArt, arrangeToolKey } from './view/arrangeArt';
import { BoardView } from './view/BoardView';
import { Hud } from './view/Hud';
import { LevelUp } from './view/LevelUp';
import { TankSwitcher } from './view/TankSwitcher';
import { type Celebration, UnlockBanner } from './view/UnlockBanner';
import { Tutorial } from './tutorial';
import { HALL_SCENE, type HallHooks, type HallScene } from './view/HallScene';
import { LEVEL_ART, type LevelArtKey, levelArtUrl } from './view/levelUpArt';
import { COIN_ART, FISH_GLYPH_ART, FISH_GLYPH_KEY } from './view/hudArt';
import { ORB_TEXTURE_SIZE, orbArt, orbTextureKey } from './view/orbArt';
import { lookArtUrls } from './view/lookArt';
import { tankPreviewTexture, tankPreviewUrl } from './view/tankPreview';
import { TitleScreen } from './view/TitleScreen';
import { fullScreen, keepScreenOn, sharePhoto } from './viewing';

/** CSS px at phone size: the right-hand buttons' gap below the level ring and fish count, and from the tank's edges. */
const RAIL_GAP = 12;
const RAIL_EDGE = 8;
/** Feed the tutorial puts in the tank when the first fish would find none (after a reload mid-step). */
const TUTORIAL_FEED = 6;
/** How often to look for unlocks that need no action, such as night falling. */
const UNLOCK_CHECK_MS = 60_000;
/** Saves are gathered for this long so a burst of coins is one write. */
const SAVE_DELAY_MS = 1000;
/** Idle feed falls in a pellet at a time, each worth this many portions (about every 40 s). */
const IDLE_PELLET_PORTIONS = 1;
/** A longer frame means the page was asleep; that time is paid as time away, not here. */
const MAX_FRAME_MS = 1000;
const HUD_ART_SIZE = 128;
/** Purchases enter the tank one after another, this far apart, once the shop is closed. */
const ARRIVE_GAP_MS = 350;

/** Watching the tank: its back and photo buttons fade after this long untouched (Android MediaController's default, 3 s). */
const VIEW_CONTROLS_MS = 3000;
/**
 * Watching the tank: it grows to the screen within the shapes it already takes in play (tallest about 3:4, a
 * computer's play layout), so its art is never stretched further than play already does; the rest is dark water.
 */
const VIEW_ASPECT_MIN = 0.75;
const VIEW_ASPECT_MAX = 1 / VIEW_ASPECT_MIN;
const VIEW_BACKDROP = 0x041e34;
/** A photo's flash fading: Material 3's medium1 duration (250 ms), for something leaving the screen. */
const FLASH_MS = 250;
const FLASH_ALPHA = 0.85;
/** A gift flying to the 布置 button or a tank's dot shrinks to this share of the button / of its size in the tank. */
const DRAWER_LANDING_SHARE = 0.6;
const DOT_LANDING_SHARE = 0.3;

/** Combo sounds climb 1→8, then walk back down 7→2, and repeat. */
function comboSound(combo: number) {
    const cycle = 2 * COMBO_SOUND_COUNT;
    const t = (combo - 1) % cycle;
    return comboSoundKey(t < COMBO_SOUND_COUNT ? t + 1 : cycle - t);
}

/** Watching: the biggest tank the screen holds, its shape kept within VIEW_ASPECT_MIN..MAX, centred. */
function viewRect(width: number, height: number) {
    const aspect = Phaser.Math.Clamp(width / height, VIEW_ASPECT_MIN, VIEW_ASPECT_MAX);
    const w = Math.min(width, height * aspect);
    const h = w / aspect;
    return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}

export class GameScene extends Phaser.Scene {
    private keeper: Keeper;
    private aquarium!: Aquarium;
    /** Bought while the shop covers the tank; they enter when it closes so the player sees them arrive. */
    private arriving: TankPurchase[] = [];
    /** Fish that joined from the drawer while a panel covered the tank. */
    private joining: string[] = [];
    /** Unlocked while the tank was covered or before play began: celebrated once it is in view. */
    private gifts: Gift[] = [];
    private unlockBanner!: UnlockBanner;
    private tutorial!: Tutorial;
    /** Where the tank is drawn (canvas px): top left beside the board in play, centred on the screen when watching. */
    private tankRect = { x: 0, y: 0, w: 1, h: 1 };
    /** screenSplit.ts uiScale: how many times its phone size the interface is drawn. */
    private uiScale = 1;
    /** Watching the tank (觀賞): the board and the HUD put away, the tank as big as the screen allows. */
    private viewing = false;
    private viewClosed: (() => void) | null = null;
    private viewBackdrop!: Phaser.GameObjects.Rectangle;
    private viewFlash!: Phaser.GameObjects.Rectangle;
    private viewControlsTimer: Phaser.Time.TimerEvent | null = null;
    /** The level and fish capacity before level-ups that happened behind a panel; one show covers them all. */
    private unseenLevelUp: { level: number; capacity: number } | null = null;
    private board!: BoardView;
    private arranger!: Arranger;
    private hud!: Hud;
    private levelUp!: LevelUp;
    private switcher!: TankSwitcher;
    private ui!: Ui;
    private readonly nameTag = new NameTag();
    private readonly tankWindow = new TankWindow();
    private title: TitleScreen | null = null;
    /** Null when the browser has no Web Audio and Phaser fell back to <audio>. */
    private music: Music | null = null;
    private ambience: Ambience | null = null;
    private saveTimer: Phaser.Time.TimerEvent | null = null;
    /** Until the feed picture arrives, the pellets in the save can't be shown, so they stay as saved. */
    private pelletsShown = false;
    /** A press on the tank: a tap on a fish or decoration, or a drag to the tank beside (canvas x, y where it began). */
    private tankPress: { drag: PageDrag; x: number; y: number } | null = null;
    /** Coins from time away, held back until the player presses 收下. */
    private awayCoins = 0;
    /**
     * Past the title screen and the time away paid: from here the idle rate runs while the game is
     * open, spinning or not, just as it does while closed (docs/core-design.md「飼料與金幣」).
     */
    private playing = false;
    /** Taking arranging and the hall off the back button's stack once they close (backStack.ts). */
    private arrangeClosed: (() => void) | null = null;
    private hallClosed: (() => void) | null = null;
    /** An imported save has been written and the page is reloading: nothing may overwrite it. */
    private replaced = false;

    constructor(
        private readonly store: SaveStore,
        progress: Progress,
    ) {
        super('game');
        this.keeper = new Keeper(progress);
    }

    private get progress() {
        return this.keeper.progress;
    }

    /** The pictures of the tank on screen, its mods in place. */
    private get tankLook() {
        const t = this.keeper.tank;
        return dressedLook(t.theme, t.mods);
    }

    /** Shows the tank on screen's mods after one is bought, put on or taken off. */
    private showMods() {
        this.aquarium.setLook(this.tankLook);
        this.aquarium.setLight(tankLight(this.keeper.tank.mods));
        this.saveSoon();
    }

    /** Only what the first screen needs. The rest follows in loadRest. */
    preload() {
        this.loadSkin(this.progress.settings.orbSkin);
        this.load.svg(COIN_KEY, COIN_ART, { width: HUD_ART_SIZE, height: HUD_ART_SIZE });
        this.load.svg(FISH_GLYPH_KEY, FISH_GLYPH_ART);
        for (const key of Object.keys(LEVEL_ART) as LevelArtKey[]) this.load.svg(key, levelArtUrl(key));
        for (const file of tankLayers(this.tankLook)) this.load.image(tankLayerKey(file), tankLayerUrl(file));
        this.load.on(Phaser.Loader.Events.PROGRESS, showLoadingProgress);
    }

    private loadRest() {
        this.load.off(Phaser.Loader.Events.PROGRESS, showLoadingProgress);
        this.load.on(Phaser.Loader.Events.FILE_COMPLETE, (key: string) => {
            if (key === FOOD_KEY) this.showSavedPellets();
            else this.aquarium.textureReady();
            this.arranger.refresh();
        });
        for (const s of SPECIES) {
            // Rigged ones also load their whole picture: the drawer shows it.
            const files = s.rig ? [s.file, ...rigParts(s.rig).map((p) => p.file)] : [s.file];
            for (const file of files) this.load.image(fishTextureKey(file), `images/水族/${file}`);
        }
        for (const tool of ARRANGE_TOOLS) this.load.svg(arrangeToolKey(tool), arrangeToolArt(tool));
        for (const skin of [DEFAULT_SKIN, ...this.progress.skins]) this.loadSkin(skin);
        // The other themes and the mods, for switching tanks, buying one, and the previews.
        for (const file of allTankPictures()) {
            if (!this.textures.exists(tankLayerKey(file))) this.load.image(tankLayerKey(file), tankLayerUrl(file));
        }
        for (const d of DECORATIONS) this.load.image(decorTextureKey(d.id), decorImageUrl(d.file));
        this.load.image(FOOD_KEY, 'images/飼料/1.webp');
        for (const f of SPECIAL_FEEDS) this.load.image(feedTextureKey(f.id), feedImageUrl(f.file));
        this.load.audio(SWAP_SOUND_KEY, 'sounds/change.mp3');
        for (let i = 1; i <= COMBO_SOUND_COUNT; i++) this.load.audio(comboSoundKey(i), `sounds/combo${i}.mp3`);
        this.load.once(Phaser.Loader.Events.COMPLETE, () => {
            markAllLoaded();
            registerServiceWorker();
        });
        this.load.start();
    }

    /** Queues a skin's orbs on the loader, unless they are already there. */
    private loadSkin(skin: OrbSkin) {
        const art = orbArt(skin);
        for (let color = 0; color < COLOR_COUNT; color++) {
            const key = orbTextureKey(skin, color);
            if (!this.textures.exists(key)) this.load.svg(key, art[color], { width: ORB_TEXTURE_SIZE, height: ORB_TEXTURE_SIZE });
        }
    }

    /** Puts the board in a skin, loading its orbs first when needed. */
    private wearSkin(skin: OrbSkin) {
        this.progress.settings.orbSkin = skin;
        this.saveSoon();
        if (this.textures.exists(orbTextureKey(skin, COLOR_COUNT - 1))) {
            this.board.setSkin(skin);
            return;
        }
        this.loadSkin(skin);
        this.load.once(Phaser.Loader.Events.COMPLETE, () => this.board.setSkin(this.progress.settings.orbSkin));
        this.load.start();
    }

    private playSound(key: string) {
        if (this.cache.audio.exists(key)) this.sound.play(key);
    }

    /**
     * Sound effects go through Phaser's master volume; the music and the tank's ambience have their own gains
     * straight to the speakers. The ambience is the tank's: it rests while the hall (the beach) is open.
     */
    private applySound() {
        const s = this.progress.settings;
        this.sound.volume = s.sfxOn ? s.sfxVolume / VOLUME_MAX : 0;
        if (!this.music || !this.ambience) return;
        this.ambience.setVolume(s.ambientVolume / VOLUME_MAX);
        if (s.ambientOn && !this.hallShown) this.ambience.start();
        else this.ambience.stop();
        this.music.setVolume(s.musicVolume / VOLUME_MAX);
        this.music.setSong(s.song);
        if (s.musicOn) this.music.start();
        else this.music.stop();
    }

    create() {
        hideLoading();
        // Made before the tank so it is drawn under it.
        this.viewBackdrop = this.add.rectangle(0, 0, 1, 1, VIEW_BACKDROP).setOrigin(0, 0).setVisible(false);
        this.aquarium = new Aquarium(this, this.tankLook, tankLight(this.keeper.tank.mods), {
            onEat: (portions, x, y) => this.fishAte(portions, x, y),
        });
        this.aquarium.setFish(this.keeper.tank.fish);
        this.aquarium.setDecor(this.keeper.tank.decor);
        this.aquarium.setDayNight(this.progress.settings.dayNight);
        this.board = new BoardView(this, {
            onGroupCleared: (combo, orbs, color, auto) => {
                this.hud.show(combo);
                this.playSound(comboSound(combo));
                // Auto-play earns the fixed idle rate, not what it clears (docs/core-design.md「飼料與金幣」).
                if (auto) return;
                this.aquarium.dropFeed(feedFromClear(orbs, combo));
                this.keeper.recordClear(combo, orbs, color);
                this.checkUnlocks();
                this.tutorial.cleared();
            },
            onSwap: () => this.playSound(SWAP_SOUND_KEY),
        }, this.progress.settings.orbSkin);
        this.board.autoPlaySpeed = this.progress.settings.autoPlaySpeed;
        this.arranger = new Arranger(this, this.keeper, this.aquarium, {
            changed: () => {
                this.checkUnlocks();
                this.showCoinsAndTank();
                this.saveSoon();
                this.tutorial.arranged();
            },
            done: () => this.setArranging(false),
        });
        this.hud = new Hud(this);
        this.hud.setVisible(false);
        this.switcher = new TankSwitcher(this, {
            show: (index) => this.showTank(index),
            step: (dir) => this.stepTank(dir),
            list: () => this.ui.showTanks(),
            buy: () => {
                const price = this.keeper.nextTankPrice;
                if (price !== null) this.ui.showTankShop(price);
            },
        });
        this.switcher.setVisible(false);
        this.levelUp = new LevelUp(this);
        this.unlockBanner = new UnlockBanner(this);
        this.viewFlash = this.add.rectangle(0, 0, 1, 1, 0xffffff).setOrigin(0, 0).setAlpha(0);
        this.time.addEvent({ delay: UNLOCK_CHECK_MS, loop: true, callback: () => this.checkUnlocks() });
        this.title = new TitleScreen(this, this.progress.settings.orbSkin);

        // Starts right away; the browser keeps it silent until the first tap unlocks audio.
        if (this.sound instanceof Phaser.Sound.WebAudioSoundManager) {
            this.music = new Music(this.sound.context, this.sound.context.destination);
            this.ambience = new Ambience(this.sound.context, this.sound.context.destination);
            connectSfx(this.sound.context, (this.sound as Phaser.Sound.WebAudioSoundManager).masterVolumeNode);
        }
        this.applySound();
        this.bindUi();
        this.tutorial = this.createTutorial();

        this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
            if (this.title) {
                this.title.dismiss(() => {
                    this.hud.setVisible(true);
                    this.switcher.setVisible(true);
                    showGameControls();
                    this.playing = true;
                    this.comeBack();
                    this.showGifts(0);
                    this.tutorial.start();
                });
                this.title = null;
                return;
            }
            // A gift on show takes the tap that sends it on, wherever it lands.
            if (this.unlockBanner.waiting) {
                this.unlockBanner.release();
                return;
            }
            if (this.switcher.pointerDown(p.x, p.y)) return;
            if (this.arranger.pointerDown(p.x, p.y)) return;
            if (this.inTank(p.x, p.y)) {
                const zoom = this.scale.zoom;
                this.tankPress = { drag: new PageDrag(p.x * zoom, p.y * zoom, p.event.timeStamp), x: p.x, y: p.y };
                return;
            }
            // Watching: the dark water around the tank brings the buttons back, as a tap on the tank does.
            if (this.viewing) this.toggleViewControls();
            else this.board.pointerDown(p.x, p.y);
        });
        this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
            if (this.tankPress) this.dragTank(p);
            else if (this.arranger.active) this.arranger.pointerMove(p.x, p.y);
            else this.board.pointerMove(p.x, p.y);
        });
        const up = (p: Phaser.Input.Pointer) => {
            if (this.tankPress) this.releaseTank(p);
            else if (this.arranger.active) this.arranger.pointerUp(p.x, p.y);
            else this.board.pointerUp();
        };
        this.input.on('pointerup', up);
        this.input.on('pointerupoutside', up);
        this.input.keyboard?.on('keydown-LEFT', () => this.arrowKey(-1));
        this.input.keyboard?.on('keydown-RIGHT', () => this.arrowKey(1));
        for (const key of ['keydown-ENTER', 'keydown-SPACE']) this.input.keyboard?.on(key, () => this.unlockBanner.release());
        this.input.keyboard?.on('keydown-V', () => {
            if (this.viewing) this.setViewing(false);
            else if (this.canView) this.setViewing(true);
        });
        this.input.keyboard?.on('keydown-ESC', () => {
            if (this.viewing) this.setViewing(false);
        });

        // Leaving: write down when, so the time away can be paid. Coming back: pay it.
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') this.saveNow();
            else if (!this.title) this.comeBack();
        });
        window.addEventListener('pagehide', () => this.saveNow());

        this.scale.on(Phaser.Scale.Events.RESIZE, () => this.layout());
        // The left buttons widen with their labels (the phone's font size, the hall button showing up).
        new ResizeObserver(() => this.placeHudSides()).observe(byId('hudLeft'));
        this.layout();
        this.showCoinsAndTank();
        this.loadRest();
    }

    private bindUi() {
        this.ui = new Ui(() => this.progress, {
            onAutoPlaySpeed: (speed) => {
                this.progress.settings.autoPlaySpeed = speed;
                this.board.autoPlaySpeed = speed;
                this.saveSoon();
            },
            onAutoPlay: (on) => this.board.setAutoPlay(on),
            onDayNight: (on) => {
                this.progress.settings.dayNight = on;
                this.aquarium.setDayNight(on);
                this.saveSoon();
            },
            onSound: (channel, on, volume, settled) => {
                const s = this.progress.settings;
                const ids = SOUND_CONTROLS[channel];
                s[ids.toggle] = on;
                s[ids.slider] = volume;
                this.applySound();
                if (!settled) return;
                this.saveSoon();
                // Let the player hear the new effects level.
                if (channel === 'sfx' && on) this.playSound(comboSound(1));
            },
            onBuy: (page, id) => {
                if (page === 'feed') {
                    const pack = this.keeper.buyFeed(id as FeedId);
                    if (pack) this.afterFeedChange();
                    return pack;
                }
                const purchase = this.keeper.buy(page, id);
                if (!purchase) return null;
                this.arriving.push(purchase);
                this.checkUnlocks();
                this.showCoinsAndTank();
                this.saveSoon();
                this.tutorial.shopDone();
                return purchase;
            },
            onUndo: (purchase) => {
                this.keeper.undo(purchase);
                // Undo lives in the shop, so what it takes back has not entered the tank yet.
                this.arriving = this.arriving.filter((p) => p !== purchase);
                if (purchase.kind === 'mod') this.showMods();
                this.afterFeedChange();
            },
            onSkin: (skin) => this.wearSkin(skin),
            onSong: (song) => {
                this.progress.settings.song = song;
                this.applySound();
                this.saveSoon();
            },
            onOpenHall: () => this.openHall(),
            onBack: () => {
                if (this.viewing) this.setViewing(false);
                else this.hallBack();
            },
            onView: () => this.setViewing(true),
            onPhoto: () => this.takePhoto(),
            onTankWindow: () => this.openTankWindow(),
            onInvest: (coins) => {
                const finished = this.keeper.investInHall(coins);
                this.saveSoon();
                this.hall.invested(finished);
            },
            onBuyMod: (id) => {
                const purchase = this.keeper.buyMod(id);
                if (!purchase) return null;
                this.showMods();
                this.showCoinsAndTank();
                return purchase;
            },
            onWearMod: (slot, id) => {
                if (this.keeper.wearMod(slot, id)) this.showMods();
            },
            lookArt: () => lookArtUrls(this.textures),
            modPreview: (slot, id) => {
                const t = this.keeper.tank;
                const mods = modsWith(t.mods, slot, id);
                return tankPreviewUrl(this.textures, dressedLook(t.theme, mods), tankLight(mods));
            },
            onBuySkin: (skin) => {
                if (!this.keeper.buySkin(skin)) return false;
                this.wearSkin(skin);
                this.showCoinsAndTank();
                return true;
            },
            onScatter: (id) => {
                if (!this.aquarium.dropSpecial(id) || !this.keeper.useFeed(id)) return;
                this.checkUnlocks();
                this.afterFeedChange();
            },
            onArrange: () => this.setArranging(true),
            onShopOpened: () => {
                this.keeper.seeUnlocks();
                this.ui.setShopNew(false);
                this.saveSoon();
                this.tutorial.shopOpened();
            },
            onGoTank: (index) => this.showTank(index),
            onRenameTank: (index, name) => {
                this.keeper.renameTank(index, name);
                this.saveSoon();
            },
            onMoveTank: (from, to) => {
                this.keeper.moveTank(from, to);
                this.aquarium.forgetShots();
                this.showCoinsAndTank();
                this.saveSoon();
            },
            onBuyTank: (theme, name) => {
                if (this.keeper.buyTank(theme, name, this.feedOnScreen()) === null) return false;
                this.enterTank();
                return true;
            },
            onTankInView: () => {
                this.showWhatWasCovered();
                this.tutorial.shopDone();
            },
            onExport: () => this.serialize(),
            onImport: async (text) => {
                const now = Date.now();
                if (!parseProgress(text, now)) return false;
                await this.store.keepBackup(this.serialize(), now);
                this.replaced = true;
                await this.store.save(text);
                // Start over from the imported save, the same way a fresh visit does.
                location.reload();
                return true;
            },
            restorable: async () => (await this.store.backups(Date.now()))[0]?.text ?? null,
        });
    }

    // ---- tanks ---------------------------------------------------------

    /** The feed in the tank on screen, as the save should record it. */
    private feedOnScreen() {
        return this.pelletsShown ? this.aquarium.pelletPortions() : [...this.keeper.tank.pellets];
    }

    /** Puts tank `index` on screen in place of the current one (the picture moves on its own). */
    private switchTo(index: number) {
        this.keeper.switchTank(index, this.feedOnScreen());
        this.enterTank();
    }

    /** `step`: which way the tanks move; by default, toward the higher number. */
    private showTank(index: number, step: Step = index > this.progress.currentTank ? 1 : -1) {
        const from = this.progress.currentTank;
        if (index === from) return;
        this.nameTag.hide();
        cue('swish');
        this.aquarium.slideTo(step, from, () => this.switchTo(index));
    }

    /** One tank over: an arrow key or the switcher's arrows. The tanks go round: past the last is the first. */
    private stepTank(step: Step) {
        const count = this.progress.tanks.length;
        if (count < 2) return;
        this.showTank(stepRound(this.progress.currentTank, step, count), step);
    }

    /** The arrow keys on a computer: only on the tank screen itself, not over a window or while arranging. */
    private arrowKey(step: Step) {
        if (!this.playing || this.arranger.active || this.inHall || document.querySelector('dialog[open]')) return;
        this.stepTank(step);
    }

    /** The tank beside the one on screen, `step` over, for the aquarium to show while the finger drags. */
    private besideTank(step: Step): BesideTank {
        const id = stepRound(this.progress.currentTank, step, this.progress.tanks.length);
        const t = this.progress.tanks[id];
        return { id, look: tankPreviewTexture(this.textures, dressedLook(t.theme, t.mods), tankLight(t.mods)) };
    }

    /** The tank follows a finger dragging it sideways, once the press has become a drag (core/gesture.ts). */
    private dragTank(p: Phaser.Input.Pointer) {
        const zoom = this.scale.zoom;
        const offset = this.tankPress!.drag.move(p.x * zoom, p.y * zoom, p.event.timeStamp);
        if (offset === null || this.progress.tanks.length < 2) return;
        this.nameTag.hide();
        this.aquarium.drag(offset / zoom, (step) => this.besideTank(step));
    }

    /** The finger let go of the tank: a tap pokes what it was on; a drag turns to the tank beside or springs back. */
    private releaseTank(p: Phaser.Input.Pointer) {
        const { drag, x, y } = this.tankPress!;
        this.tankPress = null;
        const zoom = this.scale.zoom;
        const step = drag.end(p.x * zoom, this.tankRect.w * zoom);
        if (drag.isTap) {
            this.tapTank(x - this.tankRect.x, y - this.tankRect.y);
            if (this.viewing) this.toggleViewControls();
            return;
        }
        if (!drag.dragging || this.progress.tanks.length < 2) return;
        const from = this.progress.currentTank;
        const to = step === 0 ? from : stepRound(from, step, this.progress.tanks.length);
        if (step !== 0) cue('swish');
        this.aquarium.release(step, drag.velocity, from, () => this.switchTo(to));
    }

    /** Puts the keeper's current tank on screen: its theme, fish, decorations and the feed left in it. */
    private enterTank() {
        const t = this.keeper.tank;
        this.aquarium.setLook(this.tankLook);
        this.aquarium.setLight(tankLight(t.mods));
        this.aquarium.clearPellets();
        if (this.pelletsShown) this.aquarium.restorePellets(t.pellets);
        this.aquarium.setFish(t.fish);
        this.aquarium.setDecor(t.decor);
        this.arranger.refresh();
        this.showCoinsAndTank();
        this.switcher.showName(t.name);
        this.saveSoon();
    }

    /** Arranging puts the board away for the drawer (docs/core-design.md「布置」); 完成 brings it back. */
    private setArranging(on: boolean) {
        if (on) this.arrangeClosed = openLayer(() => this.setArranging(false));
        else {
            this.arrangeClosed?.();
            this.arrangeClosed = null;
        }
        this.ui.setArranging(on);
        this.nameTag.hide();
        this.board.setCellsVisible(!on);
        this.arranger.setActive(on);
        this.tutorial.arrangingChanged();
    }

    // ---- the new-player tutorial (docs/core-design.md「新手教學」) ----------

    private createTutorial() {
        const css = (r: { x: number; y: number; w: number; h: number }) => {
            const zoom = this.scale.zoom;
            return { ...this.toPage(r.x, r.y), w: r.w * zoom, h: r.h * zoom };
        };
        return new Tutorial({
            keeper: this.keeper,
            cells: () => css(this.board.cellsRect),
            tank: () => css(this.tankRect),
            dragDemo: () => {
                const page = (p: { x: number; y: number }) => this.toPage(p.x, p.y);
                const demo = this.board.demo();
                return {
                    path: demo.path.map(page),
                    focus: { partners: demo.partners.map(page), size: demo.cell * this.scale.zoom },
                    orbs: demo.orbs,
                };
            },
            arranging: () => this.arranger.active,
            decorDrawerCell: () => {
                this.arranger.showKind('decor');
                const cell = this.arranger.firstCell;
                return cell && css(cell);
            },
            arrangeDone: () => css(this.arranger.doneButton),
            feedTank: () => {
                if (this.aquarium.pelletPortions().length === 0) this.aquarium.dropFeed(TUTORIAL_FEED);
            },
            welcome: (gifts, then) => {
                for (const g of gifts) this.welcomeStarter(g.kind, g.id);
                this.unlockBanner.afterAll(then);
            },
            refresh: () => {
                this.aquarium.setFish(this.keeper.tank.fish);
                this.aquarium.setDecor(this.keeper.tank.decor);
                this.showCoinsAndTank();
            },
            affordable: () => this.ui.firstAffordable(),
            finished: () => {
                this.checkUnlocks();
                this.ui.showAfterTutorial(true);
            },
            save: () => this.saveSoon(),
        });
    }

    private afterFeedChange() {
        this.showCoinsAndTank();
        this.saveSoon();
    }

    /** A tutorial gift arrives: a fish swims into the tank, a decoration goes into the drawer behind "布置". */
    private welcomeStarter(kind: 'fish' | 'decor', id: string) {
        if (kind === 'fish') {
            this.celebrate({ kind, id, placedIn: this.progress.tanks[this.progress.currentTank].fish.includes(id) ? this.progress.currentTank : null });
            return;
        }
        const decoration = decorationById(id)!;
        this.announce({
            texture: decorTextureKey(id),
            title: '新裝飾！',
            name: decoration.name,
            landing: () => this.drawerLanding(),
            onLanded: () => undefined,
        });
    }

    /** The 布置 button, where things waiting in the drawer fly to (canvas px). */
    private drawerLanding() {
        const button = byId('arrangeButton').getBoundingClientRect();
        return {
            x: this.scale.transformX(button.left + button.width / 2),
            y: this.scale.transformY(button.top + button.height / 2),
            width: (button.width / this.scale.zoom) * DRAWER_LANDING_SHARE,
        };
    }

    /**
     * A point of the canvas on the page, in CSS px: the way back from Phaser's transformX/Y, from where Phaser
     * keeps the canvas (canvasBounds), so the frame round it is counted.
     */
    private toPage(x: number, y: number) {
        const { canvasBounds: at, zoom } = this.scale;
        return { x: at.x + x * zoom, y: at.y + y * zoom };
    }

    // ---- money ---------------------------------------------------------

    private fishAte(portions: number, x: number, y: number) {
        const before = this.keeper.tank.level;
        const capacityBefore = fishCapacity(before);
        const result = this.keeper.eat(portions);
        this.hud.earn(result.coins, x, y);
        this.tutorial.earned();
        this.joining.push(...result.joined);
        if (result.levelsGained > 0 && !this.unseenLevelUp) {
            this.hud.holdLevel(before, capacityBefore);
            this.unseenLevelUp = { level: before, capacity: capacityBefore };
        }
        if (result.levelsGained > 0) this.checkUnlocks();
        if (!this.ui.tankCovered) this.showWhatWasCovered();
        this.showCoinsAndTank();
        this.saveSoon();
    }

    /** Plays what happened while the tank was covered: purchases drop in one by one, then the level-up. */
    private showWhatWasCovered() {
        const arrivals = [
            ...this.arriving.map((p) => () => {
                if (p.kind === 'decor') this.aquarium.addDecor(p.placed);
                else if (p.placedIn !== null) this.aquarium.addFish(p.id);
            }),
            ...this.joining.map((id) => () => this.aquarium.addFish(id)),
        ];
        arrivals.forEach((arrive, i) => this.time.delayedCall(i * ARRIVE_GAP_MS, arrive));
        this.arriving = [];
        this.joining = [];
        this.showGifts(arrivals.length * ARRIVE_GAP_MS);
        const unseen = this.unseenLevelUp;
        if (!unseen) return;
        this.unseenLevelUp = null;
        const level = this.keeper.tank.level;
        this.levelUp.play(
            level,
            fishCapacity(level) - unseen.capacity,
            this.hud.levelTargets(),
            () => this.hud.levelArrived(),
            () => this.hud.fishArrived(),
        );
    }

    // ---- unlocks (docs/core-design.md「解鎖條件」) ------------------------

    /** Hands out what has come true; the celebration waits until the tank is in view. */
    private checkUnlocks() {
        // The tutorial hands out its own gifts; others wait until it is over.
        if (this.tutorial?.active) return;
        const gifts = this.keeper.claimUnlocks(new Date());
        if (gifts.length === 0) return;
        this.gifts.push(...gifts);
        this.ui.setShopNew(true);
        this.showCoinsAndTank();
        this.saveSoon();
        if (this.playing && !this.ui.tankCovered) this.showGifts(0);
    }

    private showGifts(after: number) {
        if (!this.playing) return;
        const gifts = this.gifts;
        this.gifts = [];
        if (gifts.length > 0) this.time.delayedCall(after, () => gifts.forEach((gift) => this.celebrate(gift)));
    }

    /**
     * The new thing pops up and waits for a tap, then flies to where it now lives: a fish into this tank or to
     * the dot of the tank it went to (the drawer when every tank is full), a decoration onto the sand.
     */
    private celebrate(gift: Gift) {
        if (gift.kind === 'fish') {
            const species = speciesById(gift.id)!;
            const tank = gift.placedIn;
            this.announce({
                texture: fishTextureKey(species.file),
                title: '新朋友！',
                name: species.name,
                landing: () => {
                    if (tank === null) return this.drawerLanding();
                    const dot = tank === this.progress.currentTank ? null : this.switcher.tankDot(tank);
                    if (dot) return { ...dot, width: this.aquarium.widthFor('fish', species.size) * DOT_LANDING_SHARE };
                    return { ...this.aquarium.middle, width: this.aquarium.widthFor('fish', species.size) };
                },
                onLanded: () => {
                    if (tank !== this.progress.currentTank) return;
                    const at = this.aquarium.middle;
                    this.aquarium.addFishAt(gift.id, at.x, at.y);
                },
            });
            return;
        }
        const decoration = decorationById(gift.id)!;
        const key = decorTextureKey(gift.id);
        this.announce({
            texture: key,
            title: '新裝飾！',
            name: decoration.name,
            landing: () => {
                const width = this.aquarium.widthFor('decor', decoration.size);
                const frame = this.textures.getFrame(key);
                return { ...this.aquarium.standing(gift.placed, width, frame ? frame.height / frame.width : 1), width };
            },
            onLanded: () => this.aquarium.setDecor(this.keeper.tank.decor),
        });
    }

    private inTank(x: number, y: number) {
        const r = this.tankRect;
        return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    }

    /** A tap on a creature or decoration in the tank (`x`, `y` from the tank's top left): it reacts, and the tap counts toward unlocks. */
    private tapTank(x: number, y: number): boolean {
        const fish = this.aquarium.fishAt(x, y);
        if (fish) {
            this.aquarium.poke(fish, x);
            this.nameTag.show(fish.species, () => this.fishAnchor(fish));
            cue('bloop');
            this.keeper.recordTap('fish', fish.species.id);
        } else {
            const placed = this.aquarium.decorAt(x, y);
            if (!placed) return false;
            this.aquarium.wiggle(placed);
            cue('tap');
            this.keeper.recordTap('decor', placed.id);
        }
        this.checkUnlocks();
        this.saveSoon();
        return true;
    }

    /** A gift takes the middle of the tank: a name tag there would sit on top of it. */
    private announce(c: Celebration) {
        this.nameTag.hide();
        this.unlockBanner.play(c);
    }

    /** A fish and the tank it swims in, on the page: where its name tag goes. */
    private fishAnchor(fish: TankFish): TagAnchor | null {
        const at = this.aquarium.whereIs(fish);
        if (!at) return null;
        const t = this.tankRect;
        const corner = this.toPage(t.x, t.y);
        const far = this.toPage(t.x + t.w, t.y + t.h);
        // The water under the coin plate and the level ring: a tag there would cover them. Watching hides them.
        const top = this.viewing ? corner.y : this.toPage(0, this.hud.rightColumnBottom()).y;
        return {
            x: this.toPage(at.x, 0).x,
            top: this.toPage(0, at.y - at.r).y,
            bottom: this.toPage(0, at.y + at.r).y,
            tank: { left: corner.x, top, right: far.x, bottom: far.y },
        };
    }

    /** Pays the time since the game last ran, then shows the report until the player collects. */
    private comeBack() {
        this.syncPellets();
        const report = this.keeper.settleAway(Date.now());
        if (!report) return;
        // The tank shows what the settlement left: eaten feed is gone, drawer fish may have joined.
        if (this.pelletsShown) {
            this.aquarium.clearPellets();
            this.aquarium.restorePellets(this.keeper.tank.pellets);
        }
        this.aquarium.setFish(this.keeper.tank.fish);
        this.showCoinsAndTank();
        this.saveSoon();
        this.checkUnlocks();
        if (report.coins >= 1) this.reportAway(report);
    }

    private reportAway(report: AwayReport) {
        this.awayCoins += report.coins;
        this.hud.hold(report.coins);
        this.ui.showAway({ ...report, coins: this.awayCoins }, () => {
            this.hud.collect(this.awayCoins);
            this.awayCoins = 0;
        });
    }

    // ---- the aquarium hall (docs/core-design.md「海洋館」) -------------------

    private get inHall() {
        return this.scene.isActive(HALL_SCENE);
    }

    private get hall() {
        return this.scene.get(HALL_SCENE) as HallScene;
    }

    /** The hall goes over the tank; the tank keeps living underneath (fish eat, coins come). */
    private openHall() {
        if (this.inHall) return;
        this.input.enabled = false;
        this.nameTag.hide();
        this.ui.setInHall(true);
        const hooks: HallHooks = {
            keeper: this.keeper,
            invest: (part) => this.ui.showHallSheet(part),
            shown: () => this.ui.setHallShown(),
        };
        this.scene.launch(HALL_SCENE, hooks);
        this.hallClosed = openLayer(() => this.hallBack());
        this.applySound();
    }

    /** Opened or closed this moment: the scene itself only starts or stops on the next step (inHall). */
    private get hallShown() {
        return this.hallClosed !== null;
    }

    /** Out of the room on show, or out of the hall. */
    private hallBack() {
        if (!this.hall.back()) this.closeHall();
    }

    private closeHall() {
        this.hallClosed?.();
        this.hallClosed = null;
        this.scene.stop(HALL_SCENE);
        this.applySound();
        this.input.enabled = true;
        this.ui.setInHall(false);
        this.showCoinsAndTank();
        this.checkUnlocks();
        this.showWhatWasCovered();
        this.saveSoon();
    }

    private showCoinsAndTank() {
        this.hud.setCoins(this.progress.coins);
        const t = this.keeper.tank;
        this.hud.setTank(t.level, t.xp / xpToNextLevel(t.level), t.fish.length, fishCapacity(t.level));
        this.switcher.set(this.progress.tanks.length, this.progress.currentTank, this.keeper.nextTankPrice !== null);
        this.ui.setShopNew(this.progress.unseen.length > 0);
        this.ui.showFeeds();
        this.ui.showAfterTutorial(this.progress.tutorial === 'done');
        this.ui.refreshShop();
    }

    private showSavedPellets() {
        this.aquarium.restorePellets(this.keeper.tank.pellets);
        this.pelletsShown = true;
    }

    // ---- saving --------------------------------------------------------

    private syncPellets() {
        if (this.pelletsShown) this.keeper.syncPellets(this.aquarium.pelletPortions());
    }

    private serialize() {
        this.syncPellets();
        this.keeper.markSeen(Date.now());
        return serializeProgress(this.progress);
    }

    private saveSoon() {
        if (this.saveTimer) return;
        this.saveTimer = this.time.delayedCall(SAVE_DELAY_MS, () => this.saveNow());
    }

    private saveNow() {
        this.saveTimer?.remove();
        this.saveTimer = null;
        if (this.replaced) return;
        void this.store.save(this.serialize());
    }

    // ---- layout and frames ---------------------------------------------

    /**
     * The tank and board share the screen (screenSplit.ts). `px` is one CSS px, for the tank and the board;
     * `ui` is one CSS px of the interface drawn over them, which grows with the screen (uiScale).
     */
    private layout() {
        const { width, height } = this.scale;
        const px = 1 / this.scale.zoom;
        this.uiScale = uiScale(width / px, height / px);
        applyUiScale(this.uiScale);
        const ui = this.uiScale * px;
        const { tank, board } = splitScreen(width, height, 2 * BoardView.TRAY_INSET * px);
        const boardX = board.x;
        const boardY = board.y;

        this.tankRect = this.viewing ? viewRect(width, height) : { x: 0, y: 0, ...tank };
        const shown = this.tankRect;
        this.aquarium.layout(shown.x, shown.y, shown.w, shown.h, px);
        this.viewBackdrop.setSize(width, height);
        this.viewFlash.setPosition(shown.x, shown.y).setSize(shown.w, shown.h);
        this.board.layout(boardX, boardY, width - boardX, height - boardY, px);
        this.arranger.layout({ x: 0, y: 0, w: tank.w, h: tank.h }, { x: boardX, y: boardY, w: width - boardX, h: height - boardY }, ui);
        this.hud.layout(tank.w, tank.h, ui);
        this.levelUp.layout(tank.w, tank.h, ui);
        this.unlockBanner.layout(tank.w, tank.h, ui);
        this.tutorial?.relayout();
        this.switcher.layout(tank.w, tank.h, ui);
        this.title?.layout(width, height, tank.w, tank.h, ui);
        this.placeHudSides();
    }

    /** The HUD between the page's buttons: the coins clear of the left ones, the right ones below the level ring. */
    private placeHudSides() {
        const left = byId('hudLeft').getBoundingClientRect();
        // In the hall the left buttons are hidden: keep the room they took.
        if (left.width > 0) this.hud.setLeftInset(this.scale.transformX(left.right));
        // The rail is placed from the page's edges (it is not inside #game), so the tank's corner goes through toPage.
        const tank = this.tankRect;
        const corner = this.toPage(tank.x + tank.w, tank.y + tank.h);
        const page = document.documentElement;
        const s = this.uiScale;
        placeRail(
            this.toPage(0, this.hud.rightColumnBottom()).y + RAIL_GAP * s,
            page.clientWidth - corner.x + RAIL_EDGE * s,
            page.clientHeight - corner.y + RAIL_EDGE * s,
            s,
        );
    }

    // ---- watching the tank (觀賞) ------------------------------------------

    /** Not over the arranging drawer, the hall or a window, and not before the tutorial lets the button out. */
    private get canView() {
        return (
            this.playing &&
            !this.arranger.active &&
            !this.inHall &&
            this.progress.tutorial === 'done' &&
            !document.querySelector('dialog[open]')
        );
    }

    private setViewing(on: boolean) {
        if (on === this.viewing) return;
        this.viewing = on;
        if (on) this.viewClosed = openLayer(() => this.setViewing(false));
        else {
            this.viewClosed?.();
            this.viewClosed = null;
        }
        cue(on ? 'open' : 'close');
        this.ui.setViewing(on);
        this.hud.setVisible(!on);
        this.switcher.setVisible(!on);
        this.board.setVisible(!on);
        this.viewBackdrop.setVisible(on);
        keepScreenOn(on);
        fullScreen(on, () => this.setViewing(false));
        if (!on) this.tankWindow.close();
        this.layout();
        if (on) this.showViewControls(true);
        else {
            this.showViewControls(false);
            this.showWhatWasCovered();
        }
    }

    /** The back and photo buttons: up for a while after a tap, as a video player's controls are. */
    private showViewControls(on: boolean) {
        this.viewControlsTimer?.remove();
        this.viewControlsTimer = on ? this.time.delayedCall(VIEW_CONTROLS_MS, () => this.showViewControls(false)) : null;
        this.ui.showViewControls(on);
    }

    private toggleViewControls() {
        this.showViewControls(!this.viewControlsTimer);
    }

    /**
     * The tank in a small window over the other windows, for doing something else with the fish in a corner.
     * The page leaves full screen so the other windows can be reached, and stays on the tank until the
     * small window closes or the player goes back.
     */
    private openTankWindow() {
        cue('open');
        fullScreen(false);
        this.showViewControls(false);
        void this.tankWindow.show(this.game, () => this.tankRect, () => {
            if (this.viewing) this.showViewControls(true);
        });
    }

    /** A photo of the tank as it is now (the canvas only, so no buttons): a flash, a click, then the share sheet. */
    private takePhoto() {
        const r = this.tankRect;
        this.game.renderer.snapshotArea(r.x, r.y, r.w, r.h, (image) => {
            this.showViewControls(true);
            cue('shutter');
            this.tweens.killTweensOf(this.viewFlash);
            this.viewFlash.setAlpha(FLASH_ALPHA);
            this.tweens.add({ targets: this.viewFlash, alpha: 0, duration: FLASH_MS });
            void sharePhoto(image as HTMLImageElement, `水族箱-${new Date().toISOString().slice(0, 10)}`);
        });
    }

    update(time: number, delta: number) {
        this.aquarium.update(delta);
        this.title?.update(time);
        if (this.playing) {
            // Time the game runs is not time away: the small window keeps it running with the page hidden.
            this.keeper.markSeen(Date.now());
        }
        if (this.playing && delta < MAX_FRAME_MS) {
            this.keeper.playFor(delta);
            this.keeper.accrueIdle(delta);
            if (this.keeper.idleWaiting >= IDLE_PELLET_PORTIONS && this.aquarium.dropFeed(this.keeper.idleWaiting)) {
                this.keeper.takeIdle();
            }
        }
    }
}
