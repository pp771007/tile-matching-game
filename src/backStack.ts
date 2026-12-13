// The phone's back button (and the browser's back) steps out of what is open on top, the way an app's
// back does: a window, the hall, arranging. Without this it leaves the game. Each thing that opens over
// the tank calls openLayer, which adds one history entry; back runs the top layer's step back, and a
// layer that closes any other way (its own button, Esc) takes its entry back off.

interface Layer {
    back: () => void;
}

const layers: Layer[] = [];
/** History entries taken off by code: their popstate is no back press. */
let ownPops = 0;
/** The layer whose back is running: its entry is already gone. */
let stepping: Layer | null = null;

window.addEventListener('popstate', () => {
    if (ownPops > 0) {
        ownPops--;
        return;
    }
    const top = layers[layers.length - 1];
    if (!top) return;
    stepping = top;
    top.back();
    stepping = null;
    // Still open: back took a step inside it (out of a room, or a window that has to be answered).
    if (layers.includes(top)) history.pushState(null, '');
});

/**
 * Something opened over the tank. `back` is what the back button does to it: usually close it.
 * Returns the call to make once it has closed, however it closed.
 */
export function openLayer(back: () => void): () => void {
    const layer: Layer = { back };
    layers.push(layer);
    history.pushState(null, '');
    return () => {
        const i = layers.indexOf(layer);
        if (i < 0) return;
        layers.splice(i, 1);
        if (stepping === layer) return;
        ownPops++;
        history.back();
    };
}
