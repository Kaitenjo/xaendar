import { validateExpression } from '../expression-validator/expression-validator';

/**
 * Reads the expression of an interpolation written with two braces on each side (`{{ count() }}`), as other frameworks
 * write it: the inner ones make it an object literal, which such an expression seldom is.
 *
 * @param source - The text between the outer braces.
 * @returns The expression between the inner ones, `undefined` when there are none, or no expression between them.
 */
export function readDoubleBraces(source: string): string | undefined {
  const written = source.trim();
  if (!written.startsWith('{') || !written.endsWith('}')) {
    return undefined;
  }

  const inner = written.slice(1, -1).trim();
  try {
    validateExpression(inner);
    return inner;
  } catch {
    return undefined;
  }
}

/**
 * Tells to write an interpolation with one brace on each side.
 *
 * @param written - The expression between the two braces.
 * @param expression - The expression to write, the same one by default.
 * @returns The message.
 */
export function describeDoubleBraces(written: string, expression = written): string {
  return `An interpolation has one brace on each side: write { ${expression} }, not {{ ${written} }}.`;
}
