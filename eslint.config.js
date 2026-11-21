import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// The app must never be able to evaluate pattern code: only the sandboxed player may load Strudel.
const NO_EVALUATOR = {
  group: ['@strudel/*', 'superdough', '@streusel/pattern-gen/headless'],
  message: 'Pattern code runs only in the sandboxed player (src/player).',
};
// The user's AI key is read only by the AI feature (#8), and never anywhere near the player.
const NO_KEY_STORE = {
  group: ['**/ai/keyStore', '**/ai/keyStore.ts'],
  message: 'Only features/ai may read the AI key.',
};

export default defineConfig([
  globalIgnores(['**/dist/', '**/coverage/', '**/__snapshots__/', 'workers/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['apps/web/**'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // architecture.md § Running untrusted code, player-sandbox.md.
    files: ['apps/web/src/**'],
    ignores: ['apps/web/src/player/**', 'apps/web/src/features/ai/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [NO_EVALUATOR, NO_KEY_STORE] }],
    },
  },
  {
    files: ['apps/web/src/features/ai/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [NO_EVALUATOR] }] },
  },
  {
    // The web app bundles @streusel/strudel-docs: its runtime source must stay browser-safe (#54, task brief A14).
    files: ['packages/strudel-docs/src/**'],
    ignores: ['packages/strudel-docs/src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['node:*'], message: 'strudel-docs runs in the browser: no Node APIs.' },
          ],
        },
      ],
    },
  },
]);
