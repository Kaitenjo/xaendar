import type { HookHandler, Plugin } from 'vite';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { toLocaleBases } from '../../utils/i18n-runtime/i18n-runtime.utils';

/**
 * Vite plugin `configResolved` hook: records whether the plugin runs in a build, the root of Vite, whether the compiled
 * styles must be minified, which is the case in a production build whose CSS minification is not disabled, whether the
 * pages of a build preload their modules, and whether the components of the specs register the render of the server too:
 * under Vitest, which serves the modules of the specs (a library built by a spec is a build, compiled as any other).
 *
 * Styles are embedded in JS modules as strings, so the bundler's own CSS minification
 * never reaches them and the plugin has to minify them itself.
 *
 * In a build holding every locale whose URLs tell the one of a page, it gives each its path below the resolved `base`.
 *
 * @param state - The shared plugin state, whose `isBuild`, `minifyStyles`, `modulePreload` and `specServerRender` flags are set.
 * @returns The `configResolved` hook handler.
 * @throws When such a build has a relative `base` (see `toLocaleBases`).
 */
export function createConfigResolvedHook(state: XaendarPluginState): NonNullable<HookHandler<Plugin['configResolved']>> {
  return function configResolved(config) {
    state.isBuild = config.command === 'build';
    state.root = config.root;
    state.minifyStyles = state.isBuild && config.build.cssMinify !== false;
    state.modulePreload = state.isBuild && !state.library && config.build.modulePreload !== false;
    state.specServerRender = !state.isBuild && !!process.env.VITEST;
    const { i18nRuntime } = state;
    if (i18nRuntime && i18nRuntime.options.url !== 'none') {
      i18nRuntime.bases = toLocaleBases(i18nRuntime.locales, config.base);
    }
  };
}
