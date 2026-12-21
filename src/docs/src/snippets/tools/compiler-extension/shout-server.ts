import { GeneratorContext, getBlockIdentifier, readsName, resolveExpression, toBranchNode } from '@xaendar/compiler/extension';
import type { ServerExtensionFunction, ServerFunctionToProcess } from '@xaendar/ssr-compiler';

/**
 * Generates the code of a `@shout` for the server: the text in capitals, which the helper of the extension computes, then
 * the function rendering the content with it as `loud`, or the one of the `@other` when it is empty. The functions have
 * the names and the parameters the browser gives them.
 */
export const generateServerShout: ServerExtensionFunction = (node, parent, index, generatorContext, _generateChildren, last) => {
  const contentKey = getBlockIdentifier('shout', parent.id, index);
  const otherKey = getBlockIdentifier('shoutOther', parent.id, index);
  const loud = `${contentKey}$loud`;
  // The globals of the browser are read from `globalThis` on the server
  const { expression } = resolveExpression(node.parameters[0].expression, generatorContext, { browserGlobals: 'globalThis' });
  const lines = [
    `const ${loud} = _shoutUpper(${expression});`,
    `if (${loud}) {`,
    `  ${contentKey}.call(this, out, context, ${loud});`
  ];

  const contentContext = new GeneratorContext(generatorContext);
  let precode: string | undefined;
  if (readsName(node.children, 'loud', generatorContext.registry)) {
    contentContext.addIdentifier('loud', 'value');
    precode = `context[${contentContext.addressOf('loud')!.slot}] = loud;`;
  }

  const functionsToProcess = new Map<string, ServerFunctionToProcess>([
    [contentKey, { fn: { node, context: contentContext, precode, parent: { id: contentKey, tag: parent.tag, end: last } }, args: ['out', 'parentContext', 'loud'] }]
  ]);

  const [other] = node.branches;
  if (other) {
    lines.push('} else {', `  ${otherKey}.call(this, out, context);`);
    functionsToProcess.set(otherKey, { fn: { node: toBranchNode(node, other), context: new GeneratorContext(generatorContext), parent: { id: otherKey, tag: parent.tag, end: last } }, args: ['out', 'parentContext'] });
  }

  lines.push('}');
  return { pieces: [{ statement: lines.join('\n') }], functionsToProcess };
};
