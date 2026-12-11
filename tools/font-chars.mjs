// Which characters the game's text can show: every character of the page and the
// game code, plus printable ASCII (numbers, scores). The bundled font holds only
// these, so it stays tens of KB instead of ~5 MB for every Chinese character.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const SOURCES = ['index.html', 'src'];
const SOURCE_FILE = /\.(ts|html|css)$/;
const TEST_FILE = /\.test\.ts$/;
const PRINTABLE_ASCII = Array.from({ length: 0x7f - 0x20 }, (_, i) => String.fromCharCode(0x20 + i));

function files(path) {
    const full = join(ROOT, path);
    if (statSync(full).isDirectory()) return readdirSync(full).flatMap((name) => files(join(path, name)));
    return SOURCE_FILE.test(path) && !TEST_FILE.test(path) ? [full] : [];
}

/** Sorted, de-duplicated characters, as one string. */
export function usedChars() {
    const chars = new Set(PRINTABLE_ASCII);
    for (const file of SOURCES.flatMap(files)) {
        for (const ch of readFileSync(file, 'utf8')) if (ch.codePointAt(0) > 0x7f) chars.add(ch);
    }
    return [...chars].sort().join('');
}

export const CHARS_FILE = join(ROOT, 'tools', 'font-chars.txt');
