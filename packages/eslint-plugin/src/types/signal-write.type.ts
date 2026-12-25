import type { TSESTree } from '@typescript-eslint/utils';

/**
 * A call writing a signal.
 */
export type SignalWrite = {
  /**
   * The signal written.
   */
  readonly signal: TSESTree.Expression;
  /**
   * The method writing it: `set` with the value, `update` with the function giving it from the previous one.
   */
  readonly method: 'set' | 'update';
};
