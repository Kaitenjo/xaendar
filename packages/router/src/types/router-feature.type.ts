import type { Router } from '../models/router/router.model';
import type { RouterOptions } from './router-options.type';

/**
 * What a function such as `withGuards()` gives `provideRouter`: a part of the router an application bundles only by
 * asking for it. Made by those functions only.
 */
export type RouterFeature = {
  /**
   * Its place among the features extending the router, whatever the order they are given in: one per feature.
   */
  readonly order: number;
  /**
   * Extends the class of the router with what the feature does, `undefined` for a feature giving a value only.
   *
   * @param Base - The class of the router, extended by the features before it.
   * @returns The class extended.
   * @internal
   */
  readonly extend?: (Base: typeof Router) => typeof Router;
  /**
   * The values it gives the router.
   *
   * @internal
   */
  readonly options?: RouterOptions;
};
