import { cacheDeclarationFiles } from '@xaendar/compiler';
import { escapeControls } from '@xaendar/internals';
import { cacheRealFiles } from '@xaendar/language-core';
import type { HookHandler, Plugin } from 'vite';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { registerPackageLibraries } from '../../utils/package-libraries/package-libraries.utils';
import { describeStaticComponents, findStaticComponents } from '../../utils/static-components/static-components.utils';

/**
 * Vite plugin `buildStart` hook: stops the build of a project whose `tsconfig.json` cannot be read, which would go on
 * with the default options and without its files (the dev server warns of it once, and goes on). Registers the selectors
 * of the compiled libraries the project depends on, which its components and directives cannot declare again (see
 * `registerPackageLibraries`). In the build of a project rendering on the server with `ssr.staticComponents`, finds the
 * static components, which the hooks compiling the modules read, and reports them once, from the environment of the
 * browser. Without the option, a report asked for tells that there is none. The dev server keeps every component in the
 * browser, so that a change reaches only the modules it touches.
 *
 * The type-check reads the version and the existence of each file of the project once (`cacheRealFiles`), and the
 * metadata of the components check the files they read and resolve the modules once (`cacheDeclarationFiles`): nothing
 * changes during a build, and in the dev server and the watch mode the `watchChange` hook reports every change.
 *
 * @param state - The shared plugin state, whose `staticComponents` are set.
 * @returns The `buildStart` hook handler.
 */
export function createBuildStartHook(state: XaendarPluginState): NonNullable<HookHandler<Plugin['buildStart']>> {
  return async function buildStart(this) {
    cacheRealFiles();
    cacheDeclarationFiles();
    if (state.projectError) {
      if (state.isBuild) {
        throw new Error(state.projectError);
      }

      this.warn(state.projectError);
    }

    const browser = !state.strategies[this.environment.config.consumer].server;
    // Two libraries defining a selector work through a scope of the application: a warning, never a failure, which the server would repeat
    const conflicts = state.packageLibraries ? registerPackageLibraries(state.packageLibraries) : undefined;
    if (browser && conflicts?.length) {
      for (let i = 0; i < conflicts.length; i++) {
        this.warn(escapeControls(conflicts[i]));
      }
    }

    if (!state.isBuild) {
      return;
    }

    if (state.ssr?.staticComponents) {
      state.staticComponents = await findStaticComponents(state);
      if (browser) {
        state.logInfo(describeStaticComponents(state.staticComponents, state.staticReport));
      }
    } else if (state.staticReport && browser) {
      state.logInfo('Xaendar: the static components are not searched, so there is nothing to report: set ssr.staticComponents to search them');
    }
  };
}
