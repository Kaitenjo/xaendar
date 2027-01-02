/**
 * An interpolation of a message of code, `${expression}` in the template literal of a `msg` or in a form of a
 * `msgPlural`, whose number is one too.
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
  /**
   * Set on expressions parted by commas (`${a, b}`), which an argument or the item of an array holds between parentheses.
   */
  readonly isSequence?: true;
};
