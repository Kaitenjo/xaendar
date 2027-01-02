import type { ASTNode } from '../../../parser/types/ast.type';
import { ASTNodeType } from '../../../parser/types/node.enum';
import type { ElseIfNode } from '../../../parser/types/nodes/else-if-node.type';
import type { ElseNode } from '../../../parser/types/nodes/else-node.type';
import { IfNode } from '../../../parser/types/nodes/if-node.type';
import { TypeCheckContext } from '../../models/context/context';
import type { Line } from '../../types/line.type';
import { ProcessNode } from '../../types/type-checker-process-node.type';
import { indentLines, line, plain } from '../../utils/line-builder/line-builder.utils';
import { mappedCondition } from '../../utils/mapped-expression/mapped-expression.utils';
import { typeCheckScope } from '../../utils/scope/scope.utils';
import { declareNarrowedSignals, narrowSignals } from '../../utils/signal-narrowing/signal-narrowing.utils';

/**
 * Type-checks an `@if`/`@else if`/`@else` chain using real TypeScript
 * `if` / `else if` / `else` blocks.
 *
 * This is a genuine correctness improvement over the previous
 * sibling-functions approach, not just a simplification: a real
 * `if`/`else if` chain gives the TS compiler's control-flow analysis the
 * negated narrowing of every preceding condition for free (e.g. inside an
 * `else if`, TS already knows the first condition was false) — something
 * flat sibling functions could never express.
 *
 * Each branch is a scope of its own, starting with the declarations of the element refs it declares.
 *
 * The signals the conditions call are read, in the whole chain, through constants declared before it and holding their
 * values (see `narrowSignals`), so that TypeScript narrows them as it does a variable.
 */
export function typeCheckIf(node: IfNode, processNode: ProcessNode, context: TypeCheckContext): Line[] {
  const chainContext = new TypeCheckContext(context);
  const branches: Array<IfNode | ElseIfNode | ElseNode> = [node];
  let alt = node.alternate;
  while (alt) {
    branches.push(alt);
    alt = alt.type === ASTNodeType.ElseIf ? alt.alternate : null;
  }

  narrowSignals(branches.flatMap(branch => branch.type === ASTNodeType.Else ? [] : branch.conditionNode), `__if${node.span.start}`, context, chainContext);
  const contents = branches.map(({ children }) => indentLines(typeCheckBranch(children, processNode, chainContext)));
  const lines = declareNarrowedSignals(chainContext);
  for (let i = 0; i < branches.length; i++) {
    const branch = branches[i];
    lines.push(
      branch.type === ASTNodeType.Else
        ? plain('else {')
        : line(i ? 'else if (' : 'if (', mappedCondition(branch.conditionNode, chainContext, branch.span), ') {'),
      ...contents[i],
      plain('}')
    );
  }

  return lines;
}

/**
 * Type-checks the content of a branch in a scope of its own: the declarations of the element refs it declares,
 * then its nodes.
 *
 * @param children - The nodes of the branch.
 * @param processNode - Callback emitting the lines of each node.
 * @param context - The scope enclosing the `@if`.
 * @returns The lines of the branch.
 */
function typeCheckBranch(children: ASTNode[], processNode: ProcessNode, context: TypeCheckContext): Line[] {
  const { declarations, lines } = typeCheckScope(children, new TypeCheckContext(context), processNode);
  return declarations.concat(lines);
}