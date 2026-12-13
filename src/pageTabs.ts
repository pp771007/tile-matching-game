// Tabs on the page layer (the shop's) turn by finger too, read the same way as the tank (core/gesture.ts):
// a swipe left on the list goes to the tab after, right to the one before. The tabs don't go round, as
// tabs in phone apps don't. A new tab's list comes in along the way the tabs moved.

import { PageDrag, type Step } from './core/gesture';
import { SHARED_AXIS_MS, SHARED_AXIS_SLIDE, STANDARD_EASING_CSS, reducedMotion } from './motion';

/** The tab marked selected among `tabs`. */
const selectedIndex = (tabs: HTMLElement[]) => tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');

/** A swipe on `area` presses the tab beside the selected one in `tabs()`. */
export function swipeTabs(area: HTMLElement, tabs: () => HTMLElement[]) {
    let drag: PageDrag | null = null;
    // A swipe that begins and ends on one card would also click it: the click after a swipe goes nowhere.
    const swallow = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
    };
    area.addEventListener('pointerdown', (e) => {
        drag = e.isPrimary ? new PageDrag(e.clientX, e.clientY, e.timeStamp) : null;
    });
    area.addEventListener('pointermove', (e) => drag?.move(e.clientX, e.clientY, e.timeStamp));
    area.addEventListener('pointercancel', () => (drag = null));
    area.addEventListener('pointerup', (e) => {
        const d = drag;
        drag = null;
        if (!d?.dragging) return;
        area.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => area.removeEventListener('click', swallow, { capture: true }));
        const step = d.end(e.clientX, area.clientWidth);
        if (step === 0) return;
        const list = tabs();
        list[selectedIndex(list) + step]?.click();
    });
}

/** `el`'s new contents come in from the side of `step` (1: the tab after, from the right). */
export function pageIn(el: HTMLElement, step: Step) {
    if (reducedMotion()) return;
    el.animate([{ transform: `translateX(${step * SHARED_AXIS_SLIDE}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], {
        duration: SHARED_AXIS_MS,
        easing: STANDARD_EASING_CSS,
    });
}

/** Which way the tabs moved from `from` to `to` among `tabs`, or null if they didn't. */
export function tabStep(tabs: HTMLElement[], from: HTMLElement | undefined, to: HTMLElement): Step | null {
    const a = from ? tabs.indexOf(from) : -1;
    const b = tabs.indexOf(to);
    return a < 0 || a === b ? null : b > a ? 1 : -1;
}
