import { findPackageLibraries } from '@xaendar/compiler';
import { designTokens, DesignTokenProject } from '@xaendar/design-tokens';
import { listTokenFiles } from '@xaendar/language-core';
import { resolve, sep } from 'node:path';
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
 */
export function createTokenPlugins(config: XaendarConfig | undefined): Plugin[] {
  const { linked } = listTokenFiles(config ?? {});
  const plugins = [createLibraryTokensPlugin(config, linked)];
  if (linked.length) {
    plugins.push(designTokens({ tokens: linked, dir: process.cwd(), folders: Object.values(config?.libs ?? {}).map(({ root }) => root) }));
  }

  return plugins;
}

/**
 * Finds the libraries a project uses whose design tokens its pages do not load, so that their components read custom
 * properties without a value: neither `tokens` nor an import names the stylesheet, and the project does not declare them all
 * itself.
 *
 * @param config - The `xaendar.json` of the project.
 * @param linked - The stylesheets its pages link.
 * @param dir - The folder of the project.
 * @returns The names of the packages of the libraries.
 */
export function findUnloadedLibraryTokens(config: XaendarConfig | undefined, linked: readonly string[], dir: string): string[] {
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

  const project = new DesignTokenProject({ dir, tokens: linked });
  const { declarations } = project.variables;
  return libraries.filter(({ name, files, root, names }) => {
    const unloaded = files.filter(file => !project.loads(file));
    // A workspace may hold libraries its application does not use
    if (!unloaded.length || (root && !isImported(name, root, project))) {
      return false;
    }

    const own = new Set(unloaded.map(file => file.replaceAll(sep, '/')));
    const missing = (token: string): boolean => (declarations.get(token) ?? []).every(({ path }) => own.has(path));
    return (names ?? unloaded.flatMap(file => project.readFile(file)?.declarations.map(declaration => declaration.name) ?? [])).some(missing);
  }).map(({ name }) => name);
}

/**
 * Tells whether a project imports a library of its workspace, from a file out of the folder of the library.
 *
 * @param name - The name of the package of the library.
 * @param root - Its folder.
 * @param project - The files of the project.
 * @returns `true` when it does.
 */
function isImported(name: string, root: string, project: DesignTokenProject): boolean {
  const folder = `${root.replaceAll(sep, '/')}/`;
  const specifier = new RegExp(`['"]${RegExp.escape(name)}['"/]`);
  return Array.from(project.paths).some(path => !path.startsWith(folder) && specifier.test(project.readText(path)!));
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
    configResolved({ logger }) {
      for (const name of findUnloadedLibraryTokens(config, linked, process.cwd())) {
        logger.warn(`${name} publishes design tokens no page loads: its components read custom properties without a value. Add "${name}/tokens.css" to the tokens of xaendar.json, before your own.`);
      }
    }
  };
}
