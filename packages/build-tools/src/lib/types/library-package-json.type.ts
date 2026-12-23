import type { PackageJson } from '@xaendar/compiler';

/**
 * The `package.json` of a library: the fields its build reads, the other ones copied into the package as they are.
 */
export type LibraryPackageJson = {
  /**
   * The name of the package.
   */
  name?: string;
  /**
   * The version of the package.
   */
  version?: string;
  /**
   * The packages it depends on, left out of its build.
   */
  dependencies?: Record<string, string>;
  /**
   * The packages the application provides, left out of its build.
   */
  peerDependencies?: Record<string, string>;
  /**
   * The options of the peer dependencies.
   */
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
  /**
   * The packages it may run with, installed when they can be.
   */
  optionalDependencies?: Record<string, string>;
  /**
   * What Xaendar reads of it: what the package provides the compiler, which its build copies, and its manifest, which the
   * build writes.
   */
  xaendar?: PackageJson['xaendar'];
  /**
   * The other fields.
   */
  [field: string]: unknown;
};
