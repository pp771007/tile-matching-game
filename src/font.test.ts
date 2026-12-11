/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { CHARS_FILE, usedChars } from '../tools/font-chars.mjs';

// A character missing from the bundled font silently falls back to another font,
// and in the game canvas it can't switch back once the font arrives.
test('the bundled font holds every character the game uses', () => {
    const inFont = new Set(readFileSync(CHARS_FILE, 'utf8'));
    const missing = [...usedChars()].filter((ch) => !inFont.has(ch));
    expect(missing, 'run `node tools/subset-font.mjs` to rebuild public/fonts/round.woff2').toEqual([]);
});
