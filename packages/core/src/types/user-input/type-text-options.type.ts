/**
 * The options of `typeText`.
 */
export type TypeTextOptions = {
  /**
   * Whether the text replaces the value of the field, as typing over its whole value selected does: `false` by
   * default, the text being inserted at the selection of the field, or at its end for a type without one (`email`,
   * `number`). The text always replaces a date, a time, a colour or a range, which has no caret. An empty text leaves
   * the value as it is: `clearText` empties a field.
   */
  replace?: boolean;
  /**
   * Whether a `change` is dispatched once the text is typed, when the value changed: `true` by default. The browser
   * dispatches it when the field loses the focus, or when the user commits its value; `false` leaves it to the test,
   * which dispatches it itself (`blur` does not).
   */
  change?: boolean;
};
