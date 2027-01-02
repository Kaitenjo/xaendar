import { ASTNodeType, type ASTNode, type ElementNode, type InterpolationNode, type Span } from '@xaendar/compiler/extension';
import type { MessageNode } from '../../types/message-node.type';

/**
 * Builds the nodes of a template that a translated message, or one of its branches, is: its texts as text nodes, its
 * placeholders as the nodes they stand for in the template, which the translation moves.
 *
 * - a text is a text node with the span given, as the translation writes it, its whitespace included: a `<pre>` shows it,
 *   and so does a style giving an element the `white-space` of one;
 * - `{name}` is a copy of the interpolation the placeholder stands for, with its expression and its span;
 * - `<N>…</N>` is a copy of the element `N` with its own tag, attributes, bindings and events, and as content what the
 *   translation writes between the tags; `<N/>` is a copy of the element, which holds nothing.
 *
 * A copy is made every time a node is placed: the translation of a plural may write an element in several branches, which
 * only one renders. N.B. Deliberate: the copies of an element share its attributes, so that the message of one of them
 * (`i18n.title`), which is translated once in the `AttributeNode`, is translated in every copy.
 *
 * @param nodes - The nodes of the translation, as `parseMessage` reads them: no plural or select, which the caller splits.
 * @param placeholders - The node of each placeholder, by name (see `MessageSite.nodes`).
 * @param span - The span the new text nodes get: the one of what they replace.
 * @returns The nodes to put where the content of the message was.
 */
export function buildTranslationNodes(nodes: readonly MessageNode[], placeholders: ReadonlyMap<string, InterpolationNode | ElementNode>, span: Span): ASTNode[] {
  return nodes.map((node): ASTNode => {
    if (node.kind === 'text') {
      return { type: ASTNodeType.Text, value: node.value, span };
    }

    if (node.kind === 'argument') {
      return { ...(placeholders.get(node.name) as InterpolationNode) };
    }

    // A choice is only at the top of a message, which the caller splits
    const { name, children } = node as Extract<MessageNode, { kind: 'element' }>;
    return { ...(placeholders.get(name) as ElementNode), children: buildTranslationNodes(children, placeholders, span) };
  });
}
