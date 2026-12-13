// Auto-play path finder: a beam search over "pick up one orb and drag it".
// Each step keeps only the most promising partial paths, so the cost stays
// fixed no matter how long the path may get.

import { type Board, type Pos, COLS, ROWS, cloneBoard, findMatchGroups, resolveWithoutRefill } from './board';

export interface SolverOptions {
    maxSteps: number;
    beamWidth: number;
}

export const DEFAULT_SOLVER_OPTIONS: SolverOptions = { maxSteps: 18, beamWidth: 480 };

// A combo is worth far more than a few extra orbs in one group: auto-play is
// there to show off long combo chains.
const COMBO_WEIGHT = 10;
const ORB_WEIGHT = 1;

const STEPS: readonly Pos[] = [
    { row: 0, col: 1 },
    { row: 1, col: 0 },
    { row: 0, col: -1 },
    { row: -1, col: 0 },
];

interface State {
    board: Board;
    path: Pos[];
    /** Index into STEPS of the last move, so we never step straight back. */
    lastStep: number;
    score: number;
}

export function scoreBoard(board: Board): number {
    const rounds = resolveWithoutRefill(cloneBoard(board));
    let combos = 0;
    let orbs = 0;
    for (const groups of rounds) {
        combos += groups.length;
        for (const group of groups) orbs += group.length;
    }
    return combos * COMBO_WEIGHT + orbs * ORB_WEIGHT;
}

function boardKey(board: Board, cursor: Pos): string {
    return `${cursor.row},${cursor.col}|${board.map((row) => row.join('')).join('/')}`;
}

/**
 * The plainest drag there is, for a first-time player: the orb held goes into a line of its own colour and
 * nothing else matches. The shortest such drag within maxSteps, or null. Paths are given as solve gives them.
 */
export function simplestMatch(board: Board, maxSteps: number): Pos[] | null {
    let paths: Pos[][] = [];
    for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) paths.push([{ row, col }]);
    }
    for (let step = 0; step < maxSteps; step++) {
        const next: Pos[][] = [];
        for (const path of paths) {
            const cursor = path[path.length - 1];
            for (const s of STEPS) {
                const to = { row: cursor.row + s.row, col: cursor.col + s.col };
                if (to.row < 0 || to.row >= ROWS || to.col < 0 || to.col >= COLS) continue;
                if (path.some((p) => p.row === to.row && p.col === to.col)) continue;
                const longer = [...path, to];
                const groups = findMatchGroups(follow(board, longer));
                if (groups.length === 1 && groups[0].some((p) => p.row === to.row && p.col === to.col)) return longer;
                next.push(longer);
            }
        }
        paths = next;
    }
    return null;
}

/** The board after dragging the first orb of the path along it. */
export function follow(board: Board, path: Pos[]): Board {
    const b = cloneBoard(board);
    for (let i = 1; i < path.length; i++) {
        const a = path[i - 1];
        const c = path[i];
        [b[a.row][a.col], b[c.row][c.col]] = [b[c.row][c.col], b[a.row][a.col]];
    }
    return b;
}

/**
 * The best drag path found: the first entry is the orb to pick up, each next
 * entry is the neighbouring cell it is dragged into.
 */
export function solve(board: Board, options: SolverOptions = DEFAULT_SOLVER_OPTIONS): Pos[] {
    let beam: State[] = [];
    for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
            beam.push({ board: board, path: [{ row, col }], lastStep: -1, score: 0 });
        }
    }
    let best: State = beam[0];

    for (let step = 0; step < options.maxSteps; step++) {
        const next: State[] = [];
        const seen = new Set<string>();
        for (const state of beam) {
            const cursor = state.path[state.path.length - 1];
            for (let s = 0; s < STEPS.length; s++) {
                if (state.lastStep !== -1 && (state.lastStep + 2) % STEPS.length === s) continue;
                const row = cursor.row + STEPS[s].row;
                const col = cursor.col + STEPS[s].col;
                if (row < 0 || row >= ROWS || col < 0 || col >= COLS) continue;
                const moved = cloneBoard(state.board);
                moved[cursor.row][cursor.col] = state.board[row][col];
                moved[row][col] = state.board[cursor.row][cursor.col];
                const to = { row, col };
                const key = boardKey(moved, to);
                if (seen.has(key)) continue;
                seen.add(key);
                next.push({ board: moved, path: [...state.path, to], lastStep: s, score: scoreBoard(moved) });
            }
        }
        if (next.length === 0) break;
        next.sort((a, b) => b.score - a.score);
        beam = next.slice(0, options.beamWidth);
        // Strictly better only: an equal score found later is a longer path.
        if (beam[0].score > best.score) best = beam[0];
    }
    return best.path;
}
