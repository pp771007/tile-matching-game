// The "app" part of the settings page: installing to the home screen, updating to a new version, and the version line.

import { BUILD_TIME } from 'virtual:build-info';
import { registerSW } from 'virtual:pwa-register';
import { byId } from './ui';

const INSTALLED_QUERY = '(display-mode: fullscreen), (display-mode: standalone)';
const DOWNLOADING_LABEL = '下載新版中…';
/** LINE's in-app browser hands a URL carrying this parameter to the phone's default browser. */
const LINE_EXTERNAL_PARAM = 'openExternalBrowser';

/** Chromium's install prompt event; not in TypeScript's DOM types. */
interface InstallPromptEvent extends Event {
    prompt(): Promise<void>;
    userChoice: Promise<unknown>;
}

function isInstalledApp() {
    return matchMedia(INSTALLED_QUERY).matches || (navigator as { standalone?: boolean }).standalone === true;
}

type InstallEnv = 'ios' | 'android' | 'macSafari' | 'line' | 'inapp';

/** Where the browser can't show its own install prompt, which steps the player takes instead. */
function installEnv(): InstallEnv | null {
    const ua = navigator.userAgent;
    if (/ Line\//i.test(ua)) return 'line';
    if (/FBAN|FBAV|FB_IAB|Instagram|MicroMessenger|Barcelona/i.test(ua)) return 'inapp';
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
    if (/Android/.test(ua)) return 'android';
    if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua)) return 'macSafari';
    return null;
}

interface InstallGuide {
    steps: string[];
    /** What goes wrong if missed, shown as a warning. */
    warning?: string;
    hint?: string;
    /** Show the "open in browser" button (LINE can be told to). */
    openExternal?: boolean;
}

const OPEN_IN_BROWSER_FIRST = '開啟後再到設定安裝';
const INSTALL_GUIDES: Record<InstallEnv, InstallGuide> = {
    // A home-screen app on iOS keeps its own storage, separate from Safari's.
    ios: { steps: ['點「分享」（找不到就先點「⋯」）', '選「加入主畫面」'], warning: '主畫面的 App 存檔另外算，目前的進度不會帶過去' },
    android: { steps: ['點瀏覽器的選單', '選「安裝」或「加到主畫面」'] },
    macSafari: { steps: ['點「分享」', '選「加入 Dock」'] },
    line: { steps: [], hint: OPEN_IN_BROWSER_FIRST, openExternal: true },
    inapp: { steps: ['點右上角的選單', '選「用瀏覽器開啟」'], hint: OPEN_IN_BROWSER_FIRST },
};

/** Call at startup: Chromium's install prompt event can arrive before the game has loaded. */
export function bindAppSection() {
    const installButton = byId<HTMLButtonElement>('installButton');
    const steps = byId('installSteps');
    const note = byId('installNote');
    const openBrowser = byId<HTMLButtonElement>('openBrowserButton');
    let installPrompt: InstallPromptEvent | null = null;

    const refresh = () => (installButton.hidden = isInstalledApp() || (!installPrompt && !installEnv()));
    const showGuide = (guide: InstallGuide) => {
        steps.replaceChildren(
            ...guide.steps.map((text) => {
                const li = document.createElement('li');
                li.textContent = text;
                return li;
            }),
        );
        steps.hidden = !guide.steps.length;
        note.textContent = guide.warning ?? guide.hint ?? '';
        note.classList.toggle('warn', !!guide.warning);
        note.hidden = !note.textContent;
        openBrowser.hidden = !guide.openExternal;
    };

    window.addEventListener('beforeinstallprompt', (e) => {
        installPrompt = e as InstallPromptEvent;
        refresh();
    });
    window.addEventListener('appinstalled', () => {
        installPrompt = null;
        refresh();
    });
    installButton.addEventListener('click', () => {
        const env = installEnv();
        if (!installPrompt) {
            if (env) showGuide(INSTALL_GUIDES[env]);
            return;
        }
        void installPrompt.prompt();
        void installPrompt.userChoice.then(() => {
            installPrompt = null;
            refresh();
        });
    });
    openBrowser.addEventListener('click', () => {
        const url = new URL(location.href);
        url.searchParams.set(LINE_EXTERNAL_PARAM, '1');
        location.href = url.href;
    });
    refresh();

    showVersion(byId('versionLabel'));
    // Only the installed app asks the browser not to clear its storage: in a plain tab Firefox would pop up a question.
    if (isInstalledApp()) void navigator.storage?.persist?.();
}

const p2 = (n: number) => String(n).padStart(2, '0');

function showVersion(label: HTMLElement) {
    const t = new Date(BUILD_TIME);
    if (Number.isNaN(t.getTime())) return;
    label.textContent = `更新 ${t.getFullYear()}/${p2(t.getMonth() + 1)}/${p2(t.getDate())} ${p2(t.getHours())}:${p2(t.getMinutes())}`;
}

/**
 * Call once the game's own downloads are done: registering starts downloading the whole game for offline play,
 * which would otherwise compete with the first screen.
 *
 * The update button shows as soon as a new version starts downloading (its art takes a while). Tapped before
 * it has all arrived, it waits and switches once it has. A phone app left open is never re-checked by the
 * browser itself, so coming back to it checks once.
 */
export function registerServiceWorker() {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) return;
    const button = byId<HTMLButtonElement>('updateButton');
    const updateLabel = button.textContent;
    const settingsButton = byId('settingsButton');
    // The first install isn't a new version: there is no old one to replace.
    const firstVisit = !navigator.serviceWorker.controller;
    let ready = false;
    let applyWhenReady = false;

    const show = (on: boolean) => {
        button.hidden = !on;
        settingsButton.classList.toggle('has-update', on);
    };
    const reset = () => {
        applyWhenReady = false;
        button.disabled = false;
        button.textContent = updateLabel;
    };
    const watchInstalling = (worker: ServiceWorker | null) => {
        if (!worker || firstVisit) return;
        show(true);
        worker.addEventListener('statechange', () => {
            // The download failed: hide the button and ask again next time.
            if (worker.state === 'redundant' && !ready) {
                reset();
                show(false);
            }
        });
    };
    // Listen on the existing registration: registerSW's own only resolves after a pending download has finished.
    void navigator.serviceWorker.getRegistration().then((reg) => {
        if (!reg) return;
        watchInstalling(reg.installing);
        reg.addEventListener('updatefound', () => watchInstalling(reg.installing));
    });
    const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
            ready = true;
            show(true);
            if (applyWhenReady) void updateSW(true);
        },
        onRegisteredSW(_url, reg) {
            if (!reg) return;
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible' && navigator.onLine) void reg.update();
            });
        },
    });
    button.addEventListener('click', () => {
        if (ready) {
            void updateSW(true);
            return;
        }
        applyWhenReady = true;
        button.disabled = true;
        button.textContent = DOWNLOADING_LABEL;
    });
}
