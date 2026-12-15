/**
 * A value of a query parameter as `navigate` and `href` take it, written with `String`.
 */
export type QueryValue = string | number | boolean;

/**
 * Query parameters as `navigate` and `href` take them: a list for a repeated parameter, `null` or `undefined` to remove
 * one.
 */
export type QueryInput = Readonly<Record<string, QueryValue | readonly QueryValue[] | null | undefined>>;
