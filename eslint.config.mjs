import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/output/**',
      'src/docs/src/snippets/**',
      'interop/angular/**',
      'interop/library/**',
      'interop/vue/**',
      'attacks/app/**',
      'src/docs/demos/**',
      'src/docs/public/demos/**',
      'src/docs/public/comparison/**',
      'plugins/xaendar/server/**',
      '**/.git/**',
      '**/*.config.*',
      'eslint.config.mjs'
    ]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,js,mjs}'],
    ignores: ['**/*.config.*', 'eslint.config.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node
      }
    },
    rules: {
      'no-console': 'off',
      'no-case-declarations': 'off',
      'no-fallthrough': 'off',
      'no-unused-vars': 'off',
      'no-useless-escape': 'off',
      quotes: ['error', 'single', { avoidEscape: true, allowTemplateLiterals: true }],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-unused-expressions': 'off',
      '@typescript-eslint/no-this-alias': 'off',
      '@typescript-eslint/no-wrapper-object-types': 'off',
      '@typescript-eslint/no-non-null-asserted-optional-chain': 'off',
      '@typescript-eslint/consistent-type-imports': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/ban-ts-comment': 'off'
    }
  },
  {
    // The JSX of the Stencil page of the framework comparison is compiled into calls to the `h` its files import
    files: ['src/docs/comparison/stencil/**/*.tsx'],
    languageOptions: {
      parserOptions: { jsxPragma: 'h' }
    }
  },
  {
    /*
      The examples of the site turn off the rules of `@xaendar/eslint-plugin` where they show the mistake, for who reads
      their code: ESLint asks only that a rule of that name exists, since this configuration does not run them
    */
    files: ['src/docs/src/examples/**/*.ts'],
    plugins: { '@xaendar': { rules: { 'require-owner': { create: () => ({}) } } } },
    linterOptions: { reportUnusedDisableDirectives: 'off' }
  },
  {
    // A `#private;` field in a declaration file is the brand making a class nominal, never read by design
    files: ['**/*.d.ts'],
    rules: {
      'no-unused-private-class-members': 'off'
    }
  }
);
