import { TS_FILE_RE } from '../../costants/ts-file-regex';
import type { VitestPluginContext } from '../../types/vitest-plugin-context.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { findModuleTransforms } from '../../utils/module-transform/module-transform.utils';

/**
 * Matches the id of a virtual module of the plugin, one of a template or of a stylesheet, or one of the messages.
 */
const VIRTUAL_MODULE_RE = /virtual:xaendar-/;

/**
 * Vite plugin `configureVitest` hook: tells Vitest which modules it cannot keep on the disk from a run to the next one
 * (`fsModuleCache`, on by default). It names a module there by its own text, and reads it back with no hook of the plugin
 * run: the module would be the old one after a change of another file it is compiled from, and what its `transform` leaves
 * to the other hooks (`XaendarPluginState['moduleFiles']`, `messageModules`) would be missing.
 *
 * Transformed at each run:
 * - the files of the components, compiled from their template, the classes they inherit from and the options of the
 *   project, and any other naming `WebComponent`, whose errors would be told once;
 * - the virtual modules of the plugin;
 * - the modules a compiler extension may transform, from a catalog for instance.
 *
 * The constants of the configuration (the flags of the packages, which follow `xaendar.json`) are in no module Vitest
 * keeps: it gives them to the specs as globals.
 *
 * @param state - The shared plugin state: the extensions of the project and their options.
 * @returns The `configureVitest` hook.
 */
export function createConfigureVitestHook(state: XaendarPluginState): (context: VitestPluginContext) => void {
  return function configureVitest(context) {
    context.defineCacheKeyGenerator?.(({ id, sourceCode }) => {
      const [path] = id.split('?', 1);
      return VIRTUAL_MODULE_RE.test(id) || TS_FILE_RE.test(path) && sourceCode.includes('WebComponent') || findModuleTransforms(state, path).length
        ? false
        : undefined;
    });
  };
}
