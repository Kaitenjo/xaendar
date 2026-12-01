import type { InjectOptions } from './inject-options.type';

/**
 * The options of an injection merging the values of the token given at every level, up to the root, into one array.
 */
export type MergeInjectOptions = InjectOptions & {
  /**
   * Always `true`.
   */
  readonly merge: true;
};
