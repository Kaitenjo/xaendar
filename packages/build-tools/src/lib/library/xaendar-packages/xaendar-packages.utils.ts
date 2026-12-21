/**
 * Records the package of Xaendar a module of a library imports, by the path it imports: the package of a path leading
 * into it (`@xaendar/core` for `@xaendar/core/signals`). The package of the library requires each one (see
 * `createLibraryPackageJson`).
 *
 * @param packages - The packages of Xaendar the library imports, filled.
 * @param specifier - The path an import, a re-export or an `import()` type is written with.
 * @returns Whether the path leads to a package of Xaendar.
 */
export function addXaendarPackage(packages: Set<string>, specifier: string): boolean {
  if (!specifier.startsWith('@xaendar/')) {
    return false;
  }

  packages.add(specifier.split('/', 2).join('/'));
  return true;
}
