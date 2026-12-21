import type { ExtensionTypescript } from './extension-typescript.type';
import type { ExtensionWarning } from './extension-warning.type';

/**
 * What the tool gives the module transform of an extension (see `CompilerExtension.transformModule`).
 */
export type ExtensionModuleContext = {
  /**
   * The options of the build for this extension, as the tool gives them (`CompileOptions.extensionOptions` of the templates
   * holds the same, under the name of the extension): `unknown`, the extension checks them.
   */
  readonly options: unknown;
  /**
   * TypeScript, to read the code of the module (`createSourceFile`): the extension never imports it.
   */
  readonly typescript: ExtensionTypescript;
  /**
   * Reports a problem that does not stop the build, which the tool shows with the file and the line.
   *
   * @param warning - The problem, its span an offset range of the code of the module.
   */
  report(warning: ExtensionWarning): void;
};
