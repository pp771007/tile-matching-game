import { describe, expect, it } from 'vitest';
import { formatCoins, formatDuration } from './format';

describe('formatDuration', () => {
    it('shows hours and minutes, dropping what is zero', () => {
        expect(formatDuration(10_000)).toBe('1 分');
        expect(formatDuration(45 * 60_000)).toBe('45 分');
        expect(formatDuration(3 * 3_600_000)).toBe('3 小時');
        expect(formatDuration(3 * 3_600_000 + 12 * 60_000)).toBe('3 小時 12 分');
    });
});

describe('formatCoins', () => {
    it('shows whole coins with separators below ten thousand', () => {
        expect(formatCoins(0.9)).toBe('0');
        expect(formatCoins(1234.7)).toBe('1,234');
    });

    it('does not lose a coin to floating-point error', () => {
        expect(formatCoins(5.1 - 2.1)).toBe('3'); // 2.9999999999999996
    });

    it('switches to 萬 and 億, never rounding up past what is owned', () => {
        expect(formatCoins(10_000)).toBe('1萬');
        expect(formatCoins(137_999)).toBe('13.7萬');
        expect(formatCoins(250_000_000)).toBe('2.5億');
    });
});
