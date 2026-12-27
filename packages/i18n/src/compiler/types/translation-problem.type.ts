/**
 * What is wrong with the translation of a message (see `checkTranslation`).
 */
export type TranslationProblem = {
  /**
   * What kind of problem it is:
   * - `syntax`: the translation is not written in the format of the catalogs, which the column tells where;
   * - `source`: the source message is not, so the translation cannot be checked against it;
   * - `structure`: a plural or a select where the source has none, or none where it has one, or another kind;
   * - `selector`: the plural or select selects on another name than the source's;
   * - `missing-other`: the plural or select has no `other` branch;
   * - `unknown-branch`: a branch the source gives no value for (a category a plural does not have, a `=N` or a key the source
   *   does not write, a label that is none);
   * - `duplicate-branch`: two branches select the same;
   * - `unknown-placeholder`: a `{name}` the source does not write;
   * - `missing-placeholder`: a `{name}` of the source the translation does not write, or a `#` where a branch of a plural
   *   writes the count;
   * - `doubled-apostrophe`: a `''` where ICU writes an apostrophe, which is plain text here;
   * - `unknown-element`: a `<N>` the source does not write;
   * - `missing-element`: a `<N>` of the source the translation does not write;
   * - `repeated-element`: a `<N>` written twice in the same message or branch;
   * - `element-form`: `<N/>` for an element holding content in the source, or `<N>…</N>` for one that holds none.
   */
  readonly kind: 'syntax' | 'source' | 'structure' | 'selector' | 'missing-other' | 'unknown-branch' | 'duplicate-branch' | 'unknown-placeholder' | 'missing-placeholder' | 'doubled-apostrophe' | 'unknown-element' | 'missing-element' | 'repeated-element' | 'element-form';
  /**
   * What is wrong, in a sentence, with how to fix it.
   */
  readonly message: string;
  /**
   * The column of the translation the problem is at, from 1: left out for a problem of the whole translation (a placeholder
   * or an element it does not write, a branch it lacks).
   */
  readonly column?: number;
};
