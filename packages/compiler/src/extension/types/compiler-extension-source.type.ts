/**
 * Where a compiler extension of a project comes from: what the messages naming it tell, and what the tools read to watch
 * its module.
 */
export type CompilerExtensionSource = {
  /**
   * The name of the extension (`CompilerExtension.name`).
   */
  readonly extension: string;
  /**
   * The name of the package providing it, `undefined` for a file the `xaendar.json` of the project lists.
   */
  readonly package: string | undefined;
  /**
   * The version of the package providing it, empty for a file.
   */
  readonly version: string;
  /**
   * The absolute path of the module, with forward slashes: the one of the `package.json` of the package for the signals it
   * declares.
   */
  readonly file: string;
  /**
   * The time the module was modified at, as the fingerprint of the extensions holds it: the editor tells a module that
   * changed since it was loaded by it.
   */
  readonly mtimeMs: number;
  /**
   * Whether the `compilerExtensions` of the `xaendar.json` of the project list it, rather than a dependency of the project
   * providing it.
   */
  readonly listed: boolean;
};
