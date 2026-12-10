/**
 * A comment, wherever the lexer passes over one: in a content, among the items of an opening tag, of the parentheses
 * of a directive or of the braces of a conditional binding, between the branches of a block.
 */
export type LayoutComment = {
  /**
   * Discriminant identifying the atom or the item as a comment.
   */
  readonly kind: 'comment';
  /**
   * The whole comment, `<!--` and `-->` included.
   */
  readonly value: string;
  /**
   * The spaces written between the comment and the item, the branch or the case it follows on its line, where the
   * comment stays. `undefined` for a comment that goes on a line of its own: one written on a new line, or after what
   * opens its group (the name of a tag, a `(`, a `{`); and for the one of a content, where the whitespace before it is
   * a text.
   */
  readonly gap?: string;
};
