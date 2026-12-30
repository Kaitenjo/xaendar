import { validateExpression } from '../expression-validator/expression-validator';

/**
 * Reads the expression of an interpolation written with two braces on each side (`{{ count() }}`), as other frameworks
 * write it: the inner ones make it an object literal, which such an expression seldom is. Each pair written besides
 * (`{{{ html }}}`) is passed over as well.
 *
 * @param source - The text between the outer braces.
 * @returns The expression between the inner ones, `undefined` when there are none, or no expression between them.
 */
export function readDoubleBraces(source: string): string | undefined {
  const written = source.trim();
  if (!holdsBraces(written)) {
    return undefined;
  }

  const inner = written.slice(1, -1).trim();
  let innermost = inner;
  while (holdsBraces(innermost)) {
    innermost = innermost.slice(1, -1).trim();
  }

  return [innermost, inner].find(isExpression);
}

/**
 * Tells whether a text is between two braces.
 *
 * @param text - The text.
 * @returns `true` when it is.
 */
function holdsBraces(text: string): boolean {
  return text.length > 1 && text.startsWith('{') && text.endsWith('}');
}

/**
 * Tells whether a text is an expression a template can hold.
 *
 * @param text - The text.
 * @returns `true` for an expression.
 */
function isExpression(text: string): boolean {
  try {
    validateExpression(text);
    return true;
  } catch {
    return false;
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
