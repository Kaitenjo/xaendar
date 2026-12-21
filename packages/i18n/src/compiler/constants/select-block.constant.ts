import type { ExtensionBlock } from '@xaendar/compiler/extension';

/**
 * The `@select` block: its braces hold its branches, as the ones of a `@switch` hold its cases. Each `@case ('key')` is a
 * value, repeatable; `@other` is required.
 */
export const SELECT_BLOCK: ExtensionBlock = {
  keyword: 'select',
  body: 'branches',
  branches: [
    { keyword: 'case', parameters: 'required', repeatable: true },
    { keyword: 'other', required: true }
  ]
};
