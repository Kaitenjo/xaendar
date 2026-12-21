/**
 * The module of a compiler extension a project gets from a package it depends on, found from the `package.json` of the
 * package (see `findCompilerExtensionEntries`).
 */
export type CompilerExtensionEntry = {
  /**
   * The name of the package.
   */
  readonly name: string;
  /**
   * The version of the package, empty when its `package.json` tells none.
   */
  readonly version: string;
  /**
   * The absolute path of the module of the extension, with forward slashes.
   */
  readonly file: string;
  /**
   * The time the module was modified at: the loader imports it under it, so that a module changed is imported again.
   */
  readonly mtimeMs: number;
};
