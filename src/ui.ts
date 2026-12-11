// The HTML controls drawn over the canvas: buttons and the windows they open.

import { SPECIES, type Species, speciesPrice } from './core/content';
import { canAfford } from './core/economy';
import { formatCoins, formatDuration } from './core/format';
import type { AwayReport, Purchase } from './core/keeper';
import type { Progress, Settings } from './core/progress';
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
    onBuy(speciesId: string): Purchase | null;
    onUndo(purchase: Purchase): void;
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
    byId('loadingBar').style.backgroundSize = `${percent}% 100%`;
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
const fishImage = (s: Species) => `images/水族/${s.file}`;

/** Every <dialog class="panel">: its close button closes it, and so does a tap on the dimmed backdrop. */
function bindDialogs() {
    for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog.panel')) {
        dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
        dialog.addEventListener('click', (e) => {
            if (e.target === dialog && dialog.querySelector('[data-close]')) dialog.close();
        });
    }
}

export class Ui {
    private readonly shop = byId<HTMLDialogElement>('shopPage');
    private readonly away = byId<HTMLDialogElement>('awayPage');
    private undoTimer = 0;

    constructor(
        private readonly progress: () => Progress,
        private readonly handlers: UiHandlers,
    ) {
        bindDialogs();
        this.bindSettings();
        this.bindSave();
        byId('shopButton').addEventListener('click', () => {
            this.renderShop();
            this.shop.showModal();
        });
        this.shop.addEventListener('close', () => this.hideUndo());
        const autoPlay = byId('autoPlayButton');
        autoPlay.addEventListener('click', () => {
            const on = autoPlay.classList.toggle('on');
            autoPlay.setAttribute('aria-pressed', String(on));
            handlers.onAutoPlay(on);
        });
    }

    private bindSettings() {
        const settings = this.progress().settings;
        const page = byId<HTMLDialogElement>('settingsPage');
        byId('settingsButton').addEventListener('click', () => page.showModal());

        const speed = byId<HTMLInputElement>('autoPlaySpeed');
        const speedValue = byId('autoPlaySpeedValue');
        const showSpeed = () => {
            showFill(speed);
            speedValue.textContent = speed.value;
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

    /** Cheapest first: the next thing to save up for is near the top. */
    private renderShop() {
        const p = this.progress();
        const inTanks = (id: string) => p.tanks.reduce((n, t) => n + t.fish.filter((f) => f === id).length, 0);
        const items = [...SPECIES]
            .sort((a, b) => speciesPrice(a) - speciesPrice(b))
            .map((s) => {
                const price = speciesPrice(s);
                const item = document.createElement('div');
                item.className = 'shop-item';
                const owned = p.owned[s.id] ?? 0;
                const info = document.createElement('div');
                info.className = 'shop-info';
                info.append(
                    Object.assign(document.createElement('span'), { className: 'shop-name', textContent: s.name }),
                    Object.assign(document.createElement('span'), {
                        className: 'shop-owned',
                        textContent: owned > 0 ? `持有 ${owned}（缸裡 ${inTanks(s.id)}）` : '',
                    }),
                );
                const buy = document.createElement('button');
                buy.className = 'game-button small-button go';
                buy.disabled = !canAfford(p.coins, price);
                buy.setAttribute('aria-label', `買${s.name}，${price} 金幣`);
                buy.append(coinIcon(), ` ${formatCoins(price)}`);
                buy.addEventListener('click', () => {
                    const purchase = this.handlers.onBuy(s.id);
                    if (!purchase) return;
                    this.renderShop();
                    this.showUndo(purchase);
                });
                item.append(Object.assign(document.createElement('img'), { src: fishImage(s), alt: '' }), info, buy);
                return item;
            });
        byId('shopList').replaceChildren(...items);
    }

    private showUndo(purchase: Purchase) {
        const species = SPECIES.find((s) => s.id === purchase.speciesId)!;
        const bar = byId('undoBar');
        byId<HTMLImageElement>('undoImage').src = fishImage(species);
        byId('undoText').textContent = purchase.placedIn === null ? '缸滿了，先收進抽屜' : '';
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

    /** Coins changed while the shop is open (fish keep eating): refresh what can be afforded. */
    refreshShop() {
        if (this.shop.open) this.renderShop();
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
        if (!this.away.open) this.away.showModal();
    }
}
