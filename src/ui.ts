// The HTML controls drawn over the canvas: buttons and the windows they open.

import { cue, cueIfQuiet, soundThePage } from './audio/Sfx';
import { openLayer } from './backStack';
import { pageIn, swipeTabs, tabStep } from './pageTabs';
import { decorImageUrl, fishImageUrl, hallImageUrl, tankLayerUrl } from './config';
import {
    DECORATIONS,
    KIND_ART,
    SPECIES,
    TANK_LOOKS,
    type TankTheme,
    type Unlock,
    SONG_ART,
    SONG_NAMES,
    type Song,
    DEFAULT_SKIN,
    MOD_SLOTS,
    type ModSlot,
    SOLD_MODS,
    modById,
    modPrice,
    ORB_SKINS,
    type OrbSkin,
    SKIN_NAMES,
    skinPrice,
    type FeedId,
    SPECIAL_FEEDS,
    FEED_TAB_ART,
    feedById,
    feedImageUrl,
    decorationById,
    decorationPrice,
    speciesById,
    speciesPrice,
} from './core/content';
import { canAfford, fishCapacity } from './core/economy';
import { formatCoins, formatDuration } from './core/format';
import { type HallPart, hallPartPrice, openSongs, openThemes } from './core/hall';
import type { AwayReport, ModPurchase, Purchase, ShopKind } from './core/keeper';
import { type Progress, type Settings, TANK_NAME_MAX, decorInDrawer, defaultTankName, fishOwned, inDrawer, itemKey } from './core/progress';
import { inShop } from './core/unlocks';
import { TankWindow } from './tankWindow';
import { COIN_ART, FISH_GLYPH_ART } from './view/hudArt';
import { skinPreviewUrl, skinRowUrl } from './view/orbArt';

export type SoundChannel = 'music' | 'sfx' | 'ambient';

/** Each channel's switch and slider in index.html, and where they're saved. */
export const SOUND_CONTROLS = {
    music: { toggle: 'musicOn', slider: 'musicVolume' },
    sfx: { toggle: 'sfxOn', slider: 'sfxVolume' },
    ambient: { toggle: 'ambientOn', slider: 'ambientVolume' },
} as const satisfies Record<SoundChannel, { toggle: keyof Settings; slider: keyof Settings }>;

/** 我的魚缸's little pictures: up to this many of a tank's kinds of fish, swimming at these spots. */
const THUMB_FISH = 3;
const THUMB_FISH_AT = [
    { left: '10%', top: '8%' },
    { left: '60%', top: '12%' },
    { left: '36%', top: '30%' },
];

/** How long a purchase can be taken back (docs/core-design.md「介面」): within Material's 4–10 s for a snackbar with an action. */
const UNDO_MS = 5000;
const EXPORT_FILE = 'aquarium-save.json';
/** The hall's amount slider moves in about this many steps from nothing to everything. */
const HALL_SLIDER_STEPS = 50;
/** On the body once the hall takes taps (e2e/text-zoom.spec.ts waits for it). */
const HALL_SHOWN_CLASS = 'hall-shown';
/** On the body once every file has arrived (e2e/offline.spec.ts waits for it). */
const ALL_LOADED_CLASS = 'all-loaded';

export interface UiHandlers {
    onAutoPlaySpeed(speed: number): void;
    onAutoPlay(on: boolean): void;
    /** The setting 日夜變化. */
    onDayNight(on: boolean): void;
    /** `settled`: the switch was flipped or the slider let go (save it); otherwise the slider is being dragged. */
    onSound(channel: SoundChannel, on: boolean, volume: number, settled: boolean): void;
    onBuy(page: WarePage, id: string): Purchase | null;
    /** Scatters one special feed pellet into the tank on screen. */
    onScatter(id: FeedId): void;
    /** Puts the board in an owned orb skin. */
    onSkin(skin: OrbSkin): void;
    /** Plays one of the songs the hall has given. */
    onSong(song: Song): void;
    onOpenHall(): void;
    /** The back button in the hall. */
    /** The back button: out of the hall's room, the hall, or watching the tank. */
    onBack(): void;
    onView(): void;
    onPhoto(): void;
    /** Puts the tank in a small window over the other windows (小窗). */
    onTankWindow(): void;
    /** Coins put into the part being built. */
    onInvest(coins: number): void;
    /** Buys a tank mod and puts it on the tank on screen. */
    onBuyMod(id: string): ModPurchase | null;
    /** Puts an owned mod on the tank on screen. */
    onWearMod(slot: ModSlot, id: string): void;
    /** The tank on screen with this slot changed, as an image URL; null while its pictures load. */
    modPreview(slot: ModSlot, id: string | null): string | null;
    /** The 改裝 tab's two pictures, each null while loading. */
    lookArt(): (string | null)[];
    /** Buys an orb skin and puts it on; false when it can't be afforded. */
    onBuySkin(skin: OrbSkin): boolean;
    onUndo(purchase: Purchase): void;
    /** The 布置 button: the board makes way for the drawer. */
    onArrange(): void;
    /** Buys a new tank of this theme; false when it can't be afforded. */
    onBuyTank(theme: TankTheme, name: string): boolean;
    /** 我的魚缸: go to a tank, rename one, move one to another place. */
    onGoTank(index: number): void;
    onRenameTank(index: number, name: string): void;
    onMoveTank(from: number, to: number): void;
    /** The shop was opened: what unlocked has been seen (the button's red dot goes). */
    onShopOpened(): void;
    /** The last open panel closed: the tank is in view again. */
    onTankInView(): void;
    /** The save as text, to download. */
    onExport(): string;
    /** Replaces the save; false when the file isn't a save of this game. */
    onImport(text: string): Promise<boolean>;
    /** The save from before the last import, or null if none is kept. */
    restorable(): Promise<string | null>;
}

