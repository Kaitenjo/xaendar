import type { Expression } from 'typescript';
import { ExpressionScanner } from '../../../models/expression-scanner/expression-scanner.model';
import type { CastNode } from '../../../parser/types/nodes/cast-node.type';
import { getTemplateSpan } from '../../../parser/utils/expression-validator/expression-validator';
import type { LineMapping } from '../../types/line-mapping.type';

/**
 * The text opening the cast of an expression: a parenthesis around the cast, one around the expression.
 */
const CAST_OPENING = '((';
/**
 * The line breaks TypeScript counts, kept in a comment blanked out of a type.
 */
const LINE_BREAK = /[\n\r\u2028\u2029]/;

/**
 * Writes the cast of a resolved expression of the template, `((expression) as Type)`. The expression is parenthesized,
 * so that the cast applies to all of it, as written in the template (`{ first ?? second as string }` casts
 * `first ?? second`), and so is the cast, which fits wherever the expression does. The type is written as is, mapped
 * onto its span in the template, where TypeScript reports a type it doesn't know, and the cast onto the template from
 * the expression to the type, where TypeScript reports a conversion it rejects. The comments of the type are blanked
 * out: a line comment would comment out the rest of the line of the shim, the parenthesis closing the cast and the check
 * of the binding included, and a `@ts-ignore` would silence the next one.
 *
 * @param expression - The expression of the template.
 * @param resolved - The resolved expression.
 * @param segments - The finer mappings of the resolved expression, relative to its start: they are moved past the
 *   parentheses opening the cast, and the mappings of the cast and of the type are added to them.
 * @param cast - The type the expression is cast to.
 * @returns The text of the cast.
 */
export function castExpression(expression: Expression, resolved: string, segments: LineMapping[], { text, span }: CastNode): string {
  for (let i = 0; i < segments.length; i++) {
    const { columnStart, columnEnd, original } = segments[i];
    segments[i] = { columnStart: columnStart + CAST_OPENING.length, columnEnd: columnEnd + CAST_OPENING.length, original };
  }

  const head = `${CAST_OPENING}${resolved}) as `;
  const end = head.length + text.length;
  const expressionSpan = getTemplateSpan(expression);
  if (expressionSpan) {
    segments.push({ columnStart: 1, columnEnd: end, original: { start: expressionSpan.start, end: span.end } });
  }

  segments.push({ columnStart: head.length, columnEnd: end, original: span });
  return `${head}${blankComments(text)})`;
}

/**
 * Blanks out the comments of a type, keeping its line breaks, so that its length and its lines do not change.
 *
 * @param text - The text of the type.
 * @returns The text, its comments replaced with spaces.
 */
function blankComments(text: string): string {
  const scanner = new ExpressionScanner(true);
  let blanked = '';
  let start = 0;
  let commentStart = -1;
  for (let i = 0; i < text.length; i++) {
    scanner.read(text.charCodeAt(i));
    if (commentStart === -1 && scanner.isComment) {
      // The comment starts at the `/` before the character opening it
      commentStart = i - 1;
    } else if (commentStart !== -1 && !scanner.isComment) {
      blanked = `${blanked}${text.slice(start, commentStart)}${blank(text.slice(commentStart, i + 1))}`;
      start = i + 1;
      commentStart = -1;
    }
  }

  return commentStart === -1
    ? `${blanked}${text.slice(start)}`
    : `${blanked}${text.slice(start, commentStart)}${blank(text.slice(commentStart))}`;
}

/**
 * Replaces the characters of a comment with spaces, but for its line breaks.
 *
 * @param comment - The text of the comment.
 * @returns The blank text.
 */
function blank(comment: string): string {
  let blanked = '';
  // By code unit, as TypeScript counts the columns: a character outside of the BMP is two spaces
  for (let i = 0; i < comment.length; i++) {
    blanked = `${blanked}${LINE_BREAK.test(comment[i]) ? comment[i] : ' '}`;
  }

  return blanked;
}
