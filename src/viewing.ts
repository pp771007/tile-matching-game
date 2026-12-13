// The browser's side of watching the tank (觀賞): the screen kept on, the page taken to full screen, and
// a photo of the tank shared or saved. Each is a browser feature some browsers lack (no Wake Lock on older
// Safari, no element full screen on iPhone, no file sharing on desktop Firefox): what is missing is skipped.

let wakeLock: WakeLockSentinel | null = null;
let wantAwake = false;

async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
        wakeLock = await navigator.wakeLock.request('screen');
    } catch {
        // Refused (battery saver, a hidden page): the screen just sleeps as usual.
        wakeLock = null;
    }
}

/** Keeps the screen from dimming while on: watching fish is done without touching the screen. */
export function keepScreenOn(on: boolean) {
    wantAwake = on;
    if (on) void requestWakeLock();
    else {
        void wakeLock?.release();
        wakeLock = null;
    }
}

// The browser lets go of the lock whenever the page is hidden; take it again on coming back.
document.addEventListener('visibilitychange', () => {
    if (wantAwake && document.visibilityState === 'visible') void requestWakeLock();
});

/** Listening for the player leaving full screen by the browser's own way; null when not in full screen. */
let leftByBrowser: (() => void) | null = null;

/**
 * Takes the page to full screen, or back. `left` is called when the player leaves full screen by the
 * browser's own way (Esc on a computer, the back gesture on a phone), which the page is not told of otherwise;
 * not when the page itself goes back (fullScreen(false)).
 */
export function fullScreen(on: boolean, left: () => void = () => {}) {
    const page = document.documentElement;
    if (on) {
        if (!page.requestFullscreen || document.fullscreenElement) return;
        page.requestFullscreen({ navigationUI: 'hide' }).then(
            () => {
                const gone = () => {
                    if (document.fullscreenElement) return;
                    stopListening();
                    left();
                };
                leftByBrowser = gone;
                document.addEventListener('fullscreenchange', gone);
            },
            // Refused (iPhone has no element full screen): watch in the page as it is.
            () => {},
        );
    } else {
        stopListening();
        if (document.fullscreenElement) void document.exitFullscreen();
    }
}

function stopListening() {
    if (leftByBrowser) document.removeEventListener('fullscreenchange', leftByBrowser);
    leftByBrowser = null;
}

/** Hands a photo of the tank to the phone's share sheet, or saves it where there is none. */
export async function sharePhoto(image: HTMLImageElement, name: string) {
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d')!.drawImage(image, 0, 0);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
    if (!blob) return;
    const file = new File([blob], `${name}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file] });
            return;
        } catch (e) {
            // Closing the share sheet is a choice, not a failure; anything else falls back to saving.
            if ((e as DOMException).name === 'AbortError') return;
        }
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href));
}
