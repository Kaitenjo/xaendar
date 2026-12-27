import { NoArgsFunction } from '@xaendar/types';
import type { ExtensionBlock } from '../../../extension/types/extension-block.type';
import type { ExtensionBranch } from '../../../extension/types/extension-branch.type';
import type { ExtensionParametersMode } from '../../../extension/types/extension-parameters-mode.type';
import { TokenType } from '../../../lexer/types/token-type.enum';
import type { Span } from '../../../types/span.type';
import type { ExtensionToken } from '../../../lexer/types/tokens/extension-token.type';
import { splitTopLevel } from '../../../lexer/utils/balanced-text/balanced-text.utils';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import { ASTNode } from '../../types/ast.type';
import { ASTNodeType } from '../../types/node.enum';
import type { ExtensionNode } from '../../types/nodes/extension-node.type';
import type { ExtensionParameter } from '../../types/nodes/extension-parameter.type';
import { validateExpression } from '../../utils/expression-validator/expression-validator';
import { parseBlockChildren } from '../parse-block-children/parse-block-children.state';

/**
 * Parses a block an extension declares and the generic lexer read: the keyword, its parameters between parentheses,
 * expressions separated by commas, its content, and the blocks following it, each one declared by the extension, in any
 * order, once each unless it says it repeats. A block whose `body` is `branches` has no content: its braces hold the
 * branches, as a `@switch` holds its cases, the `@case (value) { … }` of the compiler one of them when the block declares
 * it.
 *
 * @example
 * // @shout (name) { hello } @other { bye }
 * // { type: Extension, extension: '@acme/fake', kind: 'shout', parameters: [name], children: [hello], branches: [other] }
 *
 * @example
 * // @pick (n) { @case (1) { one } @other { many } }
 * // { type: Extension, extension: '@acme/fake', kind: 'pick', parameters: [n], children: [], branches: [case, other] }
 *
 * @param cursor - The parser cursor positioned on the keyword.
 * @param parseNode - Parses the next node.
 * @param token - The keyword.
 * @param block - The block the keyword declares.
 * @returns The extension node.
 * @throws When a parameter is not a valid expression, a keyword takes parameters it does not declare, a block following
 *   the content is declared twice though it does not repeat, one it requires is missing, or the braces of a block of
 *   branches hold anything else.
 */
export function parseExtensionBlock(cursor: ParserCursor, parseNode: NoArgsFunction<ASTNode | undefined>, token: ExtensionToken, block: ExtensionBlock): ExtensionNode {
  const parameters = parseHead(cursor, `@${block.keyword}`, block.parameters ?? 'required');
  const holdsBranches = block.body === 'branches';
  const node: ExtensionNode = {
    type: ASTNodeType.Extension,
    extension: token.extension,
    kind: token.kind,
    parameters,
    children: holdsBranches ? [] : parseBlockChildren(cursor, parseNode),
    branches: [],
    data: {},
    span: { start: token.span.start, end: cursor.getCurrentToken().value.span.end }
  };

  const declared = block.branches ?? [];
  const written = new Set<string>();
  if (holdsBranches) {
    parseBranchesBody(cursor, parseNode, node, block, written);
  } else {
    for (let next = cursor.peek(); next.type === TokenType.EXTENSION && next.role === 'branch' && next.extension === token.extension; next = cursor.peek()) {
      const branch = declared.find(({ keyword, kind = keyword }) => kind === next.kind);
      if (!branch) {
        break;
      }

      parseBranch(cursor, parseNode, node, block, branch, next.kind, next.span, written);
    }
  }

  for (let i = 0; i < declared.length; i++) {
    const { keyword, kind = keyword, required } = declared[i];
    if (required && !written.has(kind)) {
      throw new Error(holdsBranches ? `A @${block.keyword} needs its @${keyword}: write @${keyword} { … } between its braces` : `A @${block.keyword} needs its @${keyword}: write @${keyword} { … } after its content`, { cause: token.span });
    }
  }

  return node;
}

/**
 * Rejects the keyword of a block following the content of another one, which no block of its extension precedes, or
 * written outside the braces of the block of branches declaring it.
 *
 * @param cursor - The parser cursor, which holds the extensions.
 * @param _parseNode - Unused.
 * @param token - The keyword of the block.
 * @throws Always.
 */
export function parseOrphanExtension(cursor: ParserCursor, _parseNode: NoArgsFunction<ASTNode | undefined>, token: ExtensionToken): never {
  const holder = cursor.registry.getBranchParents(token.extension, token.kind).map(kind => cursor.registry.getBlock(token.extension, kind)!).find(({ body }) => body === 'branches');
  throw new Error(holder
    ? `@${token.kind} must be written between the braces of a @${holder.keyword}, which declares it, e.g. @${holder.keyword} (value) { @${token.kind} { … } }`
    : `@${token.kind} must follow the content of a block that declares it, e.g. a @${token.kind} written right after the closing brace of the block it belongs to`, { cause: token.span });
}

/**
 * Parses the branches a block of branches holds between its braces, up to its closing brace, which it consumes: each one
 * a `@case` of the compiler the block declares or a keyword of the extension, in any order, once each unless it repeats.
 *
 * @param cursor - The parser cursor, after the opening brace of the block.
 * @param parseNode - Parses the next node.
 * @param node - The node of the block, whose branches are filled and whose end is set.
 * @param block - The block.
 * @param written - The kinds of the branches written, filled as they are read.
 * @throws When the braces hold anything but the branches the block declares, or the template ends before them.
 */
