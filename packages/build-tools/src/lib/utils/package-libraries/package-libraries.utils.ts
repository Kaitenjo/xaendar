import { findPackageLibraries, readLibrary, type PackageLibrary } from '@xaendar/compiler';
import type { UserConfig } from 'vite';
import { registerLibrarySelectors } from '../../registry/metadata-registry/metadata-registry';
import type { LibraryBuild } from '../../types/library-build.type';
import { resolvePosixPath } from '../path/path.utils';

/**
 * The packages of Xaendar the compiled code imports: an application and its libraries share one copy of each, as
 * `@xaendar/core` keeps the registries of the components and of the directives at module level.
 */
const XAENDAR_PACKAGES = ['@xaendar/core', '@xaendar/signals', '@xaendar/common', '@xaendar/internals', '@xaendar/reactivity', '@xaendar/types', '@xaendar/ssr'];

/**
 * The packages of Xaendar the dev server does not optimize: the ones holding the state the application and its libraries
 * share, that a project may import from their sources.
 *
 * N.B. A package left out stays an import of the optimized libraries, resolved from the root of the project, where pnpm
 * links only the packages its `package.json` names. So never list one a project does not install itself:
 * `@xaendar/internals` and `@xaendar/common` hold no state, and a second copy of them does no harm.
 */
const NOT_OPTIMIZED_PACKAGES = ['@xaendar/core', '@xaendar/signals', '@xaendar/reactivity', '@xaendar/ssr'];

/**
 * Configures Vite for the compiled libraries a project depends on: one copy of each package of Xaendar
 * (`resolve.dedupe`), and every module the libraries export optimized when the dev server starts
 * (`optimizeDeps.include`), not when a page imports it first, which would reload the page. The packages of Xaendar
 * holding state are left out of the optimization, so that a project importing them from their sources (an alias) gets no
 * second copy of them inside the optimized libraries.
 *
 * @param libraries - The libraries.
 * @returns The configuration.
 */
export function getPackageLibrariesConfig(libraries: readonly PackageLibrary[]): Pick<UserConfig, 'resolve' | 'optimizeDeps'> {
  const include = new Array<string>();
  for (let i = 0; i < libraries.length; i++) {
    const { name, exports } = libraries[i].manifest;
    const paths = Object.keys(exports);
    for (let j = 0; j < paths.length; j++) {
      include.push(`${name}${paths[j].slice(1)}`);
    }
  }

  return { resolve: { dedupe: XAENDAR_PACKAGES }, optimizeDeps: { include, exclude: NOT_OPTIMIZED_PACKAGES } };
}

/**
 * Registers the selectors the compiled libraries a project depends on define (see `registerLibrarySelectors`), the ones
 * of their components and directives they do not export included: a component or a directive of the project declaring
 * one of them fails the build. Two libraries defining the same selector are told apart by a scope of the application.
 *
 * @param libraries - The libraries.
 * @returns The messages describing the selectors two libraries define, `undefined` when there are none.
 */
export function registerPackageLibraries(libraries: readonly PackageLibrary[]): string[] | undefined {
  let conflicts: string[] | undefined;
  for (let i = 0; i < libraries.length; i++) {
    const { name, selectors } = libraries[i].manifest;
    const found = registerLibrarySelectors(name, selectors);
    if (found?.length) {
      conflicts = conflicts ? conflicts.concat(found) : found;
    }
  }

  return conflicts;
}

/**
 * Finds the compiled libraries a library being built depends on, as an application installing it finds them: the ones
 * its own `package.json` depends on, and the builds of the libraries of the workspace it depends on, with what they
 * depend on in turn. Their selectors are the ones the library cannot declare.
 *
 * @param library - The library, with the folders of the builds of the libraries of the workspace it depends on.
 * @returns The libraries, `undefined` when it depends on none.
 * @throws If the manifest of a library cannot be read (see `readLibrary` of the compiler).
 */
export function findLibraryBuildLibraries(library: LibraryBuild): PackageLibrary[] | undefined {
  const libraries = new Array<PackageLibrary>();
  addLibraries(libraries, findPackageLibraries(library.root));
  if (library.dependencies) {
    const dirs = Object.values(library.dependencies);
    for (let i = 0; i < dirs.length; i++) {
      const root = resolvePosixPath(process.cwd(), dirs[i]);
      addLibraries(libraries, [readLibrary(root)]);
      addLibraries(libraries, findPackageLibraries(root));
    }
  }

  return libraries.length ? libraries : undefined;
}

/**
 * Adds some libraries to a list, but for the ones it holds.
 *
 * @param libraries - The list.
 * @param found - The libraries, `undefined` for a package that is not one.
 */
function addLibraries(libraries: PackageLibrary[], found: ReadonlyArray<PackageLibrary | undefined> | undefined): void {
  if (found) {
    for (let i = 0; i < found.length; i++) {
      const library = found[i];
      if (library && !libraries.some(({ root }) => root === library.root)) {
        libraries.push(library);
      }
    }
  }
}
