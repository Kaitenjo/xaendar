/**
 * The type of the option `providers` of the fixtures of `@xaendar/core/testing`, which holds no list here, so that the
 * option takes nothing in an application without `@xaendar/di`: its own declaration, where it is installed, merges with
 * this one and gives the list as `providers`.
 *
 * @template Values - The types of the values, in the order of the providers.
 */
interface XaendarFixtureProviders<Values extends readonly unknown[]> {
  /**
   * Never read: it uses the type parameter, which every declaration of the interface must have.
   */
  readonly values?: Values;
}