/** Paints a .game-slider's track up to its thumb. */
function showFill(slider: HTMLInputElement) {
    const min = Number(slider.min);
    const share = (Number(slider.value) - min) / (Number(slider.max) - min);
    slider.style.setProperty('--fill', `${share * 100}%`);
}

export function byId<T extends HTMLElement>(id: string): T {
    const el = document.getElementById(id);
    if (!el) throw new Error(`#${id} missing from index.html`);
    return el as T;
}

/** 0..1 of the first screen's art. */
export function showLoadingProgress(fraction: number) {
    const percent = Math.round(5 + fraction * 95);
    byId('loadingBar').style.width = `${percent}%`;
    byId('loading').setAttribute('aria-valuenow', String(percent));
}

export function hideLoading() {
    byId('loading').remove();
}

/**
 * The files fetched after the first screen have all arrived. Nothing on screen says so, so it is marked on the
 * page: the browser tests can't tell "done" from "the game is busy before asking for more" by watching the network.
 */
export function markAllLoaded() {
    document.body.classList.add(ALL_LOADED_CLASS);
}

/** The title screen is gone: bring out the controls that only make sense in play. */
export function showGameControls() {
    document.body.classList.remove('title');
}

/** Keeps the button column on the tank's right edge, ending where the tank does (CSS px). */
/** `top`: below the level ring and the fish count, which move on narrow screens. */
/** In CSS px of the page; the rail is zoomed by `scale` (screenSplit.ts), which zooms its offsets too. */
export function placeRail(top: number, right: number, bottom: number, scale: number) {
    const rail = byId('rail');
    rail.style.setProperty('--rail-top', `${top / scale}px`);
    rail.style.setProperty('--rail-right', `${right / scale}px`);
    rail.style.setProperty('--rail-bottom', `${bottom / scale}px`);
}

const coinIcon = () => Object.assign(document.createElement('img'), { src: COIN_ART, alt: '', className: 'coin-icon' });

/** A titled group of cards on the look page. */
function lookSection(title: string, cards: HTMLElement[]) {
    const section = Object.assign(document.createElement('section'), { className: 'look-section' });
    const grid = Object.assign(document.createElement('div'), { className: 'look-grid' });
    grid.append(...cards);
    section.append(Object.assign(document.createElement('h3'), { textContent: title }), grid);
    return section;
}

/** One row of the shop, whatever is sold in it. */
interface Ware {
    id: string;
    name: string;
    image: string;
    price: number;
    owned: number;
    /** Of those, how many wait in the drawer, not placed in a tank: one could go in instead of buying another. */
    stored: number;
    /** What it does, for what is not plain to see from its picture. */
    does: string | null;
    /** Not in the shop yet: what brings it (docs/core-design.md「解鎖條件」). */
    hint: string | null;
}

const hintFor = (p: Progress, kind: ShopKind, id: string, unlock: Unlock | undefined) =>
    unlock && !inShop(p, kind, id) ? unlock.hint : null;

/** The shop pages that list things to buy by the piece: what tanks hold, and special feed. */
type WarePage = ShopKind | 'feed';
/** All the shop's pages: those, and changes of look (orb skins), bought once each. */
type ShopPage = WarePage | 'look';

/** What each shop page sells, cheapest first: the next thing to save up for is near the top. */
const WARES: Record<WarePage, (p: Progress) => Ware[]> = {
    fish: (p) =>
        SPECIES.map((s) => ({
            id: s.id,
            name: s.name,
            image: `images/水族/${s.file}`,
            price: speciesPrice(s),
            owned: p.owned[s.id] ?? 0,
            stored: inDrawer(p, s.id),
            does: null,
            hint: hintFor(p, 'fish', s.id, s.unlock),
        })).sort((a, b) => a.price - b.price),
    decor: (p) =>
        DECORATIONS.map((d) => ({
            id: d.id,
            name: d.name,
            image: decorImageUrl(d.file),
            price: decorationPrice(d),
            owned: p.ownedDecor[d.id] ?? 0,
            stored: decorInDrawer(p, d.id),
            does: null,
            hint: hintFor(p, 'decor', d.id, d.unlock),
        })).sort((a, b) => a.price - b.price),
    feed: (p) =>
        SPECIAL_FEEDS.map((f) => ({
            id: f.id,
            name: f.name,
            image: feedImageUrl(f.file),
            price: f.price,
            owned: p.feeds[f.id] ?? 0,
            stored: 0,
            does: f.does,
            hint: null,
        })),
};

/** The look page's heading for each kind of tank mod. */
const SLOT_TITLES: Record<ModSlot, string> = { back: '背板', sand: '沙子', light: '燈光', frame: '缸框' };

/** The skins for sale, in price order. */
const SKINS_FOR_SALE = ORB_SKINS.filter((s) => s !== DEFAULT_SKIN);

const ownsSkin = (p: Progress, skin: OrbSkin) => skin === DEFAULT_SKIN || p.skins.includes(skin);

/**
 * Each tab's picture: two of what it sells, back one first (docs/visual-style.md). Two, so the tab
 * reads as the whole kind rather than as the one species or decoration that is also for sale.
 */
