import type { ComponentOrDirectiveMetadata, ImportedSymbol } from '@xaendar/compiler';
import { posix } from 'node:path';
import type { CompilerOptions } from 'typescript';
import type { Alias } from 'vite';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import type { BuildLibraryOptions } from '../../types/build-library-options.type';
import type { WorkspaceLibrary } from '../../types/workspace-library.type';
import type { XaendarLibraryOptions } from '../../types/xaendar-library-options.type';
import { resolvePosixPath, toPosixPath, toRealPath } from '../path/path.utils';

/**
 * The module exporting what a library publishes, relative to its folder, when its options name none.
 */
const DEFAULT_ENTRY = 'src/public-api.ts';

/**
 * A path of the `exports` of a package a secondary entry may take: `./` followed by a path not ending with `/`, without
 * the `*` of the patterns.
 */
const SECONDARY_ENTRY_PATH = /^\.\/[^*]*[^*/]$/;

/**
 * Resolves the libraries of the workspace from the options of the plugin: their folders, entries and the modules of
 * their secondary entries as real paths with forward slashes (see `toRealPath`), the defaults of the options they leave
 * out applied. A library reached through a link is named by the folder it leads to, as Vite names the modules it reads,
 * which `findWorkspaceLibrary` compares with its folder.
 *
 * @param libraries - The libraries, as the options of the plugin declare them.
 * @param cwd - The directory Vite is launched from, the relative folders are resolved against.
 * @returns The libraries, `undefined` when there is none.
 * @throws If a secondary entry takes a path that does not start with `./`, ends with `/` or holds a `*`.
 */
export function resolveWorkspaceLibraries(libraries: readonly XaendarLibraryOptions[] | undefined, cwd: string): WorkspaceLibrary[] | undefined {
  if (!libraries?.length) {
    return undefined;
  }

  return libraries.map(({ name, root, entry = DEFAULT_ENTRY, entries, ssr = false, customElements = [], strictEvents, wrappers, tokens }) => {
    const resolvedRoot = toRealPath(resolvePosixPath(cwd, root));
    const library: WorkspaceLibrary = { name, root: resolvedRoot, entry: toRealPath(resolvePosixPath(resolvedRoot, entry)), ssr, customElements };
    if (entries) {
      Object.assign(library, { entries: resolveSecondaryEntries(name, resolvedRoot, entries) });
    }

    if (strictEvents !== undefined) {
      Object.assign(library, { strictEvents });
    }

    if (wrappers) {
      Object.assign(library, { wrappers });
    }

    if (tokens) {
      Object.assign(library, { tokens: tokens.map(token => resolvePosixPath(resolvedRoot, token)) });
    }

    return library;
  });
}

/**
 * Resolves the modules of the secondary entries of a library against its folder, as real paths with forward slashes.
 *
 * @param name - The name of the library.
 * @param root - The folder of the library, its real path.
 * @param entries - The secondary entries, by the path of the `exports` of the package they take.
 * @returns The secondary entries, their modules resolved.
 * @throws If one takes a path that does not start with `./`, ends with `/` or holds a `*`.
 */
function resolveSecondaryEntries(name: string, root: string, entries: Readonly<Record<string, string>>): Record<string, string> {
  const resolved: Record<string, string> = {};
  const paths = Object.keys(entries);
  for (let i = 0; i < paths.length; i++) {
    if (!SECONDARY_ENTRY_PATH.test(paths[i])) {
      throw new XaendarPluginError(`The secondary entry "${paths[i]}" of ${name} is not a path of the exports of its package: write it as ./<path>, without a last / nor *, such as ./testing.`);
    }

    resolved[paths[i]] = toRealPath(resolvePosixPath(root, entries[paths[i]]));
  }

  return resolved;
}

/**
 * Finds the library a file belongs to: the one whose folder holds it.
 *
 * @param libraries - The libraries of the workspace, if any.
 * @param fileName - The path of the file.
 * @returns The library, `undefined` when the file belongs to none.
 */
