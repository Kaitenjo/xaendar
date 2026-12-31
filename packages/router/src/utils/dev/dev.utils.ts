/**
 * Whether the application runs in development, written by the plugin of `@xaendar/build-tools` in place of the
 * identifier: `true` in its dev server, `false` in a build for production. The flag of the development mode of
 * `@xaendar/core`, read here too.
 */
declare const __XAENDAR_DEV__: boolean | undefined;

/**
 * Whether the router tells the developer what a table of routes misses: only in an application the plugin of
 * `@xaendar/build-tools` serves in development. Where nothing defines {@link __XAENDAR_DEV__}, as in the tests and in an
 * application bundled otherwise, it is `false`: the router tells nothing it was not asked.
 *
 * N.B. Deliberate: an expression of the identifier the bundler replaces, exported as a constant and read directly in
 * the conditions, as `SERVER` of `utils/build-flags` is: the bundler drops the warnings from a build for production.
 */
export const DEV = typeof __XAENDAR_DEV__ === 'boolean' && __XAENDAR_DEV__;

/**
 * Warns that no route matches a path: the outlets show nothing there, which a `**` route would catch.
 *
 * @param path - The path, from the root of the application.
 */
export function warnUnmatched(path: string): void {
  console.warn(`@xaendar/router: no route matches "${path}", the outlets show nothing there: add a last route { path: '**', component: … } for the page not found`);
}

/**
 * Warns that the routes declare what no feature given to `provideRouter` applies.
 *
 * @param declared - The property of the routes.
 * @param feature - The name of the feature applying it.
 */
export function warnIgnored(declared: string, feature: string): void {
  console.warn(`@xaendar/router: the ${declared} of the routes does nothing without ${feature}() in provideRouter`);
}
