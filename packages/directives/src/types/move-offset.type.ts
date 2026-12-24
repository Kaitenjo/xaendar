/**
 * Where a row that moved was before, from where it is now (see `move` of `AnimationDirective`), in CSS pixels.
 */
export type MoveOffset = {
  /**
   * How far to the right it was, negative when it was to the left.
   */
  readonly x: number;
  /**
   * How far down it was, negative when it was above.
   */
  readonly y: number;
};
