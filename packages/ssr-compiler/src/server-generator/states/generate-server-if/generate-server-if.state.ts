import { indent } from '@xaendar/common';
import { ASTNodeType, getBlockIdentifier, resolveExpression, toStringLiteral, type GeneratorContext, type IfNode } from '@xaendar/compiler';
import { SSR_MARKERS } from '../../../costants/ssr-markers.constants';
import type { GenerateChildren } from '../../types/generate-children.type';
import type { ServerFunctionToProcess } from '../../types/server-function-to-process.type';
import type { ServerParent } from '../../types/server-parent.type';
import type { ServerTransitionResult } from '../../types/server-transition-result.type';
import { SERVER_RESOLVE_OPTIONS, writeBranch } from '../../utils/server-code/server-code.utils';

/**
 * Generates the code of an `@if` chain: an `if` / `else if` / `else` statement rendering the block of the first branch
 * whose condition holds, in place, or through a function named like the one of the client for a block declaring names
 * (see `writeBranch`).
 *
 * The blocks are written between the markers of the browser: `<!--xd-if:i-->`, `i` the index of the branch rendered as
 * the client counts it (the `@if` first, then each `@else if`, then the `@else`), or `<!--xd-if-->` when none is, and
 * `<!--/xd-if-->`, the place of the anchor of the client.
 *
 * @example
 * // @if (open()) { <p>Open</p> } @else if (user()) { @let name = user().name; … }
 * if (this.open()) {
 *   out.push('<!--xd-if:0--><p>Open</p>');
 * } else if (this.user()) {
 *   out.push('<!--xd-if:1-->');
 *   elseIf0_0.call(this, out, context);
 * } else {
 *   out.push('<!--xd-if-->');
 * }
 * out.push('<!--/xd-if-->');
 *
 * @param node - The `@if` node.
 * @param parent - Where the blocks are rendered.
 * @param index - The position of the node among its siblings.
 * @param generatorContext - The generator context of the node.
 * @param generateChildren - Generates the code of the blocks written in place.
 * @param last - Whether the block is the last node of its parent, written without the marker closing it, as the client
 *   renders it without anchor (see `isLastRenderedChild`).
 * @returns The code of the node, and the functions it calls.
 */
export function generateServerIf(node: IfNode, parent: ServerParent, index: string, generatorContext: GeneratorContext, generateChildren: GenerateChildren, last = false): ServerTransitionResult {
  // The opening of each branch, its name and its node
  const branches: Array<[string, string, ServerFunctionToProcess['fn']['node']]> = [
    [`if (${resolveCondition(node.conditionNode, generatorContext)})`, getBlockIdentifier('if', parent.id, index), node]
  ];

  let alternate = node.alternate;
  let i = 0;
  while (alternate?.type === ASTNodeType.ElseIf) {
    branches.push([`} else if (${resolveCondition(alternate.conditionNode, generatorContext)})`, getBlockIdentifier('elseIf', parent.id, `${index}_${i}`), alternate]);
    alternate = alternate.alternate;
    i++;
  }

  if (alternate) {
    branches.push(['} else', getBlockIdentifier('else', parent.id, index), alternate]);
  }

  const lines = new Array<string>();
  const functionsToProcess = new Map<string, ServerFunctionToProcess>();
  for (let branch = 0; branch < branches.length; branch++) {
    const [opening, key, block] = branches[branch];
    lines.push(`${opening} {`, ...indent(writeBranch(`<!--${SSR_MARKERS.if}:${branch}-->`, block, key, parent, generatorContext, generateChildren, functionsToProcess, last)));
  }

  if (!alternate) {
    lines.push('} else {', indent(`out.push(${toStringLiteral(`<!--${SSR_MARKERS.if}-->`)});`));
  }

  lines.push('}');
  const pieces: ServerTransitionResult['pieces'] = [{ statement: lines.join('\n') }];
  if (!last) {
    pieces.push({ html: `<!--/${SSR_MARKERS.if}-->` });
  }

  return { pieces, functionsToProcess };
}

/**
 * Resolves the condition of a branch of an `@if` into the expression rendering it on the server.
 *
 * @param condition - The condition.
 * @param generatorContext - The generator context of the node.
 * @returns The expression.
 */
function resolveCondition(condition: IfNode['conditionNode'], generatorContext: GeneratorContext): string {
  return resolveExpression(condition, generatorContext, SERVER_RESOLVE_OPTIONS).expression;
}
