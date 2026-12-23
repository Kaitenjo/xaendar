import type { ExtensionNode, ExtensionSemanticToken } from '@xaendar/compiler/extension';

/**
 * What the editor colors in a `@plural` or a `@select` (`editor.semanticTokens`): the keyword of the block and the ones of its
 * branches (`@one`, `@other`…) as `decorator`s, which the grammar, knowing only the keywords of the compiler, leaves as text. The
 * `@case` is the compiler's: the grammar colors it.
 *
 * @param node - The block.
 * @returns The tokens.
 */
export function colorI18nBlock(node: ExtensionNode): ExtensionSemanticToken[] {
  const tokens: ExtensionSemanticToken[] = [{ span: { start: node.span.start, end: node.span.start + '@'.length + node.kind.length }, type: 'decorator' }];
  for (let i = 0; i < node.branches.length; i++) {
    const { kind, span } = node.branches[i];
    if (kind !== 'case') {
      tokens.push({ span: { start: span.start, end: span.start + '@'.length + kind.length }, type: 'decorator' });
    }
  }

  return tokens;
}
