import { describe, expect, it } from 'vitest';
import { escapeXmlAttribute, escapeXmlText, isXmlCharacter, parseXml } from './xml.utils';

/**
 * Reads a document that is not valid and gives the message of the error.
 */
function fail(xml: string): string {
  try {
    parseXml(xml);
  } catch (error) {
    return (error as Error).message;
  }

  throw new Error(`${xml} is valid`);
}

describe('isXmlCharacter', () => {
  it('allows the characters XML 1.0 holds', () => {
    expect([0x9, 0xA, 0xD, 0x20, 0xD7FF, 0xE000, 0xFFFD, 0x10000, 0x10FFFF].every(isXmlCharacter)).toBe(true);
  });

  it('refuses the other controls, the surrogates, U+FFFE and U+FFFF, and what is past Unicode', () => {
    expect([0x0, 0x1, 0xB, 0x1F, 0xD800, 0xDFFF, 0xFFFE, 0xFFFF, 0x110000].some(isXmlCharacter)).toBe(false);
  });
});

describe('escapeXmlText', () => {
  it('writes the characters of markup and the carriage return as entities and references', () => {
    expect(escapeXmlText('a & b < c > d\r', false)).toBe('a &amp; b &lt; c &gt; d&#13;');
  });

  it('writes a character XML cannot hold as a <cp/> or as the replacement character', () => {
    expect(escapeXmlText('a\u0001b\uD800', true)).toBe('a<cp hex="0001"/>b<cp hex="D800"/>');
    expect(escapeXmlText('a\u0001b', false)).toBe('a\uFFFDb');
    expect(escapeXmlText('😀', true)).toBe('😀');
  });
});

describe('escapeXmlAttribute', () => {
  it('writes the characters a parser would change as references', () => {
    expect(escapeXmlAttribute('a & b < "c" \t\n\r')).toBe('a &amp; b &lt; &quot;c&quot; &#9;&#10;&#13;');
  });

  it('writes a character XML cannot hold as the replacement character', () => {
    expect(escapeXmlAttribute('a\u0001')).toBe('a\uFFFD');
  });
});

describe('parseXml', () => {
  it('reads elements, attributes and text', () => {
    expect(parseXml('<a x="1" y=\'2\'>b <c/> d<e f = "g"></e></a>')).toEqual({
      name: 'a',
      attributes: { x: '1', y: '2' },
      children: ['b ', { name: 'c', attributes: {}, children: [] }, ' d', { name: 'e', attributes: { f: 'g' }, children: [] }]
    });
  });

  it('skips the declaration, the comments and the processing instructions, and the space around the root', () => {
    expect(parseXml('\uFEFF<?xml version="1.0"?>\n<!-- a -->\n<a><?pi x?><!-- b -->c</a>\n<!-- d -->\n')).toEqual({ name: 'a', attributes: {}, children: ['c'] });
  });

  it('decodes the predefined entities and the references to characters, in the text and the attributes', () => {
    expect(parseXml('<a x="&lt;&#65;&#x42;&quot;&apos;">&amp;&gt;&#13;&#x1F600;</a>')).toEqual({ name: 'a', attributes: { x: '<AB"\'' }, children: ['&>\r😀'] });
  });

  it('reads a CDATA section as text', () => {
    expect(parseXml('<a>b<![CDATA[<c> & ]]>d</a>')).toEqual({ name: 'a', attributes: {}, children: ['b', '<c> & ', 'd'] });
  });

  it('reads the line breaks as \\n, and the tabs and line breaks of an attribute as spaces unless they are references', () => {
    expect(parseXml('<a x="1\n2\t3&#10;">a\r\nb\rc</a>')).toEqual({ name: 'a', attributes: { x: '1 2 3\n' }, children: ['a\nb\nc'] });
  });

  it('refuses a document type declaration and the declarations of entities', () => {
    expect(fail('<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>')).toBe('Invalid XML at line 1, column 22: a document type declaration or an entity declaration is not allowed: it could expand entities or read other files, and XLIFF 2.0 needs none');
    expect(fail('<a><!ENTITY x "y"></a>')).toContain('not allowed');
  });

  it('refuses an entity that is not predefined', () => {
    expect(fail('<a>&x;</a>')).toContain('the entity "&x;" is not defined');
    expect(fail('<a x="&nbsp;"/>')).toContain('the entity "&nbsp;"');
  });

  it('refuses an ampersand that starts no reference and a reference to a character XML does not allow', () => {
    expect(fail('<a>a & b</a>')).toContain('a "&" starts no reference');
    expect(fail('<a>&#1;</a>')).toContain('"&#1;" is not a character XML allows');
    expect(fail('<a>&#xFFFE;</a>')).toContain('is not a character XML allows');
  });

  it('tells the line and the column of an error', () => {
    expect(fail('<a>\n  <b>\n</a>')).toBe('Invalid XML at line 3, column 1: the end tag "</a>" does not close "<b>"');
  });

  it('refuses what is not well formed', () => {
    expect(fail('')).toContain('holds no element');
    expect(fail('text')).toContain('text outside of the root element');
    expect(fail('<a/>text')).toContain('text outside of the root element');
    expect(fail('<a/><b/>')).toContain('a second root element');
    expect(fail('</a>')).toContain('closes no element');
    expect(fail('<a></b>')).toContain('does not close "<a>"');
    expect(fail('<a></a')).toContain('does not close "<a>"');
    expect(fail('<a>')).toContain('the element "<a>" is never closed');
    expect(fail('<a')).toContain('the tag "<a" is never closed');
    expect(fail('<a x="1"')).toContain('the tag "<a" is never closed');
    expect(fail('< a/>')).toContain('a "<" starts no element');
    expect(fail('<1a/>')).toContain('"1a" is not a name of an element');
    expect(fail('<a 1="2"/>')).toContain('"1" is not a name of an attribute');
    expect(fail('<a x="1" x="2"/>')).toContain('written twice');
    expect(fail('<a x/>')).toContain('has no value');
    expect(fail('<a x=1/>')).toContain('is not between quotes');
    expect(fail('<a x="1/>')).toContain('is not between quotes');
    expect(fail('<a x="<"/>')).toContain('holds a "<"');
    expect(fail('<a><!-- b</a>')).toContain('a comment is never closed');
    expect(fail('<a><![CDATA[b</a>')).toContain('a CDATA section is never closed');
    expect(fail('<![CDATA[b]]><a/>')).toContain('a CDATA section outside of the root element');
    expect(fail('<?xml</a>')).toContain('a processing instruction is never closed');
  });

  it('limits how deep elements nest, so that no document exhausts the stack', () => {
    expect(parseXml(`${'<a>'.repeat(64)}${'</a>'.repeat(64)}`).name).toBe('a');
    expect(fail(`${'<a>'.repeat(65)}${'</a>'.repeat(65)}`)).toContain('nest deeper than 64 levels');
  });

  it('refuses the characters XML forbids written as they are, which a terminal would run', () => {
    expect(fail('<a>\n<b id="\u001b[31m"/></a>')).toContain('line 2, column 8: U+001B is not a character XML allows');
    expect(fail('<a>\uFFFE</a>')).toContain('U+FFFE is not a character XML allows');
    expect(parseXml('<a>\t\u{1F600}</a>').children).toEqual(['\t\u{1F600}']);
  });
});
