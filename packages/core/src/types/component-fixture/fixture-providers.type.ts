/**
 * The providers given to the component of a fixture, as `@xaendar/di` reads them (see `_createFixtureProviders`).
 */
export type FixtureProviders = {
  /**
   * The providers, as the test wrote them.
   */
  readonly providers: readonly unknown[],
  /**
   * The injectors `@xaendar/di` creates at the first lookup, one for each copy of it, disposed of with the fixture.
   */
  readonly injectors: Map<unknown, Disposable>
};
