// Board rules shared by the game and the auto-play solver: one definition of
// "what counts as a match", so the two can never disagree.

export const ROWS = 5;
export const COLS = 6;
export const COLOR_COUNT = 5;
const MIN_RUN = 3;

export type Color = number;
/** What each board colour is; src/view/orbArt.ts draws them in this order. */
export const ORB = { red: 0, yellow: 1, green: 2, blue: 3, purple: 4 } as const satisfies Record<string, Color>;
export type Cell = Color | null;
/** board[row][col]; row 0 is the top. */
export type Board = Cell[][];
export type Rng = () => number;

export interface Pos {
    row: number;
    col: number;
}

export interface Fall {
    col: number;
    fromRow: number;
    toRow: number;
}

export interface Spawn extends Pos {
    color: Color;
}

export function randomColor(rng: Rng): Color {
    return Math.floor(rng() * COLOR_COUNT);
}

export function cloneBoard(board: Board): Board {
    return board.map((row) => row.slice());
}

function completesRun(board: Board, row: number, col: number, color: Color): boolean {
    const left = col >= 2 && board[row][col - 1] === color && board[row][col - 2] === color;
    const up = row >= 2 && board[row - 1][col] === color && board[row - 2][col] === color;
    return left || up;
}

/** A full board that has no match on it yet. */
export function createInitialBoard(rng: Rng): Board {
    const board: Board = Array.from({ length: ROWS }, () => new Array<Cell>(COLS).fill(null));
    for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
            let color: Color;
            do {
                color = randomColor(rng);
            } while (completesRun(board, row, col, color));
            board[row][col] = color;
        }
    }
    return board;
}

function markRuns(board: Board): boolean[][] {
    const marked = board.map((row) => row.map(() => false));
    const scan = (length: number, at: (i: number) => Pos) => {
        let start = 0;
        for (let i = 1; i <= length; i++) {
            const a = at(start);
            const color = board[a.row][a.col];
            const b = i < length ? at(i) : null;
            if (b && color !== null && board[b.row][b.col] === color) continue;
            if (color !== null && i - start >= MIN_RUN) {
                for (let k = start; k < i; k++) {
                    const p = at(k);
                    marked[p.row][p.col] = true;
                }
            }
            start = i;
        }
    };
    for (let row = 0; row < ROWS; row++) scan(COLS, (col) => ({ row, col }));
    for (let col = 0; col < COLS; col++) scan(ROWS, (row) => ({ row, col }));
    return marked;
}

/**
 * Every match on the board. Runs of 3+ that touch each other and share a
 * color form one group (an L or T shape is one combo, not two).
 * Groups are ordered by their top-left-most cell.
 */
export function findMatchGroups(board: Board): Pos[][] {
    const marked = markRuns(board);
    const groups: Pos[][] = [];
    for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
            if (!marked[row][col]) continue;
            const color = board[row][col];
            const group: Pos[] = [];
            const stack: Pos[] = [{ row, col }];
            marked[row][col] = false;
            while (stack.length) {
                const p = stack.pop()!;
                group.push(p);
                for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const r = p.row + dr;
                    const c = p.col + dc;
                    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
                    if (!marked[r][c] || board[r][c] !== color) continue;
                    marked[r][c] = false;
                    stack.push({ row: r, col: c });
                }
            }
            groups.push(group);
        }
    }
    return groups;
}

export function clearGroups(board: Board, groups: Pos[][]): void {
    for (const group of groups) {
        for (const p of group) board[p.row][p.col] = null;
    }
}

/** Drops every orb as far down as it goes. */
export function applyGravity(board: Board): Fall[] {
    const falls: Fall[] = [];
    for (let col = 0; col < COLS; col++) {
        let target = ROWS - 1;
        for (let row = ROWS - 1; row >= 0; row--) {
            const color = board[row][col];
            if (color === null) continue;
            if (row !== target) {
                board[target][col] = color;
                board[row][col] = null;
                falls.push({ col, fromRow: row, toRow: target });
            }
            target--;
        }
    }
    return falls;
}

/**
 * "Super drop": wherever three cells in a row can still become one color
 * (at most one color among them, at least one empty), fill the empties with
 * that color so a match is guaranteed.
 */
function magicFill(board: Board, rng: Rng): Spawn[] {
    const spawns: Spawn[] = [];
    for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS - 2; col++) {
            const window = [board[row][col], board[row][col + 1], board[row][col + 2]];
            if (!window.includes(null)) continue;
            const colors = new Set(window.filter((c): c is Color => c !== null));
            if (colors.size > 1) continue;
            const color = colors.size === 1 ? [...colors][0] : randomColor(rng);
            for (let c = col; c <= col + 2; c++) {
                if (board[row][c] !== null) continue;
                board[row][c] = color;
                spawns.push({ row, col: c, color });
            }
            col += 3;
        }
    }
    return spawns;
}

export function refill(board: Board, rng: Rng, magicDrop: boolean): Spawn[] {
    const spawns = magicDrop ? magicFill(board, rng) : [];
    for (let col = 0; col < COLS; col++) {
        for (let row = ROWS - 1; row >= 0; row--) {
            if (board[row][col] !== null) continue;
            const color = randomColor(rng);
            board[row][col] = color;
            spawns.push({ row, col, color });
        }
    }
    return spawns;
}

/** Clears and drops until nothing matches, without refilling. Returns each round's groups. */
export function resolveWithoutRefill(board: Board): Pos[][][] {
    const rounds: Pos[][][] = [];
    for (;;) {
        const groups = findMatchGroups(board);
        if (groups.length === 0) return rounds;
        clearGroups(board, groups);
        applyGravity(board);
        rounds.push(groups);
    }
}
