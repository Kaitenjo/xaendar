/**
 * What the types of the inputs of the elements of a library accept, each input as the tag of its element and its name:
 * `ui-rating.value`.
 */
export type InputTypes = {
  /**
   * The ones taking `true` and no empty text (`boolean`, `boolean | 'mixed'`), which a template may give by their name alone.
   */
  readonly booleans: ReadonlySet<string>;
  /**
   * The ones taking the `null` a form writes to clear a field.
   */
  readonly nulls: ReadonlySet<string>;
};
