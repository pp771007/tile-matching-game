// The small sounds of the interface: a button, a tab, a window opening and closing, a switch, a tank
// sliding over, a purchase, a press on something that can't be pressed now, a poke at a fish, a photo. Made on the
// spot with Web Audio, no files to load: soft water sounds that sit under the game's own (combos, swaps).
// They go through the effects volume, so the settings' 音效 switch and slider cover them too.

export type Cue = 'tap' | 'tab' | 'open' | 'close' | 'on' | 'off' | 'swish' | 'buy' | 'denied' | 'bloop' | 'shutter';

/** One gliding note: from one pitch to another over `ms`, starting `delay` ms in. */
interface Note {
    from: number;
    to: number;
    ms: number;
    type: OscillatorType;
    gain: number;
    delay?: number;
}

const NOTES: Record<Exclude<Cue, 'swish' | 'shutter'>, Note[]> = {
    // A drop of water: down a little.
    tap: [{ from: 900, to: 520, ms: 70, type: 'sine', gain: 1 }],
    // Lighter than a button: tabs are browsed through.
    tab: [{ from: 1250, to: 900, ms: 50, type: 'sine', gain: 0.8 }],
    // A bubble rising as a window comes up, sinking as it goes.
    open: [{ from: 420, to: 880, ms: 140, type: 'sine', gain: 0.9 }],
    close: [{ from: 820, to: 400, ms: 120, type: 'sine', gain: 0.8 }],
    // A switch: two notes up for on, down for off.
    on: [
        { from: 660, to: 660, ms: 60, type: 'sine', gain: 0.8 },
        { from: 990, to: 990, ms: 90, type: 'sine', gain: 0.8, delay: 60 },
    ],
    off: [
        { from: 990, to: 990, ms: 60, type: 'sine', gain: 0.8 },
        { from: 660, to: 660, ms: 90, type: 'sine', gain: 0.8, delay: 60 },
    ],
    // A coin's ring: two bright partials that ring on.
    buy: [
        { from: 1320, to: 1320, ms: 260, type: 'sine', gain: 0.7 },
        { from: 1760, to: 1760, ms: 320, type: 'sine', gain: 0.5, delay: 70 },
    ],
    // Not now: two low, soft knocks.
    denied: [
        { from: 220, to: 180, ms: 90, type: 'triangle', gain: 1 },
        { from: 220, to: 180, ms: 90, type: 'triangle', gain: 1, delay: 120 },
    ],
    // A bubble from a fish poked: up.
    bloop: [{ from: 300, to: 750, ms: 90, type: 'sine', gain: 1 }],
};

/** The tank sliding over: a breath of water, noise swept up through a band. */
const SWISH = { ms: 240, fromHz: 400, toHz: 1800, q: 1.2, gain: 3.5 };
/**
 * A camera's shutter: two short clicks of high noise, the blades opening and closing. Its gain is set by the
 * peak (measured, about -7 dB like a tap): a click this short would clip long before it sounded as loud as one.
 */
const SHUTTER = { clickMs: 20, gapMs: 75, hz: 2500, gain: 1.1 };
/**
 * All interface sounds together, as a gain. Set by measuring (ffmpeg astats, loudest 50 ms): a tap is about
 * 8 dB under the swap sound (public/sounds/change.mp3), heard but under the game.
 */
const UI_LEVEL = 0.42;
const ATTACK_S = 0.004;
const SILENT = 0.0001;

/** Plays `cue` on `ctx` into `out`, starting at `at` (seconds on ctx's clock). */
export function renderCue(ctx: BaseAudioContext, out: AudioNode, cue: Cue, at: number) {
    const level = ctx.createGain();
    level.gain.value = UI_LEVEL;
    level.connect(out);
    if (cue === 'swish') {
        swish(ctx, level, at);
        return;
    }
    if (cue === 'shutter') {
        shutter(ctx, level, at);
        return;
    }
    for (const n of NOTES[cue]) {
        const start = at + (n.delay ?? 0) / 1000;
        const end = start + n.ms / 1000;
        const osc = ctx.createOscillator();
        osc.type = n.type;
        osc.frequency.setValueAtTime(n.from, start);
        if (n.to !== n.from) osc.frequency.exponentialRampToValueAtTime(n.to, end);
        const env = ctx.createGain();
        env.gain.setValueAtTime(SILENT, start);
        env.gain.exponentialRampToValueAtTime(n.gain, start + ATTACK_S);
        env.gain.exponentialRampToValueAtTime(SILENT, end);
        osc.connect(env).connect(level);
        osc.start(start);
        osc.stop(end);
    }
}

function swish(ctx: BaseAudioContext, out: AudioNode, at: number) {
    const seconds = SWISH.ms / 1000;
    const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = SWISH.q;
    band.frequency.setValueAtTime(SWISH.fromHz, at);
    band.frequency.exponentialRampToValueAtTime(SWISH.toHz, at + seconds);
    const env = ctx.createGain();
    env.gain.setValueAtTime(SILENT, at);
    env.gain.exponentialRampToValueAtTime(SWISH.gain, at + seconds * 0.3);
    env.gain.exponentialRampToValueAtTime(SILENT, at + seconds);
    src.connect(band).connect(env).connect(out);
    src.start(at);
}

function shutter(ctx: BaseAudioContext, out: AudioNode, at: number) {
    const seconds = SHUTTER.clickMs / 1000;
    const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    for (const start of [at, at + SHUTTER.gapMs / 1000]) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const high = ctx.createBiquadFilter();
        high.type = 'highpass';
        high.frequency.value = SHUTTER.hz;
        const env = ctx.createGain();
        env.gain.setValueAtTime(SHUTTER.gain, start);
        env.gain.exponentialRampToValueAtTime(SILENT, start + seconds);
        src.connect(high).connect(env).connect(out);
        src.start(start);
    }
}

let sink: { ctx: BaseAudioContext; out: AudioNode } | null = null;
/** When a cue last played (performance.now()): a button's own cue stands in for the plain tap. */
let lastCueAt = -Infinity;

/** Where the cues play: the game's audio, through the effects volume. */
export function connectSfx(ctx: BaseAudioContext, out: AudioNode) {
    sink = { ctx, out };
}

export function cue(c: Cue) {
    lastCueAt = performance.now();
    if (sink) renderCue(sink.ctx, sink.out, c, sink.ctx.currentTime);
}

/** A cue that another one just now already stands for stays quiet (a window closing after a purchase). */
const QUIET_MS = 150;
export function cueIfQuiet(c: Cue) {
    if (performance.now() - lastCueAt > QUIET_MS) cue(c);
}

/**
 * Every button on the page layer sounds when pressed: a plain tap, unless what it did played its own cue
 * (a window opening, a tab, a purchase). A press on a button that can't be pressed now knocks; a switch
 * clicks on or off.
 */
export function soundThePage() {
    document.addEventListener(
        'click',
        (e) => {
            if (!(e.target as Element).closest('button')) return;
            const at = performance.now();
            setTimeout(() => {
                if (lastCueAt < at) cue('tap');
            });
        },
        { capture: true },
    );
    document.addEventListener('pointerdown', (e) => {
        if ((e.target as Element).closest('button')?.disabled) cue('denied');
    });
    document.addEventListener('change', (e) => {
        const box = e.target as HTMLInputElement;
        if (box.type === 'checkbox') cue(box.checked ? 'on' : 'off');
    });
}
