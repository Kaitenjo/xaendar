import type { Branch } from '../if/branch.type';

/**
 * The `@error` of an `@await` (see `AwaitBlock`): a branch receiving the error of the first resource in error, which,
 * when its content reads it, it declares as a variable of its scope, set again when another error is selected while it
 * is shown.
 */
export type AwaitBranch = Branch & {
  /**
   * The slot of the variable holding the error in the scope of the branch, when its content reads it.
   */
  readonly variable?: number;
  /**
   * The identifier of that variable, unique in its template, which a change of the error refreshes.
   */
  readonly id?: number;
};
