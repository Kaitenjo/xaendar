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
 *
 * TypeScript 7, whose package exports no API (no `createSourceFile`), cannot check a template: in a project having it, or
 * no TypeScript, the module loads the one of `@xaendar/compiler`, which the packages of Xaendar in the project depend on:
 * found through them, a package manager linking only what the project declares.
 *
 * Node reads whole each `package.json` above the folder it looks from, even a link to a device, which never ends
 * (`/dev/zero`): the module looks at them first, since the project may be of others, and stops at one that is no file.
 *
 * One out of the project runs only when it belongs to the user or to the administrator, as the compiler extensions the
 * server loads: in a folder others write in (`/tmp`) anyone can leave a `node_modules`. Windows tells the owner of no file.
 */
export const TYPESCRIPT_MODULE = `const { realpathSync, statSync } = require('node:fs');
const { createRequire } = require('node:module');
const { join, sep } = require('node:path');
const dir = process.env.XAENDAR_PROJECT_DIR || process.cwd();
const projectRequire = createRequire(join(dir, 'package.json'));
const isReadable = path => {
  try {
    const stats = statSync(path);
    return stats.isFile() && stats.size > 0 && stats.size <= 10 * 1024 * 1024;
  } catch {
    return true;
  }
};
const manifests = projectRequire.resolve.paths('typescript').map(folder => join(folder, '..', 'package.json'));
const unreadable = manifests.find(path => !isReadable(path));
if (unreadable) {
  throw new Error('Xaendar: ' + unreadable + ' is no file, is empty or is larger than 10 MB: the TypeScript of the project cannot be looked for.');
}
const isTrusted = file => !process.getuid || file.startsWith(realpathSync(dir) + sep) || [0, process.getuid()].includes(statSync(file).uid);
const loadFrom = findRequire => {
  try {
    const require = findRequire();
    const typescript = isTrusted(require.resolve('typescript')) && require('typescript');
    return typescript.createSourceFile && typescript;
  } catch {}
};
const requireOf = (find, name) => createRequire(find.resolve(name + '/package.json'));
const loadThrough = name => loadFrom(() => requireOf(requireOf(projectRequire, name), '@xaendar/compiler'));
module.exports = loadFrom(() => projectRequire) || loadFrom(() => requireOf(projectRequire, '@xaendar/compiler')) || loadThrough('@xaendar/cli') || loadThrough('@xaendar/build-tools');
if (!module.exports) {
  throw new Error('Xaendar: no TypeScript 6 can be found from ' + dir + ': install typescript@6 in the project, whose template checks TypeScript 7 cannot run. In a project of yarn without node_modules (PnP), set nodeLinker: node-modules in .yarnrc.yml.');
}
`;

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
    // The bundle is no module of the compiler: the extensions get the one of the project (see `findCompilerHost`)
    define: { 'import.meta.url': 'undefined' },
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
