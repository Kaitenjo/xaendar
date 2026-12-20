/**
 * How `collectTabbables` reads a container.
 */
export type TabbableOptions = {
  /**
   * An element listed where the tree holds it, tabbable or not: the one holding the focus (a heading with
   * `tabindex="-1"` the user clicked), between the elements the Tab key goes to from it.
   */
  readonly including?: Element | null;
  /**
   * Whether the Tab key goes backward (Shift+Tab): it then reaches the last radio of a group none is checked in, else
   * the first one.
   */
  readonly backward?: boolean;
  /**
   * Whether the elements with `autofocus` the browser can focus are listed too, where the tree holds them, although
   * the Tab key does not reach them: a heading with `tabindex="-1"`, the usual way to send the focus to a title.
   */
  readonly autofocus?: boolean;
};
