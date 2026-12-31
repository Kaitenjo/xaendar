import { escapeControls } from '@xaendar/internals';
import type { HookHandler, Plugin } from 'vite';
import type { ModuleTransformResult } from '../../types/module-transform-result.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { checkProjectModule } from '../../utils/module-check/module-check.utils';
import { transformModules } from '../../utils/module-transform/module-transform.utils';

/**
 * The `transform` hook running before the ones of any plugin: the compiler extensions read the modules of the project as they
 * are written, as the commands of the CLI do. Transpiled, they would say something else: Vite writes the value of the member
 * of an `enum` in place of its name, which `@xaendar/i18n` names a placeholder after.
 *
 * The extensions first check a module (`checkModule` of `CompilerExtension`), whatever options the build gives them (see
 * `checkProjectModule`), an error failing the build and showing in the overlay of the dev server. The ones the build gives
 * options then transform it (`transformModule`: `@xaendar/i18n` replaces `msg` with its translation), and the plugins after
 * this one get the code they wrote, with its map.
 *
 * An error of an extension fails the build, naming the file, the line and the code; its warnings are warnings of Vite with
 * the same.
 *
 * @param state - The shared plugin state: the extensions of the project and their options.
 * @returns The `transform` hook handler.
 */
export function createSourceTransformHook(state: XaendarPluginState): NonNullable<HookHandler<Plugin['transform']>> {
  return function transform(this, code, path) {
    const failure = checkProjectModule(state, code, path, message => this.warn(escapeControls(message)));
    if (failure) {
      return this.error({ ...failure, message: escapeControls(failure.message) });
    }

    let module: ModuleTransformResult | undefined;
    try {
      // The server environment transforms the same module again: its warnings would be the browser's twice
      const server = state.strategies[this.environment.config.consumer].server;
      module = transformModules(state, code, path, message => { if (!server) { this.warn(escapeControls(message)); } });
    } catch (error) {
      return this.error(escapeControls((error as Error).message));
    }

    if (module) {
      // Written from the catalog of the locale or checked against the ones of all, which the dev server reads again when they change
      (state.i18nRuntime ?? state.i18nLocale)?.messageModules.add(path);
    }

    return module;
  };
}
