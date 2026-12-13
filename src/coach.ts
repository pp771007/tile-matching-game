// The tutorial's coach marks (docs/core-design.md「新手教學」): the page dims except one spot, an arrow
// shows what to do there, one line says it, and "略過" waits under the left buttons. Works like driver.js: the
// shade is an SVG path with a hole cut out (even-odd fill), so taps on the dimmed part stop at the shade and
// taps in the hole reach whatever is under it, canvas or button alike. Everything here is CSS px.

import { shownUiScale } from './screenSplit';

export interface Point {
    x: number;
    y: number;
}

export interface Spot extends Point {
    w: number;
    h: number;
}

/** When a drag demo does what, in ms from its start: the orbs keep in step with the arrow. */
export interface DragTimeline {
    /** The arrow has pressed and starts moving. */
    lift: number;
    /** Each cell of the path. */
    step: number;
    /** The arrow is at the path's end. */
    land: number;
    /** The orbs go back to where they are, for the next pass. */
    reset: number;
}

/**
 * A drag to show, from the board as it is now: its path (the held orb starts at the first point), the orbs it
 * lines up with to light within the spot (their centres and the cell size), and the orbs' side of it.
 */
export interface DragDemo {
    path: Point[];
    focus?: { partners: Point[]; size: number };
    /** Posed every frame from the arrow's clock, t in ms. */
    orbs?: { pose(t: number, at: DragTimeline): void; reset(): void };
}

/** What the arrow does: taps one point, or drags along a path that is asked for again on every loop. */
export type ArrowMove = { kind: 'tap'; at: Point } | { kind: 'drag'; demo: () => DragDemo };

export interface CoachMark {
    /** The lit part; null dims nothing, for a step that uses the whole screen. */
    spot: Spot | null;
    line: string;
    arrow: ArrowMove | null;
}

/** A lit orb's circle, as a share of the cell: neighbours' circles overlap, so a path lights as one shape. */
const FOCUS_RADIUS = 0.56;
/** Room around the spot, and its corners. */
const SPOT_PAD = 6;
const SPOT_RADIUS = 18;
/** Gap between the spot and the line of text. */
const LINE_GAP = 14;
/** Where the arrow's point is in its picture, as shares of its width and height. */
const TIP = { x: 0.5, y: 0.02 };
/**
 * Arrow timeline, ms. Each move sits in Material 3's motion durations for its size: a step of one cell and
 * the press are short moves (medium 250–400 ms), slow enough for a first-time player to follow.
 */
const TAP_MS = 1100;
const DRAG_STEP_MS = 380;
const DRAG_HOLD_MS = 260;
/** The three in a line stay in sight before the orbs go back: the drag's whole point. */
const DRAG_SHOW_MS = 700;
const DRAG_REST_MS = 700;
/**
 * The arrow leans in from the side, so it covers neither the button's label under the icon nor the name
 * under a card's picture; on a drag it still says "this one", and the way to go is shown by its moving
 * (pointing straight up would read as "up"). Degrees from upright.
 */
