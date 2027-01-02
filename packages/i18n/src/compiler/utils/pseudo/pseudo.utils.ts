import { holdsUrls, isResourceUrlAttribute } from '@xaendar/compiler/extension';
import type { I18nMessage } from '../../types/i18n-message.type';
import type { MessageNode } from '../../types/message-node.type';
import { parseMessage } from '../message-parser/message-parser.utils';
import { escapeMessageText } from '../message-text/message-text.utils';

/**
 * The letters written with an accent, which a reader still recognizes.
 */
const PLAIN = 'aceginorsuyzACEGINORSUYZ';

/**
 * What each letter of {@link PLAIN} is written as, at the same position.
 */
const ACCENTED = 'àçéĝîñöŕšûýžÀÇÉĜÎÑÖŔŠÛÝŽ';

/**
 * Gives the translation of a message that shows the interface before the real ones (`xd start --pseudo`): see
 * {@link toPseudoMessage}.
 *
 * @param message - The message.
 * @param tagName - The tag name of the element whose attribute the message is, if it is one.
 * @returns The translation, `undefined` for an attribute holding a URL, which would lead nowhere.
 */
export function findPseudoTranslation({ text, attribute }: I18nMessage, tagName?: string): string | undefined {
  if (tagName !== undefined) {
    const name = attribute!.toLowerCase();
    if (holdsUrls(name) || isResourceUrlAttribute(tagName.toLowerCase(), name)) {
      return undefined;
    }
  }

  return toPseudoMessage(text);
}

/**
 * Writes a message with accented letters, longer by a third as many languages are, between brackets, each form of a plural
 * or of a select by itself: on the page a text that still reads as usual is not marked, and one without its last bracket is
 * cut. Its placeholders, its elements and the labels of its forms stay, and so does a message of placeholders alone.
 *
 * @example
 * toPseudoMessage('Save changes');
 * // '[Šàvé çhàñĝéš~~~~]'
 *
 * @param text - The message, in the format of the catalogs.
 * @returns The message written so, in the same format.
 */
export function toPseudoMessage(text: string): string {
  const nodes = parseMessage(text);
  return nodes.some(({ kind }) => kind === 'plural' || kind === 'select') ? writeNodes(nodes) : writeForm(nodes);
}

/**
 * Writes a whole text: a message, or a form of one.
 *
 * @param nodes - Its parts.
 * @returns The text between brackets, as it is when it holds no text of its own.
 */
function writeForm(nodes: readonly MessageNode[]): string {
  const length = countCharacters(nodes);
  return length ? `[${writeNodes(nodes)}${'~'.repeat(Math.ceil(length / 3))}]` : writeNodes(nodes);
}

/**
 * Counts the characters of the texts of a message, the ones of its elements included.
 *
 * @param nodes - The parts of the message.
 * @returns How many they are, without the whitespace at the ends of each text.
 */
function countCharacters(nodes: readonly MessageNode[]): number {
  let count = 0;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.kind === 'text') {
      count += node.value.trim().length;
    } else if (node.kind === 'element') {
      count += countCharacters(node.children);
    }
  }

  return count;
}

/**
 * Writes the parts of a message in the format of the catalogs, their letters accented.
 *
 * @param nodes - The parts.
 * @returns The text.
 */
function writeNodes(nodes: readonly MessageNode[]): string {
  return nodes.map(node => {
    switch (node.kind) {
      case 'text':
        return escapeMessageText(node.value.replace(/[a-z]/gi, letter => ACCENTED[PLAIN.indexOf(letter)] ?? letter));
      case 'argument':
        return `{${node.name}}`;
      case 'element':
        return node.empty ? `<${node.name}/>` : `<${node.name}>${writeNodes(node.children)}</${node.name}>`;
      default:
        return `{${node.selector}, ${node.kind}, ${node.branches.map(({ selector, nodes: form }) => `${selector} {${writeForm(form)}}`).join(' ')}}`;
    }
  }).join('');
}
