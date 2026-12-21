/**
 * The origin of the site, as `@xaendar/build-tools` defines it from the `ssr.origin` of the `xaendar.json` of the
 * project: undefined where the project gives none and where the application is bundled otherwise.
 */
declare const __XAENDAR_ORIGIN__: string | undefined;

/**
 * The public origin of the site (`https://example.com`), which the project declares once for the server and the
 * browser: a server behind a proxy only sees the address the proxy calls it with, `http://` and often another host.
 * `undefined` where nothing defines {@link __XAENDAR_ORIGIN__}: the origin is then the one of the request or of the
 * document.
 */
export const SITE_ORIGIN = typeof __XAENDAR_ORIGIN__ === 'string' ? __XAENDAR_ORIGIN__ : undefined;
