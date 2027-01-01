import type { TSESTree } from '@typescript-eslint/utils';

/**
 * A function whose signal reads are tracked: it runs again when one of the signals changes.
 */
export type ReactiveFunction = {
  /**
   * The function, written where it is given.
   */
  readonly fn: TSESTree.ArrowFunctionExpression | TSESTree.FunctionExpression;
  /**
   * What the function is for: an `effect` acts on what it reads, a `computed` only gives a value (the function of a
   * `computed` or of a `writableComputed`, the source of a `watch`, of an `until` or of a `fromAsyncIterable`, the parameters of a `resource`).
   */
  readonly kind: 'effect' | 'computed';
};
