import { indentLines, line, mapped, mappedCaseValue, mappedExpression, plain, typeCheckScope, TypeCheckContext, type ExtensionTypeCheckFunction, type Line } from '@xaendar/compiler/extension';

/**
 * Type-checks a `@plural` or a `@select` (the `typeCheck` function of both): the value it selects on must be a number
 * for a `@plural`, a text for a `@select`, or `null` or `undefined`, which render nothing. The value is kept in a
 * constant, which a probing `switch` compares with each `@case` as TypeScript compares the cases of a `switch`, so that
 * a text no value of a union of texts can be is an error mapped onto the `@case`. The content of each branch is a scope
 * of its own, in the order they are written.
 *
 * @example
 * // @plural (count()) { @case (0) { … } @other { … } }
 * {
 *   const __plural0 = (this.count()) satisfies number | null | undefined;
 *   switch (__plural0) { case 0: break; }
 *   { … }
 * }
 *
 * @param node - The node of the block.
 * @param processNode - Type-checks each node of the branches.
 * @param context - The scope the block is in.
 * @returns The lines of the shim.
 */
export const typeCheckI18nBlock: ExtensionTypeCheckFunction = (node, processNode, context) => {
  const [{ expression, span }] = node.parameters;
  const name = `__${node.kind}${node.span.start}`;
  const type = node.kind === 'plural' ? 'number | null | undefined' : 'string | null | undefined';
  const lines: Line[] = [line(`const ${name} = (`, mappedExpression(expression, context, span), ') ', mapped(`satisfies ${type}`, span), ';')];

    const cases = node.branches.filter(({ kind }) => kind === 'case');
  if (cases.length) {
    lines.push(plain(`switch (${name}) {`));
    for (let i = 0; i < cases.length; i++) {
      const [{ text, span }] = cases[i].parameters;
      lines.push(...indentLines([line('case ', mappedCaseValue(text, span, context), ': break;')]));
    }

    lines.push(plain('}'));
  }

  for (let i = 0; i < node.branches.length; i++) {
    const { declarations, lines: content } = typeCheckScope(node.branches[i].children, new TypeCheckContext(context), processNode);
    lines.push(plain('{'), ...indentLines([...declarations, ...content]), plain('}'));
  }

  return [plain('{'), ...indentLines(lines), plain('}')];
};
