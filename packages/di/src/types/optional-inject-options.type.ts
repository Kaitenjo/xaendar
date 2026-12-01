import type { InjectOptions } from './inject-options.type';

/**
 * The options of an optional injection, whose value is `undefined` when no provider gives the token.
 */
export type OptionalInjectOptions = InjectOptions & {
  /**
   * Always `true`.
   */
  readonly optional: true;
  /**
   * Left out, or `false`: a merge always gives an array.
   */
  readonly merge?: false;
};
