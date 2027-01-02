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
 * Each ES module the extension imports takes the time it was modified at in its URL too: the language servers and the dev
 * server go on while the packages are updated, and Node keeps for good a module it imported, under its URL.
 * N.B. Deliberate: not the running compiler nor what it imports, which have no time in their URLs: with one they would be
 * another copy. The bundle of the language server is a copy of its own, so there the compiler of the project takes its time.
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
    const runningCompiler = compiler !== undefined && (COMPILER_ENTRY.test(specifier) || !context.parentURL?.includes('?v='));
    // Node keeps a CommonJS module by its file, whatever its URL; the extension itself comes with its time
    if (runningCompiler || !context.conditions.includes('import') || format === 'commonjs' || !url.startsWith('file:') || url.includes('?')) {
      return found;
    }

    return { ...found, url: versionUrl(url, statSync(fileURLToPath(url)).mtimeMs) };
  };
}
