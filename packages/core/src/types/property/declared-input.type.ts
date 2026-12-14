/**
 * An input `@Property` or `@Model` declared, as `@Attribute` and `@Reflected`, written above it, read it.
 */
export type DeclaredInput = {
  /**
   * The metadata of the class declaring the input.
   */
  readonly metadata: object,
  /**
   * The name of the property of the input.
   */
  readonly property: string,
  /**
   * Its alias, if any.
   */
  readonly alias: string | undefined,
  /**
   * The `typeof` of its default value, `'undefined'` for a required input: `@Attribute` deduces the conversion of the
   * text of the attribute from it.
   */
  readonly defaultType: string,
  /**
   * Whether the input declares a `transform`, which the deduced conversions do not know.
   */
  readonly transforms: boolean,
  /**
   * The attribute `@Reflected` reflects the input on, once applied.
   */
  reflected?: string,
  /**
   * The attribute `@Attribute` lets write the input, once applied.
   */
  attribute?: string
};
