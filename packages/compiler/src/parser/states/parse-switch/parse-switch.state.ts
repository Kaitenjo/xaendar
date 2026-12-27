import { NoArgsFunction } from '@xaendar/types';
import { TokenType } from '../../../lexer/types/token-type.enum';
import type { CaseToken } from '../../../lexer/types/tokens/case-token.type';
import type { DefaultToken } from '../../../lexer/types/tokens/default-token.type';
import { SwitchToken } from '../../../lexer/types/tokens/switch-token.type';
import type { Span } from '../../../types/span.type';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import { ASTNode } from '../../types/ast.type';
import type { MaybeASTNodeWithSpan } from '../../types/maybe-ast-node-with-span.type';
import { ASTNodeType } from '../../types/node.enum';
import { CaseNode } from '../../types/nodes/case-node.type';
import { SwitchNode } from '../../types/nodes/switch-node.type';
import { parseDefaultNever } from '../../utils/default-never/default-never.utils';
import { readCaseValues } from '../../utils/case-values/case-values.utils';
import { validateExpression } from '../../utils/expression-validator/expression-validator';
import { parseBlockChildren } from '../parse-block-children/parse-block-children.state';

/**
 * Parses a `@switch` directive, consuming the SWITCH token, the CONDITION token,
 * the outer BLOCK_OPEN, all `@case` and `@default` branches, and the outer BLOCK_CLOSE.
 *
 * @param cursor - Parser cursor positioned at the SWITCH token.
 * @param parseNode - Parser function for recursive child parsing.
 * @param _token - The SWITCH token (consumed for position advancement).
 * @returns The parsed `SwitchNode`.
 * A `@default never;` declares no branch: it is kept as the `exhaustive` span of the node (see `parseDefaultNever`).
 *
 * @throws If the condition or a case condition is missing, anything but a `@case` or a `@default` branch is declared
 *   in the block, a second `@default` is, or a `@default never;` is not the last item or is declared with a `@default`.
 */
export function parseSwitchControlFlow(cursor: ParserCursor, parseNode: NoArgsFunction<ASTNode | undefined>, _token: SwitchToken): MaybeASTNodeWithSpan<SwitchNode> {
  // consume SWITCH
  cursor.advance();

  const conditionToken = cursor.peek();
  if (conditionToken.type !== TokenType.CONDITION) {
    throw `Expected CONDITION after SWITCH, got ${TokenType[conditionToken.type]}`;
  }

  const expression = validateExpression(conditionToken.parts[0], cursor.findConditionSpan(conditionToken).start).node;
  // consume CONDITION and BLOCK_OPEN
  cursor.advance(2);

  const cases = new Array<CaseNode>;
  let exhaustive: Span | undefined;

  for (let token = cursor.peekBranch(); token.type !== TokenType.BLOCK_CLOSE; token = cursor.peekBranch()) {
    switch (token.type) {
      case TokenType.CASE:
        const caseStartOffset = token.span.start;
        const condition = new Array<string>;
        const conditionSpans = new Array<Span>;
        
        /*
          We loop to support block case with multiple conditions, e.g.:
          @switch (x) {
            @case (1) 
            @case (2) {
              // ...
            }
          }
        */
        do {
          // consume CASE
          cursor.advance();

          const caseCondition = cursor.peek();
          if (caseCondition.type !== TokenType.CONDITION) {
            throw 'Expected CONDITION after CASE';
          }
  
          // Each value is any expression, resolved as the others by the generators and the type-check
          readCaseValues(caseCondition.parts[0], cursor.findConditionSpan(caseCondition), condition, conditionSpans);
          // consume CONDITION
          cursor.advance();
        } while (cursor.peek().type === TokenType.CASE);

        if (cursor.peek().type !== TokenType.BLOCK_OPEN) {
          throw 'Expected BLOCK_OPEN after CASE condition';
        }

        // consume BLOCK_OPEN
        cursor.advance();

        const caseChildren = parseBlockChildren(cursor, parseNode);
        
        cases.push({
          type: ASTNodeType.Case, 
          condition, 
          conditionSpans,
          children: caseChildren,
          span: {
            start: caseStartOffset,
            end: cursor.getCurrentToken().value.span.end,
          },
        });
        break;

      case TokenType.DEFAULT:
        if (token.never) {
          exhaustive = parseDefaultNever(cursor, token.span, cases.some(({ condition }) => condition === null));
          break;
        }

        // A second `@default` would replace the first one, which is selected whenever no case matches
        if (cases.some(({ condition }) => condition === null)) {
          throw new Error('A @switch can declare only one @default', { cause: token.span });
        }

        const defaultStartOffset = token.span.start;
        // consume DEFAULT and BLOCK_OPEN
        cursor.advance(2);

        const defaultChildren = parseBlockChildren(cursor, parseNode);
        cases.push({
          type: ASTNodeType.Case, 
          condition: null, 
          conditionSpans: [],
          children: defaultChildren,
          span: {
            start: defaultStartOffset,
            end: cursor.getCurrentToken().value.span.end,
          },
        });
        break;

      default:
        throw `Unexpected ${TokenType[token.type]} inside SWITCH, expected CASE or DEFAULT`;
    }
  }

  // consume outer BLOCK_CLOSE
  cursor.advance();

  const node: MaybeASTNodeWithSpan<SwitchNode> = {
    type: ASTNodeType.Switch,
    expression,
    children: cases
  };
  if (exhaustive) {
    node.exhaustive = exhaustive;
  }

  return node;
}

/**
 * Rejects a `@case` or a `@default` written outside of the braces of a `@switch`, which reads its branches.
 *
 * @param _cursor - The parser cursor (unused).
 * @param _parseNode - The child parser (unused).
 * @param token - The CASE or DEFAULT token.
 * @throws Always, on the keyword.
 */
export function parseOrphanCase(_cursor: ParserCursor, _parseNode: NoArgsFunction<ASTNode | undefined>, token: CaseToken | DefaultToken): never {
  const keyword = token.type === TokenType.CASE ? '@case' : '@default';
  throw new Error(`${keyword} must be written inside the braces of a @switch`, { cause: token.span });
}
