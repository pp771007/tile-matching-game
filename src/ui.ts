// The HTML controls drawn over the canvas: buttons and the windows they open.

import { decorImageUrl, tankLayerUrl } from './config';
import {
    DECORATIONS,
    KIND_ART,
    SPECIES,
    TANK_LOOKS,
    TANK_THEMES,
    type TankTheme,
    type Unlock,
    decorationById,
    decorationPrice,
    speciesById,
    speciesPrice,
} from './core/content';
import { canAfford } from './core/economy';
import { formatCoins, formatDuration } from './core/format';
import type { AwayReport, Purchase, ShopKind } from './core/keeper';
import { type Progress, type Settings, itemKey } from './core/progress';
import { inShop } from './core/unlocks';
import { COIN_ART } from './view/hudArt';

export type SoundChannel = 'music' | 'sfx';

/** Each channel's switch and slider in index.html, and where they're saved. */
const SOUND_CONTROLS = {
    music: { toggle: 'musicOn', slider: 'musicVolume' },
    sfx: { toggle: 'sfxOn', slider: 'sfxVolume' },
} as const satisfies Record<SoundChannel, { toggle: keyof Settings; slider: keyof Settings }>;

/** How long a purchase can be taken back (docs/core-design.md「介面」). */
const UNDO_MS = 5000;
const EXPORT_FILE = 'aquarium-save.json';

export interface UiHandlers {
    onAutoPlaySpeed(speed: number): void;
    onAutoPlay(on: boolean): void;
    /** `settled`: the switch was flipped or the slider let go (save it); otherwise the slider is being dragged. */
    onSound(channel: SoundChannel, on: boolean, volume: number, settled: boolean): void;
    onBuy(kind: ShopKind, id: string): Purchase | null;
    onUndo(purchase: Purchase): void;
    /** The 布置 button: the board makes way for the drawer. */
    onArrange(): void;
    /** Buys a new tank of this theme; false when it can't be afforded. */
    onBuyTank(theme: TankTheme): boolean;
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

/** The title screen is gone: bring out the controls that only make sense in play. */
export function showGameControls() {
    document.body.classList.remove('title');
}

/** Keeps the button column on the tank's right edge, ending where the tank does (CSS px). */
export function placeRail(right: number, bottom: number) {
    const rail = byId('rail');
    rail.style.setProperty('--rail-right', `${right}px`);
    rail.style.setProperty('--rail-bottom', `${bottom}px`);
}

const coinIcon = () => Object.assign(document.createElement('img'), { src: COIN_ART, alt: '', className: 'coin-icon' });

/** One row of the shop, whatever is sold in it. */
interface Ware {
    id: string;
    name: string;
    image: string;
    price: number;
    owned: number;
    /** Not in the shop yet: what brings it (docs/core-design.md「解鎖條件」). */
    hint: string | null;
}

const hintFor = (p: Progress, kind: ShopKind, id: string, unlock: Unlock | undefined) =>
    unlock && !inShop(p, kind, id) ? unlock.hint : null;

/** What each shop page sells, cheapest first: the next thing to save up for is near the top. */
const WARES: Record<ShopKind, (p: Progress) => Ware[]> = {
    fish: (p) =>
        SPECIES.map((s) => ({
            id: s.id,
            name: s.name,
            image: `images/水族/${s.file}`,
            price: speciesPrice(s),
            owned: p.owned[s.id] ?? 0,
            hint: hintFor(p, 'fish', s.id, s.unlock),
        })).sort((a, b) => a.price - b.price),
    decor: (p) =>
        DECORATIONS.map((d) => ({
            id: d.id,
            name: d.name,
            image: decorImageUrl(d.file),
            price: decorationPrice(d),
            owned: p.ownedDecor[d.id] ?? 0,
            hint: hintFor(p, 'decor', d.id, d.unlock),
        })).sort((a, b) => a.price - b.price),
};

/**
 * Each tab's picture: two of what it sells, back one first (docs/visual-style.md). Two, so the tab
 * reads as the whole kind rather than as the one species or decoration that is also for sale.
 */
const TAB_ART: Record<ShopKind, readonly string[]> = {
    fish: KIND_ART.fish.map((id) => `images/水族/${speciesById(id)!.file}`),
    decor: KIND_ART.decor.map((id) => decorImageUrl(decorationById(id)!.file)),
};

/** An invisible place to wrap: the undo text keeps names whole (word-break: keep-all) but may break here. */
const NAME_BREAK = '\u200b';

const purchaseName = (purchase: Purchase) =>
    purchase.kind === 'fish' ? speciesById(purchase.id)!.name : decorationById(purchase.id)!.name;

const purchaseImage = (purchase: Purchase) =>
    purchase.kind === 'fish' ? `images/水族/${speciesById(purchase.id)!.file}` : decorImageUrl(decorationById(purchase.id)!.file);

const panels = () => [...document.querySelectorAll<HTMLDialogElement>('dialog.panel')];

/**
 * Opens a window with focus on the window itself (tabindex="-1" in index.html). showModal alone focuses the
 * first button, which then wears the keyboard-focus ring as if chosen; Chrome ignores autofocus on the dialog.
 */
function openPanel(dialog: HTMLDialogElement) {
    dialog.showModal();
    dialog.focus();
}

/** Every <dialog class="panel">: its close button closes it, and so does a tap on the dimmed backdrop. */
function bindDialogs(onAllClosed: () => void) {
    for (const dialog of panels()) {
        dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
        dialog.addEventListener('click', (e) => {
            if (e.target === dialog && dialog.querySelector('[data-close]')) dialog.close();
        });
        dialog.addEventListener('close', () => {
            if (!panels().some((d) => d.open)) onAllClosed();
        });
    }
}

export class Ui {
    private readonly shop = byId<HTMLDialogElement>('shopPage');
    private readonly away = byId<HTMLDialogElement>('awayPage');
    private readonly tankPage = byId<HTMLDialogElement>('tankPage');
    private tankTheme: TankTheme = TANK_THEMES[0];
    private tankPrice = 0;
    private undoTimer = 0;
    private freshInShop = new Set<string>();
    private shopKind: ShopKind = 'fish';
    /** The shown page's price buttons, enabled while the balance covers them. */
    private priceButtons: { button: HTMLButtonElement; price: number }[] = [];

