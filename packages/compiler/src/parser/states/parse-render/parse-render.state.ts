import type { NoArgsFunction } from '@xaendar/types';
import { isSpreadElement, type CallExpression } from 'typescript';
import { TokenType } from '../../../lexer/types/token-type.enum';
import type { RenderToken } from '../../../lexer/types/tokens/render-token.type';
import { IDENTIFIER_PART } from '../../../lexer/utils/chars/chars.utils';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import type { ASTNode } from '../../types/ast.type';
import type { MaybeASTNodeWithSpan } from '../../types/maybe-ast-node-with-span.type';
import { ASTNodeType } from '../../types/node.enum';
import type { RenderNode } from '../../types/nodes/render-node.type';
import { validateExpression } from '../../utils/expression-validator/expression-validator';
import { getTemplateSpan } from '../../utils/template-span/template-span.utils';
import { isValidIdentifier } from '../../utils/identifier/identifier.utils';

/**
 * What a `@render` calls when it is a name alone, written with the characters of an identifier: the name of a template.
 */
const NAME = new RegExp(`^${IDENTIFIER_PART}+$`, 'u');

/**
 * Parses a `@render`, consuming the RENDER token and the RENDER_CALL token following it, e.g. `@render row(item, 1)`,
 * into a `RenderNode`: the call is validated as a template expression, what it calls being the name of a template or
 * an expression whose value is a template, e.g. `row()` in `@render row()(item)`.
 *
 * @param cursor - Parser cursor positioned at the RENDER token.
 * @param _parseNode - Unused parser function (kept for signature consistency).
 * @param token - The RENDER token.
 * @returns The parsed `RenderNode`.
 * @throws If the template ends before the call, the name of the template is a reserved word, or what is called or an
 *   argument is not a valid template expression, or an argument spreads its values.
 */
export function parseRender(cursor: ParserCursor, _parseNode: NoArgsFunction<ASTNode | undefined>, token: RenderToken): MaybeASTNodeWithSpan<RenderNode> {
  // consume RENDER
  cursor.advance();
  const { markupAncestor } = cursor;
  // The template may hold a component or a raw text element, which the browser reads as markup there
  if (markupAncestor === 'title') {
    throw new Error('@render cannot be written inside the <title> of an <svg>: the browser shows its text alone. Write text, interpolations and blocks only', { cause: token.span });
  }

  if (markupAncestor !== undefined && markupAncestor !== 'select') {
    throw new Error(`@render cannot be written inside <${markupAncestor}>: the parser of the browser reads what it writes there as MathML, not as HTML. Write it out of the <${markupAncestor}>`, { cause: token.span });
  }

  const callToken = cursor.peek();
  if (callToken.type !== TokenType.RENDER_CALL) {
    throw '@render calls a template by its name, followed by its arguments in parentheses, e.g. @render row(item), or an expression whose value is a template, e.g. @render row()(item)';
  }

  // consume RENDER_CALL
  cursor.advance();
  const [callee, args] = callToken.parts;
  const { start } = callToken.span;
  const calleeSpan = { start, end: start + callee.length };
  if (NAME.test(callee) && !isValidIdentifier(callee)) {
    throw new Error(`'${callee}' cannot name a template: it must be an identifier`, { cause: calleeSpan });
  }

  // The arguments are validated together with the call, written verbatim in the template: the lexer reads them up to
  // the parenthesis balancing the one opening them, so the source is always a single call, whose expression is what
  // is called
  const call = validateExpression(`${callee}(${args})`, start).node as CallExpression;
  const spread = call.arguments.find(isSpreadElement);
  if (spread) {
    throw new Error('@render passes each argument to its parameter: spread the values in separate arguments, e.g. @render row(pair()[0], pair()[1])', { cause: getTemplateSpan(spread) });
  }

  return {
    type: ASTNodeType.Render,
    callee,
    calleeSpan,
    calleeExpression: call.expression,
    arguments: call.arguments,
    span: { start: token.span.start, end: callToken.span.end }
  };
}
