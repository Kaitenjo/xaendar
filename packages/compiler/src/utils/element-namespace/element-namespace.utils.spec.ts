import { describe, expect, it } from 'vitest';
import type { AttributeNode } from '../../parser/types/nodes/attribute-node.type';
import { findJsxSvgAttribute, getChildrenNamespace, getElementNamespace, readAttributeNameIn, readTagName } from './element-namespace.utils';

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
  it.each(['foreignObject', 'desc', 'title'])('creates the children of an SVG <%s> as HTML elements, as the parser of the browser does', tagName => {
    expect(getChildrenNamespace(tagName, 'svg')).toBe('html');
  });

  it.each(['mi', 'mo', 'mn', 'ms', 'mtext'])('creates the children of a MathML <%s> as HTML elements, as the parser of the browser does', tagName => {
    expect(getChildrenNamespace(tagName, 'mathml')).toBe('html');
  });

  it.each([
    ['text/html', [{ name: 'encoding', value: 'text/html' }]],
    ['application/xhtml+xml in another case, written with attr.', [{ name: 'attr.encoding', attribute: 'encoding', value: 'Application/XHTML+XML' }]]
  ])('creates the children of an <annotation-xml> whose encoding is %s as HTML elements', (_description, attributes) => {
    expect(getChildrenNamespace('annotation-xml', 'mathml', attributes as AttributeNode[])).toBe('html');
  });

  it('creates the children of an <annotation-xml> of another encoding, or none, as MathML elements', () => {
    expect(getChildrenNamespace('annotation-xml', 'mathml', [{ name: 'encoding', value: 'MathML-Content' }] as AttributeNode[])).toBe('mathml');
    expect(getChildrenNamespace('annotation-xml', 'mathml', [])).toBe('mathml');
    expect(getChildrenNamespace('annotation-xml', 'mathml')).toBe('mathml');
  });

  it('creates the children of any other element in the namespace of the element', () => {
    expect(getChildrenNamespace('g', 'svg')).toBe('svg');
    expect(getChildrenNamespace('mrow', 'mathml')).toBe('mathml');
    expect(getChildrenNamespace('title', 'html')).toBe('html');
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

describe('readAttributeNameIn', () => {
  it.each([
    ['an SVG attribute holding upper-case letters by its name', 'viewbox', 'svg', 'viewBox'],
    ['any other SVG attribute in lower case', 'Fill', 'svg', 'fill'],
    ['the attribute of MathML holding them by its name', 'definitionurl', 'mathml', 'definitionURL'],
    ['any other MathML attribute in lower case', 'viewBox', 'mathml', 'viewbox'],
    ['an attribute of HTML in lower case', 'viewBox', 'html', 'viewbox']
  ] as const)('names %s', (_description, name, namespace, expected) => {
    expect(readAttributeNameIn(name, namespace)).toBe(expected);
  });
});

describe('findJsxSvgAttribute', () => {
  it('finds the attribute a name of JSX or of a property stands for, in any case', () => {
    expect(['strokeWidth', 'StopColor', 'fontSizeAdjust', 'clippath', 'className', 'xlinkHref', 'ariaLabelledBy'].map(findJsxSvgAttribute))
      .toEqual(['stroke-width', 'stop-color', 'font-size-adjust', 'clip-path', 'class', 'href', 'aria-labelledby']);
  });

  it('finds none for any other name', () => {
    expect(['viewbox', 'clipPathUnits', 'tabIndex', 'stroke-width', 'aria-Label'].map(findJsxSvgAttribute)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});
