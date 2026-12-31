import { statSync } from 'node:fs';
import type { ResolveHookSync } from 'node:module';
import { fileURLToPath } from 'node:url';
import { findCompilerHost } from '../compiler-host/compiler-host.utils';

/**
 * The entries of this package an extension imports.
 */
const COMPILER_ENTRY = /^@xaendar\/compiler(?:\/|$)/;

/**
 * Creates what tells Node the files of the modules a compiler extension imports: the compiler of the project for
 * `@xaendar/compiler` (see {@link findCompilerHost}), what its package reaches for the others.
 *
 * In the language server each ES module takes the time it was modified at in its URL too: the process goes on while the
 * packages are updated, and Node keeps for good a module it imported, under its URL. N.B. Deliberate: not in a build,
 * where the extension must get the compiler running it, which has no time in its URL and would be another copy with one.
 *
 * @param compiler - The URL of a module of the running compiler, `undefined` in the bundle of the language server.
 * @param projectDir - The folder of the project.
 * @param versionUrl - Writes a time in the URL of a module.
 * @returns The hook for `Module.registerHooks`.
 */
export function createExtensionResolver(compiler: string | undefined, projectDir: string, versionUrl: (url: string, mtimeMs: number) => string): ResolveHookSync {
  /**
   * Finds the file of a module, from the compiler of the project when it is one of its entries.
   */
  const find: ResolveHookSync = (specifier, context, nextResolve) => {
    const parentURL = COMPILER_ENTRY.test(specifier) ? findCompilerHost(compiler, projectDir) : undefined;
    if (parentURL !== undefined) {
      try {
        return nextResolve(specifier, { ...context, parentURL });
      } catch {
        // The compiler running from its sources, or a project whose CLI is not whole: the one the package reaches
      }
    }

    return nextResolve(specifier, context);
  };

  return (specifier, context, nextResolve) => {
    const found = find(specifier, context, nextResolve);
    const { url, format } = found;
    // Node keeps a CommonJS module by its file, whatever its URL; the extension itself comes with its time
    if (compiler !== undefined || !context.conditions.includes('import') || format === 'commonjs' || !url.startsWith('file:') || url.includes('?')) {
      return found;
    }

    return { ...found, url: versionUrl(url, statSync(fileURLToPath(url)).mtimeMs) };
  };
}
