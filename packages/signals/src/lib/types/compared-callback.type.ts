import type { Computed } from '../models/computed/computed';

/**
 * The callback of a `Computed` together with the `equals` it was created with, which few of them have.
 */
export type ComparedCallback = {
  /**
   * The function producing the value.
   */
  readonly callback: (this: Computed) => unknown;
  /**
   * The function telling whether the value held and the one just produced are equal.
   */
  readonly equals: (this: Computed, value: unknown, newValue: unknown) => boolean;
};
