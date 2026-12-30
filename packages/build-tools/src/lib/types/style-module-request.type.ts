/**
 * Inputs needed to compile a style module, decoded from its resolved id.
 */
export type StyleModuleRequest = {
  /**
   * Path of the style file, as the id holds it: absolute, or from the root of Vite.
   */
  readonly stylePath: string;
  /**
   * Whether the module exports the text of the stylesheet whatever the environment loading it: the module the specs of
   * the browser import besides the one of the browser (see `createStyleModuleSpecifier`).
   */
  readonly server?: true;
};
