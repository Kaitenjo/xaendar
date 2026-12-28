import {
  addBranch,
  allocateBlockSlot,
  appendBlockPosition,
  appendContainer,
  describeBranch,
  getBlockIdentifier,
  getContentAnchor,
  toBranchNode,
  type BlockBranch,
  type ExtensionClientGeneratorFunction,
  type GeneratorTransitionFunctionReturnType
} from '@xaendar/compiler/extension';
import { declareBlockSelector } from '../utils/block-selector/block-selector.utils';
import { orderBranches } from '../utils/i18n-block/i18n-block.utils';

/**
 * Generates the code of a `@plural` or a `@select` for the browser (the `clientGenerator` function of both), as the one of
 * a `@switch`: a `_switch(...)` call receiving a constant of the module holding the function selecting the branch (see
 * `declareBlockSelector`), which returns its position among the branches in canonical order, and a branch for each one,
 * selected by its position, with the function rendering it (inline into the scope holding the block when it can be, see
 * `describeBranch`). The block selects its branch again when a signal or a variable of the template the selector reads
 * changes, `pluralCategory` reading the locale among them.
 *
 * @example
 * // @plural (count()) { @one { One } @other { { count() } } }
 * const td0__plural0$plural = {
 *   expression: td0__plural0$selector,
 *   update: _runIf,
 *   effect: 0,
 *   branches: [{ condition: [0], block: td0__pluralBranch0_0 }, { condition: [1], block: td0__pluralBranch0_1 }]
 * };
 * _switch(td0, context, null, td0__plural0$plural);
 *
 * @param node - The node of the block.
 * @param parentNode - Variable name of the parent DOM node.
 * @param index - The index of the node among its siblings.
 * @param generatorContext - Current render scope context.
 * @param anchor - The name of the anchor variable the block is rendered before, or `null` to append it.
 * @param _separated - Unused: a block is never separated from a text.
 * @param last - Whether the block is the last node of its parent, which needs no anchor.
 * @returns The generated code, and the functions of the branches.
 */
export const generateI18nBlock: ExtensionClientGeneratorFunction = async (node, parentNode, index, generatorContext, anchor, _separated, last) => {
  const key = getBlockIdentifier(node.kind, parentNode, index);
  const ordered = orderBranches(node);
  const selector = declareBlockSelector(node, ordered, `${key}$selector`, generatorContext);
  const result: GeneratorTransitionFunctionReturnType = { code: [], functionsToProcess: new Map() };
  const contentAnchor = getContentAnchor(last);
  const branches = new Array<BlockBranch>();
  for (let i = 0; i < ordered.length; i++) {
    const branchKey = getBlockIdentifier(`${node.kind}Branch`, parentNode, `${index}_${i}`);
    addBranch(result, branches, describeBranch(toBranchNode(node, ordered[i].branch), branchKey, [`condition: [${i}]`], generatorContext, contentAnchor));
  }

  const members = [`expression: ${selector.name}`];
  const reads = generatorContext.getReads(selector.variables);
  if (reads) {
    members.push(`reads: ${reads}`);
  }

  appendBlockPosition(members, last, allocateBlockSlot(generatorContext, last));
  appendContainer(members, generatorContext);
  const config = generatorContext.declareBlock(`${key}$${node.kind}`, members, branches, '_runIf');
  result.code.push(`_switch(${parentNode}, context, ${anchor}, ${config});`);
  return result;
};
