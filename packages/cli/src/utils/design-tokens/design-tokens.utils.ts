import { XaendarPluginError } from '@xaendar/build-tools';
import { findPackageLibraries } from '@xaendar/compiler';
import { designTokens, DesignTokenProject } from '@xaendar/design-tokens';
import { listBuildFolders, listTokenFiles } from '@xaendar/language-core';
import { existsSync } from 'node:fs';
import { posix, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';
import type { XaendarConfig } from '../../types/xaendar-config.type';

/**
 * A library publishing design tokens.
 */
type TokenLibrary = {
  /**
   * The name of its package.
   */
  readonly name: string;
  /**
   * The stylesheets declaring them.
   */
  readonly files: readonly string[];
  /**
   * The folder of its sources, for a library of the workspace.
   */
  readonly root?: string;
  /**
   * The names of the tokens, `undefined` for a library of the workspace, whose stylesheets tell them.
   */
  readonly names?: readonly string[];
};

/**
 * Creates the plugins for the design tokens of the project in the working directory: the one linking and checking the
 * stylesheets its `xaendar.json` lists (`tokens`), when it lists some, and the one warning about the libraries whose tokens
 * no page loads.
 *
 * @param config - The content of the file.
 * @returns The plugins.
 * @throws If a stylesheet of a library of the workspace they link is missing (see {@link assertLibraryTokens}).
 */
export function createTokenPlugins(config: XaendarConfig | undefined): Plugin[] {
  const { linked } = listTokenFiles(config ?? {});
  const plugins = [createLibraryTokensPlugin(config, linked)];
  if (linked.length) {
    assertLibraryTokens(config, linked, process.cwd());
    plugins.push(designTokens({ tokens: linked, dir: process.cwd(), folders: Object.values(config?.libs ?? {}).map(({ root }) => root), exclude: listBuildFolders(config!) }));
  }

  return plugins;
}

/**
 * Checks that the stylesheets a list takes from the `tokens` of the libraries of the workspace exist. The plugin of the
 * design tokens refuses a missing one too, but knows only the list, whose paths start from the folder of the workspace: the
 * ones of a library start from its own.
 *
 * @param config - The `xaendar.json` of the workspace.
 * @param files - The stylesheets, as `listTokenFiles` gives them.
 * @param dir - The folder of the workspace.
 * @throws If one is missing.
 */
export function assertLibraryTokens(config: XaendarConfig | undefined, files: readonly string[], dir: string): void {
  for (const [name, { root, tokens }] of Object.entries(config?.libs ?? {})) {
    const missing = tokens?.find(token => files.includes(posix.join(root, token)) && !existsSync(resolve(dir, root, token)));
    if (missing) {
      throw new XaendarPluginError(`Cannot find ${resolve(dir, root, missing)}, which the tokens of the library ${name} list: write the path of a stylesheet from its folder, as src/tokens.css.`);
    }
  }
}

/**
 * Finds the libraries a project uses whose design tokens its pages do not load, so that their components read custom
 * properties without a value: neither `tokens` nor an import names the stylesheet, and the project does not declare them all
 * itself. A copy in the folder of a build is none of its values.
 *
 * @param config - The `xaendar.json` of the project.
 * @param linked - The stylesheets its pages link.
 * @param dir - The folder of the project.
 * @param outDir - The folder of the build of the application, relative to `dir` or absolute.
 * @returns The names of the packages of the libraries.
 */
export function findUnloadedLibraryTokens(config: XaendarConfig | undefined, linked: readonly string[], dir: string, outDir: string): string[] {
  const libraries = new Array<TokenLibrary>();
  for (const { root, manifest: { name, tokens } } of findPackageLibraries(dir) ?? []) {
    if (tokens?.length) {
      libraries.push({ name, files: [resolve(root, 'tokens.css')], names: tokens.map(token => token.name) });
    }
  }

  for (const [name, { root, tokens }] of Object.entries(config?.libs ?? {})) {
    if (tokens?.length) {
      libraries.push({ name, root: resolve(dir, root), files: tokens.map(token => resolve(dir, root, token)) });
    }
  }

  if (!libraries.length) {
    return [];
  }

  const project = new DesignTokenProject({ dir, tokens: linked, exclude: [outDir, ...listBuildFolders(config ?? {})] });
  const { declarations } = project.variables;
  const unloadedLibraries = libraries
    .map(library => ({ ...library, files: library.files.filter(file => !project.loads(file)) }))
    .filter(({ files }) => files.length);
  const imported = findImported(unloadedLibraries, project);
  return unloadedLibraries.filter(({ name, files, root, names }) => {
    // A workspace may hold libraries its application does not use
    if (root && !imported.has(name)) {
      return false;
    }

    const own = new Set(files.map(file => file.replaceAll(sep, '/')));
    const missing = (token: string): boolean => (declarations.get(token) ?? []).every(({ path }) => own.has(path));
    return (names ?? files.flatMap(file => project.readFile(file)?.declarations.map(declaration => declaration.name) ?? [])).some(missing);
  }).map(({ name }) => name);
}

/**
 * Finds the libraries of its workspace a project imports, each from a file out of its own folder. A file is read from the
 * disk at each call of `readText`: once here, however many the libraries are.
 *
 * @param libraries - The libraries, the ones installed left aside.
 * @param project - The files of the project.
 * @returns The names of the packages of the ones imported.
 */
function findImported(libraries: readonly TokenLibrary[], project: DesignTokenProject): Set<string> {
  const imported = new Set<string>();
  const searched = libraries.flatMap(({ name, root }) => root ? { name, folder: `${root.replaceAll(sep, '/')}/`, specifiers: [`'${name}'`, `"${name}"`, `'${name}/`, `"${name}/`] } : []);
  for (const path of project.paths) {
    if (imported.size === searched.length) {
      break;
    }

    const text = project.readText(path) ?? '';
    for (const { name, folder, specifiers } of searched) {
      if (!path.startsWith(folder) && specifiers.some(specifier => text.includes(specifier))) {
        imported.add(name);
      }
    }
  }

  return imported;
}

/**
 * Creates the plugin warning about the libraries whose design tokens no page loads (see
 * {@link findUnloadedLibraryTokens}): they are never loaded on their own, since a project may give the names its own values.
 *
 * @param config - The `xaendar.json` of the project.
 * @param linked - The stylesheets its pages link.
 * @returns The plugin.
 */
function createLibraryTokensPlugin(config: XaendarConfig | undefined, linked: readonly string[]): Plugin {
  return {
    name: 'xaendar:library-tokens',
    // The preview and the specs build no page
    apply: (_config, { isPreview }) => !isPreview && !process.env['VITEST'],
    configResolved({ logger, root, build }) {
      // The build of the server follows the one of the browser, which told them
      if (build.ssr) {
        return;
      }

      for (const name of findUnloadedLibraryTokens(config, linked, process.cwd(), resolve(root, build.outDir))) {
        logger.warn(`${name} publishes design tokens no page loads: its components read custom properties without a value. Add "${name}/tokens.css" to the tokens of xaendar.json, before your own.`);
      }
    }
  };
}
