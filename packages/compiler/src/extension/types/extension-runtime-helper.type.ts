/**
 * A function the code generated for a template calls and imports from a module, named by the call an extension writes with
 * `createRuntimeCall`.
 */
export type ExtensionRuntimeHelper = {
  /**
   * The module exporting the function, as an import of the application names it (`@acme/fake/runtime`).
   */
  readonly module: string;
  /**
   * The name of the function: the one the module exports and the code calls. A `_` before it keeps it apart from the names
   * of the runtime of the templates.
   */
  readonly name: string;
};
