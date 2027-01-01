/**
 * The providers a test gives to a fixture (`providers` of `createFixture` of `@xaendar/core/testing`), kept under the
 * element of its component in the map both packages read (see `FIXTURE_PROVIDERS` of `injector.utils`).
 */
export type FixtureProviders = {
  /**
   * The providers, as the test wrote them.
   */
  readonly providers: readonly unknown[];
  /**
   * The injectors holding their values, which the fixture disposes of with it: the one each copy of the package created
   * at its first lookup, by the `inject` of the copy, since a test evaluating the modules again (`vi.resetModules()`)
   * runs more than one, and, by their token, the ones of the values created again from these providers.
   */
  readonly injectors: Map<unknown, Disposable>;
};
