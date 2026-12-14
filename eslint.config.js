// The rules a mistake has to get past besides the type check (CLAUDE.md「測試交給 CI」: run on CI, not locally).
// typescript-eslint reads the code with TypeScript 6 (`typescript` in package.json): TypeScript 7, which
// builds the game as `tsc`, has no API for it yet.
import js from '@eslint/js';
import playwright from 'eslint-plugin-playwright';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
    globalIgnores(['dist', 'dev-dist', 'test-results', 'playwright-report', '.scratch', 'public']),
    js.configs.recommended,
    tseslint.configs.recommended,
    {
        files: ['**/*.ts'],
        languageOptions: {
            parserOptions: {
                project: ['./tsconfig.json', './tsconfig.node.json', './src/sw/tsconfig.json'],
                tsconfigRootDir: import.meta.dirname,
            },
        },
        rules: {
            // A save, a download or a sound left unawaited fails without a word.
            '@typescript-eslint/no-floating-promises': 'error',
        },
    },
    {
        // Node scripts that also hand functions to a browser page (page.evaluate).
        files: ['tools/**/*.mjs'],
        languageOptions: { globals: { ...globals.node, ...globals.browser } },
    },
    {
        files: ['e2e/**/*.ts'],
        ...playwright.configs['flat/recommended'],
        rules: {
            ...playwright.configs['flat/recommended'].rules,
            'playwright/no-wait-for-timeout': 'error',
            'playwright/missing-playwright-await': 'error',
            // The shared start every test page needs (e2e/fixtures.ts: the clock at noon).
            'no-restricted-imports': ['error', {
                paths: [{ name: '@playwright/test', importNames: ['test'], message: "Import test from './fixtures'." }],
            }],
        },
    },
    {
        files: ['e2e/fixtures.ts'],
        rules: { 'no-restricted-imports': 'off' },
    },
);
