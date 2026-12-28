import type { ExtensionBranchNode } from '@xaendar/compiler/extension';

/**
 * A branch of a `@plural` or a `@select`, in the canonical order the messages and the generated code write it (see
 * `orderBranches`).
 */
export type OrderedBranch = {
  /**
   * The branch.
   */
  readonly branch: ExtensionBranchNode;
  /**
   * What selects it in the message of the catalogs: `=0` for a `@case (0)` of a `@plural`, the key of a `@case ('key')` of
   * a `@select`, the name of the category or `other`.
   */
  readonly selector: string;
  /**
   * The value of a `@case`, the number of a `@plural` or the key of a `@select`: `undefined` for a category or `other`.
   */
  readonly value?: string | number;
};