export function findWorkspaceLibrary(libraries: readonly WorkspaceLibrary[] | undefined, fileName: string): WorkspaceLibrary | undefined {
  const path = toPosixPath(fileName);
  return libraries?.find(({ root }) => path.startsWith(`${root}/`));
}

/**
 * Builds the aliases leading the names of the libraries to their sources, as the `paths` of `tsconfig.json` do for
 * TypeScript: the name of a library to its entry, the name followed by the path of a secondary entry to its module, and
 * the name followed by any other path to the files beside the entry.
 *
 * @example
 * // @acme/ui → /ws/libraries/ui/src/public-api.ts, @acme/ui/card/card.xd.component → /ws/libraries/ui/src/card/card.xd.component
 * getLibraryAliases([{ name: '@acme/ui', root: '/ws/libraries/ui', entry: '/ws/libraries/ui/src/public-api.ts', … }]);
 *
 * @param libraries - The libraries of the workspace.
 * @returns The aliases, two for each library and one for each of its secondary entries.
 */
export function getLibraryAliases(libraries: readonly WorkspaceLibrary[]): Alias[] {
  const aliases = new Array<Alias>();
  for (let i = 0; i < libraries.length; i++) {
    const { name, entry, entries } = libraries[i];
    aliases.push({ find: new RegExp(`^${escapeRegExp(name)}$`), replacement: entry });
    if (entries) {
      const paths = Object.keys(entries);
      for (let j = 0; j < paths.length; j++) {
        aliases.push({ find: new RegExp(`^${escapeRegExp(`${name}${paths[j].slice(1)}`)}$`), replacement: entries[paths[j]] });
      }
    }

    aliases.push({ find: new RegExp(`^${escapeRegExp(name)}/(.*)$`), replacement: `${posix.dirname(entry)}/$1` });
  }

  return aliases;
}

/**
 * Escapes the characters of a text that a regular expression reads as operators.
 *
 * @param text - The text.
 * @returns The text, matched as it is by a regular expression.
 */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Makes a component of a library that does not render on the server render only in the browser, as it does in an
 * application rendering on the server, which gets no code of the server for it: the server of the project writes it
 * from its metadata, as a component declaring `ssr: { render: false }`, and never loads its module.
 *
 * @param imported - What an `@import` of a template imports.
 * @param libraries - The libraries of the workspace, if any.
 * @returns What the `@import` imports, a component of a library not rendering on the server marked as rendering only in the browser.
 */
export function markClientOnly<Imported extends ComponentOrDirectiveMetadata | ImportedSymbol>(imported: Imported, libraries: readonly WorkspaceLibrary[] | undefined): Imported {
  if (imported.type === 'component' && !imported.clientOnly && findWorkspaceLibrary(libraries, imported.modulePath)?.ssr === false) {
    imported.clientOnly = {};
  }

  return imported;
}

/**
 * Leads the names of the libraries of the workspace a library depends on to the folders of their builds, in the `paths`
 * of its options of TypeScript, in place of their sources: the library reads them as an application installing them
 * does, from their declarations and their manifests.
 *
 * @example
 * // @acme/ui → /ws/dist/ui (its package.json leads to its declarations), @acme/ui/card/card.xd.component → /ws/dist/ui/card/card.xd.component
 * withLibraryDependencies(options, { '@acme/ui': '/ws/dist/ui' });
 *
 * @param options - The options of TypeScript of the library.
 * @param dependencies - The libraries it depends on, by the name of their package, mapped to the folder of their build.
 * @returns The options, with the paths of the libraries; the same options when it depends on none.
 */
export function withLibraryDependencies(options: CompilerOptions, dependencies: BuildLibraryOptions['dependencies']): CompilerOptions {
  if (!dependencies) {
    return options;
  }

  const paths: Record<string, string[]> = Object.assign({}, options.paths);
  const names = Object.keys(dependencies);
  for (let i = 0; i < names.length; i++) {
    const dir = toPosixPath(dependencies[names[i]]);
    paths[names[i]] = [dir];
    paths[`${names[i]}/*`] = [`${dir}/*`];
  }

  return Object.assign({}, options, { paths });
}
