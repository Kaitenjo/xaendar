import { GeneratorContext, allocateBlockSlot, appendBlockPosition, appendContainer, declareExpression, getBlockIdentifier, getContentAnchor, readsName, resolveExpression, toBranchNode, toObjectLiteral, type ExtensionNode, type GeneratorTransitionFunctionReturnType } from '../../../extension-api';

/**
 * Generates the code of a `@shout` for the browser: a call of the helper of the extension with the text, the function
 * rendering the content, which receives the text in capitals as `loud`, and the one rendering the `@other`, if any, shown
 * when the text is empty.
 *
 * @param node - The node of kind `shout`.
 * @param parentNode - The identifier of the node the block is rendered into.
 * @param index - The position of the node among its siblings.
 * @param generatorContext - The generator context of the node.
 * @param anchor - The node the block is rendered before.
 * @param _separated - Unused.
 * @param last - Whether the block is the last node of its parent.
 * @returns The code, and the functions it calls.
 */
export async function generateShout(node: ExtensionNode, parentNode: string, index: string, generatorContext: GeneratorContext, anchor: string | null, _separated = false, last = false): Promise<GeneratorTransitionFunctionReturnType> {
  const contentKey = getBlockIdentifier('shout', parentNode, index);
  const otherKey = getBlockIdentifier('shoutOther', parentNode, index);
  const contentAnchor = getContentAnchor(last);
  const { expression, variables } = resolveExpression(node.parameters[0].expression, generatorContext);
  const reads = generatorContext.getReads(variables);
  const members = [`value: ${declareExpression(generatorContext, `${contentKey}$value`, expression)}`, `content: ${contentKey}`];
  if (reads) {
    members.push(`reads: ${reads}`);
  }

  const [other] = node.branches;
  if (other) {
    members.push(`other: ${otherKey}`);
  }

  appendBlockPosition(members, last, allocateBlockSlot(generatorContext, last));
  appendContainer(members, generatorContext);

  // A text its content does not read is neither declared nor kept (see `readsName`)
  const contentContext = new GeneratorContext(generatorContext);
  let precode: string | undefined;
  if (readsName(node.children, 'loud', generatorContext.registry)) {
    contentContext.addIdentifier('loud', 'value');
    precode = `context[${contentContext.addressOf('loud')!.slot}] = loud;`;
  }

  const functionsToProcess: NonNullable<GeneratorTransitionFunctionReturnType['functionsToProcess']> = new Map([
    [contentKey, {
      fn: { node, parentNode: contentKey, context: contentContext, precode, anchor: contentAnchor },
      args: [contentKey, 'parentContext', 'anchor', 'nodeStrategy', 'loud']
    }]
  ]);

  if (other) {
    functionsToProcess.set(otherKey, {
      fn: { node: toBranchNode(node, other), parentNode: otherKey, context: new GeneratorContext(generatorContext), anchor: contentAnchor },
      args: [otherKey, 'parentContext', 'anchor', 'nodeStrategy']
    });
  }

  return {
    code: [`_shout(${parentNode}, context, ${anchor}, ${generatorContext.declareConstant(`${contentKey}$shout`, toObjectLiteral(members))});`],
    functionsToProcess
  };
}
