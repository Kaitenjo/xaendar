import type { NoArgsFunction } from '@xaendar/types';
import type { Expression } from 'typescript';
import { TokenType } from '../../../lexer/types/token-type.enum';
import type { ConditionToken } from '../../../lexer/types/tokens/condition-token.type';
import type { ElseIfToken } from '../../../lexer/types/tokens/else-if-token.type';
import type { ElseToken } from '../../../lexer/types/tokens/else-token.type';
import type { IfToken } from '../../../lexer/types/tokens/if-token.type';
import type { SwitchToken } from '../../../lexer/types/tokens/switch-token.type';
import type { Span } from '../../../types/span.type';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import type { ASTNode } from '../../types/ast.type';
import { ASTNodeType } from '../../types/node.enum';
import type { AttributeNode } from '../../types/nodes/attribute-node.type';
import type { ClassBindingNode } from '../../types/nodes/class-binding-node.type';
import type { ConditionalBindingBranchNode } from '../../types/nodes/conditional-binding-branch-node.type';
import type { ConditionalBindingNode } from '../../types/nodes/conditional-binding-node.type';
import type { DirectiveNode } from '../../types/nodes/directive-node.type';
import type { EventNode } from '../../types/nodes/event-node.type';
import type { IfBindingNode } from '../../types/nodes/if-binding-node.type';
import type { PartBindingNode } from '../../types/nodes/part-binding-node.type';
import type { StructuralDirectiveNode } from '../../types/nodes/structural-directive-node.type';
import type { StyleBindingNode } from '../../types/nodes/style-binding-node.type';
import type { SwitchBindingNode } from '../../types/nodes/switch-binding-node.type';
import { parseDefaultNever } from '../../utils/default-never/default-never.utils';
import type { ElementNamespace } from '../../../types/element-namespace.type';
import { readCaseValues } from '../../utils/case-values/case-values.utils';
import { validateExpression } from '../../utils/expression-validator/expression-validator';
import { assertAttributeCase, parseAttribute } from '../parse-attribute/parse-attribute.state';
import { isStylingBinding, parseStylingBinding, pushStylingBinding } from '../parse-class-binding/parse-class-binding.state';
import { parseDirective } from '../parse-directive/parse-directive.state';
import { parseEvent } from '../parse-event/parse-event.state';
import { parseOrphanElse } from '../parse-if/parse-if.state';
import { parseStructuralDirective } from '../parse-structural-directive/parse-structural-directive.state';
import { parseOrphanCase } from '../parse-switch/parse-switch.state';
import { isTwoWayBinding, parseTwoWayBinding } from '../parse-two-way-binding/parse-two-way-binding.state';

/**
 * Parses a conditional binding, i.e. an IF or a SWITCH token declared among the bindings of an element or of
 * a directive together with all the branches it opens, into a `ConditionalBindingNode`.
 *
 * @param cursor - Parser cursor positioned at the IF or SWITCH token.
 * @param parseNode - Parser function for recursive child parsing.
 * @param token - The IF or SWITCH token opening the conditional binding.
 * @param namespace - The namespace of the element the binding is one of, whose attributes are named as the parser of the
 *   browser names them (see `assertAttributeCase`), `undefined` for a binding of a directive, whose inputs are properties
 *   named in any case.
 * @returns The parsed `ConditionalBindingNode`.
 * @throws If a condition is missing or is not a valid expression, a block is not opened, a `@switch` declares anything
 *   but `@case` and `@default` branches or a branch after the `@default` one, an unexpected token is found in a branch,
 *   an attribute of an element is not named as `assertAttributeCase` asks, or `MAX_DEPTH` nodes
 *   and conditional bindings already enclose it.
 */
