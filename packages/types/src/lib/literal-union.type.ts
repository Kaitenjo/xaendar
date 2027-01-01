/**
 * Any string, with some values the editor suggests. Written as `'primary' | string` the union is reduced to `string`, and
 * the suggestions are lost.
 *
 * Every string is accepted, so a value spelled wrong is no error, and comparing it with a suggested value does not narrow it:
 * for a closed set of values write their union alone, and for other values of a known form a template literal type
 * (`` 'primary' | `#${string}` ``).
 *
 * @template Literal - The values to suggest.
 *
 * @example
 * type Color = LiteralUnion<'primary' | 'danger'>;
 * // Suggested: 'primary', 'danger'
 * // Valid:     'primary', 'rebeccapurple', any other string
 */
export type LiteralUnion<Literal extends string> = Literal | (string & {});
