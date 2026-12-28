import type { ExtensionSignalExports } from '../extension/types/extension-signal-exports.type';

/**
 * The fields of the `package.json` of a package that the tools read to find the compiled libraries.
 */
export type PackageJson = {
  /**
   * The name of the package.
   */
  readonly name?: string;
  /**
   * The version of the package.
   */
  readonly version?: string;
  /**
   * The paths of the package an application imports, each with its conditions (`types`, `default`).
   */
  readonly exports?: Readonly<Record<string, unknown>>;
  /**
   * The packages it needs to run.
   */
  readonly dependencies?: Readonly<Record<string, string>>;
  /**
   * The packages it needs to be developed.
   */
  readonly devDependencies?: Readonly<Record<string, string>>;
  /**
   * The packages the application installs for it.
   */
  readonly peerDependencies?: Readonly<Record<string, string>>;
  /**
   * The packages it uses when they are installed.
   */
  readonly optionalDependencies?: Readonly<Record<string, string>>;
  /**
   * What Xaendar reads of the package: the path of the manifest of a compiled library, the one of the module of a compiler
   * extension, both relative to the root of the package, and the signals it exports.
   */
  readonly xaendar?: {
    /**
     * The path of the manifest of a compiled library (`./xaendar-manifest.json`).
     */
    readonly manifest?: string;
    /**
     * The path of the module of the compiler extension the package provides (`./compiler.js`): an ES module whose default
     * export is a `CompilerExtension` (see `defineExtension`) or an array of them.
     */
    readonly compilerExtension?: string;
    /**
     * The exports of the package that make a class member a signal (`{ "functions": ["httpResource"] }`), which the compiler
     * reads as `signalModules` of an extension: a package that only declares them ships no code for the compiler.
     */
    readonly signals?: ExtensionSignalExports;
  };
};
