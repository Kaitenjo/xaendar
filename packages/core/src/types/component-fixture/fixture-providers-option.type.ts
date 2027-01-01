/**
 * The option `providers` of a fixture: a list `createInjector` of `@xaendar/di` takes, each provider checked against its
 * token, and nothing in an application without `@xaendar/di`.
 *
 * N.B. Deliberate: the member of a global interface each package declares, `@xaendar/di` alone with the type, since an
 * import of its types would not resolve where it is not installed. Read by the keys it has, `never` without `providers`.
 *
 * @template Values - The types of the values, in the order of the providers.
 */
export type FixtureProvidersOption<Values extends readonly unknown[]> = XaendarFixtureProviders<Values>[Extract<keyof XaendarFixtureProviders<Values>, 'providers'>];
