import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// The app must never be able to evaluate pattern code: only the sandboxed player may load Strudel.
const NO_EVALUATOR = {
  group: ['@strudel/*', 'superdough', '@streusel/pattern-gen/headless'],
  message: 'Pattern code runs only in the sandboxed player (src/player).',
};
// The browser never calls the AI provider: the local API holds the key and makes every call (#57).
const NO_PROVIDER_SDK = {
  group: ['@anthropic-ai/sdk', '@anthropic-ai/sdk/*'],
  message: 'The web app reaches the AI only through the local API (src/api/ai.ts).',
};

export default defineConfig([
  globalIgnores([
    '**/dist/',
    '**/coverage/',
    '**/__snapshots__/',
    'workers/',
    // Synthetic Strudel programs are eval data, not JavaScript executed by Node or the browser.
    'packages/prompts/fixtures/library/**/*.js',
  ]),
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
    ignores: ['apps/web/src/player/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [NO_EVALUATOR, NO_PROVIDER_SDK] }],
    },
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