/** The pages' tab pictures; 改裝's are drawn from the tank pictures once they load (handlers.lookArt). */
const TAB_ART: Record<WarePage, readonly string[]> = {
    fish: KIND_ART.fish.map((id) => `images/水族/${speciesById(id)!.file}`),
    decor: KIND_ART.decor.map((id) => decorImageUrl(decorationById(id)!.file)),
    feed: FEED_TAB_ART.map((id) => feedImageUrl(feedById(id)!.file)),
};

/** An invisible place to wrap: the undo text keeps names whole (word-break: keep-all) but may break here. */
const NAME_BREAK = '\u200b';

const purchaseName = (purchase: Purchase) => {
    switch (purchase.kind) {
        case 'fish':
            return speciesById(purchase.id)!.name;
        case 'decor':
            return decorationById(purchase.id)!.name;
        case 'feed':
            return feedById(purchase.id)!.name;
        case 'mod':
            return modById(purchase.id)!.name;
    }
};

/** The picture of what was bought; a mod's is drawn from the tank (UI.purchaseImage). */
const purchaseImage = (purchase: Exclude<Purchase, ModPurchase>) => {
    switch (purchase.kind) {
        case 'fish':
            return `images/水族/${speciesById(purchase.id)!.file}`;
        case 'decor':
            return decorImageUrl(decorationById(purchase.id)!.file);
        case 'feed':
            return feedImageUrl(feedById(purchase.id)!.file);
    }
};

const panels = () => [...document.querySelectorAll<HTMLDialogElement>('dialog.panel')];

/**
 * Opens a window with focus on the window itself (tabindex="-1" in index.html). showModal alone focuses the
 * first button, which then wears the keyboard-focus ring as if chosen; Chrome ignores autofocus on the dialog.
 */
function openPanel(dialog: HTMLDialogElement) {
    dialog.showModal();
    dialog.focus();
    cue('open');
    // The back button does what Esc does: a window that has to be answered (cancel prevented) stays.
    const closed = openLayer(() => {
        if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
    });
    dialog.addEventListener('close', closed, { once: true });
}

/** Every <dialog class="panel">: its close button closes it, and so does a tap on the dimmed backdrop. */
function bindDialogs(onAllClosed: () => void) {
    for (const dialog of panels()) {
        dialog.querySelector('[data-close]')?.addEventListener('click', () => {
            cue('close');
            dialog.close();
        });
        dialog.addEventListener('click', (e) => {
            if (e.target === dialog && dialog.querySelector('[data-close]')) {
                cue('close');
                dialog.close();
            }
        });
        dialog.addEventListener('close', () => {
            // Esc, the back button, or done with it (a purchase already rang).
            cueIfQuiet('close');
            if (!panels().some((d) => d.open)) onAllClosed();
        });
    }
}

export class Ui {
    private readonly shop = byId<HTMLDialogElement>('shopPage');
    private readonly away = byId<HTMLDialogElement>('awayPage');
    private readonly tankPage = byId<HTMLDialogElement>('tankPage');
    private tankTheme: TankTheme = 'reef';
    private tankPrice = 0;
    private undoTimer = 0;
    private freshInShop = new Set<string>();
    private shopKind: ShopPage = 'fish';
    private readonly feedPage = byId<HTMLDialogElement>('feedPage');
    /** The shown page's price buttons, enabled while the balance covers them. */
    private priceButtons: { button: HTMLButtonElement; price: number }[] = [];

    constructor(
        private readonly progress: () => Progress,
        private readonly handlers: UiHandlers,
    ) {
        bindDialogs(() => {
            if (!this.tankCovered) this.handlers.onTankInView();
        });
        soundThePage();
        this.bindSettings();
        this.bindSave();
        byId('feedButton').addEventListener('click', () => this.openFeeds());
        byId('hallButton').addEventListener('click', () => this.handlers.onOpenHall());
        byId('backButton').addEventListener('click', () => this.handlers.onBack());
        byId('viewButton').addEventListener('click', () => this.handlers.onView());
        byId('photoButton').addEventListener('click', () => this.handlers.onPhoto());
        const pip = byId('pipButton');
        pip.hidden = !TankWindow.supported;
        pip.addEventListener('click', () => this.handlers.onTankWindow());
        byId('shopButton').addEventListener('click', () => {
            // What unlocked since the last visit keeps its mark for this whole visit.
            this.freshInShop = new Set(this.progress().unseen);
            const lookArt = this.handlers.lookArt();
            this.shop.querySelectorAll<HTMLImageElement>('[data-shop-kind="look"] img').forEach((img, i) => {
                if (lookArt[i]) img.src = lookArt[i];
            });
            this.renderShop();
            openPanel(this.shop);
            this.handlers.onShopOpened();
        });
        this.shop.addEventListener('close', () => this.hideUndo());
        const shopTabs = [...this.shop.querySelectorAll<HTMLButtonElement>('[data-shop-kind]')];
        const shopList = byId('shopList');
        for (const tab of shopTabs) {
            const page = tab.dataset.shopKind as ShopPage;
            if (page !== 'look') tab.querySelectorAll('img').forEach((img, i) => (img.src = TAB_ART[page][i]));
            tab.addEventListener('click', () => {
                const step = tabStep(shopTabs, shopTabs.find((t) => t.getAttribute('aria-selected') === 'true'), tab);
                cue('tab');
                this.shopKind = page;
                this.renderShop();
                if (step) pageIn(shopList, step);
            });
        }
        swipeTabs(shopList, () => shopTabs);
        const autoPlay = byId('autoPlayButton');
        autoPlay.addEventListener('click', () => this.setAutoPlay(!autoPlay.classList.contains('on')));
        byId('arrangeButton').addEventListener('click', () => handlers.onArrange());
    }

