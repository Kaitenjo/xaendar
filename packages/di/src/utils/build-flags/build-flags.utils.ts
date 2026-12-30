/**
 * Whether the code is bundled for the server, written by the plugin of `@xaendar/build-tools` in place of the identifier
 * (the `define` of the environment of Vite): `false` in the bundle of the browser, `true` in the one of the server.
 * Nothing defines it where the package is not bundled by the plugin, as in the tests and in an application of plain web
 * components.
 */
declare const __XAENDAR_SERVER__: boolean | undefined;

/**
 * Whether `@xaendar/ssr` may render the elements injecting values: `false` only in the bundle of the browser of an
 * application bundled by the plugin of `@xaendar/build-tools`, which leaves out what starts the injectors of a DOM calling
 * no `connectedCallback`, and what disposes of the values of a page once it is written. Where nothing defines
 * {@link __XAENDAR_SERVER__}, it is `true`, but for the bundlers giving the published package the condition `browser`
 * (`schematics/src/lib/build-flags.ts`).
 *
 * N.B. Deliberate: an expression of the identifier the bundler replaces, exported as a constant, which the bundler folds
 * into `false` and inlines in the conditions reading it, dropping the code they guard. Do not read it through a function.
 */
export const SERVER = typeof __XAENDAR_SERVER__ !== 'boolean' || __XAENDAR_SERVER__;
