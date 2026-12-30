import Module from 'node:module';
import { pathToFileURL } from 'node:url';
import type { CompilerExtensionEntry } from '../../../types/compiler-extension-entry.type';
import { findCompilerHost } from '../compiler-host/compiler-host.utils';

/**
 * The entries of this package an extension imports.
 */
const COMPILER_ENTRY = /^@xaendar\/compiler(?:\/|$)/;

/**
 * Imports the module of a compiler extension, or of the tools a package builds beside it, under the time it was modified
 * at: a module changed is imported again.
 *
 * An extension imports `@xaendar/compiler/extension`, and gets the compiler importing it, in the editor the one of the
 * project (see {@link findCompilerHost}), whatever its own package reaches: the contexts and the nodes an extension takes
 * and gives belong to one copy of the compiler, and the code written with two reads constants never declared. Its package
 * may reach another copy, as one linked from its own folder (`npm install ../shout`) does, or none, the compiler being an
 * optional peer that some package managers let a package import only when the project declares it (yarn, with its default
 * layout or with `nodeLinker: pnpm`).
 *
 * @param entry - The module, as `findCompilerExtensionEntries` finds it.
 * @param projectDir - The folder of the project the module is imported for.
 * @returns What the module exports.
 * @throws What the module throws, or the error of Node for one it cannot find.
 */
export async function importExtensionModule({ file, mtimeMs }: Pick<CompilerExtensionEntry, 'file' | 'mtimeMs'>, projectDir: string): Promise<Readonly<Record<string, unknown>>> {
  // The Node of an editor running the language server may not have it: its extensions import what their packages reach
  const hooks = (Module as Partial<typeof Module>).registerHooks?.({
    resolve(specifier, context, nextResolve) {
      const parentURL = COMPILER_ENTRY.test(specifier) ? findCompilerHost(import.meta.url, projectDir) : undefined;
      if (parentURL !== undefined) {
        try {
          return nextResolve(specifier, { ...context, parentURL });
        } catch {
          // The compiler running from its sources, or a project whose CLI is not whole: the one the package reaches
        }
      }

      return nextResolve(specifier, context);
    }
  });
  try {
    return await import(/* @vite-ignore */ `${pathToFileURL(file).href}?v=${mtimeMs}`);
  } finally {
    hooks?.deregister();
  }
}
