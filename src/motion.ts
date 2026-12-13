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

/** The player asked their phone for less motion: slides and pops give way to a plain change. */
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
