/**
 * What the layout of a template is read from, and where it is read at.
 */
export type Reader = {
  /**
   * The text of the template.
   */
  readonly source: string;
  /**
   * The index of the next character to read.
   */
  position: number;
  /**
   * How many groups enclose what is being read: the content of the template, of an element or of a block, the items
   * of a tag, of the parentheses of a directive or of the braces of a conditional binding.
   */
  depth: number;
};