    constructor(
        private readonly progress: () => Progress,
        private readonly handlers: UiHandlers,
    ) {
        bindDialogs(() => this.handlers.onTankInView());
        this.bindSettings();
        this.bindSave();
        byId('shopButton').addEventListener('click', () => {
            // What unlocked since the last visit keeps its mark for this whole visit.
            this.freshInShop = new Set(this.progress().unseen);
            this.renderShop();
            openPanel(this.shop);
            this.handlers.onShopOpened();
        });
        this.shop.addEventListener('close', () => this.hideUndo());
        for (const tab of this.shop.querySelectorAll<HTMLButtonElement>('[data-shop-kind]')) {
            const art = TAB_ART[tab.dataset.shopKind as ShopKind];
            tab.querySelectorAll('img').forEach((img, i) => (img.src = art[i]));
            tab.addEventListener('click', () => {
                this.shopKind = tab.dataset.shopKind as ShopKind;
                this.renderShop();
            });
        }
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

    private bindSettings() {
        const settings = this.progress().settings;
        const page = byId<HTMLDialogElement>('settingsPage');
        byId('settingsButton').addEventListener('click', () => openPanel(page));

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

        for (const channel of ['music', 'sfx'] as const) {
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
        }
        this.priceButtons = [];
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
                buy,
            );
            if (w.owned > 0) {
                const badge = Object.assign(document.createElement('span'), { className: 'owned-badge', textContent: `×${w.owned}` });
                if (w.id === bought) badge.classList.add('pop-in');
                item.append(badge);
            }
            if (this.freshInShop.has(itemKey(kind, w.id))) item.append(Object.assign(document.createElement('span'), { className: 'new-badge', textContent: '新' }));
            return item;
        });
        byId('shopList').replaceChildren(...items);
        this.showShopCoins(p.coins);
    }

    /** The balance and what it affords; the cards themselves stay, so a badge mid-pop isn't cut off. */
    private showShopCoins(coins: number) {
        byId('shopCoins').replaceChildren(coinIcon(), ` ${formatCoins(coins)}`);
        for (const { button, price } of this.priceButtons) button.disabled = !canAfford(coins, price);
    }

    private showUndo(purchase: Purchase) {
        const bar = byId('undoBar');
        byId<HTMLImageElement>('undoImage').src = purchaseImage(purchase);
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

    /** A panel covers the tank, so what happens in it would go unseen. */
    get tankCovered() {
        return panels().some((d) => d.open);
    }

    /** The cheapest thing on the open shop page that can be bought now, and its card: the tutorial points at it. */
    firstAffordable() {
        const button = byId('shopList').querySelector<HTMLElement>('.shop-item button:not([disabled])');
        return button ? { card: button.closest<HTMLElement>('.shop-item')!, button } : null;
    }

    /** The shop button's red dot: only for something newly unlocked (docs/core-design.md「介面」). */
    setShopNew(on: boolean) {
        byId('shopButton').classList.toggle('has-new', on);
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
            ...TANK_THEMES.map((theme) => {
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
        const buy = byId<HTMLButtonElement>('buyTankButton');
        buy.replaceChildren(document.createTextNode('買下 '), coinIcon(), ` ${formatCoins(price)}`);
        buy.onclick = () => {
            if (this.handlers.onBuyTank(this.tankTheme)) this.tankPage.close();
        };
        this.showTankChoice();
        openPanel(this.tankPage);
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
