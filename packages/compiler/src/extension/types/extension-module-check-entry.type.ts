import type { ExtensionModuleCheckFunction } from './extension-module-check-function.type';

/**
 * The check of the modules an extension gives (see `CompilerExtension.checkModule`), with the name of the extension.
 */
export type ExtensionModuleCheckEntry = Readonly<{
  /**
   * The name of the extension.
   */
  extension: string;
  /**
   * Its check.
   */
  checkModule: ExtensionModuleCheckFunction;
  /**
   * The modules one of which a file must import to be checked, `undefined` for every file.
   */
  imports: readonly string[] | undefined;
}>;