const TILT_DEG = 50;
/** 略過 sits under the column of buttons on the left, clear of the coin counter and the level ring. */
const SKIP_GAP = 10;

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Coach {
    private readonly root = byId('coach');
    private readonly shade = document.getElementById('coachShadePath') as unknown as SVGPathElement;
    private readonly ring = byId('coachRing');
    private readonly arrow = byId('coachArrow');
    private readonly line = byId('coachLine');
    private readonly skip = byId('coachSkip');
    private readonly focus = document.getElementById('coachFocus') as unknown as SVGRectElement;
    private readonly focusArea = document.getElementById('coachFocusArea') as unknown as SVGRectElement;
    private readonly focusHoles = document.getElementById('coachFocusHoles') as unknown as SVGGElement;
    /** The light on the held orb, which goes along with it. */
    private readonly focusHeld = document.getElementById('coachFocusHeld') as unknown as SVGCircleElement;
    private mark: CoachMark | null = null;
    /** The lit spot with its room, or null. */
    private spot: Spot | null = null;
    private loop: Animation | null = null;
    private heldLoop: Animation | null = null;
    private frame = 0;
    /** The orbs of the drag being shown, moved until reset. */
    private orbs: DragDemo['orbs'] | null = null;
    /** A finger is on the spot: the demo steps aside until it lifts. */
    private held = false;

    constructor(onSkip: () => void) {
        byId('coachSkip').addEventListener('click', onSkip);
        window.addEventListener('resize', () => this.mark && this.show(this.mark));
        // Captured, so the game's own handlers cannot keep it from being seen.
        window.addEventListener('pointerdown', (e) => this.press(e), true);
        for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => this.release(), true);
    }

    /** The player drags in the spot themselves: the arrow and the light would only be in the way, and soon wrong. */
    private press(e: PointerEvent) {
        const s = this.spot;
        if (this.mark?.arrow?.kind !== 'drag' || !s) return;
        if (e.clientX < s.x || e.clientX > s.x + s.w || e.clientY < s.y || e.clientY > s.y + s.h) return;
        this.held = true;
        this.stop();
        this.arrow.hidden = true;
        this.light(null);
    }

    /** Back after a rest, on the board as the player left it. */
    private release() {
        const move = this.mark?.arrow;
        if (!this.held || !move) return;
        this.held = false;
        this.loop = this.arrow.animate([{ opacity: 0 }, { opacity: 0 }], { duration: DRAG_REST_MS });
        this.loop.onfinish = () => this.play(move);
    }

    /** Dims the spot but for the held orb and its partners; null takes the dim away. */
    private light(demo: DragDemo | null) {
        const s = this.spot;
        const focus = demo?.focus;
        if (!demo || !focus || !s || demo.path.length === 0) {
            this.focus.style.display = 'none';
            return;
        }
        for (const rect of [this.focus, this.focusArea]) {
            for (const [k, v] of Object.entries({ x: s.x, y: s.y, width: s.w, height: s.h, rx: SPOT_RADIUS })) rect.setAttribute(k, String(v));
        }
        const r = focus.size * FOCUS_RADIUS;
        const held = demo.path[0];
        for (const [k, v] of Object.entries({ cx: held.x, cy: held.y, r })) this.focusHeld.setAttribute(k, String(v));
        this.focusHoles.innerHTML = focus.partners.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${r}"/>`).join('');
        this.focus.style.display = '';
    }

    show(mark: CoachMark) {
        this.mark = mark;
        this.root.hidden = false;
        this.root.classList.toggle('open', mark.spot !== null);
        const { innerWidth: w, innerHeight: h } = window;
        const s = mark.spot && padded(mark.spot);
        this.spot = s;
        this.held = false;
        this.shade.setAttribute('d', s ? `M0 0H${w}V${h}H0Z${roundedRect(s)}` : '');
        Object.assign(this.ring.style, s ? { display: 'block', left: `${s.x}px`, top: `${s.y}px`, width: `${s.w}px`, height: `${s.h}px` } : { display: 'none' });

        this.line.replaceChildren(...lineParts(mark.line));
        this.line.hidden = mark.line === '';
        this.placeLine(s);
        this.placeSkip();
        this.home();
        this.play(mark.arrow);
    }

    /** Zoomed by the interface scale, which zooms its offsets too: page px are divided by it. */
    private placeSkip() {
        const s = shownUiScale();
        const column = byId('hudLeft').getBoundingClientRect();
        Object.assign(this.skip.style, { top: `${column.bottom / s + SKIP_GAP}px`, left: `${column.left / s}px` });
    }

    hide() {
        this.mark = null;
        this.spot = null;
        this.light(null);
        this.stop();
        this.home();
        this.root.hidden = true;
    }

    /**
     * The arrow taps a button inside an open window, which sits above the page's own layers: it moves into
     * the card that holds the button, so it scrolls with it.
     */
    tapInside(card: HTMLElement, button: HTMLElement) {
        this.mark = null;
        this.spot = null;
        this.light(null);
        this.root.hidden = true;
        card.append(this.arrow);
        this.arrow.classList.add('in-card');
        const c = card.getBoundingClientRect();
        const b = button.getBoundingClientRect();
        this.play({ kind: 'tap', at: { x: b.left - c.left + b.width * 0.6, y: b.top - c.top + b.height * 0.55 } });
    }

    /** A point of the arrow's own layer on the screen: it may sit in a card. */
    private screenX(x: number) {
        return this.arrow.parentElement === this.root ? x : x + this.arrow.parentElement!.getBoundingClientRect().left;
    }

    private home() {
        if (this.arrow.parentElement !== this.root) this.root.append(this.arrow);
        this.arrow.classList.remove('in-card');
    }

    /** Above the spot when it is in the lower half, below it otherwise; mid screen with no spot. */
    private placeLine(s: Spot | null) {
        const st = this.line.style;
        const z = shownUiScale();
        st.top = st.bottom = '';
        const above = s !== null && s.y + s.h / 2 > window.innerHeight / 2;
        if (!s) st.top = '40%';
        else if (above) st.bottom = `${(window.innerHeight - s.y) / z + LINE_GAP}px`;
        else st.top = `${(s.y + s.h) / z + LINE_GAP}px`;
        // The tail points at the spot: the bubble is centred on the screen, so it goes off centre by as much.
        this.line.classList.toggle('tail-down', s !== null && above);
        this.line.classList.toggle('tail-up', s !== null && !above);
        if (s) st.setProperty('--tail-dx', `${(s.x + s.w / 2 - window.innerWidth / 2) / z}px`);
    }

    private stop() {
        this.loop?.cancel();
        this.loop = null;
        this.heldLoop?.cancel();
        this.heldLoop = null;
        cancelAnimationFrame(this.frame);
        this.orbs?.reset();
        this.orbs = null;
    }

    private play(move: ArrowMove | null) {
        this.stop();
        this.arrow.hidden = move === null;
        // Asked once a loop: the board changes after every move.
        const demo = move?.kind === 'drag' ? move.demo() : null;
        this.light(demo);
        if (!move) return;
        const w = this.arrow.offsetWidth;
        const h = this.arrow.offsetHeight;
        // The arrow reaches in from the side with more room, so it is never cut off at the screen's edge.
        const first = move.kind === 'tap' ? move.at : demo!.path[0];
        const targetOnRight = first !== undefined && this.screenX(first.x) > window.innerWidth / 2;
        const tilt = targetOnRight ? TILT_DEG : -TILT_DEG;
        const at = (p: Point, scale = 1) => `translate(${p.x - TIP.x * w}px, ${p.y - TIP.y * h}px) rotate(${tilt}deg) scale(${scale})`;
        this.arrow.style.transformOrigin = `${TIP.x * 100}% ${TIP.y * 100}%`;
        if (move.kind === 'tap') {
            const off = { x: move.at.x + (targetOnRight ? -1 : 1) * w * 0.35, y: move.at.y + h * 0.15 };
            this.loop = this.arrow.animate(
                [
                    { transform: at(off), opacity: 1 },
                    { transform: at(move.at), offset: 0.35 },
                    { transform: at(move.at, 0.86), offset: 0.5 },
                    { transform: at(move.at), offset: 0.62 },
                    { transform: at(off), opacity: 1 },
                ],
                { duration: TAP_MS, iterations: Infinity, easing: 'ease-in-out' },
            );
            return;
        }
        // One pass along the path, then a new demo.
        const path = demo!.path;
        if (path.length < 2) {
            this.arrow.hidden = true;
            this.loop = this.arrow.animate([{ opacity: 0 }, { opacity: 0 }], { duration: DRAG_REST_MS });
            this.loop.onfinish = () => this.play(move);
            return;
        }
        const lift = DRAG_HOLD_MS;
        const land = lift + (path.length - 1) * DRAG_STEP_MS;
        const reset = land + DRAG_HOLD_MS + DRAG_SHOW_MS;
        const total = reset + DRAG_REST_MS;
        const when = (ms: number) => ms / total;
        const stepAt = (i: number) => when(lift + i * DRAG_STEP_MS);
        const end = path.at(-1)!;
        // The arrow lets go and fades, leaving the line of three in sight.
        const frames: Keyframe[] = [
            { transform: at(path[0]), opacity: 0, offset: 0 },
            { transform: at(path[0]), opacity: 1, offset: when(lift * 0.5) },
            { transform: at(path[0], 0.86), opacity: 1, offset: when(lift) },
            ...path.slice(1).map((p, i) => ({ transform: at(p, 0.86), opacity: 1, offset: stepAt(i + 1) })),
            { transform: at(end), opacity: 1, offset: when(land + DRAG_HOLD_MS) },
            { transform: at(end), opacity: 0, offset: when(land + DRAG_HOLD_MS + DRAG_SHOW_MS * 0.5) },
            { transform: at(end), opacity: 0, offset: 1 },
        ];
        this.loop = this.arrow.animate(frames, { duration: total, easing: 'linear' });
        this.loop.onfinish = () => this.play(move);
        // The held orb's light goes with it, and back with it.
        const by = (p: Point) => `translate(${p.x - path[0].x}px, ${p.y - path[0].y}px)`;
        this.heldLoop = this.focusHeld.animate(
            [
                { transform: by(path[0]), offset: 0 },
                { transform: by(path[0]), offset: when(lift) },
                ...path.slice(1).map((p, i) => ({ transform: by(p), offset: stepAt(i + 1) })),
                { transform: by(end), offset: when(reset) },
                { transform: by(path[0]), offset: when(reset) },
                { transform: by(path[0]), offset: 1 },
            ],
            { duration: total, easing: 'linear' },
        );
        const orbs = demo!.orbs;
        if (!orbs) return;
        this.orbs = orbs;
        const loop = this.loop;
        const timeline = { lift, step: DRAG_STEP_MS, land, reset };
        const pose = () => {
            orbs.pose(Number(loop.currentTime ?? 0), timeline);
            this.frame = requestAnimationFrame(pose);
        };
        pose();
    }
}

/** A line's text, with a button's name in 「」 made a gold plate (the brackets give way to the plate). */
function lineParts(line: string): Node[] {
    return line.split(/「(.+?)」/).map((part, i) => {
        if (i % 2 === 0) return document.createTextNode(part);
        const key = document.createElement('span');
        key.className = 'coach-key';
        key.textContent = part;
        return key;
    });
}

const padded = (s: Spot): Spot => ({ x: s.x - SPOT_PAD, y: s.y - SPOT_PAD, w: s.w + 2 * SPOT_PAD, h: s.h + 2 * SPOT_PAD });

function roundedRect({ x, y, w, h }: Spot) {
    const r = Math.min(SPOT_RADIUS, w / 2, h / 2);
    return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}
