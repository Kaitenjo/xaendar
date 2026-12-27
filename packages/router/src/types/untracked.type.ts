/**
 * The navigations inside a document whose Navigation API follows none of them: a private window of Safari 26, where
 * `currentEntry` and `entries()` stay the ones the document loaded with.
 */
export type Untracked = {
  /**
   * The entry the document was on before the first one.
   */
  readonly from: NavigationHistoryEntry;
  /**
   * How each navigation since then moved in the history, and the URL it moved to.
   */
  readonly moves: (readonly [type: NavigationType, href: string])[];
};
