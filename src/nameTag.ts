// A fish's name tag (docs/core-design.md「看魚」): tapped, a fish shows its name and a line about it in a speech
// bubble that follows it round the tank for a few seconds. On the page layer like the tutorial's line, in the same
// bubble (.speech in style.css).

import type { Species } from './core/content';
import { shownUiScale } from './screenSplit';
import { byId } from './ui';

/**
 * How long the tag stays (docs/core-design.md「起始數值」): a name and a line of about 12 characters, read by
 * someone seeing it for the first time.
 */
const NAME_TAG_MS = 4000;
/** CSS px at phone size between the fish and the tail's tip, and kept clear of the tank's edges. */
const GAP = 4;
const EDGE = 6;
/** The tail's height under the bubble (.speech::after), less the 2 px it reaches into it. */
const TAIL = 20;
/** The fade out (.name-tag.leaving in style.css). */
const LEAVE_MS = 150;

/** Where the fish is and where it may be shown, in page px. */
export interface TagAnchor {
    x: number;
    top: number;
    bottom: number;
    tank: { left: number; top: number; right: number; bottom: number };
}

export class NameTag {
    private readonly el = byId('nameTag');
    private readonly name = byId('nameTagName');
    private readonly about = byId('nameTagAbout');
    private anchor: (() => TagAnchor | null) | null = null;
    private species: Species | null = null;
    private until = 0;
    private frame = 0;
    private below = false;
    private leaving: ReturnType<typeof setTimeout> | null = null;

    /** Shows `species`' tag over the fish `anchor` follows; the same fish again starts its time over. */
    show(species: Species, anchor: () => TagAnchor | null) {
        const same = this.species === species && !this.el.hidden && this.leaving === null;
        this.cancelLeave();
        this.species = species;
        this.anchor = anchor;
        this.until = performance.now() + NAME_TAG_MS;
        if (!same) {
            this.name.textContent = species.name;
            this.about.textContent = species.about;
            // Hidden then shown again, so the bubble pops in anew for another fish.
            this.el.hidden = true;
            void this.el.offsetWidth;
            this.el.hidden = false;
            this.below = false;
        }
        cancelAnimationFrame(this.frame);
        this.follow();
    }

    /** Gone at once: the tank slid away, the drawer or the hall came up. */
    hide() {
        cancelAnimationFrame(this.frame);
        this.cancelLeave();
        this.el.hidden = true;
        this.anchor = null;
        this.species = null;
    }

    private cancelLeave() {
        if (this.leaving !== null) clearTimeout(this.leaving);
        this.leaving = null;
        this.el.classList.remove('leaving');
    }

    private follow = () => {
        const at = this.anchor?.();
        if (!at) {
            this.hide();
            return;
        }
        if (performance.now() >= this.until) {
            this.el.classList.add('leaving');
            this.leaving = setTimeout(() => this.hide(), LEAVE_MS);
            return;
        }
        this.place(at);
        this.frame = requestAnimationFrame(this.follow);
    };

    /**
     * Above the fish with the tail down; below it when there is no room above (a fish near the surface). The
     * bubble keeps inside the tank, and the tail swings to stay on the fish.
     */
    private place(at: TagAnchor) {
        const z = shownUiScale();
        const box = this.el.getBoundingClientRect();
        const reach = box.height + (TAIL + GAP) * z;
        const roomAbove = at.top - reach >= at.tank.top + EDGE * z;
        const roomBelow = at.bottom + reach <= at.tank.bottom - EDGE * z;
        if (this.below ? !roomBelow && roomAbove : !roomAbove && roomBelow) this.below = !this.below;
        const half = box.width / 2;
        const lo = at.tank.left + EDGE * z + half;
        const hi = at.tank.right - EDGE * z - half;
        const centre = lo > hi ? (at.tank.left + at.tank.right) / 2 : Math.min(Math.max(at.x, lo), hi);
        const st = this.el.style;
        st.left = `${centre / z}px`;
        st.setProperty('--tail-dx', `${(at.x - centre) / z}px`);
        if (this.below) {
            // A fish up among the coin plate and the level ring: the tag stays under them, the tail reaching up.
            st.bottom = '';
            st.top = `${Math.max(at.bottom / z + GAP, at.tank.top / z + EDGE) + TAIL}px`;
        } else {
            st.top = '';
            st.bottom = `${(window.innerHeight - at.top) / z + TAIL + GAP}px`;
        }
        this.el.classList.toggle('tail-down', !this.below);
        this.el.classList.toggle('tail-up', this.below);
    }
}
