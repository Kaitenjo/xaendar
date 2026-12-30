/**
 * Whether the code is bundled for the server, written by the plugin of `@xaendar/build-tools` in place of the identifier:
 * `false` in the bundle of the browser, `true` in the one of the server. Nothing defines it where the package is not
 * bundled by the plugin, as in the tests.
 */
declare const __XAENDAR_SERVER__: boolean | undefined;

/**
 * Whether the project renders on the server, written by the plugin of `@xaendar/build-tools`: `false` without `ssr` in
 * its `xaendar.json`.
 */
declare const __XAENDAR_HYDRATION__: boolean | undefined;

/**
 * Whether the application runs in development, written by the plugin of `@xaendar/build-tools`: `true` in its dev
 * server, `false` in a build for production.
 */
declare const __XAENDAR_DEV__: boolean | undefined;

/**
 * The origin of the site, as `@xaendar/build-tools` defines it from the `ssr.origin` of the `xaendar.json` of the
 * project: undefined where the project gives none and where the application is bundled otherwise.
 */
declare const __XAENDAR_ORIGIN__: string | undefined;

/**
 * Whether the code of the server is kept: everywhere but in the bundle of the browser, which leaves out what resolves
 * the URLs of a page rendered on the server and forwards its cookies. Where nothing defines {@link __XAENDAR_SERVER__},
 * the published package gives it `false` for the condition `browser` (`schematics/src/lib/build-flags.ts`).
 *
 * N.B. Deliberate: an expression of the identifier the bundler replaces, exported as a constant and read directly in
 * the conditions, so that the bundler drops what it guards.
 */
export const SERVER = typeof __XAENDAR_SERVER__ !== 'boolean' || __XAENDAR_SERVER__;

/**
 * Whether the server may write the value of a request into the page: without, the bundle of the browser leaves out what
 * names it there. Where nothing defines {@link __XAENDAR_HYDRATION__}, it is `true`.
 */
export const HYDRATION = typeof __XAENDAR_HYDRATION__ !== 'boolean' || __XAENDAR_HYDRATION__;

/**
 * Whether the application is built for development (any mode but `production`): the server resolves relative URLs
 * against the address the development server listens on, only when that server also renders the
 * page. `false` where nothing defines {@link __XAENDAR_DEV__}.
 */
export const DEV = typeof __XAENDAR_DEV__ === 'boolean' && __XAENDAR_DEV__;

/**
 * The public origin of the site (`ssr.origin`), `undefined` where nothing defines {@link __XAENDAR_ORIGIN__}.
 */
export const SITE_ORIGIN = typeof __XAENDAR_ORIGIN__ === 'string' ? __XAENDAR_ORIGIN__ : undefined;
