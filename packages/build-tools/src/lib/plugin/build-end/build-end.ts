import { getLanguageService } from '@xaendar/language-core';
import type { HookHandler, Plugin } from 'vite';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { findStartModules } from '../../utils/start-modules/start-modules.utils';
import { reportTemplateDiagnostics } from '../../utils/template-type-check/template-type-check.utils';
import { collectProjectDiagnostics, formatTypeDiagnostics } from '../../utils/type-check/type-check.utils';

/**
 * Vite plugin `buildEnd` hook: in a build, type-checks the templates the `transform` hook left to it, all on one
 * program, reporting their diagnostics as the hook does, then the whole program as `tsc --noEmit` does, since Vite only
 * strips the types. The build fails once every error is logged, the ones of the components the `transform` hook could not
 * compile included. In a build that already failed, because of an import that does not resolve for instance, only the
 * templates left are checked. The build of the server checks nothing, since the one of the browser checks the same program.
 *
 * Then it finds the modules the application always loads as it starts, which its page preloads (see `findStartModules`).
 *
 * @param state - The shared plugin state (project compiler options/file names, logger).
 * @returns The `buildEnd` hook handler.
 */
export function createBuildEndHook(state: XaendarPluginState): NonNullable<HookHandler<Plugin['buildEnd']>> {
  return function buildEnd(this, error) {
    if (!state.strategies[this.environment.config.consumer].typeCheck) {
      return;
    }

    // Taken by the environment checking them, also when the build failed, so that no later build checks them
    const { pendingTypeChecks: pending = [], failedComponents: failed = new Set<string>() } = state;
    state.pendingTypeChecks = undefined;
    state.failedComponents = undefined;
    state.failedTemplates = undefined;
    if (!state.isBuild || error && !pending.length) {
      return;
    }

    const languageService = getLanguageService(state.compilerOptions, state.projectFileNames);
    for (let i = 0; i < pending.length; i++) {
      if (reportTemplateDiagnostics(message => this.warn(message), state, languageService, pending[i])) {
        failed.add(pending[i].componentPath);
      }
    }

    // The build fails with the error it has
    if (error) {
      return;
    }

    const diagnostics = collectProjectDiagnostics(languageService);
    if (diagnostics.length) {
      state.logError('', `[TypeChecker] Type check failed\n${formatTypeDiagnostics(diagnostics)}`);
    }

    if (failed.size) {
      this.error(`Failed to compile ${failed.size === 1 ? 'component' : 'components'} - ${[...failed].join(', ')}`);
    }

    if (diagnostics.length) {
      this.error(`Type check failed - ${diagnostics.length} error(s)`);
    }

    if (state.modulePreload && !state.ssr) {
      return findStartModules(this, state.host).then(modules => { state.startModules = modules; });
    }
  };
}
