import { IDENTIFIER, trimAsciiWhitespace } from '@xaendar/compiler/extension';

/**
 * A chain of members, `a.b.c`, or the call with no arguments of one, `a.b()`, whitespace removed: the expressions a
 * placeholder is named after.
 */
const MEMBER_CHAIN = new RegExp(`^${IDENTIFIER}(?:\\.${IDENTIFIER})*(?:\\(\\))?$`, 'u');

/**
 * The characters of a text that the catalog format writes with a `\` before them.
 */
const ESCAPED = /[\\{}<]/g;

/**
 * The runs of ASCII whitespace of HTML.
 */
const WHITESPACE_RUN = /[ \t\n\f\r]+/g;

/**
 * A space that no two characters of a name hold between them: the whitespace of an expression that separates nothing.
 */
const LOOSE_SPACE = /(?<![$\p{ID_Continue}]) | (?![$\p{ID_Continue}])/gu;

/**
 * Writes a text as the catalogs do: the characters `\`, `{`, `}` and `<` have a `\` before them, since the text of a
 * message holds placeholders written with the last three.
 *
 * @param text - The text of the template.
 * @returns The text, escaped.
 */
export function escapeMessageText(text: string): string {
  return text.replace(ESCAPED, '\\$&');
}

/**
 * Tidies the text of a message: its runs of ASCII whitespace (never a no-break space, which is content) become a single
 * space, and the whitespace at its ends is removed.
 *
 * @param text - The text of the message.
 * @returns The text, tidied.
 */
export function tidyMessageText(text: string): string {
  return trimAsciiWhitespace(collapseMessageWhitespace(text));
}

/**
 * Collapses the runs of ASCII whitespace of a text into a single space, the ones at its ends included.
 *
 * @param text - The text.
 * @returns The text, collapsed.
 */
export function collapseMessageWhitespace(text: string): string {
  return text.replace(WHITESPACE_RUN, ' ');
}

/**
 * Gives the name a placeholder takes from the source of its expression: `a_b_c` for a chain of members `a.b.c`, `a_b`
 * for the call with no arguments of one, `a.b()`, whatever the whitespace in it, and `INTERPOLATION` for any other
 * expression.
 *
 * @param source - The source of the expression.
 * @returns The name, before it is made unique among the placeholders of the message.
 */
export function getPlaceholderBase(source: string): string {
  const compact = compactWhitespace(source);
  return MEMBER_CHAIN.test(compact) ? compact.replace(/\(\)$/, '').replaceAll('.', '_') : 'INTERPOLATION';
}

/**
 * Gives what tells two interpolations are the same expression: its source without the whitespace in it (see
 * {@link compactWhitespace}), but for an expression writing a string or a template (a quote or a backtick), whose
 * whitespace is content, which is kept as it is.
 *
 * @param source - The source of the expression.
 * @returns The key of the expression.
 */
export function getExpressionKey(source: string): string {
  return /['"`]/.test(source) ? source : compactWhitespace(source);
}

/**
 * Removes the ASCII whitespace of HTML from the source of an expression, but where it separates two names (`typeof a`),
 * which it keeps as a single space.
 *
 * @param source - The source of the expression.
 * @returns The source, compacted.
 */
function compactWhitespace(source: string): string {
  return source.replace(WHITESPACE_RUN, ' ').replace(LOOSE_SPACE, '');
}