    private setAutoPlay(on: boolean) {
        const autoPlay = byId('autoPlayButton');
        autoPlay.classList.toggle('on', on);
        autoPlay.setAttribute('aria-pressed', String(on));
        this.handlers.onAutoPlay(on);
    }

    /** Arranging: the buttons beside the tank step aside, and auto-play stops, as the board is put away. */
    setArranging(on: boolean) {
        document.body.classList.toggle('arranging', on);
        if (on && byId('autoPlayButton').classList.contains('on')) this.setAutoPlay(false);
    }

    /** Watching the tank: the board is put away, so auto-play stops as it does for arranging. */
    setViewing(on: boolean) {
        document.body.classList.toggle('viewing', on);
        if (on && byId('autoPlayButton').classList.contains('on')) this.setAutoPlay(false);
    }

    /** While watching: the back and photo buttons shown or faded away. */
    showViewControls(on: boolean) {
        document.body.classList.toggle('view-controls', on);
    }

    /** The 統計 page, as of opening settings: numbers only, nothing to change. */
    private renderStats() {
        const p = this.progress();
        const f = p.feats;
        byId('statEarned').replaceChildren(coinIcon(), ` ${formatCoins(f.earned)}`);
        byId('statCleared').textContent = `${f.cleared.reduce((a, b) => a + b, 0).toLocaleString('en-US')} 顆`;
        byId('statCombo').textContent = String(f.bestCombo);
        byId('statGroup').textContent = `${f.bestGroup} 顆`;
        byId('statFish').textContent = `${fishOwned(p)} 隻`;
        byId('statPlayed').textContent = formatDuration(f.playMs);
    }

    private bindSettings() {
        const settings = this.progress().settings;
        const page = byId<HTMLDialogElement>('settingsPage');
        byId('settingsButton').addEventListener('click', () => {
            this.renderStats();
            this.renderSkinSettings();
            this.renderSongSettings();
            openPanel(page);
        });

        const speed = byId<HTMLInputElement>('autoPlaySpeed');
        const speedValue = byId('autoPlaySpeedValue');
        const showSpeed = () => {
            showFill(speed);
            speedValue.textContent = `${speed.value} 步/秒`;
        };
        speed.value = String(settings.autoPlaySpeed);
        showSpeed();
        speed.addEventListener('input', showSpeed);
        speed.addEventListener('change', () => this.handlers.onAutoPlaySpeed(parseInt(speed.value, 10)));

        const dayNight = byId<HTMLInputElement>('dayNight');
        dayNight.checked = settings.dayNight;
        dayNight.addEventListener('change', () => this.handlers.onDayNight(dayNight.checked));

        for (const channel of Object.keys(SOUND_CONTROLS) as SoundChannel[]) {
            const ids = SOUND_CONTROLS[channel];
            const toggle = byId<HTMLInputElement>(ids.toggle);
            const slider = byId<HTMLInputElement>(ids.slider);
            toggle.checked = settings[ids.toggle];
            slider.value = String(settings[ids.slider]);
            slider.disabled = !toggle.checked;
            showFill(slider);
            const report = (settled: boolean) =>
                this.handlers.onSound(channel, toggle.checked, Number(slider.value), settled);
            slider.addEventListener('input', () => {
                showFill(slider);
                report(false);
            });
            slider.addEventListener('change', () => report(true));
            toggle.addEventListener('change', () => {
                slider.disabled = !toggle.checked;
                report(true);
            });
        }
    }

    private bindSave() {
        const file = byId<HTMLInputElement>('importFile');
        const note = byId('saveNote');
        const restore = byId('restoreButton');
        const showRestore = async () => (restore.hidden = (await this.handlers.restorable()) === null);
        void showRestore();

        byId('exportButton').addEventListener('click', () => {
            const url = URL.createObjectURL(new Blob([this.handlers.onExport()], { type: 'application/json' }));
            Object.assign(document.createElement('a'), { href: url, download: EXPORT_FILE }).click();
            URL.revokeObjectURL(url);
        });
        byId('importButton').addEventListener('click', () => file.click());
        file.addEventListener('change', async () => {
            const chosen = file.files?.[0];
            file.value = '';
            if (!chosen) return;
            const ok = await this.handlers.onImport(await chosen.text());
            note.hidden = ok;
            note.textContent = ok ? '' : '這不是這個遊戲的存檔';
        });
        restore.addEventListener('click', async () => {
            const text = await this.handlers.restorable();
            if (text !== null) await this.handlers.onImport(text);
        });
    }

    // ---- shop ----------------------------------------------------------

