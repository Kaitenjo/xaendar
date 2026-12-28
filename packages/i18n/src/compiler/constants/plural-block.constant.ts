import type { ExtensionBlock } from '@xaendar/compiler/extension';

/**
 * The `@plural` block: its braces hold its branches, as the ones of a `@switch` hold its cases. Each `@case (number)` is
 * an exact value, repeatable; `@zero`, `@one`, `@two`, `@few` and `@many` are the plural categories of the locale, once
 * each; `@other` is required.
 */
export const PLURAL_BLOCK: ExtensionBlock = {
  keyword: 'plural',
  body: 'branches',
  branches: [
    { keyword: 'case', parameters: 'required', repeatable: true },
    { keyword: 'zero' },
    { keyword: 'one' },
    { keyword: 'two' },
    { keyword: 'few' },
    { keyword: 'many' },
    { keyword: 'other', required: true }
  ]
};
