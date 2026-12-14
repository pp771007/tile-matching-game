import { defineConfig } from '@playwright/test';

const PORT = 4173;
/**
 * The tests run on GitHub's machines (CLAUDE.md「測試交給 CI」), which draw the game's WebGL in software and
 * are several times slower than a desk: one test at a time, a longer limit per test and per wait for the game
 * to show something (the hall's first opening takes over 5 s on a busy machine), and a retry before a slow
 * moment counts as a failure. A test that only passes on its retry still fails the run: retries hid a flaky
 * hall test until another failure happened to show it. Two at a time gains nothing: software WebGL already
 * keeps all the runner's CPUs busy, so each test only takes twice as long (run 49221210700).
 */
const CI = Boolean(process.env.CI);
const CI_TEST_TIMEOUT_MS = 90_000;
const CI_EXPECT_TIMEOUT_MS = 20_000;
const CI_RETRIES = 2;

export default defineConfig({
    testDir: 'e2e',
    workers: CI ? 1 : undefined,
    retries: CI ? CI_RETRIES : 0,
    failOnFlakyTests: CI,
    ...(CI ? { timeout: CI_TEST_TIMEOUT_MS, expect: { timeout: CI_EXPECT_TIMEOUT_MS } } : {}),
    use: { baseURL: `http://localhost:${PORT}/` },
    webServer: {
        command: `npx vite build && npx vite preview --port ${PORT} --strictPort`,
        url: `http://localhost:${PORT}/`,
        // Always a fresh build: a leftover server could be serving old code.
        reuseExistingServer: false,
        timeout: 120_000,
    },
});
