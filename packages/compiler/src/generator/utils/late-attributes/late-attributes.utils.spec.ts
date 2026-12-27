import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../../parser/parser/parser';
import { ASTNodeType } from '../../../parser/types/node.enum';
import type { AttributeNode } from '../../../parser/types/nodes/attribute-node.type';
import type { ElementNode } from '../../../parser/types/nodes/element-node.type';
import { deferLateAttributes, orderLateAttributes } from './late-attributes.utils';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse()[0] as ElementNode;

const names = (attributes: Iterable<AttributeNode>) => Array.from(attributes, ({ name }) => name);

/**
 * Orders the attributes of an element, returning their names and the names of the ones waiting for a bound one.
 */
const order = (template: string) => {
  const { tagName, attributes } = parse(template);
  return orderLateAttributes(tagName, attributes).map(names);
};

describe('orderLateAttributes', () => {
  it('puts the value of an <input> after its type and its limits', () => {
    expect(order('<input value="0.25" type="range" min="0" max="1" step="0.25" class="a" />')).toEqual([['type', 'min', 'max', 'step', 'class', 'value'], []]);
    expect(order('<input value="{ v() }" type="range" title="t" />')).toEqual([['type', 'title', 'value'], []]);
  });

  it('puts the srcset of an <img>, then its src, after what tells how to ask for the image', () => {
    expect(order('<img src="/a" srcset="/b 2x" loading="lazy" alt="{ b() }" />')).toEqual([['loading', 'alt', 'srcset', 'src'], []]);
    expect(order('<img src="/a" srcset="/b 9w" sizes="{ s() }" />')).toEqual([['sizes', 'srcset', 'src'], ['srcset', 'src']]);
    expect(order('<img src="/a" srcset="{ b() }" />')).toEqual([['srcset', 'src'], ['src']]);
    expect(order('<img src="/a" alt="{ b() }" />')).toEqual([['src', 'alt'], []]);
  });

  it('puts the href of an <image> of an SVG after its crossorigin', () => {
    const [image] = parse('<svg><image href="/a" crossorigin="anonymous" /></svg>').children as ElementNode[];

    expect(orderLateAttributes(image.tagName, image.attributes).map(names)).toEqual([['crossorigin', 'href'], []]);
  });

  it('tells the ones waiting for a bound attribute', () => {
    expect(order('<input value="150" max="{ max() }" />')).toEqual([['max', 'value'], ['value']]);
  });

  it('compares the names as HTML does, the ones written with attr. too', () => {
    expect(order('<input attr.VALUE="150" MAX="{ max() }" />')).toEqual([['MAX', 'attr.VALUE'], ['attr.VALUE']]);
  });

  it('leaves the other attributes in their order', () => {
    expect(order('<input value="a" name="b" title="{ c() }" />')).toEqual([['value', 'name', 'title'], []]);
    expect(order('<input type="range" min="0" max="1" />')).toEqual([['type', 'min', 'max'], []]);
    expect(order('<progress value="150" max="200"></progress>')).toEqual([['value', 'max'], []]);
  });
});

describe('deferLateAttributes', () => {
  it('moves an attribute waiting for the ones of a conditional binding into one of its own, after the others', () => {
    const node = parse('<input type="range" value="150" @if (a) { max="200" } />');
    const { attributes, conditionalBindings } = deferLateAttributes(node.tagName, node);

    expect(names(attributes)).toEqual(['type']);
    expect(conditionalBindings).toHaveLength(2);
    expect(conditionalBindings[0]).toBe(node.conditionalBindings[0]);
    expect(conditionalBindings[1]).toMatchObject({ type: ASTNodeType.IfBinding, branches: [{ condition: null, attributes: [{ name: 'value', value: '150' }] }] });
    expect(names(node.attributes)).toEqual(['type', 'value']);
  });

  it('finds them in the branches of a nested conditional binding', () => {
    const node = parse('<input value="150" @if (a) { title="t" } @else { @switch (b) { @case (1) { step="5" } } } />');

    expect(names(deferLateAttributes(node.tagName, node).attributes)).toEqual([]);
  });

  it('moves a conditional binding writing one after the ones writing what it waits for', () => {
    const { attributes, conditionalBindings: [a, b, c] } = parse('<input title="t" @if (a) { value="150" } @if (b) { max="200" } @if (c) { lang="en" } />');

    expect(deferLateAttributes('input', { attributes, conditionalBindings: [a, b, c] })).toEqual({ attributes, conditionalBindings: [b, c, a] });
  });

  it('moves the srcset of an <img>, then its src, each one after what it waits for', () => {
    const node = parse('<img src="/a" @if (a) { srcset="/b 9w" } @if (b) { sizes="10px" } />');
    const { attributes, conditionalBindings: [sizes, srcset, src] } = deferLateAttributes('img', node);

    expect(attributes).toEqual([]);
    expect([sizes, srcset]).toEqual([node.conditionalBindings[1], node.conditionalBindings[0]]);
    expect(src.branches[0].attributes).toEqual(node.attributes);
  });

  it('leaves as it is what waits for no conditional binding', () => {
    for (const template of ['<input value="150" max="200" />', '<input value="150" @if (a) { title="t" } />', '<input @if (a) { max="200" } />', '<input @if (a) { max="200" } @if (b) { value="150" } />', '<input @if (a) { value="150" max="200" } />', '<p title="t" @if (a) { lang="en" }></p>']) {
      const node = parse(template);
      expect(deferLateAttributes(node.tagName, node)).toEqual(node);
    }
  });
});
