import { resolve } from 'node:path';
import { build as tsupBuild } from 'tsup';
import { collectBundledPackages, writeNotices } from './third-party-notices.js';

/**
 * The namespace of the module standing for TypeScript in the bundle.
 */
const TYPESCRIPT_NAMESPACE = 'xaendar-project-typescript';

/**
 * The module standing for TypeScript in the bundle: it loads the TypeScript of the user's project, resolved as Node
 * resolves it from the folder `XAENDAR_PROJECT_DIR` names (the working directory without it), so from the folders
 * above it too (the root of a workspace hoisting it). `NODE_PATH` would not do: Node looks first in the `node_modules`
 * above the bundle, where another copy can be, and never in the ones above the folder it names.
 */
const TYPESCRIPT_MODULE = [
  'const { createRequire } = require(\'node:module\');',
  'const { join } = require(\'node:path\');',
  'const dir = process.env.XAENDAR_PROJECT_DIR || process.cwd();',
  'try {',
  '  module.exports = createRequire(join(dir, \'package.json\'))(\'typescript\');',
  '} catch (error) {',
  '  throw new Error(`Xaendar: TypeScript cannot be found from ${dir}: install typescript in the project.`, { cause: error });',
  '}',
  ''
].join('\n');

/**
 * Bundles `@xaendar/language-server` into `server.cjs`, the language server of the Claude Code plugin, run from the
 * `schematics` folder, with the licenses of the packages it holds beside it (see {@link writeNotices}): both files are the
 * same whichever folder they are written to, which the check of the committed ones relies on.
 *
 * TypeScript is not bundled: a bundled copy would look for its `lib.*.d.ts` files next to the bundle. Every import of
 * it leads to one module loading the TypeScript of the user's project (see {@link TYPESCRIPT_MODULE}), whose folder the
 * plugin's `.lsp.json` gives in `XAENDAR_PROJECT_DIR`.
 *
 * @param outDir - The folder to write the two files to, emptied first.
 * @returns A promise resolving once they are written.
 */
export async function buildClaudePluginServer(outDir: string): Promise<void> {
  const bundledPackages = new Set<string>();
  await tsupBuild({
    entry: { server: resolve('../packages/language-server/src/lib/server/server.ts') },
    outDir,
    format: ['cjs'],
    platform: 'node',
    target: 'node18',
    bundle: true,
    esbuildPlugins: [{
      name: 'xaendar-project-typescript',
      setup(build) {
        build.onResolve({ filter: /^typescript$/ }, () => ({ path: 'typescript', namespace: TYPESCRIPT_NAMESPACE }));
        build.onLoad({ filter: /.*/, namespace: TYPESCRIPT_NAMESPACE }, () => ({ contents: TYPESCRIPT_MODULE, loader: 'js' }));
      }
    }, collectBundledPackages(bundledPackages)],
    dts: false,
    sourcemap: false,
    minify: false,
    clean: true,
    tsconfig: '../tsconfig.json',
  });

  writeNotices(bundledPackages, outDir);
}