    /** `bought` is what was just bought: its owned badge pops so the tap visibly landed. */
    private renderShop(bought?: string) {
        const p = this.progress();
        const kind = this.shopKind;
        for (const tab of this.shop.querySelectorAll<HTMLButtonElement>('[data-shop-kind]')) {
            tab.setAttribute('aria-selected', String(tab.dataset.shopKind === kind));
            // The tab that has something new on it, so the shop button's dot leads somewhere.
            const prefix = `${tab.dataset.shopKind}:`;
            tab.classList.toggle('has-dot', [...this.freshInShop].some((k) => k.startsWith(prefix)));
        }
        this.priceButtons = [];
        if (kind === 'look') {
            this.renderLook(bought);
            return;
        }
        const items = WARES[kind](p).map((w) => {
            const item = document.createElement('div');
            item.className = 'shop-item';
            if (w.hint !== null) {
                // A silhouette and what brings it; nothing to buy yet.
                item.classList.add('locked');
                item.append(
                    Object.assign(document.createElement('img'), { src: w.image, alt: '' }),
                    Object.assign(document.createElement('span'), { className: 'shop-hint', textContent: w.hint }),
                );
                return item;
            }
            const buy = document.createElement('button');
            buy.className = 'game-button small-button go';
            buy.setAttribute('aria-label', `買${w.name}，${w.price} 金幣`);
            buy.append(coinIcon(), ` ${formatCoins(w.price)}`);
            buy.addEventListener('click', () => {
                const purchase = this.handlers.onBuy(kind, w.id);
                if (!purchase) return;
                this.renderShop(w.id);
                this.showUndo(purchase);
            });
            this.priceButtons.push({ button: buy, price: w.price });
            item.append(
                Object.assign(document.createElement('img'), { src: w.image, alt: '' }),
                Object.assign(document.createElement('span'), { className: 'shop-name', textContent: w.name }),
                ...(w.does ? [Object.assign(document.createElement('span'), { className: 'shop-does', textContent: w.does })] : []),
                buy,
            );
            if (w.owned > 0) {
                const badge = Object.assign(document.createElement('span'), { className: 'owned-badge', textContent: `×${w.owned}` });
                if (w.id === bought) badge.classList.add('pop-in');
                item.append(badge);
            }
            if (w.stored > 0) {
                item.append(Object.assign(document.createElement('span'), { className: 'stored-badge', textContent: `抽屜 ${w.stored}` }));
            }
            if (kind !== 'feed' && this.freshInShop.has(itemKey(kind, w.id))) {
                item.append(Object.assign(document.createElement('span'), { className: 'new-badge', textContent: '新' }));
            }
            return item;
        });
        byId('shopList').replaceChildren(...items);
        this.showShopCoins(p.coins);
    }

    /** The look page: one-time things in sections; owned ones are put on instead of bought. */
    private renderLook(bought?: string) {
        const p = this.progress();
        const tank = p.tanks[p.currentTank];
        const mods = MOD_SLOTS.map((slot) =>
            lookSection(
                SLOT_TITLES[slot],
                SOLD_MODS.filter((m) => m.slot === slot).map((mod) => {
                    const item = document.createElement('div');
                    item.className = 'shop-item';
                    item.append(
                        this.modPicture(slot, mod.id),
                        Object.assign(document.createElement('span'), { className: 'shop-name', textContent: mod.name }),
                    );
                    if (!p.mods.includes(mod.id)) {
                        const price = modPrice(mod);
                        const buy = document.createElement('button');
                        buy.className = 'game-button small-button go';
                        buy.setAttribute('aria-label', `買${mod.name}，${price} 金幣`);
                        buy.append(coinIcon(), ` ${formatCoins(price)}`);
                        buy.addEventListener('click', () => {
                            const purchase = this.handlers.onBuyMod(mod.id);
                            if (!purchase) return;
                            this.renderShop(mod.id);
                            this.showUndo(purchase);
                        });
                        this.priceButtons.push({ button: buy, price });
                        item.append(buy);
                    } else {
                        item.append(this.wearButton(tank.mods[slot] === mod.id, mod.id === bought, () => this.handlers.onWearMod(slot, mod.id)));
                    }
                    return item;
                }),
            ),
        );
        const skins = SKINS_FOR_SALE.map((skin) => {
            const item = document.createElement('div');
            item.className = 'shop-item';
            item.append(
                Object.assign(document.createElement('img'), { src: skinPreviewUrl(skin), alt: '', className: 'wide-art' }),
                Object.assign(document.createElement('span'), { className: 'shop-name', textContent: SKIN_NAMES[skin] }),
            );
            if (!ownsSkin(p, skin)) {
                const price = skinPrice(skin);
                const buy = document.createElement('button');
                buy.className = 'game-button small-button go';
                buy.setAttribute('aria-label', `買${SKIN_NAMES[skin]}珠子，${price} 金幣`);
                buy.append(coinIcon(), ` ${formatCoins(price)}`);
                buy.addEventListener('click', () => this.showSkinSheet(skin));
                this.priceButtons.push({ button: buy, price });
                item.append(buy);
            } else item.append(this.wearButton(p.settings.orbSkin === skin, skin === bought, () => this.handlers.onSkin(skin)));
            return item;
        });
        byId('shopList').replaceChildren(...mods, lookSection('珠子造型', skins));
        this.showShopCoins(p.coins);
    }

    /** The tank on screen as it would look with this mod on (or, with null, with the slot back to its own). */
    private modPicture(slot: ModSlot, id: string | null) {
        const img = Object.assign(document.createElement('img'), { alt: '', className: 'wide-art tank-art' });
        const url = this.handlers.modPreview(slot, id);
        if (url) img.src = url;
        return img;
    }

    private purchaseImage(purchase: Purchase) {
        if (purchase.kind !== 'mod') return purchaseImage(purchase);
        return this.handlers.modPreview(modById(purchase.id)!.slot, purchase.id) ?? '';
    }

