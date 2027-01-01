/**
 * The type of the option `providers` of the fixtures of `@xaendar/core/testing`, which holds no type of this package
 * since an application may not have it: the declaration of core, without a list, merges with this one where the
 * package is installed. `Values` is inferred from the list, as `createInjector` infers it.
 *
 * @template Values - The types of the values, in the order of the providers.
 */
interface XaendarFixtureProviders<Values extends readonly unknown[]> {
  /**
   * The providers, without initializers.
   */
  readonly providers: import('@xaendar/di').InjectorProvidersOf<Values>;
}
