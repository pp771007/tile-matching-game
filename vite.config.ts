import { defineConfig } from 'vitest/config';

export default defineConfig({
    // Relative asset URLs, so the build works under GitHub Pages' /tile-matching-game/ path.
    base: './',
    build: {
        // Phaser alone is ~1.2 MB minified; one chunk is fine for a single-page game.
        chunkSizeWarningLimit: 2000,
    },
    test: {
        include: ['src/**/*.test.ts'],
    },
});
