import type { ExtensionRegistry } from '../registry/extension-registry.model';
import type { ExtensionWarning } from './extension-warning.type';

/**
 * What the compiler gives the transform of an extension (see `CompilerExtension.transform`).
 */
export type ExtensionTransformContext = {
  /**
   * The options of the compilation for this extension, as `CompileOptions.extensionOptions` gives them under its name:
   * `unknown`, the extension checks them. The Vite plugin gives the ones of `@xaendar/i18n` alone, `undefined` to any
   * other, which takes its own from the function making it.
   */
  readonly options: unknown;
  /**
   * The source of the template, which the spans of its nodes point to.
   */
  readonly source: string;
  /**
   * The extensions of the compilation, which tell what the nodes of an extension hold (`walkTemplate` takes it).
   */
  readonly registry: ExtensionRegistry;
  /**
   * Reports a problem that does not stop the compilation, which the caller shows (`CompileOptions.onWarning`).
   *
   * @param warning - The problem.
   */
  report(warning: ExtensionWarning): void;
};
