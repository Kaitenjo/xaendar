import { buildLibrary } from '@xaendar/build-tools';
import { designTokens } from '@xaendar/design-tokens';
import { listTokenFiles } from '@xaendar/language-core';
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { readCliVersion } from '../../commands/new/structure/structure';
import type { LibraryOrder } from '../../types/library-order.type';
import type { ResolvedLibrary } from '../../types/resolved-library.type';
import type { XaendarProject } from '../../types/xaendar-project.type';
import { createBabelPlugin } from '../babel-plugin/babel-plugin.utils';
import { resolveBuildConfig } from '../build-config/build-config.utils';
import { createCachePlugin } from '../cache-plugin/cache-plugin.utils';
import { assertLibraryTokens } from '../design-tokens/design-tokens.utils';
import { isInside } from '../directory/directory.utils';
import { findProjectLibrary } from '../library/library.utils';
import { assertNoLibraryStyles, resolveSsrPaths } from '../xaendar-config/xaendar-config.utils';

/**
 * Builds the libraries of a workspace, each one into a package ready to be published (see `buildLibrary` of
 * `@xaendar/build-tools`), into the `outDir` of its entry, `dist/<folder>` by default: every library, or only the one
 * named, by the name of its package or of its folder, with the libraries of the workspace it depends on. A library is
 * built after the ones it depends on, which it reads from their builds, as an application installing them does; the
 * others in the order of the `libs` of `xaendar.json`. A library not declaring `strictEvents` takes the one of the
 * workspace, and every one loads the compiler extensions the workspace lists (`compilerExtensions`) beside the ones of
 * the packages of Xaendar it depends on; the design tokens it reads are checked, against the ones of the workspace and of all its libraries; the `security` of the workspace does not apply, since the project using the library sets it.
 *
 * Exits the process with code `1` when no library has the name given, or a library depends on itself through the
 * libraries it depends on. The folders of the packages are checked before by {@link assertOutDirsApart}.
 *
 * @param project - The workspace.
 * @param name - The library to build, every one when not given.
 * @returns A promise resolving once the libraries are built.
 * @throws If a stylesheet of the `tokens` of a library is missing, whichever is built: every one reads them all.
 */
export async function buildLibraries(project: XaendarProject, name?: string): Promise<void> {
  const libs = project.config.libs!;
  const names = Object.keys(libs);
  const order = createLibraryOrder(project, names);
  const roots = name === undefined ? names : [findProjectLibrary(project, project.dir, name)!.name];
  for (let i = 0; i < roots.length; i++) {
    orderLibrary(roots[i], order);
  }

  const version = readCliVersion();
  const { known } = listTokenFiles(project.config);
  assertLibraryTokens(project.config, known, project.dir);
  const outDirs = new Map<string, string>();
  for (const [libraryName, dependencies] of order.ordered) {
    const { root } = order.libraries.get(libraryName)!;
    assertNoLibraryStyles(libraryName, libs[libraryName]);
    const { outDir, ssr, customElements, strictEvents = project.config.strictEvents, entry, entries, wrappers, tokens } = libs[libraryName];
    const libraryOutDir = resolveOutDir(project, root, outDir);
    const options = { name: libraryName, root, entry, entries, outDir: libraryOutDir, ssr: ssr === true, customElements, compilerExtensions: project.config.compilerExtensions, strictEvents, wrappers, tokens, plugins: [createBabelPlugin(), createCachePlugin(project.dir), ...(known.length ? [designTokens({ tokens: known, dir: project.dir })] : [])], xaendarVersion: version };
    await buildLibrary(dependencies.length ? Object.assign(options, { dependencies: toBuildDependencies(dependencies, outDirs) }) : options);
    outDirs.set(libraryName, libraryOutDir);
    console.log(`✔  ${libraryName} → ${libraryOutDir}`);
  }
}

/**
 * Checks that no library is built into the folder of another one or of the application, nor into one holding it: the build of a
 * library empties its folder first, which would remove the other build. Every library is checked, whichever is built. A
 * library built inside the folder of the application (`dist/ui`) is fine: the application is built first.
 *
 * Exits the process with code `1` on the first two that are not apart.
 *
 * @param project - The workspace.
 * @param app - Whether the application is built too, whose folders are read from its Vite configuration and its `ssr`.
 * @returns A promise resolving once the folders are checked.
 */
export async function assertOutDirsApart(project: XaendarProject, app: boolean): Promise<void> {
  const { libs, ssr } = project.config;
  const names = Object.keys(libs!);
  const builds = new Array<[owner: string, folder: string]>();
  for (let i = 0; i < names.length; i++) {
    const { root, outDir } = libs![names[i]];
    builds.push([names[i], resolveOutDir(project, root, outDir)]);
  }

  if (app) {
    const { root, build: { outDir } } = await resolveBuildConfig();
    builds.push(['the application', resolve(root, outDir)]);
    if (ssr) {
      builds.push(['the server of the application', resolveSsrPaths(ssr).outDir]);
    }
  }

  for (let i = 0; i < names.length; i++) {
    const [name, folder] = builds[i];
    const held = builds.find(([owner, other]) => owner !== name && isInside(other, folder));
    if (held) {
      const [owner, other] = held;
      console.error(`✖  The folder of the build of ${name}, ${folder}, ${folder === other ? `is the one of ${owner} too` : `holds the one of ${owner}, ${other}`}, which its build would empty: give each library an outDir of its own in the libs of xaendar.json.`);
      process.exit(1);
    }
  }
}