    /** On an owned one-time thing: "使用中" when it is in use, otherwise a button to put it on. */
    private wearButton(inUse: boolean, justBought: boolean, wear: () => void) {
        if (inUse) {
            const badge = Object.assign(document.createElement('span'), { className: 'in-use', textContent: '使用中' });
            if (justBought) badge.classList.add('pop-in');
            return badge;
        }
        const button = Object.assign(document.createElement('button'), { className: 'game-button small-button', textContent: '換上' });
        button.addEventListener('click', () => {
            wear();
            this.renderShop();
        });
        return button;
    }

    /** The confirm sheet for an orb skin (docs/core-design.md「介面」: big one-time purchases are confirmed). */
    private showSkinSheet(skin: OrbSkin) {
        const page = byId<HTMLDialogElement>('skinPage');
        const price = skinPrice(skin);
        byId<HTMLImageElement>('skinPreview').src = skinRowUrl(skin);
        byId('skinName').textContent = SKIN_NAMES[skin];
        const coins = this.progress().coins;
        byId('skinCoins').replaceChildren(coinIcon(), ` ${formatCoins(coins)}`);
        const buy = byId<HTMLButtonElement>('buySkinButton');
        buy.replaceChildren(document.createTextNode('買下 '), coinIcon(), ` ${formatCoins(price)}`);
        buy.disabled = !canAfford(coins, price);
        buy.onclick = () => {
            if (!this.handlers.onBuySkin(skin)) return;
            cue('buy');
            page.close();
            this.renderShop(skin);
        };
        openPanel(page);
    }

    /** Settings: the owned skins to choose from, shown once there is more than one. */
    private renderSkinSettings() {
        const p = this.progress();
        const owned = ORB_SKINS.filter((s) => ownsSkin(p, s));
        byId('skinSection').hidden = owned.length < 2;
        byId('skinList').replaceChildren(
            ...owned.map((skin) => {
                const card = document.createElement('button');
                card.className = 'shop-item theme-card';
                card.setAttribute('role', 'radio');
                card.setAttribute('aria-checked', String(p.settings.orbSkin === skin));
                card.append(
                    Object.assign(document.createElement('img'), { src: skinPreviewUrl(skin), alt: '', className: 'wide-art' }),
                    Object.assign(document.createElement('span'), { className: 'shop-name', textContent: SKIN_NAMES[skin] }),
                );
                card.addEventListener('click', () => {
                    this.handlers.onSkin(skin);
                    this.renderSkinSettings();
                });
                return card;
            }),
        );
    }

    /** The songs the hall has given, once there is more than the first one to choose from. */
    private renderSongSettings() {
        const p = this.progress();
        const songs = openSongs(p.hall);
        const list = byId('songList');
        list.hidden = songs.length < 2;
        list.replaceChildren(
            ...songs.map((song) => {
                const card = document.createElement('button');
                card.className = 'shop-item theme-card';
                card.setAttribute('role', 'radio');
                card.setAttribute('aria-checked', String(p.settings.song === song));
                card.append(
                    Object.assign(document.createElement('img'), { src: hallImageUrl(SONG_ART[song]), alt: '', className: 'wide-art' }),
                    Object.assign(document.createElement('span'), { className: 'shop-name', textContent: SONG_NAMES[song] }),
                );
                card.addEventListener('click', () => {
                    this.handlers.onSong(song);
                    this.renderSongSettings();
                });
                return card;
            }),
        );
    }

    /** The balance and what it affords; the cards themselves stay, so a badge mid-pop isn't cut off. */
    private showShopCoins(coins: number) {
        byId('shopCoins').replaceChildren(coinIcon(), ` ${formatCoins(coins)}`);
        for (const { button, price } of this.priceButtons) button.disabled = !canAfford(coins, price);
    }

    /** Every purchase in the shop ends here: it rings, and can be taken back for a while. */
    private showUndo(purchase: Purchase) {
        cue('buy');
        const bar = byId('undoBar');
        byId<HTMLImageElement>('undoImage').src = this.purchaseImage(purchase);
        // The picture beside it already says which one; the tank-full line stays short enough for one line.
        byId('undoText').textContent = purchase.kind === 'fish' && purchase.placedIn === null ? '缸滿了，先收進抽屜' : `買了${NAME_BREAK}${purchaseName(purchase)}`;
        // Restart the countdown line.
        bar.hidden = true;
        void bar.offsetWidth;
        bar.style.setProperty('--undo-ms', `${UNDO_MS}ms`);
        bar.hidden = false;
        const undo = byId('undoButton');
        const fresh = undo.cloneNode(true);
        undo.replaceWith(fresh);
        fresh.addEventListener('click', () => {
            this.handlers.onUndo(purchase);
            this.hideUndo();
            this.renderShop();
        });
        window.clearTimeout(this.undoTimer);
        this.undoTimer = window.setTimeout(() => this.hideUndo(), UNDO_MS);
    }

    private hideUndo() {
        window.clearTimeout(this.undoTimer);
        byId('undoBar').hidden = true;
    }

    /**
     * A panel or the hall covers the tank, so what happens in it would go unseen. Watching counts too: the
     * HUD a level-up or a new decoration flies to is put away, so they wait until play is back.
     */
    get tankCovered() {
        const body = document.body.classList;
        return body.contains('in-hall') || body.contains('viewing') || panels().some((d) => d.open);
    }

    // ---- the aquarium hall (docs/core-design.md「海洋館」) -------------------

    /** The hall and watching the tank open once the tutorial is over: neither is a first step. */
    showAfterTutorial(on: boolean) {
        byId('hallButton').hidden = !on;
        byId('viewButton').hidden = !on;
    }

