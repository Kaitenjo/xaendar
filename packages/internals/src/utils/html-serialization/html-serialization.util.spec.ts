import { describe, expect, it } from 'vitest';
import { dropsLeadingNewline, escapeAttribute, escapeRawText, escapeRawTextPiece, escapeText, isRawTextElement, isVoidElement } from './html-serialization.util';

describe('html serialization', () => {
  it('escapes &, < and > in a text, leaving the quotes as they are', () => {
    expect(escapeText('a < b && c > "d" \'e\'')).toBe('a &lt; b &amp;&amp; c &gt; "d" \'e\'');
  });

  it('escapes &, ", < and > in the value of an attribute', () => {
    expect(escapeAttribute('say "hi" & <go> \'now\'')).toBe('say &quot;hi&quot; &amp; &lt;go&gt; \'now\'');
  });

  it('escapes the slash of the sequences ending a raw text element, whatever their case', () => {
    expect(escapeRawText('a</script>b</SCRIPT c</style>', 'script')).toBe('a<\\/script>b<\\/SCRIPT c</style>');
    expect(escapeRawText('a > b & c', 'style')).toBe('a > b & c');
  });

  it('escapes in a piece of raw text every slash that could end the element with the pieces around it', () => {
    expect(escapeRawTextPiece('a</xmp>b', 'xmp')).toBe('a<\\/xmp>b');
    expect(escapeRawTextPiece('/xmp><img>', 'xmp')).toBe('\\/xmp><img>');
    expect(escapeRawTextPiece('/XMp>', 'xmp')).toBe('\\/XMp>');
    expect(escapeRawTextPiece('/', 'xmp')).toBe('\\/');
    expect(escapeRawTextPiece('/x', 'xmp')).toBe('\\/x');
    expect(escapeRawTextPiece('a</', 'xmp')).toBe('a<\\/');
    expect(escapeRawTextPiece('a</xm', 'xmp')).toBe('a<\\/xm');
    expect(escapeRawTextPiece('a < b / c </p> /xy 1/2', 'xmp')).toBe('a < b / c </p> /xy 1/2');
    expect(escapeRawTextPiece('/xyz', 'xmp')).toBe('/xyz');
  });

  it('tells the void elements', () => {
    expect(isVoidElement('input')).toBe(true);
    expect(isVoidElement('br')).toBe(true);
    expect(isVoidElement('div')).toBe(false);
  });

  it('reads the name of an element in any case, as the parser of the browser reads it', () => {
    expect(isVoidElement('BR')).toBe(true);
    expect(isRawTextElement('XMP')).toBe(true);
    expect(dropsLeadingNewline('TextArea')).toBe(true);
  });

  it('tells the elements whose text is written as it is', () => {
    expect(isRawTextElement('script')).toBe(true);
    expect(isRawTextElement('style')).toBe(true);
    expect(isRawTextElement('textarea')).toBe(false);
  });

  it('tells the elements dropping a line feed after their start tag', () => {
    expect(dropsLeadingNewline('pre')).toBe(true);
    expect(dropsLeadingNewline('textarea')).toBe(true);
    expect(dropsLeadingNewline('div')).toBe(false);
  });
});
