import type { MessageNode } from '../../types/message-node.type';
import type { MessageTexts } from '../../types/message-texts.type';

/**
 * Splits a message at the tags of its elements, whatever their nesting.
 *
 * N.B. `_messageText` of the main entry splits a compiled message in the same way, and finds a text by its position: change them
 * together.
 *
 * @example
 * splitMessageTexts(parseMessage('Read <1>the {name}</1>.'));
 * // { tags: ['<1>', '</1>'], texts: [[Read ], [the , {name}], [.]] }
 *
 * @param nodes - The parts of the message, with no plural nor select.
 * @returns The tags and the texts.
 */
export function splitMessageTexts(nodes: readonly MessageNode[]): MessageTexts {
  const tags = new Array<string>();
  const texts: MessageNode[][] = [[]];
  const split = (parts: readonly MessageNode[]): void => {
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.kind === 'element') {
        tags.push(`<${part.name}>`);
        texts.push([]);
        split(part.children);
        tags.push(`</${part.name}>`);
        texts.push([]);
      } else {
        texts[texts.length - 1].push(part);
      }
    }
  };
  split(nodes);
  return { tags, texts };
}