export function parseConditionalBinding(cursor: ParserCursor, parseNode: NoArgsFunction<ASTNode | undefined>, token: IfToken | SwitchToken, namespace: ElementNamespace | undefined): ConditionalBindingNode {
  // Counted with the nodes: every stage walks the conditional bindings nested into one another recursively too
  cursor.enter(token.span);
  const node = token.type === TokenType.IF ? parseIfBinding(cursor, parseNode, token, namespace) : parseSwitchBinding(cursor, parseNode, token, namespace);
  cursor.leave();
  return node;
}

/**
 * Parses an `@if` chain: the IF token, every ELSE_IF token following the block of the previous branch and the
 * ELSE token closing the chain, if any, each one with its condition and the bindings declared in its block.
 *
 * @param cursor - Parser cursor positioned at the IF token.
 * @param parseNode - Parser function for recursive child parsing.
 * @param token - The IF token opening the chain.
 * @param namespace - The namespace of the element the binding is one of (see {@link parseConditionalBinding}).
 * @returns The parsed `IfBindingNode`.
 * @throws If the condition of an `@if` or `@else if` branch is missing or is not a valid expression.
 */
function parseIfBinding(cursor: ParserCursor, parseNode: NoArgsFunction<ASTNode | undefined>, token: IfToken, namespace: ElementNamespace | undefined): IfBindingNode {
  const branches = new Array<ConditionalBindingBranchNode<Expression>>();
  let branchToken: IfToken | ElseIfToken | ElseToken = token;

  // The `@if` branch and the `@else if` ones following it all declare a condition
  do {
    // consume IF or ELSE_IF
    cursor.advance();
    const conditionToken = parseCondition(cursor, branchToken.type);
    const condition = validateExpression(conditionToken.parts[0], cursor.findConditionSpan(conditionToken).start).node;
    branches.push(parseBranch(cursor, parseNode, branchToken.span.start, condition, [], namespace));
    branchToken = cursor.peek<ElseIfToken | ElseToken>();
    // A branch is nested in the one before it in the type-check, an `else if` chain its parser walks recursively
    if (branchToken.type === TokenType.ELSE_IF || branchToken.type === TokenType.ELSE) {
      cursor.enter(branchToken.span);
    }
  } while (branchToken.type === TokenType.ELSE_IF);

  if (branchToken.type === TokenType.ELSE) {
    // consume ELSE
    cursor.advance();
    branches.push(parseBranch(cursor, parseNode, branchToken.span.start, null, [], namespace));
  }

  cursor.leave(branches.length - 1);

  return {
    type: ASTNodeType.IfBinding,
    branches,
    span: {
      start: token.span.start,
      end: cursor.getCurrentToken().value.span.end,
    }
  };
}

/**
 * Parses a `@switch`: the SWITCH token with its expression, and every CASE and DEFAULT token declared in
 * its block, each one with the bindings declared in its own block.
 *
 * @param cursor - Parser cursor positioned at the SWITCH token.
 * @param parseNode - Parser function for recursive child parsing.
 * @param token - The SWITCH token.
 * @param namespace - The namespace of the element the binding is one of (see {@link parseConditionalBinding}).
 * @returns The parsed `SwitchBindingNode`.
 * A `@default never;` declares no branch: it is kept as the `exhaustive` span of the node (see `parseDefaultNever`).
 *
 * @throws If the expression is missing or is not a valid expression, anything but a `@case` or a `@default` branch
 *   is declared in the block, a branch is declared after the `@default` one, or a `@default never;` is not the last
 *   item or is declared with a `@default` branch.
 */
