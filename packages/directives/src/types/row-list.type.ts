import type { RovingFocus } from '../models/roving-focus/roving-focus.model';

/**
 * A long list whose rows out of view are not rendered, as `@@rovingFocus` sees it: what brings the focus to those rows.
 */
export type RowList = {
  /**
   * Keeps in view the row of an item about to take the focus, while the rows around it turn out to have other heights.
   *
   * @param item - The item.
   */
  keep(item: HTMLElement): void;
  /**
   * Moves the focus to a row not rendered yet, when one is on the way from an item to the one found among those rendered.
   *
   * @param group - The group whose focus moves.
   * @param target - The item the focus leaves, `undefined` when the key goes to an end of the group from anywhere.
   * @param next - The item found among the ones rendered, the target itself after going round all of them, `undefined` for
   *   none.
   * @param step - `1` forward, `-1` backward.
   * @param isColumn - Whether the focus stays in the column.
   * @returns `true` when the list moves the focus, `false` when it is for the group to focus the item found.
   */
  reach(group: RovingFocus, target: HTMLElement | undefined, next: HTMLElement | undefined, step: number, isColumn: boolean): boolean;
  /**
   * Moves the focus for a key pressed on the list, which took it from a row gone out of view: from that row, rendered
   * again.
   *
   * @param group - The group whose focus moves.
   * @param event - The `keydown`.
   */
  resume(group: RovingFocus, event: KeyboardEvent): void;
  /**
   * Moves the focus to the first item whose text is the one searched, going round the list from an item.
   *
   * @param group - The group whose focus moves.
   * @param target - The item holding the focus, or the list, which took it from a row gone out of view.
   * @param skip - `1` to start from the item after it, `0` from the item itself.
   * @param isMatch - Tells whether a text is the one searched.
   * @returns `true` when the list did the search, whether or not it found an item, `false` when it is for the group to
   *   search the items rendered.
   */
  search(group: RovingFocus, target: HTMLElement, skip: number, isMatch: (text: string) => boolean): boolean;
};
