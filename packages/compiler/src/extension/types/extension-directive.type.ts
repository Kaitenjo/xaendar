import type { ExtensionDirectiveCheckFunction } from './extension-directive-check-function.type';
import type { ExtensionDirectiveEditor } from './extension-directive-editor.type';

/**
 * What an extension knows of a directive of its package (`CompilerExtension.directives`): what the type of an argument cannot
 * say. The directive is the class the module exports, whatever its selector: another directive with the same selector, or
 * another class with the same name, is never taken for it.
 *
 * The compiler still checks every argument against the type its input declares.
 */
export type ExtensionDirective = {
  /**
   * The module the templates import the class from (`@acme/links`). A class of a compiled library is recognized by its package,
   * whichever of its entries, or whichever scope, gives it to the template; any other one by the path the `@import`, or the
   * scope, writes.
   */
  readonly module: string;
  /**
   * The name of the class, as the module exports it (`LinkDirective`).
   */
  readonly name: string;
  /**
   * Checks each argument written on the directive, wherever a template is type-checked: a build, the dev server, the editor.
   */
  readonly check?: ExtensionDirectiveCheckFunction;
  /**
   * What the editor asks about the arguments.
   */
  readonly editor?: ExtensionDirectiveEditor;
};
