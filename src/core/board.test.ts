import { describe, expect, it } from 'vitest';
import {
    type Board,
    applyGravity,
    createInitialBoard,
    findMatchGroups,
    refill,
    resolveWithoutRefill,
} from './board';
import { parse, seeded } from './testUtils';

// Test boards start from a pattern with no run anywhere (color = row + 2*col, mod 5):
//   024130 / 130241 / 241302 / 302413 / 413024
// and change only the cells a test is about.

const sizes = (board: Board) => findMatchGroups(board).map((g) => g.length);

describe('findMatchGroups', () => {
    it('finds straight runs of three or more, and nothing shorter', () => {
        expect(sizes(parse(['000130', '130241', '241301', '302411', '413021']))).toEqual([3, 4]);
    });

    it('counts an L shape as one group, without double-counting the corner', () => {
        expect(sizes(parse(['000130', '030241', '041302', '302413', '413024']))).toEqual([5]);
    });

    it('merges same-color runs that touch side by side', () => {
        expect(sizes(parse(['000130', '000241', '241302', '302413', '413024']))).toEqual([6]);
    });

    it('keeps same-color runs apart when they do not touch', () => {
        expect(sizes(parse(['000130', '134241', '000302', '302413', '413024']))).toEqual([3, 3]);
    });

    it('ignores empty cells', () => {
        expect(sizes(parse(['...130', '130241', '241302', '302413', '413024']))).toEqual([]);
    });
});

describe('createInitialBoard', () => {
    it('starts full and without a match', () => {
        for (let seed = 1; seed <= 50; seed++) {
            const board = createInitialBoard(seeded(seed));
            expect(board.flat().every((c) => c !== null)).toBe(true);
            expect(findMatchGroups(board)).toEqual([]);
        }
    });
});

describe('applyGravity and refill', () => {
    it('drops orbs into the gaps below them', () => {
        const board = parse(['1.....', '.2....', '......', '3.....', '......']);
        applyGravity(board);
        expect(board.map((r) => r.map((c) => c ?? '.').join(''))).toEqual([
            '......',
            '......',
            '......',
            '1.....',
            '32....',
        ]);
    });

    it('fills every empty cell', () => {
        const board = parse(['......', '......', '241302', '302413', '413024']);
        refill(board, seeded(7), false);
        expect(board.flat().every((c) => c !== null)).toBe(true);
    });

    it('super drop turns a row that can still match into a match', () => {
        const board = parse(['......', '......', '......', '......', '00.123']);
        refill(board, seeded(3), true);
        expect(board[4].slice(0, 3)).toEqual([0, 0, 0]);
    });
});

describe('resolveWithoutRefill', () => {
    it('follows a cascade to the end', () => {
        // Clearing the bottom-left 2s drops a 0 next to the bottom 00, making four.
        const board = parse(['024130', '130241', '241302', '300413', '222004']);
        expect(resolveWithoutRefill(board).map((round) => round.map((g) => g.length))).toEqual([[3], [4]]);
    });
});
