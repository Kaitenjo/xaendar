/**
 * A part of a message a translation keeps as it is, moving it but never changing it: an interpolation, written
 * `{name}` in the text of the message, or an element nested in it, written `<name>…</name>` or `<name/>`.
 */
export type I18nPlaceholder =
  | {
    /**
     * The name of the placeholder in the text of the message, derived from the expression (`user_name` of
     * `{ user.name }`, `paid` of `{ formatCurrency(paid, 'EUR') }`, `INTERPOLATION` for one that gives no name).
     */
    readonly name: string;
    /**
     * Discriminant identifying the placeholder as an interpolation.
     */
    readonly kind: 'interpolation';
    /**
     * The source of the expression, as the template writes it (the one of the first interpolation naming the placeholder).
     */
    readonly expression: string;
  }
  | {
    /**
     * The number of the element in the text of the message, `'1'`, `'2'`… in the order the elements open.
     */
    readonly name: string;
    /**
     * Discriminant identifying the placeholder as a nested element.
     */
    readonly kind: 'element';
    /**
     * The tag name of the element.
     */
    readonly tag: string;
    /**
     * Whether the element holds no content: written `<name/>` in the text of the message.
     */
    readonly empty: boolean;
  };
