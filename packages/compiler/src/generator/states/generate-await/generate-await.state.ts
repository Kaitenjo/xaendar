import type { AwaitNode } from '../../../parser/types/nodes/await-node.type';
import type { GeneratorContext } from '../../context/context';
import type { BlockBranch } from '../../types/block-branch.type';
import { GeneratorTransitionFunctionReturnType } from '../../types/generator-transition-function-return-type.type';
import { addBranch, allocateBlockSlot, appendBlockPosition, appendContainer, describeBranch, getContentAnchor } from '../../utils/block-position/block-position.utils';
import { getBlockIdentifier, joinVariables, resolveExpression } from '../../utils/generator/generator.utils';
import { declareExpression, toArrayLiteral } from '../../utils/module-code/module-code.utils';
import { readsName } from '../../utils/template-reads/template-reads.utils';

/**
 * Generates code for an `@await` node: an `_await(...)` call receiving a constant of the module (`await0$await`, see
 * `AwaitBlock` of the runtime) holding a function of the module per resource, which the runtime calls with the component
 * and the context, and its branches at their positions, the content, the `@loading` and the `@error`, `null` for the one
 * it lacks before another one, each rendered in a scope of its own or, when it declares nothing and renders no block,
 * inline into the scope holding the block (see `describeBranch`). The `@error` reading its error declares it as a
 * variable of its scope, which the runtime sets again when another error is selected: the constant names its slot and
 * its identifier. When the resources read variables of the enclosing scopes, the constant lists their identifiers, so
 * that the block selects its branch again when they change.
 *
 * @example
 * // @await (user) { … } @error (error) { { error } }
 * const await0$await = {
 *   resources: [await0$resource0],
 *   update: _runAwait,
 *   effect: 0,
 *   branches: [{ block: await0, base: 7, size: 1, nodes: [0] }, null, { block: error0, variable: 5, id: 0 }]
 * };
 * _await(root, context, null, await0$await);
 *
 * @param node - The `AwaitNode` to process.
 * @param parentNode - Variable name of the parent DOM node.
 * @param index - The index of the node among its siblings.
 * @param generatorContext - Current render scope context.
 * @param anchor - The name of the anchor variable the block is rendered before, or `null` to append it.
 * @param _separated - Unused: a block is never separated from a text.
 * @param last - Whether the block is the last node of its parent, which needs no anchor (see `isLastRenderedChild`).
 * @returns The generated code, and the functions of the branches.
 */
export async function generateAwait(node: AwaitNode, parentNode: string, index: string, generatorContext: GeneratorContext, anchor: string | null, _separated = false, last = false): Promise<GeneratorTransitionFunctionReturnType> {
  const contentAnchor = getContentAnchor(last);
  const retVal: GeneratorTransitionFunctionReturnType = {
    code: [],
    functionsToProcess: new Map()
  };

  const awaitKey = getBlockIdentifier('await', parentNode, index);
  const resources = new Array<string>(node.resources.length);
  let variables: readonly number[] | undefined;
  for (let i = 0; i < node.resources.length; i++) {
    const resolved = resolveExpression(node.resources[i], generatorContext);
    resources[i] = declareExpression(generatorContext, `${awaitKey}$resource${i}`, resolved.expression);
    variables = joinVariables(variables, resolved.variables);
  }

  const branches: Array<BlockBranch | null> = [];
  addBranch(retVal, branches, describeBranch(node, awaitKey, [], generatorContext, contentAnchor));
  const { loading, error } = node;
  if (loading) {
    addBranch(retVal, branches, describeBranch(loading, getBlockIdentifier('loading', parentNode, index), [], generatorContext, contentAnchor));
  }

  if (error) {
    // A branch is left out only before another one
    if (!loading) {
      branches.push(null);
    }

    // An error its content does not read is neither declared nor kept (see `readsName`)
    const { name } = error;
    const reads = readsName(error.children, name, generatorContext.registry);
    const errorMembers = new Array<string>();
    const described = describeBranch(error, getBlockIdentifier('error', parentNode, index), errorMembers, generatorContext, contentAnchor, reads);
    if (reads) {
      const errorContext = described.fn.fn.context;
      errorContext.addIdentifier(name, 'variable');
      const { slot, id } = errorContext.addressOf(name)!;
      described.fn.fn.precode = `context[${slot}] = error;`;
      described.fn.args!.push('error');
      errorMembers.push(`variable: ${slot}`, `id: ${id}`);
    }

    addBranch(retVal, branches, described);
  }

  const members = [`resources: ${toArrayLiteral(resources)}`];
  const reads = generatorContext.getReads(variables);
  if (reads) {
    members.push(`reads: ${reads}`);
  }

  appendBlockPosition(members, last, allocateBlockSlot(generatorContext, last));
  appendContainer(members, generatorContext);
  const config = generatorContext.declareBlock(`${awaitKey}$await`, members, branches, '_runAwait');
  retVal.code.push(`_await(${parentNode}, context, ${anchor}, ${config});`);
  return retVal;
}