function parseSwitchBinding(cursor: ParserCursor, parseNode: NoArgsFunction<ASTNode | undefined>, token: SwitchToken, namespace: ElementNamespace | undefined): SwitchBindingNode {
  // consume SWITCH
  cursor.advance();
  const conditionToken = parseCondition(cursor, token.type);
  const expression = validateExpression(conditionToken.parts[0], cursor.findConditionSpan(conditionToken).start).node;
  consumeBlockOpen(cursor);

  const branches = new Array<ConditionalBindingBranchNode<string[]>>();
  let exhaustive: Span | undefined;
  let read = true;

  while (read) {
    const branchToken = cursor.peek();
    switch (branchToken.type) {
      case TokenType.DEFAULT:
        if (branchToken.never) {
          exhaustive = parseDefaultNever(cursor, branchToken.span, branches.at(-1)?.condition === null);
          break;
        }
      // falls through: a `@default` branch is read like the `@case` ones
      case TokenType.CASE:
        /*
          The `@default` branch is selected whenever it is reached,
          so a branch declared after it would never be.
        */
        if (branches.at(-1)?.condition === null) {
          throw new Error('@default must be the last branch of a @switch');
        }

        const { conditions, conditionSpans } = parseCases(cursor);
        branches.push(parseBranch(cursor, parseNode, branchToken.span.start, conditions, conditionSpans, namespace));
        break;

      case TokenType.BLOCK_CLOSE:
        cursor.advance();
        read = false;
        break;

      default:
        throw new Error(`Unexpected ${TokenType[branchToken.type]} inside SWITCH, expected CASE or DEFAULT`);
    }
  }

  const node: SwitchBindingNode = {
    type: ASTNodeType.SwitchBinding,
    expression,
    branches,
    span: {
      start: token.span.start,
      end: cursor.getCurrentToken().value.span.end,
    }
  };
  if (exhaustive) {
    node.exhaustive = exhaustive;
  }

  return node;
}

/**
 * Parses what selects a branch of a `@switch`, consuming the tokens declaring it: the conditions of
 * consecutive CASE tokens, which share the same block, or nothing for the DEFAULT token.
 *
 * @param cursor - Parser cursor positioned at the CASE or DEFAULT token opening the branch.
 * @returns The conditions of the `@case`s of the branch, or `null` for the `@default` branch, with their spans.
 * @throws If a `@case` has no condition.
 */
function parseCases(cursor: ParserCursor): { conditions: string[] | null, conditionSpans: Span[] } {
  if (cursor.peek().type === TokenType.DEFAULT) {
    // consume DEFAULT
    cursor.advance();
    return { conditions: null, conditionSpans: [] };
  }

  const conditions = new Array<string>();
  const conditionSpans = new Array<Span>();

  /*
    We loop to support a branch with multiple conditions, e.g.:
    @switch (x) {
      @case (1)
      @case (2) { ... }
    }
  */
  do {
    // consume CASE
    cursor.advance();
    const conditionToken = parseCondition(cursor, TokenType.CASE);
    // Each value is any expression, resolved as the others by the generators and the type-check
    readCaseValues(conditionToken.parts[0], cursor.findConditionSpan(conditionToken), conditions, conditionSpans);
  } while (cursor.peek().type === TokenType.CASE);

  return { conditions, conditionSpans };
}

/**
 * Parses the block of a branch, from its BLOCK_OPEN token up to its BLOCK_CLOSE one, collecting the attributes,
 * class bindings, events, nested conditional bindings, directives and structural directives declared in it into a `ConditionalBindingBranchNode`.
 *
 * @param cursor - Parser cursor positioned at the BLOCK_OPEN token of the branch.
 * @param parseNode - Parser function for recursive child parsing.
 * @param start - Offset of the keyword opening the branch, where its span starts.
 * @param condition - What selects the branch, or `null` for an `@else` or a `@default` branch.
 * @param conditionSpans - The spans of the values matched by a `@switch` branch, empty for any other branch.
 * @param namespace - The namespace of the element the branch is one of (see {@link parseConditionalBinding}).
 * @returns The parsed `ConditionalBindingBranchNode`.
 * @throws If the block is not opened, an unexpected token is found in it, or an attribute of an element is not
 *   named as `assertAttributeCase` asks.
 */
