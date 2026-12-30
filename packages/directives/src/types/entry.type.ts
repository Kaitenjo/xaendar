/**
 * The entry of an element still entering (see `enterClasses`).
 */
export type Entry = {
  /**
   * The classes it enters with.
   */
  readonly classes: readonly string[];
  /**
   * Whether they run a CSS animation, not only transitions: `false` until its animations are read.
   */
  animates: boolean;
};
