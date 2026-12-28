import { GeneratorContext, allocateBlockSlot, appendBlockPosition, appendContainer, declareExpression, getBlockIdentifier, getContentAnchor, readsName, resolveExpression, toBranchNode, toObjectLiteral, type ExtensionClientGeneratorFunction, type GeneratorTransitionFunctionReturnType } from '@xaendar/compiler/extension';

/**
 * Generates the code of a `@shout` for the browser: a call of the helper of the extension with the text, the function
 * rendering the content, which receives the text in capitals as `loud`, and the one rendering the `@other`, if any.
 */
export const generateShout: ExtensionClientGeneratorFunction = async (node, parentNode, index, generatorContext, anchor, _separated, last) => {
  const contentKey = getBlockIdentifier('shout', parentNode, index);
  const otherKey = getBlockIdentifier('shoutOther', parentNode, index);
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

  // The text in capitals is declared in the scope of the content only when the content reads it
  const contentContext = new GeneratorContext(generatorContext);
  let precode: string | undefined;
  if (readsName(node.children, 'loud', generatorContext.registry)) {
    contentContext.addIdentifier('loud', 'value');
    precode = `context[${contentContext.addressOf('loud')!.slot}] = loud;`;
  }

  const contentAnchor = getContentAnchor(last);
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
};
