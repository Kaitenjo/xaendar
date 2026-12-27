/**
 * A module of the project an extension may transform (see `CompilerExtension.transformModule`): a TypeScript or
 * JavaScript file, never a template.
 */
export type ExtensionModule = {
  /**
   * The code of the module as its file has it, TypeScript or JavaScript, or as the extension before left it. The spans of what
   * an extension reports (`ExtensionWarning.span`, the `cause` of an error) are offsets in it.
   */
  readonly code: string;
  /**
   * The name of the file, with its path: its extension (`.ts`, `.tsx`, `.js`…) tells how to read the code.
   */
  readonly fileName: string;
};
