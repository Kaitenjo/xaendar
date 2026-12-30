/**
 * Whether the application is built for development, written by the plugin of `@xaendar/build-tools` in place of the
 * identifier (the `define` of Vite): `false` in a build for production. Nothing defines it where the package is not
 * bundled by the plugin, as in the tests and in a page using the signals alone.
 */
declare const __XAENDAR_DEV__: boolean | undefined;

/**
 * Whether the code of dev mode is kept: everywhere but in a build for production, where no one reads what it logs. Its
 * conditions read it before {@link isDevMode}, which the option of `loadSignals` sets while the page runs. In the
 * published package it is `false` for the bundlers giving the condition `production` (`schematics/src/lib/build-flags.ts`).
 *
 * N.B. Deliberate: an expression of the identifier the bundler replaces, exported as a constant and read directly in the
 * conditions, so that the bundler drops what it guards: behind `isDevMode()` alone the messages stay in every bundle.
 */
export const DEV_MODE = typeof __XAENDAR_DEV__ !== 'boolean' || __XAENDAR_DEV__;

/**
 * Whether the polyfill runs in dev mode, where it logs the errors of the callbacks and the invalid state transitions of
 * the Computed and of the Watchers (see `loadSignals`).
 */
let devMode = false;

/**
 * Sets the development mode flag.
 * @param mode - `true` to enable dev mode, `false` to disable it.
 */
export function setDevMode(mode: boolean): void {
  devMode = mode;
}

/**
 * Returns the current development mode state.
 * @returns `true` if dev mode is enabled, `false` otherwise.
 */
export function isDevMode(): boolean {
  return devMode;
}