function parseBranchesBody(cursor: ParserCursor, parseNode: NoArgsFunction<ASTNode | undefined>, node: ExtensionNode, block: ExtensionBlock, written: Set<string>): void {
  // The registry requires a block of branches to declare some
  const declared = block.branches!;
  for (let next = cursor.peekBranch(); next.type !== TokenType.BLOCK_CLOSE; next = cursor.peekBranch()) {
    if (next.type === TokenType.EOF) {
      throw 'Unexpected end of template: expected BLOCK_CLOSE';
    }

    const branch = next.type === TokenType.CASE
      ? declared.find(({ keyword }) => keyword === 'case')
      : next.type === TokenType.EXTENSION && next.role === 'branch' && next.extension === node.extension ? declared.find(({ keyword, kind = keyword }) => kind === next.kind) : undefined;
    if (!branch) {
      const keywords = declared.map(({ keyword }) => `@${keyword}`).join(', ');
      if (next.type === TokenType.EXTENSION && next.role === 'branch' && next.extension === node.extension) {
        throw new Error(`A @${block.keyword} has no @${next.kind}: its branches are ${keywords}, e.g. @${block.keyword} (value) { @${declared[0].keyword} … }`, { cause: next.span });
      }

      throw new Error(`A @${block.keyword} holds only its branches (${keywords}) between its braces, each one with its own braces: a text, an element or another block cannot be written there`, { cause: next.span });
    }

    parseBranch(cursor, parseNode, node, block, branch, branch.kind ?? branch.keyword, next.span, written);
  }

  // consume BLOCK_CLOSE
  cursor.advance();
  node.span.end = cursor.getCurrentToken().value.span.end;
}

/**
 * Parses a branch of a block, its keyword, its parameters and its braces, and adds it to the node.
 *
 * @param cursor - The parser cursor positioned on the keyword of the branch.
 * @param parseNode - Parses the next node.
 * @param node - The node of the block.
 * @param block - The block.
 * @param branch - What the block declares for the branch.
 * @param kind - The kind of the branch.
 * @param keywordSpan - The span of the keyword of the branch.
 * @param written - The kinds of the branches written, which the branch is added to.
 * @throws When the branch is written twice but does not repeat, or its parameters are not valid.
 */
function parseBranch(cursor: ParserCursor, parseNode: NoArgsFunction<ASTNode | undefined>, node: ExtensionNode, block: ExtensionBlock, branch: ExtensionBranch, kind: string, keywordSpan: Span, written: Set<string>): void {
  if (written.has(kind) && !branch.repeatable) {
    throw new Error(block.body === 'branches' ? `A @${block.keyword} declares its @${branch.keyword} once: write it once, or merge the two` : `A @${block.keyword} declares its @${branch.keyword} once: merge the two blocks, or write the second in the first`, { cause: keywordSpan });
  }

  written.add(kind);
  const parameters = parseHead(cursor, `@${branch.keyword}`, branch.parameters ?? 'none');
  const children = parseBlockChildren(cursor, parseNode);
  const end = cursor.getCurrentToken().value.span.end;
  node.branches.push({ kind, parameters, children, span: { start: keywordSpan.start, end } });
  node.span.end = end;
}

/**
 * Parses the head of a block: its keyword, its parameters between parentheses, if it has some, and the opening brace.
 *
 * @param cursor - The parser cursor positioned on the keyword.
 * @param keyword - The keyword with its `@`, for the errors.
 * @param mode - Whether the keyword takes parameters.
 * @returns The parameters.
 * @throws When the keyword takes none and parentheses follow it, or a parameter is not a valid expression.
 */
function parseHead(cursor: ParserCursor, keyword: string, mode: ExtensionParametersMode): ExtensionParameter[] {
  // consume the keyword
  cursor.advance();
  const next = cursor.peek();
  const parameters = new Array<ExtensionParameter>();
  if (next.type === TokenType.CONDITION) {
    const conditionSpan = cursor.findConditionSpan(next);
    if (mode === 'none') {
      throw new Error(`${keyword} takes no parameters: write ${keyword} { … }`, { cause: conditionSpan });
    }

    // Every part is an expression: none left empty, neither a list nor one ending with a comma
    const parts = splitTopLevel(next.parts[0]);
    for (let i = 0; i < parts.length; i++) {
      const { text, start } = parts[i];
      const span = { start: conditionSpan.start + start, end: conditionSpan.start + start + text.length };
      parameters.push({ text, expression: validateExpression(text, span.start).node, span });
    }

    // consume CONDITION
    cursor.advance();
  }

  // A `@case` written right before another one is a switch's way of sharing the content, which a block of an extension does not
  const open = cursor.peek();
  if (open.type !== TokenType.BLOCK_OPEN) {
    throw new Error(`${keyword} needs its own braces: write ${keyword} (…) { … }, one per branch, with its values between the parentheses separated by commas`, { cause: (open as ExtensionToken).span });
  }

  // consume BLOCK_OPEN
  cursor.advance();
  return parameters;
}
