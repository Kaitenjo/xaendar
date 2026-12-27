import { describe, expect, it } from 'vitest';
import { parseMessage } from '../message-parser/message-parser.utils';
import { splitMessageTexts } from './message-texts.utils';

/**
 * Splits a message, each of its texts written as in a catalog.
 */
function split(message: string): { readonly tags: readonly string[], readonly texts: readonly string[] } {
  const { tags, texts } = splitMessageTexts(parseMessage(message));
  return { tags, texts: texts.map(nodes => nodes.map(node => node.kind === 'argument' ? `{${node.name}}` : (node as { value: string }).value).join('')) };
}

describe('splitMessageTexts', () => {
  it('gives a message without elements as one text', () => {
    expect(split('Hi {name}!')).toEqual({ tags: [], texts: ['Hi {name}!'] });
    expect(split('')).toEqual({ tags: [], texts: [''] });
  });

  it('splits at each tag, the elements with no content and the nested ones included', () => {
    expect(split('Read <1>the {name}</1><2/>.')).toEqual({ tags: ['<1>', '</1>', '<2>', '</2>'], texts: ['Read ', 'the {name}', '', '', '.'] });
    expect(split('<1>a <2>b</2></1> c')).toEqual({ tags: ['<1>', '<2>', '</2>', '</1>'], texts: ['', 'a ', 'b', '', ' c'] });
  });
});
