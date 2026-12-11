import { describe, expect, it } from 'vitest';
import { type Board, type Pos, cloneBoard, createInitialBoard, findMatchGroups } from './board';
import { DEFAULT_SOLVER_OPTIONS, solve } from './solver';
import { seeded } from './testUtils';

function follow(board: Board, path: Pos[]): Board {
    const b = cloneBoard(board);
    for (let i = 1; i < path.length; i++) {
        const a = path[i - 1];
        const c = path[i];
        [b[a.row][a.col], b[c.row][c.col]] = [b[c.row][c.col], b[a.row][a.col]];
    }
    return b;
}

describe('solve', () => {
    it('returns a legal drag that leaves a match on the board', () => {
        for (let seed = 1; seed <= 10; seed++) {
            const board = createInitialBoard(seeded(seed));
            const path = solve(board);

            expect(path.length).toBeGreaterThan(1);
            expect(path.length - 1).toBeLessThanOrEqual(DEFAULT_SOLVER_OPTIONS.maxSteps);
            for (let i = 1; i < path.length; i++) {
                const d = Math.abs(path[i].row - path[i - 1].row) + Math.abs(path[i].col - path[i - 1].col);
                expect(d).toBe(1);
            }
            expect(findMatchGroups(follow(board, path)).length).toBeGreaterThan(0);
        }
    });
});
