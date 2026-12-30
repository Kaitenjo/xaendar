import type { InjectOptions } from './inject-options.type';

/**
 * The options of an injection whose value may be `undefined`, when no provider gives the token: `optional` is `true`, or
 * known only at runtime, as in `{ optional: standalone }` or in options received from elsewhere.
 */
export type OptionalInjectOptions = InjectOptions & {
  /**
   * Left out, or `false`: a merge always gives an array.
   */
  readonly merge?: false;
};
