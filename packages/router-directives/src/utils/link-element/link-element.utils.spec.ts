// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { isLinkElement } from './link-element.utils';

describe('isLinkElement', () => {
  it('tells the links of HTML, by their tag', () => {
    expect(isLinkElement(document.createElement('a'))).toBe(true);
    expect(isLinkElement(document.createElement('area'))).toBe(true);
    expect(isLinkElement(document.createElement('button'))).toBe(false);
    expect(isLinkElement({ localName: 'a', namespaceURI: null } as Element)).toBe(true);
  });

  it('leaves out the links of SVG, which have no href to write', () => {
    expect(isLinkElement(document.createElementNS('http://www.w3.org/2000/svg', 'a'))).toBe(false);
  });
});
