import remapping, { type SourceMapInput } from '@jridgewell/remapping';
import type { ExtensionModuleMap, ExtensionRegistry } from '@xaendar/compiler';
import * as typescript from 'typescript';
import { I18N_EXTENSION_NAME } from '../../costants/i18n-extension-name';
import { MODULE_FILE_RE, NODE_MODULES_RE } from '../../costants/module-file-regex';
import { describeTemplateWarning } from '../../plugin/plugin-utils/plugin.utils';
import type { ModuleTransformResult } from '../../types/module-transform-result.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';

/**
 * Tells whether the compiler extensions transform a module: a TypeScript or JavaScript file of the project, never one of an
 * installed package, a virtual module or one read with a query (the template and style modules, a module of another plugin).
 *
 * @param path - The id of the module.
 * @returns `true` for a module of the project.
 */
export function isTransformableModule(path: string): boolean {
  return !path.startsWith('\0') && !path.includes('?') && MODULE_FILE_RE.test(path) && !NODE_MODULES_RE.test(path);
}

/**
 * Finds the module transforms of the compiler extensions that run over a module of the project (see
 * {@link isTransformableModule}).
 *
 * N.B. Deliberate, for speed: the one of `@xaendar/i18n`, which a project loads as soon as it depends on the package, is
 * left out without the `i18n` option, since it would change nothing and Vitest would keep no module of the project in its
 * cache (see `createConfigureVitestHook`).
 *
 * @param state - The shared plugin state: the extensions of the project and their options.
 * @param path - The id of the module, the path of its file.
 * @returns The transforms, in their order, none for a module left as it is.
 */
export function findModuleTransforms(state: Pick<XaendarPluginState, 'extensions' | 'extensionOptions'>, path: string): ExtensionRegistry['moduleTransforms'] {
  const entries = state.extensions?.registry.moduleTransforms;
  if (!entries?.length || !isTransformableModule(path)) {
    return [];
  }

  return state.extensionOptions?.[I18N_EXTENSION_NAME] ? entries : entries.filter(({ extension }) => extension !== I18N_EXTENSION_NAME);
}

/**
 * Runs the module transforms of the compiler extensions (`CompilerExtension.transformModule`) of the project over a module:
 * each is given the code the one before returned, with its options (`XaendarPluginState.extensionOptions`), if any, and the
 * TypeScript of the plugin. The warnings they report are given to `warn` with the file, the line and the code they are
 * about; the map of each rewrite is composed with the ones before, so that the code maps back to the module as it was given.
 *
 * A build without an extension with a module transform costs the test of the state, and a module that is not one of the
 * project (see {@link isTransformableModule}) that and the test of its id: nothing is read.
 *
 * @param state - The shared plugin state: the extensions of the project and their options.
 * @param code - The code of the module.
 * @param path - The id of the module, the path of its file.
 * @param warn - Shows a warning.
 * @returns The new code with its map, `undefined` when no extension changed the module.
 * @throws An `Error` naming the file and, when the extension tells where, the line and the code, if a transform throws.
 */
export function transformModules(state: Pick<XaendarPluginState, 'extensions' | 'extensionOptions'>, code: string, path: string, warn: (message: string) => void): ModuleTransformResult | undefined {
  const entries = findModuleTransforms(state, path);
  if (!entries.length) {
    return undefined;
  }

  let current = code;
  let changed = false;
  const maps = new Array<ExtensionModuleMap | undefined>();
  for (let i = 0; i < entries.length; i++) {
    const { extension, transformModule } = entries[i];
    // The code of the module as this extension reads it: the spans it gives are offsets in it
    const read = current;
    let result: ReturnType<typeof transformModule>;
    try {
      result = transformModule({ code: read, fileName: path }, { options: state.extensionOptions?.[extension], typescript, report: warning => warn(`${path}\n${describeTemplateWarning(read, warning)}`) });
    } catch (error) {
      throw describeModuleError(error, read, path);
    }

    if (result) {
      current = result.code;
      changed = true;
      maps.push(result.map);
    }
  }

  return changed ? { code: current, map: composeMaps(maps) } : undefined;
}

/**
 * Composes the source maps of the rewrites of a module, the first written first, into the one of the whole: the code the
 * last gave maps back to the code the first was given.
 *
 * @param maps - The map of each rewrite, `undefined` for one that gave none.
 * @returns The map: a map that maps nothing when a rewrite gave none.
 */
export function composeMaps(maps: readonly (ExtensionModuleMap | undefined)[]): ExtensionModuleMap {
  if (maps.length === 1 && maps[0]) {
    return maps[0];
  }

  if (maps.some(map => !map)) {
    return { version: 3, sources: [], names: [], mappings: '' };
  }

  return remapping([...maps].reverse() as SourceMapInput[], () => null) as unknown as ExtensionModuleMap;
}

/**
 * Describes what a module transform threw, with the file and, when the error carries the span of the code it is about, its
 * line and column and the code.
 *
 * @param error - What was thrown.
 * @param code - The code the extension was given.
 * @param path - The file.
 * @returns The error to throw.
 */
function describeModuleError(error: unknown, code: string, path: string): Error {
  const { message, cause } = error instanceof Error ? error : new Error(String(error));
  if (typeof cause === 'object' && cause !== null && typeof (cause as { start?: unknown }).start === 'number' && typeof (cause as { end?: unknown }).end === 'number') {
    return new Error(`${path}\n${describeTemplateWarning(code, { span: cause as { start: number; end: number }, message })}`);
  }

  return new Error(`${path}\n${message}`);
}
