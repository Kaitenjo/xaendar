import type { NoArgsFunction } from '@xaendar/types';
import { TokenType } from '../../../lexer/types/token-type.enum';
import type { AttributeToken } from '../../../lexer/types/tokens/attribute-token.type';
import type { CaseToken } from '../../../lexer/types/tokens/case-token.type';
import type { DefaultToken } from '../../../lexer/types/tokens/default-token.type';
import type { DirectiveCloseToken } from '../../../lexer/types/tokens/directive-close-token.type';
import type { DirectiveToken } from '../../../lexer/types/tokens/directive-token.type';
import type { ElseIfToken } from '../../../lexer/types/tokens/else-if-token.type';
import type { ElseToken } from '../../../lexer/types/tokens/else-token.type';
import type { EventToken } from '../../../lexer/types/tokens/event-token.type';
import type { IfToken } from '../../../lexer/types/tokens/if-token.type';
import type { SwitchToken } from '../../../lexer/types/tokens/switch-token.type';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import type { ASTNode } from '../../types/ast.type';
import { ASTNodeType } from '../../types/node.enum';
import type { AttributeNode } from '../../types/nodes/attribute-node.type';
import type { ConditionalBindingNode } from '../../types/nodes/conditional-binding-node.type';
import type { DirectiveNode } from '../../types/nodes/directive-node.type';
import type { EventNode } from '../../types/nodes/event-node.type';
import { parseTypeArguments } from '../../utils/type-arguments/type-arguments.utils';
import { parseAttribute } from '../parse-attribute/parse-attribute.state';
import { assertNoElementBindings } from '../parse-class-binding/parse-class-binding.state';
import { parseConditionalBinding } from '../parse-conditional-binding/parse-conditional-binding.state';
import { parseEvent } from '../parse-event/parse-event.state';
import { parseOrphanElse } from '../parse-if/parse-if.state';
import { parseOrphanCase } from '../parse-switch/parse-switch.state';
import { isTwoWayBinding, parseTwoWayBinding } from '../parse-two-way-binding/parse-two-way-binding.state';

/**
 * Parses a DIRECTIVE token and the attributes, events and conditional bindings declared in its body,
 * up to the DIRECTIVE_CLOSE token, into a `DirectiveNode`.
 *
 * @param cursor - Parser cursor positioned at the DIRECTIVE token.
 * @param parseNode - Parser function for recursive child parsing.
 * @param token - The DIRECTIVE token containing the directive selector.
 * @returns The parsed `DirectiveNode`.
 * @throws If a token other than an attribute, an event, a conditional binding or the directive closure is found in the directive body,
 *   a class is bound in it, or a type argument is empty.
 */
export function parseDirective(cursor: ParserCursor, parseNode: NoArgsFunction<ASTNode | undefined>, token: DirectiveToken): DirectiveNode {
  const startOffset = token.span.start;
  cursor.advance();

  const attributes = new Array<AttributeNode>();
  const events = new Array<EventNode>();
  const conditionalBindings = new Array<ConditionalBindingNode>();
  let read = true;

  while (read) {
    const token = cursor.peek<AttributeToken | EventToken | IfToken | SwitchToken | DirectiveCloseToken | ElseToken | ElseIfToken | CaseToken | DefaultToken>();
    switch (token.type) {
      case TokenType.ATTRIBUTE:
        if (isTwoWayBinding(token)) {
          const { attribute, event } = parseTwoWayBinding(cursor, parseNode, token);
          attributes.push(attribute);
          events.push(event);
        } else {
          attributes.push(parseAttribute(cursor, parseNode, token));
        }
        break;

      case TokenType.EVENT:
        events.push(parseEvent(cursor, parseNode, token));
        break;

      case TokenType.IF:
      case TokenType.SWITCH:
        // Its branches bind inputs too, properties named in any case
        conditionalBindings.push(parseConditionalBinding(cursor, parseNode, token, undefined));
        break;

      case TokenType.DIRECTIVE_CLOSE:
        cursor.advance();
        read = false;
        break;

      // A keyword going on with a block, among arguments where no conditional binding goes on with it
      case TokenType.ELSE:
      case TokenType.ELSE_IF:
        return parseOrphanElse(cursor, parseNode, token);

      case TokenType.CASE:
      case TokenType.DEFAULT:
        return parseOrphanCase(cursor, parseNode, token);

      default:
        throw new Error('Unexpected token in directive');
    }
  }

  assertNoElementBindings(attributes, conditionalBindings);

  const selectorSpan = cursor.findSpan(token.parts[0], startOffset);
  const node: DirectiveNode = {
    type: ASTNodeType.Directive,
    selector: token.parts[0],
    selectorSpan,
    attributes,
    events,
    conditionalBindings,
    span: {
      start: startOffset,
      end: cursor.getCurrentToken().value.span.end,
    }
  };

  // The type arguments follow the selector, after the `<` opening them
  if (token.parts[1] !== undefined) {
    node.typeArguments = parseTypeArguments(token.parts[1], selectorSpan.end + 1);
  }

  return node;
}
