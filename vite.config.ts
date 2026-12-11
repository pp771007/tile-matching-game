import { execSync } from 'node:child_process';
import type { Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

// The version shown in settings: when the game's content (anything that goes into the build) last changed.
// Not the build time: a docs-only commit also rebuilds, and players would be asked to update to an identical copy.
// CI must check out the full history (fetch-depth: 0), or git sees only the latest commit.
const BUILD_INPUTS = ['index.html', 'src', 'public', 'vite.config.ts', 'package-lock.json'];
const gameVersion = execSync(`git log -1 --format=%cI -- ${BUILD_INPUTS.join(' ')}`, { encoding: 'utf8' }).trim();

// A file above this is left out of the offline cache with only a build warning, so it sits above
// anything the game ships (Phaser's chunk is ~1.6 MB; a background track can be several MB).
const PRECACHE_MAX_BYTES = 10 * 1024 * 1024;

/** import { BUILD_TIME } from 'virtual:build-info' */
function buildInfo(): Plugin {
    const id = 'virtual:build-info';
    const resolved = '\0' + id;
    return {
        name: 'build-info',
        resolveId: (source) => (source === id ? resolved : null),
        load: (file) => (file === resolved ? `export const BUILD_TIME = ${JSON.stringify(gameVersion)};` : null),
    };
}

export default defineConfig({
    // Relative asset URLs, so the build works under GitHub Pages' /tile-matching-game/ path.
    base: './',
    plugins: [
        buildInfo(),
        VitePWA({
            // Our own worker (src/sw/sw.ts), so special routes (e.g. streamed music) can be added later.
            strategies: 'injectManifest',
            srcDir: 'src/sw',
            filename: 'sw.ts',
            // A new version waits until the player taps update (src/pwa.ts); registration is done there too.
            registerType: 'prompt',
            injectRegister: false,
            // public/manifest.webmanifest is the one used.
            manifest: false,
            injectManifest: {
                // Everything the build outputs, so a new kind of file can't be left out of the offline copy unnoticed.
                globPatterns: ['**/*'],
                maximumFileSizeToCacheInBytes: PRECACHE_MAX_BYTES,
            },
        }),
    ],
    build: {
        // Phaser alone is ~1.6 MB (~420 KB gzipped) and can't be split further.
        chunkSizeWarningLimit: 2000,
        rolldownOptions: {
            output: {
                codeSplitting: {
                    // Phaser in its own file: its name (content hash) only changes when Phaser is upgraded,
                    // so a game update downloads the small game file, not the ~1.6 MB engine again.
                    groups: [{ name: 'phaser', test: /node_modules[\\/]phaser[\\/]/ }],
                },
            },
        },
    },
    test: {
        include: ['src/**/*.test.ts'],
    },
});
