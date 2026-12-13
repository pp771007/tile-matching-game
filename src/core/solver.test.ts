import { describe, expect, it } from 'vitest';
import { createInitialBoard, findMatchGroups } from './board';
import { DEFAULT_SOLVER_OPTIONS, follow, simplestMatch, solve } from './solver';
import { seeded } from './testUtils';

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

describe('simplestMatch', () => {
    it('shows the tutorial a drag where the orb held itself makes the only line', () => {
        for (let seed = 1; seed <= 20; seed++) {
            const board = createInitialBoard(seeded(seed));
            const path = simplestMatch(board, 3)!;
            expect(path).not.toBeNull();
            const start = path[0];
            const end = path[path.length - 1];
            const groups = findMatchGroups(follow(board, path));
            expect(groups).toHaveLength(1);
            expect(groups[0]).toContainEqual(end);
            expect(groups[0].map((p) => follow(board, path)[p.row][p.col])).toEqual(groups[0].map(() => board[start.row][start.col]));
        }
    });
});
