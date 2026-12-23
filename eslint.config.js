import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // apps/web/src/components/liquid-glass: the Liquid Glass kit, installed files that are never edited
  { ignores: ['apps/web/src/components/liquid-glass/**', '**/dist/**', '**/dist-glass/**', '**/node_modules/**', 'apps/mobile/**', '**/*.config.*', 'apps/web/dev-dist/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // Financial data must never reach logs.
      'no-console': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['**/test/**', '**/e2e/**', 'scripts/**'],
    rules: { 'no-console': 'off' },
  },
);
