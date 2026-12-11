import { defineConfig } from 'vitest/config';

export default defineConfig({
    // Relative asset URLs, so the build works under GitHub Pages' /tile-matching-game/ path.
    base: './',
    build: {
        // Phaser makes the bundle ~1.6 MB (~420 KB gzipped); one chunk is fine for a single-page game.
        chunkSizeWarningLimit: 2000,
    },
    test: {
        include: ['src/**/*.test.ts'],
    },
});
