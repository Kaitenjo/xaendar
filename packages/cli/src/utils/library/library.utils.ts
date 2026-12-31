import { isValidCustomElementName } from '@xaendar/internals';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import type { ResolvedLibrary } from '../../types/resolved-library.type';
import type { WorkspaceLibrary } from '../../types/workspace-library.type';
import type { XaendarConfig } from '../../types/xaendar-config.type';
import type { XaendarLibraryConfig } from '../../types/xaendar-library-config.type';
import type { XaendarProject } from '../../types/xaendar-project.type';
import { isInside } from '../directory/directory.utils';

/**
 * The folder of a workspace holding its libraries, each one in a folder of its own.
 */
export const LIBRARIES_FOLDER = 'libraries';

/**
 * The module exporting what a library publishes, relative to its folder, when its `libs` entry names none.
 */
export const DEFAULT_LIBRARY_ENTRY = 'src/public-api.ts';

/**
 * The names npm accepts for a package: lowercase, with an optional scope.
 */
const PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/;

/**
 * Builds the library a command adds to a workspace from the name of its package: its folder is the name without its
 * scope (`@acme/ui` → `ui`), which names its example component (`ui-example`) and, in a new workspace, the root
 * component of the project testing it (`ui-root`).
 *
 * Exits the process with code `1` when the name is not the name of an npm package, or its folder cannot name a custom
 * element.
 *
 * @param name - The name of the package of the library.
 * @param ssr - Whether the library renders on the server.
 * @returns The library.
 */
export function toWorkspaceLibrary(name: string, ssr: boolean): WorkspaceLibrary {
  if (!PACKAGE_NAME.test(name)) {
    console.error(`✖  Invalid library name "${name}": use the name of an npm package, lowercase, with an optional scope (@acme/ui).`);
    process.exit(1);
  }

  const folder = name.slice(name.lastIndexOf('/') + 1);
  if (!isValidCustomElementName(getExampleComponentName(folder))) {
    process.exit(1);
  }

  return { name, folder, ssr };
}

/**
 * Names the example component a new library holds.
 *
 * @param folder - The folder of the library.
 * @returns The name of the component, its selector.
 */
export function getExampleComponentName(folder: string): string {
  return `${folder}-example`;
}

/**
 * Adds a library to the `libs` of a `xaendar.json`: its folder, and `ssr` when it renders on the server, the other
 * fields keeping their defaults.
 *
 * @param text - The content of the `xaendar.json`.
 * @param library - The library.
 * @returns The new content, with two spaces of indentation.
 * @throws If the content is not JSON.
 */
export function addLibraryToConfig(text: string, { name, folder, ssr }: WorkspaceLibrary): string {
  const config: XaendarConfig = JSON.parse(text);
  const library: XaendarLibraryConfig = { root: `${LIBRARIES_FOLDER}/${folder}` };
  if (ssr) {
    library.ssr = true;
  }

  config.libs = Object.assign({}, config.libs, { [name]: library });
  return toJson(config, text);
}

/**
 * Adds the paths leading the name of a library to its sources to the `compilerOptions` of a `tsconfig.json`: the name
 * to its entry, and the name followed by a path to the files of its `src`, as the Xaendar plugin does for Vite.
 *
 * @param text - The content of the `tsconfig.json`.
 * @param library - The library.
 * @returns The new content, with two spaces of indentation.
 * @throws If the content is not plain JSON: a `tsconfig.json` may hold comments, which only TypeScript reads.
 */
export function addLibraryPaths(text: string, library: WorkspaceLibrary): string {
  const tsconfig: { compilerOptions?: { paths?: Record<string, string[]> } } = JSON.parse(text);
  const compilerOptions = Object.assign({}, tsconfig.compilerOptions);
  compilerOptions.paths = Object.assign({}, compilerOptions.paths, getLibraryPaths(library));
  tsconfig.compilerOptions = compilerOptions;
  return toJson(tsconfig, text);
}

/**
 * Tells whether a `tsconfig.json` leads the name of a library to its sources already, read as TypeScript reads it,
 * comments and trailing commas included: the paths of a file {@link addLibraryPaths} cannot rewrite, added by hand.
 *
 * @param text - The content of the `tsconfig.json`.
 * @param library - The library.
 * @returns Whether its `compilerOptions.paths` maps the name of the library, and the name followed by a path; `false`
 *   when it cannot be read.
 */
export function hasLibraryPaths(text: string, library: WorkspaceLibrary): boolean {
  let tsconfig: { compilerOptions?: { paths?: object } } | null;
  try {
    tsconfig = JSON.parse(toPlainJson(text));
  } catch {
    return false;
  }

  const paths = tsconfig?.compilerOptions?.paths;
  return !!paths && Object.keys(getLibraryPaths(library)).every(key => Object.hasOwn(paths, key));
}

/**
 * Turns the content of a JSON file with comments and trailing commas, as a `tsconfig.json` may be, into plain JSON:
 * what goes outside its strings is read, a `//` comment up to the end of its line, a `/* *\/` one up to its end, and a
 * comma followed by nothing but a `}` or a `]`, whitespace and comments aside.
 *
 * @param text - The content.
 * @returns The plain JSON.
 */
