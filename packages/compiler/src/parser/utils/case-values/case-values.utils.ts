import { splitTopLevel } from '../../../lexer/utils/balanced-text/balanced-text.utils';
import type { Span } from '../../../types/span.type';
import { validateExpression } from '../expression-validator/expression-validator';

/**
 * Reads the values of a `@case`, separated by the commas outside of the groups and of the literals (`@case ('a', 'b')`
 * matches either), each validated as any expression and kept with its span, so that the generators and the type-check
 * read each one alone.
 *
 * @param text - The text between the parentheses of the `@case`.
 * @param span - The span of the text in the template.
 * @param values - Collects the values.
 * @param spans - Collects the spans of the values.
 * @throws When a value is not a valid expression, pointing to it.
 */
export function readCaseValues(text: string, span: Span, values: string[], spans: Span[]): void {
  const parts = splitTopLevel(text);
  for (let i = 0; i < parts.length; i++) {
    const { text: value, start } = parts[i];
    const valueStart = span.start + start;
    validateExpression(value, valueStart);
    values.push(value);
    spans.push({ start: valueStart, end: valueStart + value.length });
  }
}
