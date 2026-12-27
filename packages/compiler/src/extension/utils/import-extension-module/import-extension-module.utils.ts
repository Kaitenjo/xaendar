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
 * An extension imports `@xaendar/compiler/extension`, and its package leaves the compiler to who installs it (an optional
 * peer), since an application would install it in production too. A package manager that lets a package import only what it
 * or the project declares (yarn, with its default layout or with `nodeLinker: pnpm`) would then find none: the compiler
 * importing the module is the one it gets there, in the editor the one of the project (see {@link findCompilerHost}).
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
      try {
        return nextResolve(specifier, context);
      } catch (error) {
        const parentURL = COMPILER_ENTRY.test(specifier) ? findCompilerHost(import.meta.url, projectDir) : undefined;
        if (parentURL === undefined) {
          throw error;
        }

        return nextResolve(specifier, { ...context, parentURL });
      }
    }
  });
  try {
    return await import(/* @vite-ignore */ `${pathToFileURL(file).href}?v=${mtimeMs}`);
  } finally {
    hooks?.deregister();
  }
}
