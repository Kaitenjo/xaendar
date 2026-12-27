import { NoArgsFunction } from '@xaendar/types';
import type { Expression } from 'typescript';
import { InterpolationExpressionToken } from '../../../lexer/types/tokens/interpolation-expression-token.type';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import { ASTNode } from '../../types/ast.type';
import { ASTNodeType } from '../../types/node.enum';
import { InterpolationNode } from '../../types/nodes/interpolation-node.type';
import { describeDoubleBraces, readDoubleBraces } from '../../utils/double-braces/double-braces.utils';
import { validateExpression } from '../../utils/expression-validator/expression-validator';
import { parseCast } from '../parse-cast/parse-cast.state';

/**
 * Parses an interpolation expression token, and the CAST token closing the interpolation if any, into an
 * `InterpolationNode`.
 *
 * @param cursor - Parser cursor; advanced past the interpolation token and its cast.
 * @param _parseNode - Unused parser function (kept for signature consistency).
 * @param token - The INTERPOLATION_EXPRESSION token.
 * @returns The parsed `InterpolationNode`.
 * @throws If the expression is not valid.
 */
export function parseInterpolation(cursor: ParserCursor, _parseNode: NoArgsFunction<ASTNode | undefined>, token: InterpolationExpressionToken): InterpolationNode {
  const startOffset = token.span.start;
  cursor.advance();
  const expression = readExpression(token.parts[0], cursor.findSpan(token.parts[0], startOffset).start);
  const cast = parseCast(cursor);

  const node: InterpolationNode = {
    type: ASTNodeType.Interpolation,
    expression,
    span: {
      start: startOffset,
      end: cursor.getCurrentToken().value.span.end,
    },
  };

  if (cast) {
    node.cast = cast;
  }

  return node;
}

/**
 * Validates the expression of an interpolation. One written with two braces on each side (`{{ count() }}`) is told as
 * such: the parser of TypeScript reads the inner ones as an object literal, whose errors do not say it.
 *
 * @param source - The text of the expression.
 * @param offset - Its offset in the template.
 * @returns The expression.
 * @throws If the expression is not valid.
 */
function readExpression(source: string, offset: number): Expression {
  try {
    return validateExpression(source, offset).node;
  } catch (error) {
    const written = readDoubleBraces(source);
    throw written ? new Error(describeDoubleBraces(written), { cause: { start: offset, end: offset + source.length } }) : error;
  }
}
