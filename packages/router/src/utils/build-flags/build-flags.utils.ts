/**
 * Whether the code is bundled for the server, written by the plugin of `@xaendar/build-tools` in place of the identifier
 * (the `define` of the environment of Vite): `false` in the bundle of the browser, `true` in the one of the server.
 * Nothing defines it where the router is not bundled by the plugin, as in the tests.
 */
declare const __XAENDAR_SERVER__: boolean | undefined;

/**
 * Whether the application is rendered on the server, written by the plugin of `@xaendar/build-tools` in place of the
 * identifier: `true` when `xaendar.json` declares `ssr`, `false` otherwise. The flag of the hydration of `@xaendar/core`,
 * read here too.
 */
declare const __XAENDAR_HYDRATION__: boolean | undefined;

/**
 * Whether the router may render the page of a request on the server: `false` only in the bundle of the browser of an
 * application bundled by the plugin of `@xaendar/build-tools`, which leaves out the start on a request, the response and
 * the transfer of what the routes preloaded. Where nothing defines {@link __XAENDAR_SERVER__}, it is `true`, but for the
 * bundlers giving the published package the condition `browser` (`schematics/src/lib/build-flags.ts`).
 *
 * N.B. Deliberate: an expression of the identifier the bundler replaces, exported as a constant, which the bundler folds
 * into `false` and inlines in the conditions reading it, dropping the code they guard and the modules only that code
 * imports. Do not read it through a function.
 */
export const SERVER = typeof __XAENDAR_SERVER__ !== 'boolean' || __XAENDAR_SERVER__;

/**
 * Whether the router may show a page the server rendered: `false` only in an application bundled by the plugin of
 * `@xaendar/build-tools` without `ssr` in `xaendar.json`, which leaves out the reading of what the server preloaded for
 * the first URL. Where nothing defines {@link __XAENDAR_HYDRATION__}, it is `true`.
 *
 * N.B. Deliberate: read as {@link SERVER} is.
 */
export const HYDRATION = typeof __XAENDAR_HYDRATION__ !== 'boolean' || __XAENDAR_HYDRATION__;
