import { ASTNodeType, type ASTNode, type ElementNode, type InterpolationNode } from '@xaendar/compiler/extension';
import { describe, expect, it } from 'vitest';
import { parseMessage } from '../message-parser/message-parser.utils';
import { buildTranslationNodes } from './translation-nodes.utils';

const span = { start: 3, end: 9 };
const interpolation = { type: ASTNodeType.Interpolation, expression: { text: 'name' }, span: { start: 10, end: 16 } } as unknown as InterpolationNode;
const bold = { type: ASTNodeType.Element, tagName: 'b', attributes: [{ name: 'class' }], children: [{ type: ASTNodeType.Text, value: 'old', span: { start: 20, end: 23 } }], span: { start: 17, end: 30 } } as unknown as ElementNode;
const rule = { type: ASTNodeType.Element, tagName: 'hr', attributes: [], children: [], span: { start: 31, end: 36 } } as unknown as ElementNode;
const placeholders = new Map<string, InterpolationNode | ElementNode>([['name', interpolation], ['1', bold], ['2', rule]]);
const build = (message: string): ASTNode[] => buildTranslationNodes(parseMessage(message), placeholders, span);

describe('buildTranslationNodes', () => {
  it('builds text nodes with the span of what they replace', () => {
    expect(build('Ciao')).toEqual([{ type: ASTNodeType.Text, value: 'Ciao', span }]);
  });

  it('builds a copy of the interpolation where the translation writes it, as many times as it writes it', () => {
    const [first, text, second] = build('{name} e {name}');

    expect(first).toEqual(interpolation);
    expect(first).not.toBe(interpolation);
    expect(second).toEqual(interpolation);
    expect(second).not.toBe(first);
    expect(text).toMatchObject({ value: ' e ' });
  });

  it('builds a copy of an element with the content the translation gives it, the rest of the element as it is', () => {
    const [text, element, empty] = build('Vai <1>avanti {name}</1><2/>');

    expect(text).toMatchObject({ value: 'Vai ' });
    expect(element).toEqual({ ...bold, children: [{ type: ASTNodeType.Text, value: 'avanti ', span }, interpolation] });
    expect(element).not.toBe(bold);
    expect(empty).toEqual(rule);
    // The original is left as it was
    expect(bold.children).toHaveLength(1);
  });

  it('collapses the whitespace of the texts and trims the ends of the whole, never the ones inside an element', () => {
    expect(build('  \n a \t\n b <1>  c  </1>  ')).toEqual([
      { type: ASTNodeType.Text, value: 'a b ', span },
      { ...bold, children: [{ type: ASTNodeType.Text, value: ' c ', span }] }
    ]);
    expect(build('<1>x</1>  ').map(({ type }) => type)).toEqual([ASTNodeType.Element]);
  });

  it('builds nothing for an empty message', () => {
    expect(build('')).toEqual([]);
    expect(build('  ')).toEqual([]);
  });
});
