// Gentle background music, made live on the Web Audio graph instead of played
// from a file: rolled harp chords over the IV–V–iii–vi progression, a bass note, and a
// sparse music-box melody on the pentatonic scale, all through a long reverb.
// Nothing to download, works offline, and it never repeats exactly.

const BPM = 72;
const BEAT = 60 / BPM;
const BEATS_PER_CHORD = 8;
const STEPS_PER_BEAT = 2;
/** The whole mix at full volume. Kept well under the sound effects: the music is a backdrop to combos. */
// At the default music volume this sits about 15 dB under a combo sound, and still 10 dB under at full volume.
const MUSIC_LEVEL = 0.8;
/** Notes are scheduled this far ahead of the audio clock, so a late timer never leaves a gap. */
const LOOKAHEAD = 0.6;
const TICK_MS = 150;
const VOLUME_RAMP = 0.3;
const SILENT = 0.0001;

/** MIDI note numbers. Fmaj7, G6, Em7, Am7. */
const CHORDS: readonly { root: number; tones: readonly number[] }[] = [
    { root: 41, tones: [53, 57, 60, 64] },
    { root: 43, tones: [55, 59, 62, 64] },
    { root: 40, tones: [52, 55, 59, 62] },
    { root: 45, tones: [57, 60, 64, 67] },
];
/** C major pentatonic, C5 to C6. */
const MELODY_SCALE = [72, 74, 76, 79, 81, 84];

// Nothing is held: every note is plucked and dies away. A chord held for seconds (and a low sine
// held under it) is heard as a constant hum, however soft; chords an octave above where they are
// written keep the mix clear of the low end.
const VOICING_UP = 12;
/** Each chord is rolled upward at these beats of its bar, one note after another. */
const ROLL_BEATS = [0, 4];
const ROLL_GAP = 0.12;
const HARP_GAIN = 0.11;
const HARP_DECAY = 2.4;
const BASS_GAIN = 0.08;
const BASS_BEATS = 2;
const BELL_GAIN = 0.07;
const BELL_DECAY = 1.8;
/** Chance of a melody note on a downbeat / an offbeat; the last bar of every two chords mostly rests. */
const NOTE_CHANCE_DOWNBEAT = 0.45;
const NOTE_CHANCE_OFFBEAT = 0.2;
const NOTE_CHANCE_RESTING = 0.08;

const LOWPASS_HZ = 2200;
const DRY = 0.75;
const WET = 0.55;
const REVERB_SECONDS = 3.5;

