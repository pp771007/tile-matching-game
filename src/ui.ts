// The HTML controls drawn over the canvas: score, settings dialog, auto-play button.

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

export function bindUi(save: SaveData, handlers: UiHandlers) {
    const score = byId('score');
    const overlay = byId('settingsOverlay');
    const orbSets = byId('orbGroupsContainer');
    const speed = byId<HTMLInputElement>('autoPlaySpeed');
    const autoPlay = byId('autoPlayButton');

    speed.value = String(save.autoPlaySpeed);
    speed.addEventListener('change', () => handlers.onAutoPlaySpeed(parseInt(speed.value, 10)));
    byId<HTMLInputElement>('enableMagicDrop').addEventListener('change', (e) =>
        handlers.onMagicDrop((e.target as HTMLInputElement).checked),
    );

    orbSets.replaceChildren(
        ...ORB_SETS.map((_, i) => {
            const button = document.createElement('button');
            button.textContent = `珠子組 ${i + 1}`;
            button.addEventListener('click', () => handlers.onOrbSet(i));
            return button;
        }),
    );

    byId('settingsButton').addEventListener('click', () => (overlay.style.display = 'flex'));
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.style.display = 'none';
    });

    autoPlay.addEventListener('click', () => {
        const on = autoPlay.classList.toggle('on');
        handlers.onAutoPlay(on);
    });

    return {
        setScore(value: number) {
            score.textContent = `分數: ${value}`;
        },
    };
}
