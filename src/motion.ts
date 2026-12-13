// How things move between states, shared by the page layer (CSS, Web Animations) and the canvas (Phaser
// tweens), so a tab in the shop and a room in the hall change the same way. Numbers from Material motion.

/** Shared-axis transition, for moving between pages side by side (tabs, rooms): the new page slides this far, dp... */
export const SHARED_AXIS_SLIDE = 30;
/** ...over this long, fading in. */
export const SHARED_AXIS_MS = 300;
/** Material's standard easing (fast out, slow in), for the page layer. */
export const STANDARD_EASING_CSS = 'cubic-bezier(0.4, 0, 0.2, 1)';
/** The nearest Phaser ease to it, for the canvas. */
export const STANDARD_EASE = 'Cubic.easeOut';

// How long a line of text stays up. Timed for someone glancing at it for the first time, who did not know it
// was coming: slower than a subtitle reader expecting the next line.

/** Netflix's Traditional Chinese timed-text guide: at most 7 characters a second for children's programmes. */
const READ_CHARS_PER_S = 7;
/** Android's Toast.LENGTH_SHORT (2 s): the shortest any message is up. */
export const MESSAGE_MIN_MS = 2000;

/** Time to read `lines` once: never under a short toast, longer as the text grows. */
export function readMs(...lines: string[]) {
    const chars = lines.join('').replace(/\s/g, '').length;
    return Math.max(MESSAGE_MIN_MS, (chars * 1000) / READ_CHARS_PER_S);
}

/** The player asked their phone for less motion: slides and pops give way to a plain change. */
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
