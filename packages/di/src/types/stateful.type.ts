/**
 * A node, read for what the injector keeps in it (see `STATE` and `PROVIDERS` of `injector.utils`).
 */
export type Stateful = {
  /**
   * The values the providers of the node created, or the providers it received one by one.
   */
  [key: symbol]: unknown;
};
