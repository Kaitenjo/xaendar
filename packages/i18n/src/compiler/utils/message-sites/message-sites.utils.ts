import type { ElementNode, ExtensionNode, ExtensionRegistry, Span } from '@xaendar/compiler/extension';
import type { MessageSite } from '../../types/message-site.type';
import { collectMessageSites } from '../message-extraction/message-extraction.utils';

/**
 * Finds the messages of an element the cursor rests on, for the hover and the definition: the message of the marker it is on
 * (`i18n`, `i18n.<attribute>`), or all the messages of the element when it is on its tag name, in the opening tag or the
 * closing one.
 *
 * @param element - An element holding markers.
 * @param offset - The offset of the cursor in the template.
 * @param registry - The extensions the template was parsed with.
 * @returns The messages with their sites, and the span they answer for, `undefined` when the cursor is on neither.
 */
export function findElementMessages(element: ElementNode, offset: number, registry: ExtensionRegistry): { sites: MessageSite[], span: Span } | undefined {
  const sites = collectMessageSites([element], registry).filter(({ owner }) => owner === element);
  const marked = sites.find(({ message }) => contains(message.span, offset));
  if (marked) {
    return { sites: [marked], span: marked.message.span };
  }

  const name = [element.nameSpan, element.closeNameSpan].find(span => span && contains(span, offset));
  return name ? { sites, span: name } : undefined;
}

/**
 * Finds the message of a `@plural` or a `@select` the cursor rests on, for the hover and the definition: it is on the head of
 * the block, its keyword and its parameters.
 *
 * @param node - A node of the extension.
 * @param offset - The offset of the cursor in the template.
 * @param registry - The extensions the template was parsed with.
 * @returns The message with its site, and the span of the head, `undefined` when the cursor is elsewhere in the block.
 */
export function findBlockMessage(node: ExtensionNode, offset: number, registry: ExtensionRegistry): { site: MessageSite, span: Span } | undefined {
  const head = { start: node.span.start, end: node.parameters[node.parameters.length - 1].span.end };
  // The block is a message of its own: its site is found whatever the template writes in it
  const site = collectMessageSites([node], registry).find(({ owner }) => owner === node)!;
  return contains(head, offset) ? { site, span: head } : undefined;
}

/**
 * Tells whether a span holds an offset, its ends included.
 *
 * @param span - The span.
 * @param offset - The offset.
 * @returns Whether the offset is in the span.
 */
function contains({ start, end }: Span, offset: number): boolean {
  return start <= offset && offset <= end;
}
