import type { RovingFocusOrientation } from './roving-focus-orientation.type';

/**
 * The options of a {@link RovingFocus}, the inputs of `@@rovingFocus`.
 */
export type RovingFocusOptions = {
  /**
   * The CSS selector of the items, matched among the descendants of the container.
   */
  readonly items: string;
  /**
   * The arrow keys moving the focus.
   */
  readonly orientation: RovingFocusOrientation;
  /**
   * Whether the focus goes from the last item to the first one, and back; in a grid, from the end of a row or of a
   * column to the next one.
   */
  readonly wrap: boolean;
}
