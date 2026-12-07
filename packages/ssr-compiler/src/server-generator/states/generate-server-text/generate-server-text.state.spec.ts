import { GeneratorContext, parseTemplate, type ContextCache, type ElementNode, type InterpolationNode, type TextNode } from '@xaendar/compiler';
import { describe, expect, it } from 'vitest';
import { generateServerText } from './generate-server-text.state';

const cache = {} as ContextCache;

/**
 * Parses the text or the interpolation of a template, the content of a `<p>`.
 */
const parseContent = (content: string): TextNode | InterpolationNode => (parseTemplate(`<p>${content}</p>`)[0] as ElementNode).children[0] as TextNode | InterpolationNode;

describe('generateServerText', () => {
  it('escapes a text when the template is compiled', () => {
    expect(generateServerText(parseContent('a &lt; b &amp; c'), { id: 'p0', tag: 'p' }, '0', new GeneratorContext(cache))).toEqual({ pieces: [{ html: 'a &lt; b &amp; c' }] });
  });

  it('escapes the value of an interpolation when it is rendered, reading the globals of the browser through globalThis', () => {
    expect(generateServerText(parseContent('{ title + innerWidth }'), { id: 'root' }, '0', new GeneratorContext(cache))).toEqual({
      pieces: [{ value: '_escapeText(this.title + globalThis.innerWidth)' }]
    });
  });

  it('writes as it is the text of an element of the HTML namespace whose content the parser does not decode', () => {
    expect(generateServerText(parseContent('a &gt; b'), { id: 'style0', tag: 'style' }, '0', new GeneratorContext(cache))).toEqual({ pieces: [{ html: 'a > b' }] });
    expect(generateServerText(parseContent('{ code }'), { id: 'script0', tag: 'script' }, '0', new GeneratorContext(cache))).toEqual({
      pieces: [{ value: '_escapeRawText(this.code, \'script\')' }]
    });
  });

  it('escapes a text of such an element by itself, as a piece the values around it could turn into its end tag', () => {
    expect(generateServerText(parseContent('&lt;/'), { id: 'xmp0', tag: 'xmp' }, '0', new GeneratorContext(cache))).toEqual({ pieces: [{ html: '<\\/' }] });
    expect(generateServerText(parseContent('/xmp>'), { id: 'xmp0', tag: 'xmp' }, '0', new GeneratorContext(cache))).toEqual({ pieces: [{ html: '\\/xmp>' }] });
  });

  it('reads the name of the element in any case, as the parser of the browser reads it', () => {
    expect(generateServerText(parseContent('/XMP> a &gt; b'), { id: 'XMP0', tag: 'XMP' }, '0', new GeneratorContext(cache))).toEqual({ pieces: [{ html: '\\/XMP> a > b' }] });
    expect(generateServerText(parseContent('a &lt; b'), { id: 'NOSCRIPT0', tag: 'NOSCRIPT' }, '0', new GeneratorContext(cache))).toEqual({ pieces: [{ html: 'a &lt; b' }] });
  });

  it('escapes the text of a <noscript>, which an agent without scripts parses as HTML, as the browser renders it as text', () => {
    expect(generateServerText(parseContent('a &lt; b'), { id: 'noscript0', tag: 'noscript' }, '0', new GeneratorContext(cache))).toEqual({ pieces: [{ html: 'a &lt; b' }] });
    expect(generateServerText(parseContent('{ value }'), { id: 'noscript0', tag: 'noscript' }, '0', new GeneratorContext(cache))).toEqual({
      pieces: [{ value: '_escapeText(this.value)' }]
    });
  });

  it('escapes the text of an element named like one whose content is not decoded in another namespace', () => {
    expect(generateServerText(parseContent('a &gt; b'), { id: 'style0', tag: 'style' }, '0', new GeneratorContext(cache, 'svg'))).toEqual({ pieces: [{ html: 'a &gt; b' }] });
  });
});