function parseBranch<Condition>(cursor: ParserCursor, parseNode: NoArgsFunction<ASTNode | undefined>, start: number, condition: Condition | null, conditionSpans: Span[], namespace: ElementNamespace | undefined): ConditionalBindingBranchNode<Condition> {
  consumeBlockOpen(cursor);

  const attributes = new Array<AttributeNode>();
  const classBindings = new Array<ClassBindingNode>();
  const styleBindings = new Array<StyleBindingNode>();
  const partBindings = new Array<PartBindingNode>();
  const events = new Array<EventNode>();
  const conditionalBindings = new Array<ConditionalBindingNode>();
  const directives = new Array<DirectiveNode>();
  const structuralDirectives = new Array<StructuralDirectiveNode>();
  let read = true;

  while (read) {
    const token = cursor.peek();
    switch (token.type) {
      case TokenType.ATTRIBUTE:
        // The inputs of a directive are properties, named in any case
        if (namespace) {
          assertAttributeCase(cursor, token, namespace);
        }

        if (isTwoWayBinding(token)) {
          const { attribute, event } = parseTwoWayBinding(cursor, parseNode, token);
          attributes.push(attribute);
          events.push(event);
        } else if (isStylingBinding(token)) {
          pushStylingBinding(parseStylingBinding(cursor, parseNode, token), classBindings, styleBindings, partBindings);
        } else {
          attributes.push(parseAttribute(cursor, parseNode, token));
        }
        break;

      case TokenType.EVENT:
        events.push(parseEvent(cursor, parseNode, token));
        break;

      case TokenType.IF:
      case TokenType.SWITCH:
        conditionalBindings.push(parseConditionalBinding(cursor, parseNode, token, namespace));
        break;

      case TokenType.DIRECTIVE:
        directives.push(parseDirective(cursor, parseNode, token));
        break;

      case TokenType.STRUCTURAL_DIRECTIVE:
        structuralDirectives.push(parseStructuralDirective(cursor, parseNode, token));
        break;

      case TokenType.BLOCK_CLOSE:
        cursor.advance();
        read = false;
        break;

      // A keyword going on with a block, among the bindings of a branch, where no conditional binding goes on with it
      case TokenType.ELSE:
      case TokenType.ELSE_IF:
        return parseOrphanElse(cursor, parseNode, token);

      case TokenType.CASE:
      case TokenType.DEFAULT:
        return parseOrphanCase(cursor, parseNode, token);

      default:
        throw new Error(`Unexpected ${TokenType[token.type]} in conditional binding`);
    }
  }

  return {
    type: ASTNodeType.ConditionalBindingBranch,
    condition,
    conditionSpans,
    attributes,
    classBindings,
    styleBindings,
    partBindings,
    events,
    conditionalBindings,
    directives,
    structuralDirectives,
    span: {
      start,
      end: cursor.getCurrentToken().value.span.end,
    }
  };
}

/**
 * Consumes the CONDITION token following a flow-control keyword.
 *
 * @param cursor - Parser cursor positioned right after the keyword token.
 * @param keyword - The type of the keyword token, used in the error message.
 * @returns The CONDITION token, holding the raw condition declared between the parentheses of the keyword.
 * @throws If the keyword is not followed by a CONDITION token.
 */
function parseCondition(cursor: ParserCursor, keyword: TokenType): ConditionToken {
  const token = cursor.peek();
  if (token.type !== TokenType.CONDITION) {
    throw new Error(`Expected CONDITION after ${TokenType[keyword]}, got ${TokenType[token.type]}`);
  }

  cursor.advance();
  return token;
}

/**
 * Consumes the BLOCK_OPEN token opening the block of a branch or of a `@switch`.
 *
 * @param cursor - Parser cursor positioned at the BLOCK_OPEN token.
 * @throws If the next token is not a BLOCK_OPEN one.
 */
function consumeBlockOpen(cursor: ParserCursor): void {
  const token = cursor.peek();
  if (token.type !== TokenType.BLOCK_OPEN) {
    throw new Error(`Expected BLOCK_OPEN, got ${TokenType[token.type]}`);
  }

  cursor.advance();
}
