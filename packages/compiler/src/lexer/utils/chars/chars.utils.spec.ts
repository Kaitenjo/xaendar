import { describe, expect, it } from 'vitest';
import { IDENTIFIER, IDENTIFIER_PART, IDENTIFIER_START, describeNameChar, findContentEnd, findContentStart, findForbiddenNameChar, isAsciiLetter, isAsciiWhitespace, isForbiddenNameChar, isIdentifierChar, isNotBlank, isWhitespace, trimAsciiWhitespace } from './chars.utils';

describe('isNotBlank', () => {
  it('returns true for a string containing non-whitespace characters', () => {
    expect(isNotBlank('hello')).toBe(true);
  });

  it('returns true when whitespace surrounds non-whitespace characters', () => {
    expect(isNotBlank('  hello  ')).toBe(true);
  });

  it('returns false for an empty string', () => {
    expect(isNotBlank('')).toBe(false);
  });

  it('returns false for a string made only of spaces', () => {
    expect(isNotBlank('   ')).toBe(false);
  });

  it('returns false for a string made of the ASCII whitespace of HTML', () => {
    expect(isNotBlank(' \n\r\t\f')).toBe(false);
  });

  it.each([
    ['a no-break space', '\u00A0'],
    ['an ideographic space', '\u3000'],
    ['a zero width no-break space', '\uFEFF'],
    ['a line separator', '\u2028'],
    ['a vertical tab', '\v'],
    ['a no-break space among spaces and line breaks', ' \n\u00A0\n ']
  ])('returns true for %s, which JavaScript reads as whitespace and a browser renders', (_name, text) => {
    expect(isNotBlank(text)).toBe(true);
  });
});

describe('isAsciiWhitespace', () => {
  it('tells the space, the tab, the line feed, the form feed and the carriage return', () => {
    expect([...' \t\n\f\r'].map(char => isAsciiWhitespace(char.charCodeAt(0)))).toEqual([true, true, true, true, true]);
  });

  it('tells no other character, the whitespace of JavaScript included', () => {
    expect([...'a\v\u00A0\u3000\uFEFF\u2028'].map(char => isAsciiWhitespace(char.charCodeAt(0)))).toEqual([false, false, false, false, false, false]);
    expect(isAsciiWhitespace(NaN)).toBe(false);
  });
});

describe('findContentStart', () => {
  it('finds the first character that is not ASCII whitespace', () => {
    expect(findContentStart(' \n\t a b ')).toBe(4);
    expect(findContentStart('a ')).toBe(0);
    expect(findContentStart(' \u00A0a')).toBe(1);
  });

  it('returns the length of a text without content', () => {
    expect(findContentStart(' \n ')).toBe(3);
    expect(findContentStart('')).toBe(0);
  });
});

describe('findContentEnd', () => {
  it('finds the end of the last character that is not ASCII whitespace', () => {
    expect(findContentEnd(' a b \n\t')).toBe(4);
    expect(findContentEnd(' a')).toBe(2);
    expect(findContentEnd('a\u00A0 ')).toBe(2);
  });

  it('returns 0 for a text without content', () => {
    expect(findContentEnd(' \n ')).toBe(0);
    expect(findContentEnd('')).toBe(0);
  });

  it('reads a text holding thousands of spaces in linear time', () => {
    // The regular expression it replaces, /\s*$/, took seconds here: it tried every run of spaces again
    const text = `${'a '.repeat(200_000)}${' '.repeat(200_000)}`;
    expect(findContentEnd(text)).toBe(399_999);
  });
});

describe('trimAsciiWhitespace', () => {
  it('removes the ASCII whitespace around a text', () => {
    expect(trimAsciiWhitespace(' \n\ta b\f\r ')).toBe('a b');
    expect(trimAsciiWhitespace('a')).toBe('a');
  });

  it('keeps the whitespace only JavaScript trims', () => {
    expect(trimAsciiWhitespace(' \u00A0a\u3000 ')).toBe('\u00A0a\u3000');
    expect(trimAsciiWhitespace('\uFEFF')).toBe('\uFEFF');
  });

  it('returns an empty text for one without content', () => {
    expect(trimAsciiWhitespace(' \n ')).toBe('');
    expect(trimAsciiWhitespace('')).toBe('');
  });
});