    /** In the hall the tank's buttons give way to the back button. */
    setInHall(on: boolean) {
        document.body.classList.toggle('in-hall', on);
        if (!on) document.body.classList.remove(HALL_SHOWN_CLASS);
    }

    /**
     * The hall's pictures have arrived and it takes taps; until then (the first visit downloads them) the page
     * shows the back button over the tank. Marked on the page so the browser tests know when to tap a plot.
     */
    setHallShown() {
        document.body.classList.add(HALL_SHOWN_CLASS);
    }

    /** The sheet for the part being built: how far it is, what it gives, and a slider for how much to put in. */
    showHallSheet(part: HallPart) {
        const page = byId<HTMLDialogElement>('hallPage');
        const p = this.progress();
        const price = hallPartPrice(p.hall.built);
        const need = price - p.hall.paid;
        byId('hallPartName').textContent = part.name;
        byId<HTMLImageElement>('hallPicture').src = hallImageUrl(part.file);
        byId('hallFill').style.width = `${(100 * p.hall.paid) / price}%`;
        byId('hallPaid').replaceChildren(coinIcon(), ` ${formatCoins(p.hall.paid)} / ${formatCoins(price)}`);
        byId('hallGift').textContent = `蓋好送：${part.gives}`;
        byId('hallCoins').replaceChildren(coinIcon(), ` ${formatCoins(p.coins)}`);
        const most = Math.min(Math.floor(p.coins), need);
        const amount = byId<HTMLInputElement>('hallAmount');
        amount.max = String(most);
        amount.step = String(Math.max(1, Math.round(most / HALL_SLIDER_STEPS)));
        amount.value = String(most);
        amount.disabled = most <= 0;
        const invest = byId<HTMLButtonElement>('investButton');
        const label = () => invest.replaceChildren(document.createTextNode('投入 '), coinIcon(), ` ${formatCoins(Number(amount.value))}`);
        // The step can leave the far end short of everything: the last stretch snaps to all of it.
        amount.oninput = () => {
            if (Number(amount.value) > most - Number(amount.step)) amount.value = String(most);
            showFill(amount);
            label();
            invest.disabled = Number(amount.value) <= 0;
        };
        if (most > 0) showFill(amount);
        label();
        invest.disabled = most <= 0;
        invest.onclick = () => {
            cue('buy');
            page.close();
            this.handlers.onInvest(Number(amount.value));
        };
        openPanel(page);
    }

    // ---- special feed ----------------------------------------------------

    /** The rail's feed button shows while there is special feed to scatter. */
    showFeeds() {
        const p = this.progress();
        byId('feedButton').hidden = !SPECIAL_FEEDS.some((f) => (p.feeds[f.id] ?? 0) > 0);
    }

    private openFeeds() {
        const p = this.progress();
        const cards = SPECIAL_FEEDS.filter((f) => (p.feeds[f.id] ?? 0) > 0).map((f) => {
            const card = document.createElement('button');
            card.className = 'shop-item feed-card';
            card.setAttribute('aria-label', `撒${f.name}`);
            card.append(
                Object.assign(document.createElement('img'), { src: feedImageUrl(f.file), alt: '' }),
                Object.assign(document.createElement('span'), { className: 'shop-name', textContent: f.name }),
                Object.assign(document.createElement('span'), { className: 'shop-does', textContent: f.does }),
                Object.assign(document.createElement('span'), { className: 'owned-badge', textContent: `×${p.feeds[f.id]}` }),
            );
            // Closes first: the pellet falls into the tank, which the window would hide.
            card.addEventListener('click', () => {
                this.feedPage.close();
                this.handlers.onScatter(f.id);
            });
            return card;
        });
        byId('feedList').replaceChildren(...cards);
        openPanel(this.feedPage);
    }

    /** The cheapest thing on the open shop page that can be bought now, and its card: the tutorial points at it. */
    firstAffordable() {
        const button = byId('shopList').querySelector<HTMLElement>('.shop-item button:not([disabled])');
        return button ? { card: button.closest<HTMLElement>('.shop-item')!, button } : null;
    }

    /** The shop button's red dot: only for something newly unlocked (docs/core-design.md「介面」). */
    setShopNew(on: boolean) {
        byId('shopButton').classList.toggle('has-dot', on);
    }

    /** Coins changed while the shop is open (fish keep eating): refresh what can be afforded. */
    refreshShop() {
        if (this.shop.open) this.showShopCoins(this.progress().coins);
        if (this.tankPage.open) this.showTankChoice();
    }

    // ---- a new tank (docs/core-design.md「缸」: the confirm sheet picks the theme) ----

    showTankShop(price: number) {
        this.tankPrice = price;
        const list = byId('themeList');
        list.replaceChildren(
            ...openThemes(this.progress().hall).map((theme) => {
                const look = TANK_LOOKS[theme];
                const card = document.createElement('button');
                card.className = 'shop-item theme-card';
                card.setAttribute('role', 'radio');
                card.dataset.theme = theme;
                const preview = Object.assign(document.createElement('span'), { className: 'theme-preview' });
                preview.append(
                    Object.assign(document.createElement('img'), { src: tankLayerUrl(look.back), alt: '' }),
                    Object.assign(document.createElement('img'), { src: tankLayerUrl(look.sand), alt: '' }),
                );
                card.append(preview, Object.assign(document.createElement('span'), { className: 'shop-name', textContent: look.name }));
                card.addEventListener('click', () => {
                    this.tankTheme = theme;
                    this.showTankChoice();
                });
                return card;
            }),
        );
        const name = byId<HTMLInputElement>('tankNameInput');
        name.value = defaultTankName(this.progress().tanks.length + 1);
        const buy = byId<HTMLButtonElement>('buyTankButton');
        buy.replaceChildren(document.createTextNode('買下 '), coinIcon(), ` ${formatCoins(price)}`);
        buy.onclick = () => {
            if (!this.handlers.onBuyTank(this.tankTheme, byId<HTMLInputElement>('tankNameInput').value)) return;
            cue('buy');
            this.tankPage.close();
        };
        this.showTankChoice();
        openPanel(this.tankPage);
    }

