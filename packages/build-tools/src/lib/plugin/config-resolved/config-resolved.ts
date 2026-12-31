import { describeUnlistedExtensions } from '@xaendar/compiler';
import type { HookHandler, Plugin } from 'vite';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { toLocaleBases } from '../../utils/i18n-runtime/i18n-runtime.utils';
import { refreshResolvers } from '../../utils/path-resolvers/path-resolvers.utils';

/**
 * The warnings of the compiler extensions not listed told by this process, each once.
 */
const toldUnlisted = new Set<string>();

/**
 * Vite plugin `configResolved` hook: records whether the plugin runs in a build, the root and the base of Vite, whether the compiled
 * styles must be minified, which is the case in a production build whose CSS minification is not disabled, whether the
 * pages of a build preload their modules, and whether the components of the specs register the render of the server too:
 * under Vitest, which serves the modules of the specs (a library built by a spec is a build, compiled as any other).
 *
 * Styles are embedded in JS modules as strings, so the bundler's own CSS minification
 * never reaches them and the plugin has to minify them itself.
 *
 * The resolvers Vite creates from the configuration look for the files again after a change (see `refreshResolvers`).
 *
 * It warns of the dependencies providing a compiler extension the project does not list, once for all the builds of a
 * command (the browser, the server, each locale).
 *
 * In a build holding every locale whose URLs tell the one of a page, it gives each its path below the resolved `base`.
 *
 * @param state - The shared plugin state, whose `isBuild`, `minifyStyles`, `modulePreload` and `specServerRender` flags are set,
 *   with the compiler extensions loaded.
 * @returns The `configResolved` hook handler.
 * @throws When such a build has a relative `base` (see `toLocaleBases`).
 */
export function createConfigResolvedHook(state: XaendarPluginState): NonNullable<HookHandler<Plugin['configResolved']>> {
  return function configResolved(config) {
    refreshResolvers(config);
    state.isBuild = config.command === 'build';
    state.root = config.root;
    state.base = config.base;
    state.minifyStyles = state.isBuild && config.build.cssMinify !== false;
    state.modulePreload = state.isBuild && !state.library && config.build.modulePreload !== false;
    state.specServerRender = !state.isBuild && !!process.env.VITEST;
    const unlisted = describeUnlistedExtensions(state.extensions?.unlisted ?? []);
    if (unlisted && !toldUnlisted.has(unlisted)) {
      toldUnlisted.add(unlisted);
      config.logger.warn(unlisted);
    }

    const { i18nRuntime } = state;
    if (i18nRuntime && i18nRuntime.options.url !== 'none') {
      i18nRuntime.bases = toLocaleBases(i18nRuntime.locales, config.base);
    }
  };
}
