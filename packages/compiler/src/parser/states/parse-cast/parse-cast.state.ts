import { type Diagnostic, type Expression, flattenDiagnosticMessageText, isAsExpression, isIdentifier, type VariableStatement } from 'typescript';
import { TokenType } from '../../../lexer/types/token-type.enum';
import type { CastToken } from '../../../lexer/types/tokens/cast-token.type';
import type { Span } from '../../../types/span.type';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import type { CastNode } from '../../types/nodes/cast-node.type';
import { assertNestingDepth, parseTemplateCode } from '../../utils/expression-validator/expression-validator';

/**
 * Text the type of a cast is prefixed with to be parsed as the cast of a value: `as const` and `as unknown as Date`
 * are casts, not types.
 */
const CAST_PREFIX = 'const y = x as ';

/**
 * Parses the CAST token closing an interpolation or a parameter of an event handler, if the next token is one, into a
 * `CastNode`, e.g. `string` in `{ value() as string }`. The span of the type is the one of the text after `as`.
 *
 * @param cursor - Parser cursor positioned right before the token that may be a CAST; advanced past it when it is.
 * @returns The parsed `CastNode`, `undefined` if the next token is not a CAST.
 * @throws If the text after `as` is not a type, or not only a type (`count as number + 1`): the code would drop what
 *   follows the type, the type-check would read it.
 */
export function parseCast(cursor: ParserCursor): CastNode | undefined {
  const token = cursor.peek<CastToken>();
  if (token.type !== TokenType.CAST) {
    return undefined;
  }

  cursor.advance();
  const [text] = token.parts;
  // The token starts at the whitespace before `as`: the first `as` it holds is the keyword
  const span = cursor.findSpan(text, cursor.findSpan('as', token.span.start).end);
  validateCastType(text, span);
  return { text, span };
}

/**
 * Validates the text after the `as` of a cast: one type, or a chain of casts (`unknown as Date`), `const` included.
 *
 * @param text - The text after `as`.
 * @param span - Its span in the template.
 * @throws If the text does not parse as a type, holds something after its type, or nests more nodes than an
 *   expression may.
 */
function validateCastType(text: string, span: Span): void {
  const sourceFile = parseTemplateCode(CAST_PREFIX, text, '', span.start);
  const [diagnostic] = (sourceFile as unknown as { parseDiagnostics: readonly Diagnostic[] }).parseDiagnostics;
  if (diagnostic) {
    const start = span.start + diagnostic.start! - CAST_PREFIX.length;
    throw new Error(`'${text.trim()}' is not a valid type: ${flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`, { cause: { start, end: start + diagnostic.length! } });
  }

  const [statement, ...others] = sourceFile.statements;
  // The prefix declares a variable, whatever follows it
  const { declarations } = (statement as VariableStatement).declarationList;
  // Casts chained or types nested deeper than an expression may be: every stage reads them recursively
  assertNestingDepth(declarations[0].initializer!, span.start);
  if (others.length || declarations.length !== 1 || !isCastOfValue(declarations[0].initializer!)) {
    const start = span.start + text.length - text.trimStart().length;
    throw new Error(`'${text.trim()}' is not a type alone: a cast closes a whole interpolation or argument, so nothing follows its type. Cast inside a call (format(value as Date)) or compute the value in the class.`, { cause: { start, end: span.start + text.trimEnd().length } });
  }
}

/**
 * Tells whether an expression is the value the type of a cast is parsed with, cast once or more (`x as T as U`).
 *
 * @param expression - The initializer of the parsed declaration.
 * @returns `true` when it holds nothing but casts.
 */
function isCastOfValue(expression: Expression): boolean {
  return isAsExpression(expression) && (isIdentifier(expression.expression) || isCastOfValue(expression.expression));
}
