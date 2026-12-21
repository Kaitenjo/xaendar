import type { HookHandler, Plugin } from 'vite';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';

/**
 * Vite plugin `configResolved` hook: records whether the plugin runs in a build, the root of Vite, whether the compiled
 * styles must be minified, which is the case in a production build whose CSS minification is not disabled, and whether
 * the components of the specs register the render of the server too: under Vitest, which serves the modules of the
 * specs (a library built by a spec is a build, compiled as any other).
 *
 * Styles are embedded in JS modules as strings, so the bundler's own CSS minification
 * never reaches them and the plugin has to minify them itself.
 *
 * @param state - The shared plugin state, whose `isBuild`, `minifyStyles` and `specServerRender` flags are set.
 * @returns The `configResolved` hook handler.
 */
export function createConfigResolvedHook(state: XaendarPluginState): NonNullable<HookHandler<Plugin['configResolved']>> {
  return function configResolved(config) {
    state.isBuild = config.command === 'build';
    state.root = config.root;
    state.minifyStyles = state.isBuild && config.build.cssMinify !== false;
    state.specServerRender = !state.isBuild && !!process.env.VITEST;
  };
}
