import type { ExtensionDirective } from './extension-directive.type';

/**
 * What an extension knows of a directive (see `CompilerExtension.directives`), with the name of the extension.
 */
export type ExtensionDirectiveEntry = Readonly<{
  /**
   * The name of the extension.
   */
  extension: string;
  /**
   * What it knows of the directive.
   */
  directive: ExtensionDirective;
}>;
