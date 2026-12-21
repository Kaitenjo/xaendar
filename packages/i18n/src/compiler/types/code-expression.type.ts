/**
 * An interpolation of a message of code, `${expression}` in the template literal of a `msg`.
 */
export type CodeExpression = {
  /**
   * The name of its placeholder in the text of the message: the one of the first expression written alike.
   */
  readonly name: string;
  /**
   * The expression as the code writes it, which a translation puts where it writes the placeholder.
   */
  readonly source: string;
};
