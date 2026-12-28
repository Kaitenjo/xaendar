import type { ExtensionModuleTransformFunction } from './extension-module-transform-function.type';

/**
 * The module transform an extension gives (see `CompilerExtension.transformModule`), with the name of the extension.
 */
export type ExtensionModuleTransformEntry = Readonly<{
  /**
   * The name of the extension.
   */
  extension: string;
  /**
   * Its module transform.
   */
  transformModule: ExtensionModuleTransformFunction;
}>;
