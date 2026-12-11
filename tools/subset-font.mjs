// Rebuilds public/fonts/round.woff2 with exactly the characters the game uses.
// Run after adding text with new characters: `node tools/subset-font.mjs`
// (src/font.test.ts fails until you do).
//
// The font is jf open huninn (SIL OFL 1.1, public/fonts/LICENSE.txt). A subset is a
// modified version, and the license reserves the names "open huninn" / "huninn" for
// the original, so the file and the CSS family use other names.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import subsetFont from 'subset-font';
import { CHARS_FILE, usedChars } from './font-chars.mjs';

const FONT_URL = 'https://github.com/justfont/open-huninn-font/releases/download/v2.1/jf-openhuninn-2.1.ttf';
const CACHE = join(tmpdir(), 'jf-openhuninn-2.1.ttf');
const OUT = join(import.meta.dirname, '..', 'public', 'fonts', 'round.woff2');

if (!existsSync(CACHE)) {
    console.log(`downloading ${FONT_URL}`);
    const res = await fetch(FONT_URL);
    if (!res.ok) throw new Error(`font download failed: ${res.status}`);
    writeFileSync(CACHE, Buffer.from(await res.arrayBuffer()));
}

const chars = usedChars();
const woff2 = await subsetFont(readFileSync(CACHE), chars, { targetFormat: 'woff2' });
mkdirSync(join(OUT, '..'), { recursive: true });
writeFileSync(OUT, woff2);
writeFileSync(CHARS_FILE, chars, 'utf8');
console.log(`${[...chars].length} characters, ${(woff2.length / 1024).toFixed(1)} KB → ${OUT}`);
