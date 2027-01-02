import { findClosing, IDENTIFIER, splitTopLevel, trimAsciiWhitespace } from '@xaendar/compiler/extension';

/**
 * The members read from a value, whitespace removed, each of which a call with no arguments may follow: `.b.#c()`.
 */
const MEMBERS = `(?:\\.#?${IDENTIFIER}(?:\\(\\))?)*`;

/**
 * A chain of members, `a.b().c`, whitespace removed: the expressions a placeholder is named after. `null` and the like are
 * values of their own, whose name says nothing to who translates.
 */
const MEMBER_CHAIN = new RegExp(`^(?!(?:null|undefined|true|false)$)${IDENTIFIER}(?:\\(\\))?${MEMBERS}$`, 'u');

/**
 * What a call with arguments calls: the chain before its `(`.
 */
const CALLEE = new RegExp(`^${IDENTIFIER}(?:\\(\\))?${MEMBERS}(?=\\()`, 'u');

/**
 * What may follow the parentheses around a value: the members read from it, or nothing.
 */
const MEMBERS_ONLY = new RegExp(`^${MEMBERS}$`, 'u');

/**
 * The casts an expression ends with, ` as Date`: the space before one is compacted after a bracket or a `!`.
 */
const CASTS = /(?:(?: |(?<=[)\]!>]))(?:as|satisfies) [$\p{ID_Continue}.<>[\]|&]+)+$/u;

/**
 * A `!` of TypeScript, and the `?` of a `?.` before the name of a member.
 */
const ASSERTIONS = /!(?=[.?]|$)|\?(?=\.[#$_\p{ID_Start}])/gu;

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
 * Gives the name a placeholder takes from the source of its expression, whatever the whitespace in it:
 * - `a_b_c` for a chain of members, `a.b.c` or `a.b().c()`, without the `this.` the code writes before it, nor the `#` of a
 *   private member;
 * - for a call with arguments, `formatDate(order.date, …)`, the name of the first one, `order_date`, or the one of the
 *   function when that has none;
 * - the one of `a` for `a ?? b`; a `!`, the `?` of `a?.b`, a cast and parentheses are no part of a name;
 * - `INTERPOLATION` for any other expression.
 *
 * @param source - The source of the expression.
 * @returns The name, before it is made unique among the placeholders of the message.
 */
export function getPlaceholderBase(source: string): string {
  return nameExpression(compactWhitespace(source)) ?? 'INTERPOLATION';
}

/**
 * Names an expression as {@link getPlaceholderBase} says.
 *
 * @param text - The source of the expression, compacted.
 * @returns The name, `undefined` for an expression that has none.
 */
function nameExpression(text: string): string | undefined {
  const source = dropFallback(text).replace(CASTS, '').replace(ASSERTIONS, '');
  if (MEMBER_CHAIN.test(source)) {
    return nameMembers(source.replace(/^this\./, ''));
  }

  if (source.startsWith('(')) {
    // The source is an expression the compiler accepted: its groups are closed
    const end = findClosing(source, 0)!;
    const members = source.slice(end + 1);
    const name = MEMBERS_ONLY.test(members) ? nameExpression(source.slice(1, end)) : undefined;
    return name && name + nameMembers(members);
  }

  const callee = CALLEE.exec(source)?.[0];
  if (!callee || findClosing(source, callee.length) !== source.length - 1) {
    return undefined;
  }

  const [argument] = splitTopLevel(source.slice(callee.length + 1, -1));
  return nameExpression(argument.text) ?? nameExpression(callee);
}

/**
 * Writes a chain of members as a name.
 *
 * @param chain - The chain.
 * @returns The name.
 */
function nameMembers(chain: string): string {
  return chain.replace(/\(\)|#/g, '').replaceAll('.', '_');
}

/**
 * Takes from an expression what it falls back to: `a` of `a ?? b`.
 *
 * @param text - The source of the expression, compacted.
 * @returns What is before its first `??`, the whole text when it has none or when a conditional comes first
 *   (`a ? b ?? c : d`).
 */
function dropFallback(text: string): string {
  const parts = splitTopLevel(text, '?');
  for (let i = 0; i < parts.length - 1; i++) {
    const at = parts[i].start + parts[i].text.length;
    if (text[at + 1] !== '.') {
      return text[at + 1] === '?' ? text.slice(0, at) : text;
    }
  }

  return text;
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
