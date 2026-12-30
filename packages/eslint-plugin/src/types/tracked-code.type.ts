import type { TSESTree } from '@typescript-eslint/utils';
import type { ReactiveFunction } from './reactive-function.type';

/**
 * Where a node is in the run of a function whose signal reads are tracked.
 */
export type TrackedCode = {
  /**
   * What the function is for.
   */
  readonly kind: ReactiveFunction['kind'];
  /**
   * Whether the node runs after an `await`, where nothing is tracked any more: on no path leading to it, on some, or on
   * every one. The body of a generator, which runs once the function has returned, always does.
   */
  readonly awaited: 'never' | 'maybe' | 'always';
  /**
   * Whether the function is a generator.
   */
  readonly generator: boolean;
  /**
   * The reads before any `await`, by the name `getSignalKey` gives their signal: the function depends on it.
   */
  readonly read: ReadonlyMap<string | undefined, readonly TSESTree.Node[]>;
};
