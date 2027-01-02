import { ASTNodeType, isNotBlank, isStructuralElement, type ASTNode } from '@xaendar/compiler/extension';
import { I18N_EXTENSION_NAME } from '../../constants/i18n-extension-name.constant';
import type { MessageOwner } from '../../types/message-owner.type';
import { getI18nData } from '../i18n-data/i18n-data.utils';

/**
 * The blocks of the extension, which are messages of their own: none is written inside the content of a message.
 */
const MESSAGE_BLOCKS: ReadonlySet<string> = new Set(['plural', 'select']);

/**
 * Ensures the nodes of a message, and the ones of the elements nested in it, are allowed in one: text, interpolations and
 * elements, the content of the elements unmarked and none applying a structural directive, so that the message holds them in
 * every translation. An attribute of one may be marked: it is a message of its own, which goes where the element goes.
 *
 * @param owner - What holds the message, which the errors name.
 * @param nodes - The nodes of the message, or of an element nested in it.
 * @throws If a node is not a text, an interpolation or an element, or is an element marked with `i18n` or applying a structural
 *   directive.
 */
export function assertMessageNodes(owner: MessageOwner, nodes: readonly ASTNode[]): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    switch (node.type) {
      case ASTNodeType.Text:
      case ASTNodeType.Interpolation:
        break;

      case ASTNodeType.Element: {
        const marker = getI18nData(node)?.i18n;
        if (marker) {
          throw new Error(`<${node.tagName}> cannot be marked with i18n inside the message of ${owner.name}: the message holds it, which a translation moves as it is. Mark the elements apart, or the one holding them only (an attribute of one can be marked, with i18n.title)`, { cause: marker.span });
        }

        if (isStructuralElement(node)) {
          throw new Error(`<${node.tagName}> cannot apply a structural directive inside the message of ${owner.name}: the message holds its content in every translation. Mark the content of each branch apart`, { cause: node.nameSpan });
        }

        assertMessageNodes(owner, node.children);
        break;
      }

      default:
        if (node.type === ASTNodeType.Extension && node.extension === I18N_EXTENSION_NAME && MESSAGE_BLOCKS.has(node.kind)) {
          throw new Error(`A message holds only text, interpolations and elements: a @${node.kind} cannot be written inside ${owner.place}. A @${node.kind} is a message of its own, its branches holding the whole text: write it around the elements, e.g. @plural (count()) { @one { One <b>item</b> } @other { { count() } <b>items</b> } }`, { cause: node.span });
        }

        throw new Error(`A message holds only text, interpolations and elements: a block, a @let, a @render or a <template> cannot be written inside ${owner.place}. ${owner.advice}`, { cause: node.span });
    }
  }
}

/**
 * Tells whether the nodes hold a text with a character other than ASCII whitespace, the elements among them included.
 *
 * @param nodes - The nodes of a message, or of an element nested in it, all text, interpolations and elements.
 * @returns `true` when one of the texts holds content.
 */
export function holdsText(nodes: readonly ASTNode[]): boolean {
  return nodes.some(node => (node.type === ASTNodeType.Text && isNotBlank(node.value)) || (node.type === ASTNodeType.Element && holdsText(node.children)));
}
