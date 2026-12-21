/**
 * An element `@@portal` moved elsewhere in the DOM (see `openPortal`).
 */
export type OpenPortal = {
  /**
   * The `<xd-portal>` holding the element in the target, in its shadow root.
   */
  readonly holder: HTMLElement;
  /**
   * The comment taking the place of the element where its template rendered it, where the element goes back when the
   * portal closes while its template still renders it.
   */
  readonly placeholder: Comment;
};
