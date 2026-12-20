/**
 * The options of `whenStable`.
 */
export type WhenStableOptions = {
  /**
   * Whether to wait for the resources loading (`resource()` of `@xaendar/core/signals`), and for what their values
   * update in turn: `true` by default. `false` waits only for the effects, the template updates and the queries, so
   * that a test reads the state a resource shows while it loads.
   */
  resources?: boolean;
};