const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export class Music {
    private readonly out: GainNode;
    private readonly bus: GainNode;
    private volume = 0;
    private timer: ReturnType<typeof setInterval> | null = null;
    private nextStep = 0;
    private step = 0;
    private melody = 2;

    constructor(
        private readonly ctx: BaseAudioContext,
        destination: AudioNode,
        private readonly random: () => number = Math.random,
    ) {
        this.out = ctx.createGain();
        this.out.gain.value = 0;
        this.out.connect(destination);

        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = LOWPASS_HZ;
        const dry = ctx.createGain();
        dry.gain.value = DRY;
        const wet = ctx.createGain();
        wet.gain.value = WET;
        const reverb = ctx.createConvolver();
        reverb.buffer = this.impulse();

        this.bus = ctx.createGain();
        this.bus.connect(lowpass);
        lowpass.connect(dry).connect(this.out);
        lowpass.connect(reverb).connect(wet).connect(this.out);
    }

    /** 0..1, ramped so a slider drag doesn't click. */
    setVolume(volume: number) {
        this.volume = volume;
        const now = this.ctx.currentTime;
        this.out.gain.cancelScheduledValues(now);
        this.out.gain.setTargetAtTime(volume * MUSIC_LEVEL, now, VOLUME_RAMP / 3);
    }

    get playing() {
        return this.timer !== null;
    }

    start() {
        if (this.playing) return;
        this.nextStep = this.ctx.currentTime + 0.1;
        this.timer = setInterval(() => this.scheduleUntil(this.ctx.currentTime + LOOKAHEAD), TICK_MS);
        this.scheduleUntil(this.ctx.currentTime + LOOKAHEAD);
        this.setVolume(this.volume);
    }

    /** Fades out; notes already scheduled ring out under the fade. */
    stop() {
        if (this.timer !== null) clearInterval(this.timer);
        this.timer = null;
        const now = this.ctx.currentTime;
        this.out.gain.cancelScheduledValues(now);
        this.out.gain.setTargetAtTime(0, now, VOLUME_RAMP / 3);
    }

    /** Schedules every step that starts before `time`. Also used directly to render offline. */
    scheduleUntil(time: number) {
        const stepLength = BEAT / STEPS_PER_BEAT;
        const stepsPerChord = BEATS_PER_CHORD * STEPS_PER_BEAT;
        while (this.nextStep < time) {
            const t = this.nextStep;
            const inChord = this.step % stepsPerChord;
            const chord = CHORDS[Math.floor(this.step / stepsPerChord) % CHORDS.length];
            if (ROLL_BEATS.some((beat) => inChord === beat * STEPS_PER_BEAT)) this.roll(chord.tones, t);
            if (inChord % (STEPS_PER_BEAT * 4) === 0) this.bass(chord.root, t);
            this.maybeMelody(chord.tones, inChord, t);
            this.step++;
            this.nextStep += stepLength;
        }
    }

    /** For offline rendering: start the clock at `time` without a timer. */
    startAt(time: number) {
        this.nextStep = time;
        this.setVolume(this.volume);
    }

    /** A harp-like roll up the chord: each note plucked a moment after the last, all fading away. */
    private roll(tones: readonly number[], t: number) {
        tones.forEach((note, i) => {
            const start = t + i * ROLL_GAP;
            const osc = this.ctx.createOscillator();
            osc.frequency.value = frequency(note + VOICING_UP);
            const gain = this.ctx.createGain();
            gain.gain.setValueAtTime(0, start);
            gain.gain.linearRampToValueAtTime(HARP_GAIN, start + 0.01);
            gain.gain.exponentialRampToValueAtTime(SILENT, start + HARP_DECAY);
            osc.connect(gain).connect(this.bus);
            osc.start(start);
            osc.stop(start + HARP_DECAY + 0.1);
        });
    }

    private bass(root: number, t: number) {
        const length = BEAT * BASS_BEATS;
        const osc = this.ctx.createOscillator();
        osc.frequency.value = frequency(root + VOICING_UP);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(BASS_GAIN, t + 0.05);
        gain.gain.exponentialRampToValueAtTime(SILENT, t + length);
        osc.connect(gain).connect(this.bus);
        osc.start(t);
        osc.stop(t + length + 0.1);
    }

    private maybeMelody(chordTones: readonly number[], inChord: number, t: number) {
        const stepsPerChord = BEATS_PER_CHORD * STEPS_PER_BEAT;
        const resting = Math.floor(this.step / stepsPerChord) % 2 === 1 && inChord >= stepsPerChord / 2;
        const chance = resting ? NOTE_CHANCE_RESTING : inChord % STEPS_PER_BEAT === 0 ? NOTE_CHANCE_DOWNBEAT : NOTE_CHANCE_OFFBEAT;
        if (this.random() >= chance) return;

        // A small random walk on the scale, leaning towards notes of the chord.
        const pitchClasses = new Set(chordTones.map((n) => n % 12));
        let next = this.melody;
        for (let tries = 0; tries < 3; tries++) {
            const move = Math.floor(this.random() * 5) - 2;
            next = Math.min(MELODY_SCALE.length - 1, Math.max(0, this.melody + move));
            if (pitchClasses.has(MELODY_SCALE[next] % 12)) break;
        }
        this.melody = next;
        this.bell(MELODY_SCALE[next], t);
    }

    /** Music box: a sine with a faint, faster-fading octave. */
    private bell(note: number, t: number) {
        const pan = this.ctx.createStereoPanner();
        pan.pan.value = (this.random() - 0.5) * 0.6;
        pan.connect(this.bus);
        for (const [multiple, level, decay] of [[1, 1, BELL_DECAY], [2, 0.25, BELL_DECAY / 3]] as const) {
            const osc = this.ctx.createOscillator();
            osc.frequency.value = frequency(note) * multiple;
            const gain = this.ctx.createGain();
            gain.gain.setValueAtTime(0, t);
            gain.gain.linearRampToValueAtTime(BELL_GAIN * level, t + 0.008);
            gain.gain.exponentialRampToValueAtTime(SILENT, t + decay);
            osc.connect(gain).connect(pan);
            osc.start(t);
            osc.stop(t + decay + 0.1);
        }
    }

    /** A long, soft room: stereo noise fading away. */
    private impulse() {
        const rate = this.ctx.sampleRate;
        const length = Math.floor(rate * REVERB_SECONDS);
        const buffer = this.ctx.createBuffer(2, length, rate);
        for (let channel = 0; channel < 2; channel++) {
            const data = buffer.getChannelData(channel);
            for (let i = 0; i < length; i++) data[i] = (this.random() * 2 - 1) * (1 - i / length) ** 3;
        }
        return buffer;
    }
}
