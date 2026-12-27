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
import { createCachePlugin } from '../cache-plugin/cache-plugin.utils';
import { findProjectLibrary, isInside } from '../library/library.utils';
import { assertNoLibraryStyles } from '../xaendar-config/xaendar-config.utils';

/**
 * Builds the libraries of a workspace, each one into a package ready to be published (see `buildLibrary` of
 * `@xaendar/build-tools`), into the `outDir` of its entry, `dist/<folder>` by default: every library, or only the one
 * named, by the name of its package or of its folder, with the libraries of the workspace it depends on. A library is
 * built after the ones it depends on, which it reads from their builds, as an application installing them does; the
 * others in the order of the `libs` of `xaendar.json`. A library not declaring `strictEvents` takes the one of the
 * workspace, and every one loads the compiler extensions the workspace lists (`compilerExtensions`) beside the ones of
 * its own dependencies; the design tokens it reads are checked, against the ones of the workspace and of all its libraries; the `security` of the workspace does not apply, since the project using the library sets it.
 *
 * Exits the process with code `1`, building nothing, when no library has the name given, a library depends on itself through
 * the libraries it depends on, or the `outDir` of a library is the one of another or holds it.
 *
 * @param project - The workspace.
 * @param name - The library to build, every one when not given.
 * @returns A promise resolving once the libraries are built.
 */
export async function buildLibraries(project: XaendarProject, name?: string): Promise<void> {
  const libs = project.config.libs!;
  const names = Object.keys(libs);
  const order = createLibraryOrder(project, names);
  const roots = name === undefined ? names : [findProjectLibrary(project, project.dir, name)!.name];
  for (let i = 0; i < roots.length; i++) {
    orderLibrary(roots[i], order);
  }

  const folders = resolveOutDirs(project, order.libraries);
  assertOutDirsApart(folders);
  const version = readCliVersion();
  const { known } = listTokenFiles(project.config);
  const outDirs = new Map<string, string>();
  for (const [libraryName, dependencies] of order.ordered) {
    const { root } = order.libraries.get(libraryName)!;
    assertNoLibraryStyles(libraryName, libs[libraryName]);
    const { ssr, customElements, strictEvents = project.config.strictEvents, entry, entries, wrappers, tokens } = libs[libraryName];
    const libraryOutDir = folders.get(libraryName)!;
    const options = { name: libraryName, root, entry, entries, outDir: libraryOutDir, ssr: ssr === true, customElements, compilerExtensions: project.config.compilerExtensions, strictEvents, wrappers, tokens, plugins: [createBabelPlugin(), createCachePlugin(project.dir), ...(known.length ? [designTokens({ tokens: known, dir: project.dir })] : [])], xaendarVersion: version };
    await buildLibrary(dependencies.length ? Object.assign(options, { dependencies: toBuildDependencies(dependencies, outDirs) }) : options);
    outDirs.set(libraryName, libraryOutDir);
    console.log(`✔  ${libraryName} → ${libraryOutDir}`);
  }
}

/**
 * Resolves the folder of the package of each library of a workspace: the `outDir` of its entry, `dist/<folder>` by default.
 *
 * @param project - The workspace.
 * @param libraries - The libraries, by the name of their package.
 * @returns The folders, absolute, by the name of the package.
 */
function resolveOutDirs(project: XaendarProject, libraries: ReadonlyMap<string, ResolvedLibrary>): Map<string, string> {
  const folders = new Map<string, string>();
  for (const [name, { root }] of libraries) {
    folders.set(name, resolve(project.dir, project.config.libs![name].outDir ?? `dist/${basename(root)}`));
  }

  return folders;
}

/**
 * Checks that no library is built into the folder of another one, nor into one holding it: the build of a library empties its
 * folder first, which would remove the package of the other. Every library is checked, whichever is built.
 *
 * Exits the process with code `1` on the first two that are not apart.
 *
 * @param folders - The folder of the package of each library, absolute, by the name of the package.
 */
function assertOutDirsApart(folders: ReadonlyMap<string, string>): void {
  for (const [name, folder] of folders) {
    for (const [other, otherFolder] of folders) {
      if (name !== other && isInside(otherFolder, folder)) {
        const held = folder === otherFolder ? `is the one of ${other} too` : `holds the one of ${other}, ${otherFolder}`;
        console.error(`✖  The folder of the build of ${name}, ${folder}, ${held}, which its build would empty: give each library an outDir of its own in the libs of xaendar.json.`);
        process.exit(1);
      }
    }
  }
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
    const packageJson = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf-8')) as { dependencies?: Record<string, string>, peerDependencies?: Record<string, string> };
    dependencies.set(name, names.filter(other => other !== name && (declares(packageJson.dependencies, other) || declares(packageJson.peerDependencies, other))));
  }

  return { libraries, dependencies, visiting: new Set(), ordered: new Map() };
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
