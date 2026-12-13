// The new-player tutorial (docs/core-design.md「新手教學」): an empty tank, then one step at a time, each
// lighting what to use with an arrow and one line: drag orbs; the feed falls and the first fish comes to
// eat it; more gifts; place a decoration; open the shop. "略過" hands over every gift at once.

import { Coach, type CoachMark, type DragDemo, type Point, type Spot } from './coach';
import { STARTING_DECOR, STARTING_FISH, type ShopKind } from './core/content';
import type { Keeper } from './core/keeper';

/** What the tutorial needs from the game; spots and points in CSS px. */
export interface TutorialHost {
    readonly keeper: Keeper;
    cells(): Spot;
    tank(): Spot;
    dragDemo(): DragDemo;
    arranging(): boolean;
    /** Opens the drawer on the decorations and gives its first card. */
    decorDrawerCell(): Spot | null;
    arrangeDone(): Spot;
    /** Makes sure there is feed in the tank for the first fish to find. */
    feedTank(): void;
    /** Celebrates gifts one after another; `then` runs once the last has landed. */
    welcome(gifts: { kind: ShopKind; id: string }[], then: () => void): void;
    /** The tank and counts after gifts arrived all at once (skipping). */
    refresh(): void;
    /** The first buy button the player can afford in the open shop, and its card. */
    affordable(): { card: HTMLElement; button: HTMLElement } | null;
    /** The tutorial is over, played through or skipped. */
    finished(): void;
    save(): void;
}

const [FIRST_FISH, ...MORE_FISH] = STARTING_FISH;

/** The first feed lies in the empty tank this long before the first fish comes. */
const EMPTY_TANK_MS = 1600;
/** The first coins are pointed out for this long. */
const FIRST_COINS_MS = 2600;

const LINES = {
    drag: '拖著珠子走，排三顆同色',
    feed: '飼料掉下去了，可是沒有魚⋯',
    coins: '魚吃到飼料，就會吐金幣',
    openArrange: '點「布置」擺裝飾',
    place: '把裝飾拖進缸裡',
    finishArrange: '擺好了，按「完成」',
    shop: '去商店挑新朋友',
} as const;

/** Moments between saved steps, when the game is busy showing something. */
type Moment = 'none' | 'feeding' | 'coins' | 'gifting';

const rectOf = (el: Element): Spot => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
};

const centre = (s: Spot): Point => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 });

export class Tutorial {
    private readonly coach: Coach;
    private moment: Moment = 'none';
    private started = false;

    constructor(private readonly host: TutorialHost) {
        this.coach = new Coach(() => this.skip());
    }

    get active() {
        return this.host.keeper.progress.tutorial !== 'done';
    }

    private get step() {
        return this.host.keeper.progress.tutorial;
    }

    private set step(step) {
        this.host.keeper.progress.tutorial = step;
        this.host.save();
    }

    /** Play has begun: pick up where the player left off. */
    start() {
        if (!this.active) return;
        this.started = true;
        if (this.step === 'feed') this.bringFirstFish();
        else if (this.step === 'decor') this.giveMore();
        else this.render();
    }

    /** Spots move with the layout. */
    relayout() {
        if (this.started && this.active) this.render();
    }

    // ---- what the game reports ------------------------------------------

    /** A group cleared by hand. */
    cleared() {
        if (this.step !== 'drag') return;
        this.step = 'feed';
        this.moment = 'feeding';
        this.render();
        setTimeout(() => this.bringFirstFish(), EMPTY_TANK_MS);
    }

    /** A fish ate and coins came out. */
    earned() {
        if (this.step !== 'feed' || this.moment === 'coins') return;
        this.moment = 'coins';
        this.render();
        setTimeout(() => {
            this.step = 'decor';
            this.giveMore();
        }, FIRST_COINS_MS);
    }

    arrangingChanged() {
        if (this.step !== 'arrange' || this.moment !== 'none') return;
        if (!this.host.arranging() && this.host.keeper.tank.decor.length > 0) this.step = 'shop';
        this.render();
    }

    /** Something was moved in arranging mode. */
    arranged() {
        if (this.step === 'arrange') this.render();
    }

    shopOpened() {
        if (this.step !== 'shop') return;
        const target = this.host.affordable();
        if (target) this.coach.tapInside(target.card, target.button);
        else this.finish();
    }

    /** Bought something, or closed the shop: the tutorial is over. */
    shopDone() {
        if (this.step === 'shop') this.finish();
    }

    // ---- steps ----------------------------------------------------------

    private bringFirstFish() {
        this.moment = 'feeding';
        this.render();
        this.host.feedTank();
        if (!this.host.keeper.giveStarter('fish', FIRST_FISH)) return;
        this.host.save();
        this.host.welcome([{ kind: 'fish', id: FIRST_FISH }], () => undefined);
    }

    private giveMore() {
        const gifts = [
            ...MORE_FISH.map((id) => ({ kind: 'fish' as const, id })),
            ...STARTING_DECOR.map((id) => ({ kind: 'decor' as const, id })),
        ].filter((g) => this.host.keeper.giveStarter(g.kind, g.id));
        this.step = 'arrange';
        this.moment = 'gifting';
        this.render();
        this.host.welcome(gifts, () => {
            this.moment = 'none';
            this.render();
        });
    }

    private skip() {
        this.host.keeper.skipTutorial();
        this.host.refresh();
        this.host.save();
        this.coach.hide();
        this.host.finished();
    }

    private finish() {
        this.step = 'done';
        this.coach.hide();
        this.host.finished();
    }

    private render() {
        const mark = this.mark();
        if (mark) this.coach.show(mark);
        else this.coach.hide();
    }

    private mark(): CoachMark | null {
        const host = this.host;
        // At the button's round icon, not its middle: the label under the icon stays readable.
        const button = (id: string): CoachMark['arrow'] => {
            const el = document.getElementById(id)!;
            return { kind: 'tap', at: centre(rectOf(el.querySelector('svg') ?? el)) };
        };
        switch (this.step) {
            case 'drag':
                return { spot: host.cells(), line: LINES.drag, arrow: { kind: 'drag', demo: () => host.dragDemo() } };
            case 'feed':
                return { spot: host.tank(), line: this.moment === 'coins' ? LINES.coins : LINES.feed, arrow: null };
            case 'arrange': {
                // The gifts arrive in the tank; nothing else to press meanwhile.
                if (this.moment === 'gifting') return { spot: host.tank(), line: '', arrow: null };
                if (!host.arranging()) return { spot: rectOf(document.getElementById('arrangeButton')!), line: LINES.openArrange, arrow: button('arrangeButton') };
                if (host.keeper.tank.decor.length > 0) {
                    const done = host.arrangeDone();
                    return { spot: done, line: LINES.finishArrange, arrow: { kind: 'tap', at: centre(done) } };
                }
                const cell = host.decorDrawerCell();
                const to = centre(host.tank());
                return { spot: null, line: LINES.place, arrow: cell ? { kind: 'drag', demo: () => ({ path: [centre(cell), to] }) } : null };
            }
            case 'shop':
                return { spot: rectOf(document.getElementById('shopButton')!), line: LINES.shop, arrow: button('shopButton') };
            default:
                return null;
        }
    }
}