/**
 * Resolves the folder of the package of a library: the `outDir` of its entry, `dist/<folder>` by default.
 *
 * @param project - The workspace.
 * @param root - The folder of the library.
 * @param outDir - The `outDir` of its entry in `libs`, if any.
 * @returns The folder, absolute.
 */
function resolveOutDir(project: XaendarProject, root: string, outDir: string | undefined): string {
  return resolve(project.dir, outDir ?? `dist/${basename(resolve(project.dir, root))}`);
}

/**
 * Reads the libraries of a workspace and the ones of the workspace each one depends on, from the `dependencies` and the
 * `peerDependencies` of its `package.json`.
 *
 * @param project - The workspace.
 * @param names - The names of the packages of the libraries.
 * @returns The order of the libraries, still empty.
 */
function createLibraryOrder(project: XaendarProject, names: readonly string[]): LibraryOrder {
  const libraries = new Map<string, ResolvedLibrary>();
  for (let i = 0; i < names.length; i++) {
    libraries.set(names[i], findProjectLibrary(project, project.dir, names[i])!);
  }

  const dependencies = new Map<string, string[]>();
  for (const { name, root } of libraries.values()) {
    const packageJson = readLibraryDependencies(resolve(root, 'package.json'));
    dependencies.set(name, names.filter(other => other !== name && (declares(packageJson.dependencies, other) || declares(packageJson.peerDependencies, other))));
  }

  return { libraries, dependencies, visiting: new Set(), ordered: new Map() };
}

/**
 * Reads the dependencies the `package.json` of a library declares. Exits the process with code `1`, naming the file, when it
 * cannot be read as JSON.
 *
 * @param path - The path of the file.
 * @returns The dependencies.
 */
function readLibraryDependencies(path: string): { dependencies?: Record<string, string>, peerDependencies?: Record<string, string> } {
  const text = readFileSync(path, 'utf-8');
  try {
    return JSON.parse(text);
  } catch (error) {
    console.error(`✖  Cannot read ${path}: ${(error as Error).message}`);
    process.exit(1);
  }
}

/**
 * Tells whether the dependencies of a package declare one: by its own name, since a library may be named like a member
 * every object inherits (`constructor`).
 *
 * @param dependencies - The dependencies of the package, if any.
 * @param name - The name of the package looked for.
 * @returns `true` if the dependencies declare the package.
 */
function declares(dependencies: Record<string, string> | undefined, name: string): boolean {
  return !!dependencies && Object.hasOwn(dependencies, name);
}

/**
 * Orders a library after the libraries of the workspace it depends on, ordering them first.
 *
 * Exits the process with code `1` when the library depends on itself through them.
 *
 * @param name - The name of the library.
 * @param order - The order, filled.
 * @returns The libraries of the workspace it depends on, directly or through another one.
 */
function orderLibrary(name: string, order: LibraryOrder): string[] {
  const ordered = order.ordered.get(name);
  if (ordered) {
    return ordered;
  }

  if (order.visiting.has(name)) {
    console.error(`✖  ${name} depends on itself, through the libraries of the workspace it depends on: a library is built after the ones it depends on.`);
    process.exit(1);
  }

  order.visiting.add(name);
  const dependencies = new Array<string>();
  const direct = order.dependencies.get(name)!;
  for (let i = 0; i < direct.length; i++) {
    const indirect = orderLibrary(direct[i], order);
    for (let j = 0; j < indirect.length; j++) {
      addOnce(dependencies, indirect[j]);
    }

    addOnce(dependencies, direct[i]);
  }

  order.visiting.delete(name);
  order.ordered.set(name, dependencies);
  return dependencies;
}

/**
 * Adds a name to a list, unless the list holds it already.
 *
 * @param names - The list.
 * @param name - The name.
 */
function addOnce(names: string[], name: string): void {
  if (!names.includes(name)) {
    names.push(name);
  }
}

/**
 * Maps the libraries of the workspace a library depends on to the folders of their builds, written before it.
 *
 * @param dependencies - The names of the libraries.
 * @param outDirs - The folders of the builds written so far, by the name of their library.
 * @returns The folders, by the name of their library.
 */
function toBuildDependencies(dependencies: readonly string[], outDirs: ReadonlyMap<string, string>): Record<string, string> {
  const builds: Record<string, string> = {};
  for (let i = 0; i < dependencies.length; i++) {
    builds[dependencies[i]] = outDirs.get(dependencies[i])!;
  }

  return builds;
}
