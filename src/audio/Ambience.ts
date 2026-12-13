// The tank's own sound under the music (docs/core-design.md「設定」: 環境音): water moving softly, and now and
// then a few bubbles rising. Made live on the Web Audio graph like the music, so it never loops audibly.
//
// A bubble rings at a pitch set by its size and slides up as it rises and shrinks (Minnaert; the model in
// Farnell, "Designing Sound", ch. 34 "Bubbles"): a short sine, gliding up, that dies away fast.

/**
 * The whole bed at full volume. Set by measuring an offline render (RMS over 20 s): at the default volumes it
 * sits about 9 dB under the music, which itself sits about 15 dB under a combo (Music.ts) — heard when the
 * room is quiet, gone under anything else.
 */
const AMBIENT_LEVEL = 0.28;
/** Bubbles are scheduled this far ahead; longer than a background tab's 1 s timer, so none are skipped. */
const LOOKAHEAD = 1.5;
const TICK_MS = 250;
const VOLUME_RAMP = 0.3;
const SILENT = 0.0001;

/**
 * The water: noise through a soft band, rising and falling with two slow swells that never line up. Low and
 * quiet, the bubbles are what is heard: noise left with its hiss reads as a fan or static, not water.
 */
const WATER = { seconds: 4, lowHz: 200, highHz: 650, gain: 0.3, swellHz: [0.09, 0.143], swellDepth: 0.4 };

/** Bubbles come in little runs: a pause, then one to a few close together. */
const BUBBLES = {
    pauseS: [1.2, 4.5],
    perRun: [1, 5],
    gapS: [0.05, 0.22],
    /** Small bubbles ring high, big ones low. */
    pitchHz: [520, 1500],
    /** How far the pitch slides up while it rings. */
    rise: [1.6, 2.4],
    lengthS: [0.035, 0.09],
    gain: [0.25, 0.6],
    /** Each one from its own spot in the tank, left to right. */
    spread: 0.7,
};

const between = (random: () => number, [lo, hi]: readonly number[]) => lo + random() * (hi - lo);

export class Ambience {
    private readonly out: GainNode;
    private readonly bubbleBus: GainNode;
    private water: AudioBufferSourceNode | null = null;
    private timer: ReturnType<typeof setInterval> | null = null;
    private nextRun = 0;
    private volume = 0;

    constructor(
        private readonly ctx: BaseAudioContext,
        destination: AudioNode,
        private readonly random: () => number = Math.random,
    ) {
        this.out = ctx.createGain();
        this.out.gain.value = 0;
        this.out.connect(destination);
        this.bubbleBus = ctx.createGain();
        this.bubbleBus.connect(this.out);
    }

    get playing() {
        return this.timer !== null;
    }

    /** 0..1, ramped so a slider drag doesn't click. */
    setVolume(volume: number) {
        this.volume = volume;
        const now = this.ctx.currentTime;
        this.out.gain.cancelScheduledValues(now);
        this.out.gain.setTargetAtTime(volume * AMBIENT_LEVEL, now, VOLUME_RAMP / 3);
    }

    start() {
        if (this.playing) return;
        this.startAt(this.ctx.currentTime + 0.1);
        this.timer = setInterval(() => this.scheduleUntil(this.ctx.currentTime + LOOKAHEAD), TICK_MS);
        this.scheduleUntil(this.ctx.currentTime + LOOKAHEAD);
    }

    /** Fades out, then lets the water go. */
    stop() {
        if (this.timer !== null) clearInterval(this.timer);
        this.timer = null;
        const now = this.ctx.currentTime;
        this.out.gain.cancelScheduledValues(now);
        this.out.gain.setTargetAtTime(0, now, VOLUME_RAMP / 3);
        this.water?.stop(now + VOLUME_RAMP * 2);
        this.water = null;
    }

    /** For offline rendering, and under start(): the water starts at `time`, the first bubbles a pause later. */
    startAt(time: number) {
        this.water = this.startWater(time);
        this.nextRun = time + between(this.random, BUBBLES.pauseS);
        this.setVolume(this.volume);
    }

    /** Schedules every run of bubbles that starts before `time`. */
    scheduleUntil(time: number) {
        while (this.nextRun < time) {
            let t = this.nextRun;
            const count = Math.round(between(this.random, BUBBLES.perRun));
            for (let i = 0; i < count; i++) {
                this.bubble(t);
                t += between(this.random, BUBBLES.gapS);
            }
            this.nextRun = t + between(this.random, BUBBLES.pauseS);
        }
    }

    private startWater(time: number) {
        const ctx = this.ctx;
        const length = Math.ceil(ctx.sampleRate * WATER.seconds);
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = this.random() * 2 - 1;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;

        const high = ctx.createBiquadFilter();
        high.type = 'highpass';
        high.frequency.value = WATER.lowHz;
        // Two lowpasses in a row cut the hiss off steeply.
        const lowpass = () => {
            const f = ctx.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.value = WATER.highHz;
            return f;
        };

        // The swell: a steady level, plus two slow waves added onto the gain.
        const swell = ctx.createGain();
        swell.gain.value = WATER.gain * (1 - WATER.swellDepth);
        for (const hz of WATER.swellHz) {
            const wave = ctx.createOscillator();
            wave.frequency.value = hz;
            const depth = ctx.createGain();
            depth.gain.value = (WATER.gain * WATER.swellDepth) / WATER.swellHz.length;
            wave.connect(depth).connect(swell.gain);
            wave.start(time);
        }
        source.connect(high).connect(lowpass()).connect(lowpass()).connect(swell).connect(this.out);
        source.start(time);
        return source;
    }

    private bubble(t: number) {
        const ctx = this.ctx;
        const pitch = between(this.random, BUBBLES.pitchHz);
        const length = between(this.random, BUBBLES.lengthS);
        const osc = ctx.createOscillator();
        osc.frequency.setValueAtTime(pitch, t);
        osc.frequency.exponentialRampToValueAtTime(pitch * between(this.random, BUBBLES.rise), t + length);
        const env = ctx.createGain();
        env.gain.setValueAtTime(SILENT, t);
        env.gain.exponentialRampToValueAtTime(between(this.random, BUBBLES.gain), t + 0.004);
        env.gain.exponentialRampToValueAtTime(SILENT, t + length);
        const pan = ctx.createStereoPanner();
        pan.pan.value = (this.random() * 2 - 1) * BUBBLES.spread;
        osc.connect(env).connect(pan).connect(this.bubbleBus);
        osc.start(t);
        osc.stop(t + length + 0.01);
    }
}
