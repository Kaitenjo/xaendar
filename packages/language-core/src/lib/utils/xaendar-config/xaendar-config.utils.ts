import type { LoadCompilerExtensionsOptions, SecurityOptions } from '@xaendar/compiler';
import { realpathSync } from 'node:fs';
import { dirname, isAbsolute, posix, relative, resolve } from 'node:path';
import { findConfigFile, readConfigFile, sys } from 'typescript';
import type { CompilerExtensionsProject } from '../../types/compiler-extensions-project.type';
import type { XaendarConfig } from '../../types/xaendar-config.type';
import type { XaendarConfigFile } from '../../types/xaendar-config-file.type';
import type { XaendarLibraryConfig } from '../../types/xaendar-library-config.type';
import { normalizeFileName, resolvePosixPath } from '../path/path.utils';

/**
 * How many patterns of custom elements the editor reads of a `xaendar.json`, far more than any project lists.
 */
const MAX_CUSTOM_ELEMENTS = 1000;

/**
 * Reads the patterns of the custom elements of other libraries (`"customElements": ["sl-*"]`) from the nearest
 * `xaendar.json`, walking up from a directory: the patterns the CLI passes to the compiler. A directory of a library of
 * the workspace (`libs`) reads the ones of the library.
 *
 * N.B. Deliberate: only the first {@link MAX_CUSTOM_ELEMENTS} are read. Each tag of a template is matched against every
 * one, and a hostile project with thousands of both would keep the editor busy for minutes.
 *
 * @param fromDir - Directory to start searching for `xaendar.json` from, typically the directory of the template.
 * @returns The patterns, `undefined` when the file cannot be found or read, or has no such field
 *   (a field that is no list, being written, counts as none).
 */
export function readCustomElements(fromDir: string): readonly string[] | undefined {
  const config = readConfig(fromDir);
  const library = config && findLibrary(config, fromDir);
  const patterns: unknown = library ? library.customElements : config?.config.customElements;
  return Array.isArray(patterns) ? patterns.slice(0, MAX_CUSTOM_ELEMENTS) : undefined;
}

/**
 * Reads whether the project renders on the server from the nearest `xaendar.json`, walking up from a directory. A
 * directory of a library of the workspace (`libs`) reads whether the library does.
 *
 * @param fromDir - Directory to start searching for `xaendar.json` from, typically the directory of the template.
 * @returns Whether the file declares `ssr`, `undefined` when the file cannot be found or read: the project may configure
 *   the plugin by itself, so where it renders is not known.
 */
export function readSsr(fromDir: string): boolean | undefined {
  const config = readConfig(fromDir);
  if (!config) {
    return undefined;
  }

  const library = findLibrary(config, fromDir);
  return library ? library.ssr === true : !!config.config.ssr;
}

/**
 * Reads whether the templates warn about the events their elements do not declare (`"strictEvents": false` turns the
 * warning off) from the nearest `xaendar.json`, walking up from a directory. A directory of a library of the workspace
 * (`libs`) reads the option of the library, the one of the project when the library does not declare it.
 *
 * @param fromDir - Directory to start searching for `xaendar.json` from, typically the directory of the template.
 * @returns `false` when the option is off, `true` otherwise, also when the file cannot be found or read.
 */
export function readStrictEvents(fromDir: string): boolean {
  const config = readConfig(fromDir);
  const library = config && findLibrary(config, fromDir);
  return (library?.strictEvents ?? config?.config.strictEvents) !== false;
}

/**
 * Reads what the compiler checks in the bindings that could run code (`"security": { "rejectUnsafeBindings": false }`)
 * from the nearest `xaendar.json`, walking up from a directory. A directory of a library of the workspace (`libs`) reads
 * none: a library declares no security, and its templates are checked with the defaults, so that they work in any
 * project.
 *
 * @param fromDir - Directory to start searching for `xaendar.json` from, typically the directory of the template.
 * @returns The options, `undefined` when the file cannot be found or read, declares none, or the directory is the one of
 *   a library.
 */
export function readSecurity(fromDir: string): SecurityOptions | undefined {
  const config = readConfig(fromDir);
  return config && !findLibrary(config, fromDir) ? config.config.security : undefined;
}

/**
 * Reads the compiler extensions the nearest `xaendar.json` lists (`"compilerExtensions": ["@acme/i18n", "./tools/extension.js"]`),
 * walking up from a directory, with the folder of the file they are resolved from: what `loadCompilerExtensions` of the
 * compiler takes. Nothing is loaded: the project holding a template may be one the language server never loads the
 * extensions of, and loading them (a dynamic `import()` of code of the project) is up to it. The list of a workspace holds
 * for its libraries too: it is the one list of the file.
 *
 * @param fromDir - Directory to start searching for `xaendar.json` from, typically the directory of the template.
 * @returns The list and the folder of the file, `undefined` when the file cannot be found or read, or lists none (a list
 *   that is not made of strings, being written, counts as none).
 */
export function readCompilerExtensions(fromDir: string): LoadCompilerExtensionsOptions | undefined {
  const config = readConfig(fromDir);
  const list = config?.config.compilerExtensions;
  return Array.isArray(list) && list.every(item => typeof item === 'string') ? { compilerExtensions: list, configDir: config!.dir } : undefined;
}

/**
 * Reads the stylesheets of the design tokens of the nearest `xaendar.json`, walking up from a directory: the ones the project
 * lists (`"tokens": ["src/tokens.css"]`) and the ones of the libraries of the workspace (see {@link listTokenFiles}), with the
 * folder of the file they are found from, the folders of the builds, whose copies are no sources (see {@link listBuildFolders}),
 * and the ones of the libraries, as the build gives them to the reader of the design tokens: it leaves out the `build` at the
 * top of each, and reads a library kept in one.
 *
 * @param fromDir - Directory to start searching for `xaendar.json` from, typically the directory of the file open.
 * @returns The list and the folders, `undefined` when the file cannot be found or read, or lists none (a list that is not
 *   made of strings, being written, counts as none).
 */
