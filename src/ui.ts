// The HTML controls drawn over the canvas: settings dialog, auto-play button.

import { ORB_SETS } from './config';
import type { SaveData } from './core/save';

export interface UiHandlers {
    onOrbSet(set: number): void;
    onMagicDrop(on: boolean): void;
    onAutoPlaySpeed(speed: number): void;
    onAutoPlay(on: boolean): void;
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

/** The title screen is gone: bring out the controls that only make sense in play (auto-play). */
export function showGameControls() {
    document.body.classList.remove('title');
}

export function bindUi(save: SaveData, handlers: UiHandlers) {
    const overlay = byId('settingsOverlay');
    const orbSets = byId('orbGroupsContainer');
    const speed = byId<HTMLInputElement>('autoPlaySpeed');
    const speedValue = byId('autoPlaySpeedValue');
    const autoPlay = byId('autoPlayButton');

    const showSpeed = () => {
        const min = Number(speed.min);
        const share = (Number(speed.value) - min) / (Number(speed.max) - min);
        speed.style.setProperty('--fill', `${share * 100}%`);
        speedValue.textContent = speed.value;
    };
    speed.value = String(save.autoPlaySpeed);
    showSpeed();
    speed.addEventListener('input', showSpeed);
    speed.addEventListener('change', () => handlers.onAutoPlaySpeed(parseInt(speed.value, 10)));
    byId<HTMLInputElement>('enableMagicDrop').addEventListener('change', (e) =>
        handlers.onMagicDrop((e.target as HTMLInputElement).checked),
    );

    // Each set shows its own orbs, so the choice is made by looking, not by a number.
    const setButtons = ORB_SETS.map((images, i) => {
        const button = document.createElement('button');
        button.className = 'orb-set';
        button.setAttribute('aria-label', `珠子組 ${i + 1}`);
        button.append(
            ...images.map((image) => {
                const img = document.createElement('img');
                img.src = `images/珠/${image}.webp`;
                img.alt = '';
                img.loading = 'lazy';
                return img;
            }),
        );
        button.addEventListener('click', () => {
            markOrbSet(i);
            handlers.onOrbSet(i);
        });
        return button;
    });
    const markOrbSet = (selected: number) =>
        setButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === selected)));
    markOrbSet(save.orbSet);
    orbSets.replaceChildren(...setButtons);

    const close = () => (overlay.style.display = 'none');
    byId('settingsButton').addEventListener('click', () => (overlay.style.display = 'flex'));
    byId('closeSettings').addEventListener('click', close);
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) close();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') close();
    });

    autoPlay.addEventListener('click', () => {
        const on = autoPlay.classList.toggle('on');
        autoPlay.setAttribute('aria-pressed', String(on));
        handlers.onAutoPlay(on);
    });
}
