/**
 * Where the row of a `@for` being placed by an update goes: one object for the update, which places the rows from the
 * last one (see `updateItems`).
 */
export type RowPlace = {
  /**
   * The node the rows are rendered into.
   */
  readonly parentNode: Element;
  /**
   * The node the next one visited goes before, `null` for the end of the parent.
   */
  reference: Node | null;
  /**
   * Whether the next node visited stays where it is when it comes before the reference without being next to it: the
   * last one of a row keeping its place, or the ones of a row whose following node stayed.
   */
  staying: boolean;
};
