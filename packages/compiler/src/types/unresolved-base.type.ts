import type { ScopedExpression } from './scoped-expression.type';

/**
 * The expression the base class of a class comes from, when no class of a file can be read for it.
 */
export type UnresolvedBase = ScopedExpression & {
  /**
   * Whether the class it gives may declare inputs, events and members the compiler does not know of: the call of a function
   * without its source, a class or another. Not so a name no file declares (`HTMLElement`) nor `customElementOf(…)`.
   */
  readonly unreadable: boolean;
};
