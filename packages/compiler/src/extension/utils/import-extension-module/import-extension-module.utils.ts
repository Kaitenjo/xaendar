import Module from 'node:module';
import { pathToFileURL } from 'node:url';
import type { CompilerExtensionEntry } from '../../../types/compiler-extension-entry.type';
import { createExtensionResolver } from '../extension-resolver/extension-resolver.utils';

/**
 * Settles once the last module asked for is imported, or failed to be.
 */
let lastImport: Promise<unknown> = Promise.resolve();

/**
 * How many imports failed. Node keeps the failure of a module under its URL, as when a package is imported while its
 * dependencies are being installed, so the modules imported after one take other URLs.
 */
let failures = 0;

/**
 * Imports the module of a compiler extension, or of the tools a package builds beside it, under the time it was modified
 * at: a module changed is imported again, in the language server with the modules it imports that changed too.
 *
 * An extension imports `@xaendar/compiler/extension`, and gets the compiler importing it, in the editor the one of the
 * project (see {@link createExtensionResolver}), whatever its own package reaches: the contexts and the nodes an extension takes
 * and gives belong to one copy of the compiler, and the code written with two reads constants never declared. Its package
 * may reach another copy, as one linked from its own folder (`npm install ../shout`) does, or none, the compiler being an
 * optional peer that some package managers let a package import only when the project declares it (yarn, with its default
 * layout or with `nodeLinker: pnpm`).
 *
 * The modules are imported one at a time: what gives them the compiler acts on every import of the process meanwhile,
 * and the language server loads the extensions of several projects at once, each with a compiler of its own.
 *
 * @param entry - The module, as `findCompilerExtensionEntries` finds it.
 * @param projectDir - The folder of the project the module is imported for.
 * @returns What the module exports.
 * @throws What the module throws, or the error of Node for one it cannot find.
 */
export function importExtensionModule(entry: Pick<CompilerExtensionEntry, 'file' | 'mtimeMs'>, projectDir: string): Promise<Readonly<Record<string, unknown>>> {
  const imported = lastImport.then(() => importWithCompiler(entry, projectDir));
  lastImport = imported.catch(() => undefined);
  return imported;
}

/**
 * Imports a module, giving it the compiler of the project (see {@link importExtensionModule}).
 *
 * @param entry - The module.
 * @param projectDir - The folder of the project.
 * @returns What the module exports.
 * @throws What the module throws, or the error of Node for one it cannot find.
 */
async function importWithCompiler({ file, mtimeMs }: Pick<CompilerExtensionEntry, 'file' | 'mtimeMs'>, projectDir: string): Promise<Readonly<Record<string, unknown>>> {
  // The Node of an editor running the language server may not have it: its extensions import what their packages reach
  const hooks = (Module as Partial<typeof Module>).registerHooks?.({
    resolve: createExtensionResolver(import.meta.url, projectDir, versionUrl)
  });
  try {
    return await import(/* @vite-ignore */ versionUrl(pathToFileURL(file).href, mtimeMs));
  } catch (error) {
    failures++;
    throw error;
  } finally {
    hooks?.deregister();
  }
}

/**
 * Writes in the URL of a module what tells its versions apart: the time it was modified at, and the imports that failed.
 *
 * @param url - The URL of the module.
 * @param mtimeMs - The time.
 * @returns The URL to import it from.
 */
function versionUrl(url: string, mtimeMs: number): string {
  return `${url}?v=${mtimeMs}${failures ? `-${failures}` : ''}`;
}
