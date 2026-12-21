import { ASTNodeType, findContentEnd, findContentStart, type ASTNode, type ElementNode, type InterpolationNode, type Span } from '@xaendar/compiler/extension';
import type { MessageNode } from '../../types/message-node.type';
import { collapseMessageWhitespace } from '../message-text/message-text.utils';

/**
 * Builds the nodes of a template that a translated message, or one of its branches, is: its texts as text nodes, its
 * placeholders as the nodes they stand for in the template, which the translation moves.
 *
 * - a text is a text node with the span given, its runs of ASCII whitespace a single space, and the whitespace at the ends
 *   of the whole removed, as the template of the message is written;
 * - `{name}` is a copy of the interpolation the placeholder stands for, with its expression and its span;
 * - `<N>…</N>` is a copy of the element `N` with its own tag, attributes, bindings and events, and as content what the
 *   translation writes between the tags; `<N/>` is a copy of the element, which holds nothing.
 *
 * A copy is made every time a node is placed: the translation of a plural may write an element in several branches, which
 * only one renders.
 *
 * @param nodes - The nodes of the translation, as `parseMessage` reads them: no plural or select, which the caller splits.
 * @param placeholders - The node of each placeholder, by name (see `MessageSite.nodes`).
 * @param span - The span the new text nodes get: the one of what they replace.
 * @returns The nodes to put where the content of the message was.
 */
export function buildTranslationNodes(nodes: readonly MessageNode[], placeholders: ReadonlyMap<string, InterpolationNode | ElementNode>, span: Span): ASTNode[] {
  const built = build(nodes, placeholders, span);
  const first = built[0];
  if (first?.type === ASTNodeType.Text) {
    built[0] = { ...first, value: first.value.slice(findContentStart(first.value)) };
  }

  const last = built[built.length - 1];
  if (last?.type === ASTNodeType.Text) {
    built[built.length - 1] = { ...last, value: last.value.slice(0, findContentEnd(last.value)) };
  }

  return built.filter(node => node.type !== ASTNodeType.Text || node.value);
}

/**
 * Builds the nodes of some parts of a message.
 *
 * @param nodes - The parts.
 * @param placeholders - The node of each placeholder, by name.
 * @param span - The span of the new text nodes.
 * @returns The nodes.
 */
function build(nodes: readonly MessageNode[], placeholders: ReadonlyMap<string, InterpolationNode | ElementNode>, span: Span): ASTNode[] {
  const built = new Array<ASTNode>();
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.kind === 'text') {
      built.push({ type: ASTNodeType.Text, value: collapseMessageWhitespace(node.value), span });
    } else if (node.kind === 'argument') {
      built.push({ ...(placeholders.get(node.name) as InterpolationNode) });
    } else {
      // A choice is only at the top of a message, which `buildTranslationNodes` reads apart
      const { name, children } = node as Extract<MessageNode, { kind: 'element' }>;
      built.push({ ...(placeholders.get(name) as ElementNode), children: build(children, placeholders, span) });
    }
  }

  return built;
}
