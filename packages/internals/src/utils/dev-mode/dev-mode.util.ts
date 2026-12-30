/**
 * Whether the application runs in development, written by the plugin of `@xaendar/build-tools` in place of the
 * identifier (the `define` of Vite): `false` in the code of an application built for production.
 */
declare const __XAENDAR_DEV__: boolean | undefined;

/**
 * Whether the code of an application is checked for the mistakes a first run in development shows: everywhere but in an
 * application the plugin of `@xaendar/build-tools`, or a bundler giving the condition `production`
 * (`schematics/src/lib/build-flags.ts`), built for production.
 *
 * N.B. Deliberate: `process.env.NODE_ENV` is never read, unlike the `DEV_MODE` of core. The compiler applies the same
 * checks to the templates, and `xd build` runs it with `NODE_ENV=production`: they would be left out of the build. Node gives no such condition.
 */
export const DEV_MODE = typeof __XAENDAR_DEV__ !== 'boolean' || __XAENDAR_DEV__;
