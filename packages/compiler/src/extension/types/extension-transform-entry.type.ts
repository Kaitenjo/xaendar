import type { ExtensionTransformFunction } from './extension-transform-function.type';

/**
 * The transform an extension gives (see `CompilerExtension.transform`), with the name of the extension.
 */
export type ExtensionTransformEntry = Readonly<{
  /**
   * The name of the extension.
   */
  extension: string;
  /**
   * Its transform.
   */
  transform: ExtensionTransformFunction;
}>;
