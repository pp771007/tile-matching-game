// How a finger is read: when a press stops being a tap and becomes a sideways page drag, how fast it was
// going when it let go, which page the drag lands on and how long the page takes to settle. Every page
// in the game that turns by finger (the tanks, the shop's and the drawer's tabs, the hall's rooms) reads
// it the same way through PageDrag. The numbers are Android's own (ViewConfiguration, ViewPager,
// VelocityTracker), which phone players' hands already know; CSS px stand in for dp.

/** A press that wanders less than this is still a tap (ViewConfiguration TOUCH_SLOP, 8dp). */
export const TOUCH_SLOP = 8;
/** A press becomes a page drag once it has gone this far sideways (paging touch slop: twice TOUCH_SLOP). */
export const PAGING_SLOP = TOUCH_SLOP * 2;
/** A fling turns the page when it has gone at least this far (ViewPager MIN_DISTANCE_FOR_FLING, 25dp)... */
export const FLING_DISTANCE = 25;
/** ...and is moving at least this fast when it lets go, px per ms (ViewPager MIN_FLING_VELOCITY, 400dp/s). */
export const FLING_VELOCITY = 0.4;
/** Without a fling, a drag turns the page once it covers this share of it (ViewPager determineTargetPage). */
export const TURN_SHARE = 0.6;
/** Velocity is read over the last this many ms of the drag (VelocityTracker's horizon). */
const VELOCITY_HORIZON_MS = 100;
/** The longest a page takes to settle (ViewPager MAX_SETTLE_DURATION). */
const MAX_SETTLE_MS = 600;
/** Without a fling, a page settles in this many ms per page it travels, plus one (ViewPager smoothScrollTo). */
const SETTLE_MS_PER_PAGE = 100;
/** With a fling, the settle takes this many times as long as the fling would cover the distance. */
const SETTLE_FLING_FACTOR = 4;
/** The settle's easing: ViewPager's interpolator, t => (t - 1)^5 + 1. */
export const SETTLE_EASE = 'Quint.easeOut';

/** One step through a row of pages: 1 to the next (it comes in from the right), -1 to the one before. */
export type Step = 1 | -1;

/** `index` moved one `step` through `count` pages that go round: past the last is the first. */
export function stepRound(index: number, step: Step, count: number): number {
    return (index + step + count) % count;
}

/**
 * Where a let-go drag lands. `offset`: how far the page has been dragged (negative: to the left, the
 * next page showing); `travelled`: how far the finger went sideways; `velocity`: px per ms at let-go.
 * A fling goes its own way between the two pages on screen; a slow drag turns only past TURN_SHARE.
 */
export function pageStep(offset: number, width: number, velocity: number, travelled: number): Step | 0 {
    const showing: Step = offset < 0 ? 1 : -1;
    if (travelled > FLING_DISTANCE && Math.abs(velocity) > FLING_VELOCITY) {
        const toward: Step = velocity < 0 ? 1 : -1;
        return toward === showing ? toward : 0;
    }
    return Math.abs(offset) >= TURN_SHARE * width ? showing : 0;
}

/** ms for a page to travel `distance` px of its `width` to rest, after a let-go at `velocity` px per ms (0: none). */
export function settleMs(distance: number, width: number, velocity: number): number {
    const half = width / 2;
    // ViewPager.distanceInfluenceForSnapDuration: a short settle doesn't crawl, a long one doesn't drag on.
    const share = Math.min(1, Math.abs(distance) / width);
    const influence = Math.sin((share - 0.5) * 0.3 * (Math.PI / 2));
    const travel = half + half * influence;
    const speed = Math.abs(velocity);
    const ms = speed > 0 ? (SETTLE_FLING_FACTOR * travel) / speed : (Math.abs(distance) / width + 1) * SETTLE_MS_PER_PAGE;
    return Math.min(ms, MAX_SETTLE_MS);
}

/** How fast the finger moves sideways, from where it was over the last VELOCITY_HORIZON_MS. */
class VelocityTracker {
    private readonly samples: { t: number; x: number }[] = [];

    add(t: number, x: number) {
        this.samples.push({ t, x });
        while (this.samples.length > 2 && t - this.samples[0].t > VELOCITY_HORIZON_MS) this.samples.shift();
    }

    /** px per ms; 0 until two samples are apart in time. */
    get velocity(): number {
        const first = this.samples[0];
        const last = this.samples[this.samples.length - 1];
        const dt = last.t - first.t;
        return dt > 0 ? (last.x - first.x) / dt : 0;
    }
}

/**
 * One press on something whose pages turn by finger, from down to up, in CSS px and ms. Until it has
 * gone TOUCH_SLOP it may still be a tap; once it goes PAGING_SLOP mostly sideways it drags the page;
 * if it goes PAGING_SLOP up or down first, it is left alone (a list scrolling, a drag on the board).
 */
export class PageDrag {
    private axis: 'none' | 'x' | 'y' = 'none';
    private wandered = false;
    /** Which way the drag first went: the page starts moving only past the slop, so it doesn't jump. */
    private slopSign = 0;
    private dx = 0;
    private readonly tracker = new VelocityTracker();

    constructor(
        private readonly startX: number,
        private readonly startY: number,
        t: number,
    ) {
        this.tracker.add(t, startX);
    }

    /** The page's offset now, or null while this press isn't a sideways drag. */
    move(x: number, y: number, t: number): number | null {
        this.dx = x - this.startX;
        const dy = y - this.startY;
        this.tracker.add(t, x);
        if (Math.hypot(this.dx, dy) > TOUCH_SLOP) this.wandered = true;
        if (this.axis === 'none') {
            if (Math.abs(this.dx) > PAGING_SLOP && Math.abs(this.dx) > Math.abs(dy)) {
                this.axis = 'x';
                this.slopSign = Math.sign(this.dx);
            } else if (Math.abs(dy) > PAGING_SLOP) this.axis = 'y';
        }
        return this.offset;
    }

    get offset(): number | null {
        return this.axis === 'x' ? this.dx - this.slopSign * PAGING_SLOP : null;
    }

    /** Still a tap: the finger stayed put. */
    get isTap(): boolean {
        return !this.wandered;
    }

    get dragging(): boolean {
        return this.axis === 'x';
    }

    get velocity(): number {
        return this.tracker.velocity;
    }

    /**
     * Where the page lands as the finger lets go at `x`: a step, or 0 to spring back (also when it never
     * dragged). The let-go itself is no sample of speed (Android's VelocityTracker skips ACTION_UP too):
     * it reports where the finger last was, and a lift a moment after the last move would read as a stop.
     */
    end(x: number, width: number): Step | 0 {
        if (this.axis !== 'x') return 0;
        this.dx = x - this.startX;
        return pageStep(this.offset!, width, this.velocity, Math.abs(this.dx));
    }
}
