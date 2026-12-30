import type { PackageJson } from 'type-fest';

/**
 * A `package.json` with the fields of `xaendar` naming a file.
 */
type PublishedPackageJson = PackageJson & { xaendar?: { compilerExtension?: string } };

/**
 * Collects the paths a field of a `package.json` holds, whatever its conditions.
 *
 * @param value - The value of the field.
 * @returns The paths.
 */
function collectPaths(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value];
  }

  return typeof value === 'object' && value ? Object.values(value).flatMap(collectPaths) : [];
}

/**
 * Lists the files a package names in its `package.json`: the ones of its entries, the ones it imports by its
 * conditions, its programs, its declarations and its extension of the compiler. A path with a wildcard names no file by itself.
 *
 * @param packageJson - The `package.json` of the package.
 * @returns The paths of the files, from the folder of the package.
 */
export function listFiles({ exports, imports, bin, main, types, xaendar }: PublishedPackageJson): string[] {
  const paths = [exports, imports, bin, main, types, xaendar?.compilerExtension].flatMap(collectPaths);
  return Array.from(new Set(paths)).filter(path => !path.includes('*'));
}

/**
 * Lists the entries of a package a module can import with its types: not a stylesheet, nor a module without
 * declarations.
 *
 * @param packageJson - The `package.json` of the package.
 * @returns The specifiers, such as `@xaendar/core/testing`.
 */
export function listEntries({ name, exports }: PublishedPackageJson): string[] {
  return Object.entries(exports as Record<string, unknown> | undefined ?? {})
    .filter(([, target]) => {
      const paths = collectPaths(target);
      return paths.some(path => path.endsWith('.d.ts')) && paths.some(path => /\.m?js$/.test(path));
    })
    .map(([path]) => `${name}${path.slice(1)}`);
}