describe('isAsciiLetter', () => {
  it.each(['a', 'z', 'A', 'Z'])('accepts %s', char => {
    expect(isAsciiLetter(char.charCodeAt(0))).toBe(true);
  });

  it.each(['0', '_', '-', '$', '@', '[', '`', '{', 'é'])('rejects %s', char => {
    expect(isAsciiLetter(char.charCodeAt(0))).toBe(false);
  });
});

describe('isWhitespace', () => {
  it('tells the spaces, the tabs and the line breaks', () => {
    expect([...' \t\n\r'].map(char => isWhitespace(char.charCodeAt(0)))).toEqual([true, true, true, true]);
    expect([...'a\f;'].map(char => isWhitespace(char.charCodeAt(0)))).toEqual([false, false, false]);
  });
});

describe('isForbiddenNameChar', () => {
  it.each(['"', '\'', '<', '\\', '\0', '\u0007', '\f', '\u007F'])('rejects %j', char => {
    expect(isForbiddenNameChar(char.charCodeAt(0))).toBe(true);
  });

  it.each(['a', '-', ':', '.', '_', '$', '>', '`', 'é', '\u00A0'])('accepts %j', char => {
    expect(isForbiddenNameChar(char.charCodeAt(0))).toBe(false);
  });
});

describe('findForbiddenNameChar', () => {
  it('finds the first character no name can hold', () => {
    expect(findForbiddenNameChar('a-b\\c\'')).toBe(3);
    expect(findForbiddenNameChar('my-event:done.x')).toBe(-1);
  });
});

describe('describeNameChar', () => {
  it('quotes a printable character, and gives the code point of a control character', () => {
    expect(describeNameChar('\\'.charCodeAt(0))).toBe('\'\\\'');
    expect(describeNameChar(7)).toBe('U+0007');
    expect(describeNameChar(127)).toBe('U+007F');
  });
});

describe('isIdentifierChar', () => {
  it.each(['a', 'Z', '0', '_', '$', 'à', 'È', 'ß', 'я', '語', '\u0301', '\u200C', '\u200D', '\uD835', '\uDCB3'])('accepts %j, a character an identifier of JavaScript goes on with', char => {
    expect(isIdentifierChar(char.charCodeAt(0))).toBe(true);
  });

  it.each(['-', '.', ' ', '(', '\u007F', '\u00A0', '€', '×', '\u3000', '\uFEFF'])('rejects %j', char => {
    expect(isIdentifierChar(char.charCodeAt(0))).toBe(false);
  });
});

describe('IDENTIFIER', () => {
  const identifier = new RegExp(`^${IDENTIFIER}$`, 'u');

  it.each(['a', '$', '_', 'a1', 'città', 'è', 'я_1', '語$', 'a\u0301', 'a\u200Db', '\u{1D4B3}', 'x\u{1D4B3}'])('matches the identifier %j', name => {
    expect(identifier.test(name)).toBe(true);
  });

  it.each(['', '1a', '1à', 'a-b', 'a b', 'a€', '\u00A0a', 'a\u00A0', '\u0301a', '\u200Da', '\u{1F600}', 'a\u{1F600}'])('does not match %j', name => {
    expect(identifier.test(name)).toBe(false);
  });

  it('gives the characters starting an identifier and the ones it goes on with, the second half of a character outside the basic plane included', () => {
    expect(new RegExp(`^${IDENTIFIER_START}$`, 'u').test('à')).toBe(true);
    expect(new RegExp(`^${IDENTIFIER_START}$`, 'u').test('1')).toBe(false);
    expect(new RegExp(`^${IDENTIFIER_PART}$`, 'u').test('1')).toBe(true);
    expect(new RegExp(IDENTIFIER_PART, 'uy').test('\uDCB3')).toBe(true);
    expect(new RegExp(IDENTIFIER_PART, 'uy').test('\uD83D')).toBe(false);
  });
});
