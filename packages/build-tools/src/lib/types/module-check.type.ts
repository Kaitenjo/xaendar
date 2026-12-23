import type { ModuleCheckError } from './module-check-error.type';

/**
 * What the compiler extensions said of a version of a module of the project (`CompilerExtension.checkModule`).
 */
export type ModuleCheck = {
  /**
   * The text of the module that was checked.
   */
  readonly source: string;
  /**
   * What fails the module, `undefined` when it has no error.
   */
  readonly error: ModuleCheckError | undefined;
};
