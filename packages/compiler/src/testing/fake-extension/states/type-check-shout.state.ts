import { indentLines, line, mappedExpression, plain, typeCheckScope, TypeCheckContext, type ExtensionNode, type Line, type ProcessNode } from '../../../extension-api';

/**
 * Type-checks a `@shout`: its text must be a string, and its content reads it as `loud`, a variable of its own, which its
 * `@other` does not.
 *
 * @param node - The node of kind `shout`.
 * @param processNode - Type-checks a node of a block.
 * @param context - The scope the block is in.
 * @returns The type-check lines.
 * @throws When it takes more than one text (the parser requires one).
 */
export function typeCheckShout(node: ExtensionNode, processNode: ProcessNode, context: TypeCheckContext): Line[] {
  if (node.parameters.length > 1) {
    throw new Error('@shout takes one text between parentheses: write @shout (name) { … }', { cause: node.parameters[1].span });
  }

  const [{ expression, span }] = node.parameters;
  const contentContext = new TypeCheckContext(context);
  contentContext.addUnresolvableIdentifier('loud', 'variable');
  const content = typeCheckScope(node.children, contentContext, processNode);
  const lines = [
    line(`const __shout${node.span.start}: string = `, mappedExpression(expression, context, span), ';'),
    plain('{'),
    ...indentLines([plain('let loud!: string;'), ...content.declarations, ...content.lines]),
    plain('}')
  ];

  for (let i = 0; i < node.branches.length; i++) {
    const other = typeCheckScope(node.branches[i].children, new TypeCheckContext(context), processNode);
    lines.push(plain('{'), ...indentLines(other.declarations.concat(other.lines)), plain('}'));
  }

  return lines;
}
