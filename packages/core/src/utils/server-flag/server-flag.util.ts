/**
 * Whether the code is bundled for the server, written by the plugin of `@xaendar/build-tools` in place of the identifier
 * (the `define` of the environment of Vite): `false` in the code of the browser, `true` in the one of the server. Nothing
 * defines it where the code of core is not bundled by the plugin, as in the tests.
 */
declare const __XAENDAR_SERVER__: boolean | undefined;

/**
 * Whether the runtime may render on the server: `false` only in the code of the browser of an application the plugin of
 * `@xaendar/build-tools` serves or bundles, which leaves out what only the server needs. Where nothing defines
 * {@link __XAENDAR_SERVER__}, it is `true`, but for the bundlers giving the published package the condition `browser`
 * (`schematics/src/lib/build-flags.ts`).
 *
 * N.B. Deliberate: read as `HYDRATION` is, an expression the bundler folds into a constant. Do not read it through a
 * function.
 */
export const SERVER = typeof __XAENDAR_SERVER__ !== 'boolean' || __XAENDAR_SERVER__;
