import { NoArgsFunction } from '@xaendar/types';
import { TokenType } from '../../../lexer/types/token-type.enum';
import type { AwaitToken } from '../../../lexer/types/tokens/await-token.type';
import { splitTopLevel } from '../../../lexer/utils/balanced-text/balanced-text.utils';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import { ASTNode } from '../../types/ast.type';
import { ASTNodeType } from '../../types/node.enum';
import type { AwaitNode } from '../../types/nodes/await-node.type';
import type { ErrorNode } from '../../types/nodes/error-node.type';
import { readErrorName } from '../../utils/error-name/error-name.utils';
import { validateExpression } from '../../utils/expression-validator/expression-validator';
import { parseBlockChildren } from '../parse-block-children/parse-block-children.state';
import { assertNotDeclared, parseFollowingChildren } from '../parse-defer/parse-defer.state';

/**
 * Parses an `@await` block: the resources it waits for, expressions separated by commas between its parentheses, its
 * content, and the blocks following it, each one optional and declared once, in any order: `@loading`, which takes no
 * parameters, and `@error` with the name of its error, between parentheses when the block declares it.
 *
 * @param cursor - The parser cursor positioned on the `@await` keyword.
 * @param parseNode - Parses the next node.
 * @param token - The `@await` keyword.
 * @returns The await node.
 * @throws When a resource is not a valid expression, a block following the content is declared twice, the `@loading`
 *   declares parameters, or the name of the error is not one a template can declare.
 */
export function parseAwait(cursor: ParserCursor, parseNode: NoArgsFunction<ASTNode | undefined>, token: AwaitToken): AwaitNode {
  cursor.advance();
  const conditionToken = cursor.peek();
  if (conditionToken.type !== TokenType.CONDITION) {
    throw `Expected CONDITION after AWAIT, got ${TokenType[conditionToken.type]}`;
  }

  const resources = new Array<AwaitNode['resources'][number]>();
  const resourceSpans = new Array<AwaitNode['resourceSpans'][number]>();
  const offset = cursor.findConditionSpan(conditionToken).start;
  // Every part is an expression: none left empty, neither a list nor one ending with a comma
  const parts = splitTopLevel(conditionToken.parts[0]);
  for (let i = 0; i < parts.length; i++) {
    const { text, start } = parts[i];
    resources.push(validateExpression(text, offset + start).node);
    resourceSpans.push({ start: offset + start, end: offset + start + text.length });
  }

  // consume CONDITION and BLOCK_OPEN
  cursor.advance(2);
  const node: AwaitNode = {
    type: ASTNodeType.Await,
    resources,
    resourceSpans,
    children: parseBlockChildren(cursor, parseNode),
    loading: null,
    error: null,
    span: { start: token.span.start, end: cursor.getCurrentToken().value.span.end }
  };

  for (let next = cursor.peek(); next.type === TokenType.LOADING || next.type === TokenType.ERROR; next = cursor.peek()) {
    const start = next.span.start;
    // consume the keyword
    cursor.advance();
    if (next.type === TokenType.LOADING) {
      assertNotDeclared(node.loading, '@loading', '@await', next.span);
      const parameters = cursor.peek();
      if (parameters.type === TokenType.CONDITION) {
        throw new Error('The @loading of an @await takes no parameters: it is rendered while one of its resources loads', { cause: cursor.findConditionSpan(parameters) });
      }

      const children = parseFollowingChildren(cursor, parseNode);
      node.loading = { type: ASTNodeType.Loading, children, span: { start, end: cursor.getCurrentToken().value.span.end } };
    } else {
      assertNotDeclared(node.error, '@error', '@await', next.span);
      const error: ErrorNode = { type: ASTNodeType.Error, children: [], span: next.span };
      readErrorName(cursor, error, 'error of @error');
      error.children = parseFollowingChildren(cursor, parseNode);
      error.span = { start, end: cursor.getCurrentToken().value.span.end };
      node.error = error;
    }

    node.span.end = cursor.getCurrentToken().value.span.end;
  }

  return node;
}