function toPlainJson(text: string): string {
  let json = '';
  // The index of a comma kept out until the next significant character tells whether it ends a list
  let comma = -1;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) {
      const end = text[i + 1] === '/' ? text.indexOf('\n', i) : text.indexOf('*/', i + 2) + 1;
      i = end <= 0 ? text.length : end;
      continue;
    }

    if (/\s/.test(char)) {
      json += char;
      continue;
    }

    if (comma !== -1 && char !== '}' && char !== ']') {
      json += ',';
    }

    comma = -1;
    if (char === ',') {
      comma = i;
    } else if (char === '"') {
      let end = i + 1;
      while (end < text.length && text[end] !== '"') {
        end += text[end] === '\\' ? 2 : 1;
      }

      json += text.slice(i, end + 1);
      i = end;
    } else {
      json += char;
    }
  }

  return json;
}

/**
 * Builds the paths of `tsconfig.json` leading the name of a library to its sources.
 *
 * @param library - The library.
 * @returns The paths, keyed by the name they map.
 */
export function getLibraryPaths({ name, folder }: WorkspaceLibrary): Record<string, string[]> {
  const sources = `./${LIBRARIES_FOLDER}/${folder}/src`;
  return { [name]: [`${sources}/public-api.ts`], [`${name}/*`]: [`${sources}/*`] };
}

/**
 * Finds a library of the workspace of a project: the one named, by the name of its package, or else of its folder (a
 * folder may be named after the package of another library), or else the one holding a directory.
 *
 * Exits the process with code `1` when no library has the name given, or when it is not the name of a package but the
 * one of the folder of several libraries.
 *
 * @param project - The project.
 * @param dir - The directory, looked up when no name is given.
 * @param name - The name of the library, if any.
 * @returns The library with its paths resolved, `undefined` when no name is given and the directory belongs to none.
 */
export function findProjectLibrary(project: XaendarProject, dir: string, name?: string): ResolvedLibrary | undefined {
  const libs = project.config.libs ?? {};
  const names = Object.keys(libs);
  if (name === undefined) {
    const found = names.find(key => isInside(resolve(dir), resolve(project.dir, libs[key].root)));
    return found === undefined ? undefined : resolveLibrary(project, found);
  }

  const found = Object.hasOwn(libs, name) ? [name] : names.filter(key => basename(resolve(project.dir, libs[key].root)) === name);
  if (found.length === 1) {
    return resolveLibrary(project, found[0]);
  }

  console.error(found.length
    ? `✖  "${name}" is the folder of several libraries in the libs of ${project.configPath}: name one by its package (${found.join(', ')}).`
    : `✖  No library "${name}" in the libs of ${project.configPath}.`);
  process.exit(1);
}

/**
 * Resolves the paths of a library of the workspace of a project.
 *
 * @param project - The project.
 * @param name - The name of the package of the library, a key of its `libs`.
 * @returns The library with its paths resolved.
 */
function resolveLibrary(project: XaendarProject, name: string): ResolvedLibrary {
  const { root, entry = DEFAULT_LIBRARY_ENTRY } = project.config.libs![name];
  const libraryRoot = resolve(project.dir, root);
  return { name, root: libraryRoot, entry: resolve(libraryRoot, entry) };
}

/**
 * Exports a component from the entry of its library, unless the entry exports it already: `export * from` the path of
 * its file relative to the entry, without the extension.
 *
 * @param entry - The path of the entry of the library, created when it does not exist.
 * @param componentFile - The path of the file of the component.
 */
export function addLibraryExport(entry: string, componentFile: string): void {
  const path = relative(dirname(entry), componentFile).replaceAll('\\', '/').replace(/\.ts$/, '');
  // A name can start with a dot (`.internal/`): only `../` makes the path relative already
  const line = `export * from '${path.startsWith('../') ? path : `./${path}`}';`;
  const text = existsSync(entry) ? readFileSync(entry, 'utf-8') : '';
  if (!text.includes(line)) {
    writeFileSync(entry, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`, 'utf-8');
  }
}

/**
 * Writes a JSON file again, with two spaces of indentation, ending with a line break when it did.
 *
 * @param value - The content.
 * @param text - The content the file had.
 * @returns The text of the file.
 */
export function toJson(value: unknown, text: string): string {
  return `${JSON.stringify(value, null, 2)}${text.endsWith('\n') ? '\n' : ''}`;
}

/**
 * Resolves the folder of the package of a library: the `outDir` of its entry, `dist/<folder>` by default.
 *
 * @param dir - The folder of the workspace.
 * @param root - The folder of the library.
 * @param outDir - The `outDir` of its entry in `libs`, if any.
 * @returns The folder, absolute.
 */
export function resolveLibraryFolder(dir: string, root: string, outDir: string | undefined): string {
  return resolve(dir, outDir ?? `dist/${basename(resolve(dir, root))}`);
}
