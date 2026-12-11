import { defineConfig } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
    testDir: 'e2e',
    use: { baseURL: `http://localhost:${PORT}/` },
    webServer: {
        command: `npx vite build && npx vite preview --port ${PORT} --strictPort`,
        url: `http://localhost:${PORT}/`,
        // Always a fresh build: a leftover server could be serving old code.
        reuseExistingServer: false,
        timeout: 120_000,
    },
});