    /** 我的魚缸: every tank as a card, the one on screen ringed. */
    showTanks() {
        this.renderTanks(null);
        openPanel(byId<HTMLDialogElement>('tanksPage'));
    }

    /** `moved`: the card that just moved, which pops so the eye follows it. */
    private renderTanks(moved: number | null) {
        const p = this.progress();
        const count = p.tanks.length;
        const page = byId<HTMLDialogElement>('tanksPage');
        byId('tankList').replaceChildren(
            ...p.tanks.map((t, i) => {
                const row = document.createElement('li');
                row.className = 'shop-item tank-row';
                if (i === moved) row.classList.add('pop-in');
                row.setAttribute('aria-current', String(i === p.currentTank));

                const look = TANK_LOOKS[t.theme];
                const thumb = Object.assign(document.createElement('button'), { className: 'tank-thumb theme-preview' });
                thumb.setAttribute('aria-label', t.name);
                thumb.append(
                    Object.assign(document.createElement('img'), { src: tankLayerUrl(look.back), alt: '' }),
                    Object.assign(document.createElement('img'), { src: tankLayerUrl(look.sand), alt: '' }),
                    ...[...new Set(t.fish)].slice(0, THUMB_FISH).map((id, k) => {
                        const img = Object.assign(document.createElement('img'), { src: fishImageUrl(speciesById(id)!.file), alt: '', className: 'tank-thumb-fish' });
                        Object.assign(img.style, THUMB_FISH_AT[k]);
                        return img;
                    }),
                );
                thumb.addEventListener('click', () => {
                    page.close();
                    this.handlers.onGoTank(i);
                });

                const name = Object.assign(document.createElement('input'), {
                    className: 'name-field',
                    type: 'text',
                    value: t.name,
                    maxLength: TANK_NAME_MAX,
                    autocomplete: 'off',
                    enterKeyHint: 'done',
                });
                name.setAttribute('aria-label', '名字');
                name.addEventListener('change', () => {
                    this.handlers.onRenameTank(i, name.value);
                    name.value = this.progress().tanks[i].name;
                    thumb.setAttribute('aria-label', name.value);
                });
                name.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') name.blur();
                });
                const stats = Object.assign(document.createElement('span'), { className: 'tank-stats' });
                stats.append(
                    Object.assign(document.createElement('span'), { className: 'level-badge', textContent: `Lv${t.level}` }),
                    Object.assign(document.createElement('span'), { textContent: `${t.fish.length}/${fishCapacity(t.level)}` }),
                );
                stats.lastElementChild!.prepend(Object.assign(document.createElement('img'), { src: FISH_GLYPH_ART, alt: '魚' }));
                thumb.append(stats);

                const move = Object.assign(document.createElement('div'), { className: 'tank-move' });
                for (const [step, label, cls] of [[-1, '往前移', 'up'], [1, '往後移', 'down']] as const) {
                    const b = Object.assign(document.createElement('button'), { className: `game-button move-button ${cls}` });
                    b.setAttribute('aria-label', label);
                    b.disabled = i + step < 0 || i + step >= count;
                    b.addEventListener('click', () => {
                        this.handlers.onMoveTank(i, i + step);
                        this.renderTanks(i + step);
                        page.querySelectorAll<HTMLButtonElement>('.move-button')[2 * (i + step) + (step < 0 ? 0 : 1)]?.focus();
                    });
                    move.append(b);
                }
                row.append(thumb, move, name);
                return row;
            }),
        );
    }

    private showTankChoice() {
        for (const card of byId('themeList').querySelectorAll<HTMLElement>('.theme-card')) {
            card.setAttribute('aria-checked', String(card.dataset.theme === this.tankTheme));
        }
        const coins = this.progress().coins;
        byId('tankCoins').replaceChildren(coinIcon(), ` ${formatCoins(coins)}`);
        byId<HTMLButtonElement>('buyTankButton').disabled = !canAfford(coins, this.tankPrice);
    }

    // ---- coming back ---------------------------------------------------

    /** Shows what happened while away; `onCollect` runs when the player takes the coins. */
    showAway(report: AwayReport, onCollect: () => void) {
        byId('awayTime').textContent = `離開 ${formatDuration(report.awayMs)}`;
        byId('awayFeed').textContent = `魚兒吃了 ${formatCoins(report.portions)} 份飼料`;
        byId('awayCoins').replaceChildren(coinIcon(), ` +${formatCoins(report.coins)}`);
        const collect = byId('collectButton');
        const fresh = collect.cloneNode(true);
        collect.replaceWith(fresh);
        fresh.addEventListener('click', () => {
            this.away.close();
            onCollect();
        });
        // Escape closes a dialog too; the coins still have to land.
        this.away.addEventListener('cancel', (e) => e.preventDefault(), { once: true });
        if (!this.away.open) openPanel(this.away);
    }
}
