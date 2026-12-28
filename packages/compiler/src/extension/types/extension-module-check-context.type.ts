import type { SourceFile } from 'typescript';
import type { ExtensionDiagnostic } from './extension-diagnostic.type';
import type { ExtensionTypescript } from './extension-typescript.type';

/**
 * What the tool gives the check of a module (`CompilerExtension.checkModule`).
 */
export type ExtensionModuleCheckContext = {
  /**
   * TypeScript, to read the module: an extension never imports it.
   */
  readonly typescript: ExtensionTypescript;
  /**
   * The module, parsed with the parents of its nodes set: parsed the first time an extension reads it, once for all of them,
   * and apart from any program, so without types.
   */
  readonly sourceFile: SourceFile;
  /**
   * Reports a problem of the module, its span an offset range of its text: an error fails the build, a warning is shown once.
   *
   * @param diagnostic - The problem.
   */
  report(diagnostic: ExtensionDiagnostic): void;
};
