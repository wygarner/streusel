import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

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
    // The app must never be able to evaluate pattern code: only the sandboxed player may load Strudel
    // (architecture.md § Running untrusted code, player-sandbox.md).
    files: ['apps/web/src/**'],
    ignores: ['apps/web/src/player/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@strudel/*', 'superdough', '@streusel/pattern-gen/headless'],
              message: 'Pattern code runs only in the sandboxed player (src/player).',
            },
          ],
        },
      ],
    },
  },
]);
