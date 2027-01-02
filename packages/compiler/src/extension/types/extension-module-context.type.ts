import type { ExtensionTypescript } from './extension-typescript.type';
import type { ExtensionWarning } from './extension-warning.type';

/**
 * What the tool gives the module transform of an extension (see `CompilerExtension.transformModule`).
 */
export type ExtensionModuleContext = {
  /**
   * The options the tool gives this extension (`CompileOptions.extensionOptions` of the templates holds the same, under the
   * name of the extension): `unknown`, the extension checks them. The Vite plugin gives the ones of `@xaendar/i18n` alone,
   * `undefined` to any other, which takes its own from the function making it.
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
