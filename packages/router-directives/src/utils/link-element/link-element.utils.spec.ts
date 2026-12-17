// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { isLinkElement } from './link-element.utils';

describe('isLinkElement', () => {
  it('tells the links of HTML, by their tag', () => {
    expect(isLinkElement(document.createElement('a'))).toBe(true);
    expect(isLinkElement(document.createElement('area'))).toBe(true);
    expect(isLinkElement(document.createElement('button'))).toBe(false);
  });

  it('tells the links of SVG, which the browser follows alike, and the elements of the server, which have no namespace', () => {
    expect(isLinkElement(document.createElementNS('http://www.w3.org/2000/svg', 'a'))).toBe(true);
    expect(isLinkElement(document.createElementNS('http://www.w3.org/2000/svg', 'rect'))).toBe(false);
    expect(isLinkElement({ localName: 'a' } as Element)).toBe(true);
  });
});
