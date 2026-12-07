import { describe, expect, it } from 'vitest';
import { getChildrenNamespace, getElementNamespace, readTagName } from './element-namespace.utils';

describe('getElementNamespace', () => {
  it.each([
    ['an <svg>', 'svg', 'html', 'svg'],
    ['a <math>', 'math', 'html', 'mathml'],
    ['an element inside an <svg>', 'circle', 'svg', 'svg'],
    ['an HTML element', 'div', 'html', 'html']
  ] as const)('creates %s in its namespace', (_description, tagName, namespace, expected) => {
    expect(getElementNamespace(tagName, namespace)).toBe(expected);
  });
});

describe('getChildrenNamespace', () => {
  it('creates the children of a <foreignObject> as HTML elements', () => {
    expect(getChildrenNamespace('foreignObject', 'svg')).toBe('html');
  });

  it('creates the children of any other element in the namespace of the element', () => {
    expect(getChildrenNamespace('g', 'svg')).toBe('svg');
    expect(getChildrenNamespace('mi', 'mathml')).toBe('mathml');
  });
});

describe('readTagName', () => {
  it.each([
    ['an HTML element in lower case', 'DIV', 'html', 'div'],
    ['an <svg>', 'SVG', 'html', 'svg'],
    ['a <math> and its elements', 'MI', 'mathml', 'mi'],
    ['an SVG element in lower case', 'CIRCLE', 'svg', 'circle'],
    ['an SVG element holding upper-case letters by its name', 'clippath', 'svg', 'clipPath'],
    ['an element named like an SVG element in HTML in lower case', 'clipPath', 'html', 'clippath']
  ] as const)('names %s', (_description, tagName, namespace, expected) => {
    expect(readTagName(tagName, namespace)).toBe(expected);
  });
});
