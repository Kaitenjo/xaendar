import type { ExtensionSignalExports } from '../extension/types/extension-signal-exports.type';

/**
 * What a project gets from a package it depends on for the compiler, found from the `package.json` of the package (see
 * `findCompilerExtensionEntries`): the module of a compiler extension, or the signals the `package.json` itself declares.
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
   * The absolute path of the module of the extension, with forward slashes: the one of the `package.json` for the signals
   * it declares.
   */
  readonly file: string;
  /**
   * The time the file was modified at: the loader imports a module under it, so that a module changed is imported again.
   */
  readonly mtimeMs: number;
  /**
   * The signals the `package.json` declares (`xaendar.signals`), `undefined` for the module of an extension: nothing is
   * imported for them.
   */
  readonly signals?: ExtensionSignalExports;
};
