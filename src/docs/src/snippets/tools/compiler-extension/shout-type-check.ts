import { indentLines, line, mappedExpression, plain, typeCheckScope, TypeCheckContext, type ExtensionTypeCheckFunction } from '@xaendar/compiler/extension';

/**
 * Type-checks a `@shout`: its text must be a string, and its content reads it as `loud`, a variable of its own, which
 * its `@other` does not.
 */
export const typeCheckShout: ExtensionTypeCheckFunction = (node, processNode, context) => {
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

  for (const branch of node.branches) {
    const other = typeCheckScope(branch.children, new TypeCheckContext(context), processNode);
    lines.push(plain('{'), ...indentLines(other.declarations.concat(other.lines)), plain('}'));
  }

  return lines;
};
