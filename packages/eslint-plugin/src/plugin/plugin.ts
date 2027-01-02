import * as parser from '@typescript-eslint/parser';
import type { ESLint, Linter } from 'eslint';
import { noNestedEffect } from '../rules/no-nested-effect/no-nested-effect.rule';
import { noReadAfterAwait } from '../rules/no-read-after-await/no-read-after-await.rule';
import { noReadAtCreation } from '../rules/no-read-at-creation/no-read-at-creation.rule';
import { noSelfWrite } from '../rules/no-self-write/no-self-write.rule';
import { noSignalMutation } from '../rules/no-signal-mutation/no-signal-mutation.rule';
import { noUncalledSignal } from '../rules/no-uncalled-signal/no-uncalled-signal.rule';
import { noUnsafeHtml } from '../rules/no-unsafe-html/no-unsafe-html.rule';
import { noUnsafeUrl } from '../rules/no-unsafe-url/no-unsafe-url.rule';
import { noWriteInComputed } from '../rules/no-write-in-computed/no-write-in-computed.rule';
import { requireOwner } from '../rules/require-owner/require-owner.rule';
import { requireUntracked } from '../rules/require-untracked/require-untracked.rule';
import { VERSION } from '../version';

/**
 * The rules, by name.
 */
const rules = {
  'no-nested-effect': noNestedEffect,
  'no-read-after-await': noReadAfterAwait,
  'no-read-at-creation': noReadAtCreation,
  'no-self-write': noSelfWrite,
  'no-signal-mutation': noSignalMutation,
  'no-uncalled-signal': noUncalledSignal,
  'no-unsafe-html': noUnsafeHtml,
  'no-unsafe-url': noUnsafeUrl,
  'no-write-in-computed': noWriteInComputed,
  'require-owner': requireOwner,
  'require-untracked': requireUntracked
};

/**
 * The plugin of ESLint: its rules, and the configuration turning every one on for the TypeScript of a project.
 *
 * The rules read the types, so the configuration gives the files the parser of TypeScript, with the `tsconfig.json`
 * nearest to each. A configuration of the project after it can give another one, or change the severity of a rule.
 *
 * @example
 * ```js
 * // eslint.config.js
 * import xaendar from '@xaendar/eslint-plugin';
 *
 * export default [{ ignores: ['dist/'] }, xaendar.configs.recommended];
 * ```
 */
export const plugin: ESLint.Plugin & { readonly configs: { readonly recommended: Linter.Config } } = {
  // The cache of ESLint (`--cache`) tells the releases of a plugin by its version
  meta: { name: '@xaendar/eslint-plugin', version: VERSION, namespace: '@xaendar' },
  // The rules of typescript-eslint are the ones of ESLint, with nodes and types ESLint does not declare
  rules: rules as unknown as ESLint.Plugin['rules'],
  configs: {
    recommended: {
      name: '@xaendar/recommended',
      files: ['**/*.ts', '**/*.mts'],
      languageOptions: { parser, parserOptions: { projectService: true } },
      rules: Object.fromEntries(Object.keys(rules).map(name => [`@xaendar/${name}`, 'error']))
    }
  }
};
// The configuration holds the plugin, which holds the configuration
plugin.configs.recommended.plugins = { '@xaendar': plugin };
