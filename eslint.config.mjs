import tseslint from 'typescript-eslint';
import prettierConfig from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/dist/**',
      'support.js',
      '**/next-env.d.ts',
    ],
  },
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // T-0002: Import boundary — disallow deep internal imports between hub packages.
      // Only import from a package's public API (e.g. @hub/core), never from its internals.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@hub/core/src/**'], message: 'Import from @hub/core public API only.' },
            { group: ['@hub/db/src/**'], message: 'Import from @hub/db public API only.' },
            { group: ['@hub/modules/src/**'], message: 'Import from @hub/modules public API only.' },
            { group: ['@hub/ai/src/**'], message: 'Import from @hub/ai public API only.' },
            { group: ['@hub/ui/src/**'], message: 'Import from @hub/ui public API only.' },
            { group: ['@hub/workflow/src/**'], message: 'Import from @hub/workflow public API only.' },
            { group: ['@hub/queue/src/**'], message: 'Import from @hub/queue public API only.' },
          ],
        },
      ],
    },
  },
  // T-0401: Block direct LLM SDK imports in feature code — all AI must go through @hub/ai gateway.
  {
    files: ['apps/**/*.ts', 'apps/**/*.tsx', 'packages/core/**/*.ts', 'packages/db/**/*.ts', 'packages/modules/**/*.ts', 'packages/ui/**/*.ts', 'packages/workflow/**/*.ts', 'packages/queue/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@anthropic-ai/**'], message: 'Use @hub/ai gateway — never import Anthropic SDK directly in feature code.' },
            { group: ['openai'], message: 'Use @hub/ai gateway — never import OpenAI SDK directly in feature code.' },
            { group: ['@hub/core/src/**'], message: 'Import from @hub/core public API only.' },
            { group: ['@hub/db/src/**'], message: 'Import from @hub/db public API only.' },
            { group: ['@hub/modules/src/**'], message: 'Import from @hub/modules public API only.' },
            { group: ['@hub/ai/src/**'], message: 'Import from @hub/ai public API only.' },
            { group: ['@hub/ui/src/**'], message: 'Import from @hub/ui public API only.' },
            { group: ['@hub/workflow/src/**'], message: 'Import from @hub/workflow public API only.' },
            { group: ['@hub/queue/src/**'], message: 'Import from @hub/queue public API only.' },
          ],
        },
      ],
    },
  },
  prettierConfig,
);