export function readTokens(fromDir: string): { readonly tokens: readonly string[], readonly dir: string, readonly folders: readonly string[], readonly exclude: readonly string[] } | undefined {
  const config = readConfig(fromDir);
  const tokens = config && listTokenFiles(config.config).known;
  if (!tokens?.length) {
    return undefined;
  }

  const { dir } = config!;
  const roots = Object.values(config!.config.libs ?? {}).flatMap(library => typeof library?.root === 'string' ? library.root : []);
  return { tokens, dir, folders: roots.filter(root => isFolderWithin(resolve(dir, root), dir)), exclude: listBuildFolders(config!.config) };
}

/**
 * Lists the stylesheets of the design tokens of a workspace. The one a library of the workspace publishes
 * (`@acme/ui/tokens.css`) is read from the sources of the library, as its components are.
 *
 * @param config - The content of `xaendar.json`.
 * @returns The ones the pages of the project link, in order, and the ones known to its files, which add the ones of every
 *   library.
 */
export function listTokenFiles({ tokens, libs }: Partial<Pick<XaendarConfig, 'tokens' | 'libs'>>): { readonly linked: string[], readonly known: string[] } {
  const published = new Map<string, string[]>();
  for (const [name, library] of Object.entries(libs ?? {})) {
    if (isTokenList(library?.tokens) && typeof library.root === 'string') {
      published.set(`${name}/tokens.css`, library.tokens.map(token => posix.join(library.root, token)));
    }
  }

  const linked = isTokenList(tokens) ? tokens.flatMap(token => published.get(token) ?? token) : [];
  return { linked, known: Array.from(new Set(linked.concat(...published.values()))) };
}

/**
 * Lists the folders `xaendar.json` gives the builds of the server and of the libraries of the workspace. The ones of a build
 * given none are in `dist`, which the reader of the design tokens leaves out by its name.
 *
 * @param config - The content of `xaendar.json`, which may be half written in the editor.
 * @returns The folders, as the file writes them: from its own.
 */
export function listBuildFolders({ ssr, libs }: Partial<Pick<XaendarConfig, 'ssr' | 'libs'>>): string[] {
  return [ssr, ...Object.values(libs ?? {})].flatMap(build => typeof build?.outDir === 'string' ? build.outDir : []);
}

/**
 * Tells whether a path leads to a folder of a project, or to the project itself. The links are followed: a project just
 * cloned, which may be a hostile one, could otherwise have the editor read the whole disk, by `../..` or by a link to `/`.
 *
 * @param path - The path, absolute.
 * @param dir - The folder of the project, absolute.
 * @returns `true` when it does, `false` for a path which does not exist.
 */
function isFolderWithin(path: string, dir: string): boolean {
  try {
    const inside = relative(realpathSync(dir), realpathSync(path));
    return !isAbsolute(inside) && !/^\.\.(?:[\\/]|$)/.test(inside);
  } catch {
    return false;
  }
}

/**
 * Tells whether a value of `xaendar.json` lists stylesheets: in the editor, the file may be half written.
 *
 * @param tokens - The value.
 * @returns `true` for an array of strings.
 */
function isTokenList(tokens: unknown): tokens is readonly string[] {
  return Array.isArray(tokens) && tokens.every(item => typeof item === 'string');
}

/**
 * Finds the project holding a template, which the language server loads the compiler extensions of: the folder of the
 * nearest `package.json` (the dependencies providing an extension are found from it), else the one of the nearest
 * `xaendar.json`, and what that file lists (see {@link readCompilerExtensions}). Nothing is read but the files naming them.
 *
 * @param fromDir - Directory to start searching from, typically the directory of the template.
 * @returns The project, `undefined` when no `package.json` nor `xaendar.json` is found above the directory, where a
 *   template has no extension to load.
 */
export function findCompilerExtensionsProject(fromDir: string): CompilerExtensionsProject | undefined {
  const nearest = findConfigFile(fromDir, sys.fileExists, 'package.json') ?? findConfigFile(fromDir, sys.fileExists, 'xaendar.json');
  return nearest ? { projectDir: dirname(nearest), options: readCompilerExtensions(fromDir) ?? {} } : undefined;
}

/**
 * Reads the nearest `xaendar.json`, walking up from a directory.
 *
 * @param fromDir - Directory to start searching for `xaendar.json` from.
 * @returns The content of the file and its directory, `undefined` when it cannot be found or read.
 */
function readConfig(fromDir: string): XaendarConfigFile | undefined {
  const configPath = findConfigFile(fromDir, sys.fileExists, 'xaendar.json');
  if (configPath) {
    const { config, error } = readConfigFile(configPath, sys.readFile);
    return error ? undefined : { config, dir: dirname(configPath) };
  }
}

/**
 * Finds the library of the workspace holding a directory.
 *
 * @param config - The `xaendar.json` of the workspace, and its directory.
 * @param fromDir - The directory.
 * @returns The library, `undefined` when the directory belongs to none.
 */
function findLibrary({ config, dir }: XaendarConfigFile, fromDir: string): XaendarLibraryConfig | undefined {
  if (!config.libs) {
    return undefined;
  }

  const path = `${normalizeFileName(fromDir)}/`;
  // A library still being written in the file may hold no folder yet, and libs no library: the editor reads no library there
  return Object.values(config.libs).find(library => typeof library?.root === 'string' && path.startsWith(`${normalizeFileName(resolvePosixPath(dir, library.root))}/`));
}
