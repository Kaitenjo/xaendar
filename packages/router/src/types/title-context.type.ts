/**
 * What the `title` function of a route reads: the parameters and the query of the URL shown, and the values its routes
 * preloaded, merged as `router.preloaded()` gives them.
 */
export type TitleContext = {
  /**
   * The parameters of the segments of the routes matched, decoded.
   */
  readonly params: Readonly<Record<string, string>>;
  /**
   * The query parameters, the first value of a repeated one.
   */
  readonly query: Readonly<Record<string, string>>;
  /**
   * The values the routes matched preloaded, by key, the innermost route winning.
   */
  readonly preloaded: Readonly<Record<string, unknown>>;
};
