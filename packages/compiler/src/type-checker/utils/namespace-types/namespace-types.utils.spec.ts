import { describe, expect, it } from 'vitest';
import { getElementType, getEventMap } from './namespace-types.utils';

describe('getEventMap', () => {
  it.each([
    ['html', 'globalThis.HTMLElementEventMap'],
    ['svg', 'globalThis.SVGElementEventMap'],
    ['mathml', 'globalThis.MathMLElementEventMap']
  ] as const)('types the events of the %s namespace through %s', (namespace, eventMap) => {
    expect(getEventMap(namespace)).toBe(eventMap);
  });
});

describe('getElementType', () => {
  it.each([
    ['html', 'input', '(globalThis.HTMLElementTagNameMap extends { \'input\': infer Type } ? Type : globalThis.HTMLElement)'],
    ['svg', 'circle', '(globalThis.SVGElementTagNameMap extends { \'circle\': infer Type } ? Type : globalThis.SVGElement)'],
    ['mathml', 'mi', '(globalThis.MathMLElementTagNameMap extends { \'mi\': infer Type } ? Type : globalThis.MathMLElement)']
  ] as const)('types an element of the %s namespace through the tag name map of the namespace', (namespace, tagName, type) => {
    expect(getElementType(namespace, tagName)).toBe(type);
  });

  it('writes the tag name as it is between quotes, the lexer rejecting the characters that would end the string', () => {
    expect(getElementType('html', 'x:p')).toBe('(globalThis.HTMLElementTagNameMap extends { \'x:p\': infer Type } ? Type : globalThis.HTMLElement)');
  });
});
