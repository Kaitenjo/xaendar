import { GeneratorContext, getBlockIdentifier, readsName, resolveExpression, toBranchNode, type ExtensionNode } from '../../../extension-api';

/**
 * The options resolving an expression on the server: the globals of the browser are read from `globalThis`.
 */
const SERVER_OPTIONS = { browserGlobals: 'globalThis' } as const;

/**
 * Where the server generator renders a node, as it describes it.
 */
type Parent = { readonly id: string, readonly tag?: string, readonly end?: boolean };

/**
 * A function the server generator writes, as it describes it.
 */
type ServerFunction = { readonly fn: { readonly node: ExtensionNode, readonly context: GeneratorContext, readonly precode?: string, readonly parent: Parent }, readonly args: readonly string[] };

/**
 * Generates the code of a `@shout` for the server: the text in capitals, which the helper of the extension computes, read
 * once, then the function rendering the content with it as `loud`, or the one of the `@other` when it is empty. The
 * functions have the names the browser gives them.
 *
 * @param node - The node of kind `shout`.
 * @param parent - Where the block is rendered.
 * @param index - The position of the node among its siblings.
 * @param generatorContext - The generator context of the node.
 * @param _generateChildren - Unused.
 * @param last - Whether the block is the last node of its parent.
 * @returns The code, in the shape the server generator of `@xaendar/ssr-compiler` reads.
 */
export function generateServerShout(node: ExtensionNode, parent: Parent, index: string, generatorContext: GeneratorContext, _generateChildren: unknown, last: boolean): { pieces: Array<{ statement: string }>, functionsToProcess: Map<string, ServerFunction> } {
  const contentKey = getBlockIdentifier('shout', parent.id, index);
  const otherKey = getBlockIdentifier('shoutOther', parent.id, index);
  const loud = `${contentKey}$loud`;
  const lines = [
    `const ${loud} = _shoutUpper(${resolveExpression(node.parameters[0].expression, generatorContext, SERVER_OPTIONS).expression});`,
    `if (${loud}) {`,
    `  ${contentKey}.call(this, out, context, ${loud});`
  ];

  const contentContext = new GeneratorContext(generatorContext);
  let precode: string | undefined;
  if (readsName(node.children, 'loud', generatorContext.registry)) {
    contentContext.addIdentifier('loud', 'value');
    precode = `context[${contentContext.addressOf('loud')!.slot}] = loud;`;
  }

  const functionsToProcess = new Map<string, ServerFunction>([
    [contentKey, { fn: { node, context: contentContext, precode, parent: { id: contentKey, tag: parent.tag, end: last } }, args: ['out', 'parentContext', 'loud'] }]
  ]);

  const [other] = node.branches;
  if (other) {
    lines.push('} else {', `  ${otherKey}.call(this, out, context);`);
    functionsToProcess.set(otherKey, { fn: { node: toBranchNode(node, other), context: new GeneratorContext(generatorContext), parent: { id: otherKey, tag: parent.tag, end: last } }, args: ['out', 'parentContext'] });
  }

  lines.push('}');
  return { pieces: [{ statement: lines.join('\n') }], functionsToProcess };
}
