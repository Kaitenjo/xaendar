/**
 * What is left of a template read up to an expression being written, once what the expression cannot read is blanked out.
 */
export type TemplateOutline = {
  /**
   * The template up to the expression, as long as it is written: what the expression cannot read is spaces.
   */
  readonly text: string;
  /**
   * What closes the elements and the blocks left open at the end of the text, the innermost first.
   */
  readonly closer: string;
};
