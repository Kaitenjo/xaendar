/**
 * A piece of a text, by its offsets.
 */
export type Span = {
  /**
   * The offset of its first character.
   */
  readonly start: number;
  /**
   * The offset after its last character.
   */
  readonly end: number;
};
