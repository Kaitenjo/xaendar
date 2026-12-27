import { describe, expect, it } from 'vitest';
import { ExpressionScanner } from './expression-scanner.model';

/**
 * Reads a text with a new scanner.
 */
const scan = (text: string, types?: boolean) => {
  const scanner = new ExpressionScanner(types);
  scanner.readText(text);
  return scanner;
};

/**
 * Reads the characters of a text before an index with a new scanner, which sees the whole text.
 */
const scanUpTo = (text: string, end: number) => {
  const scanner = new ExpressionScanner();
  for (let i = 0; i < end; i++) {
    scanner.read(text, i);
  }

  return scanner;
};

/**
 * Tells whether the text ends before a character, after reading what precedes it.
 */
const endsAt = (text: string, terminators: string, types?: boolean) => scan(text.slice(0, -1), types).endsAt(text.charCodeAt(text.length - 1), terminators);

describe('ExpressionScanner', () => {
  it('starts in code, outside of any group', () => {
    const scanner = new ExpressionScanner();

    expect([scanner.isCode, scanner.isTopLevel, scanner.closers]).toEqual([true, true, '']);
  });

  it.each([
    ['a string', 'f(\'a', false, ')'],
    ['an escaped quote in a string', 'f("a\\"', false, ')'],
    ['the text of a template literal', 'f(`a', false, '`)'],
    ['an escaped backtick in a template literal', '`a\\`', false, '`'],
    ['an escaped dollar in a template literal', '`\\${', false, '`']
  ])('is in a literal in %s', (_name, text, isCode, closers) => {
    const scanner = scan(text);

    expect([scanner.isCode, scanner.closers]).toEqual([isCode, closers]);
  });

  it.each([
    ['groups', 'f([{ a', '}])'],
    ['a substitution of a template literal', '`a ${ f(', ')}`'],
    ['a template literal in a substitution', '`a ${ `b ${ c', '}`}`'],
    ['the groups closed by a character matching an outer one', 'f([a)', ''],
    ['a closing character matching no group', 'a) + [b', ']'],
    ['a string closed after an escaped backslash', '\'a\\\\\' + (', ')']
  ])('follows %s', (_name, text, closers) => {
    const scanner = scan(text);

    expect([scanner.isCode, scanner.closers]).toEqual([true, closers]);
  });

  it.each([
    ['a conditional operator without its :', 'a ? b', ' : undefined'],
    ['one with its :', 'a ? b : c', ''],
    ['one in each half of another one', 'a ? b ? c', ' : undefined : undefined'],
    ['one in the second half of another one', 'a ? b : c ? d', ' : undefined'],
    ['one in a group, closed before the group is', 'f(a, [b ? c', ' : undefined])'],
    ['one around a group', 'a ? f(b', ') : undefined'],
    ['one in each group', 'a ? f(b ? c', ' : undefined) : undefined'],
    ['one in a substitution of a template literal', '`${ a ? b', ' : undefined}`'],
    ['one ending with its group', 'f(a ? b) + g(', ')'],
    ['the : of a property in the first half of one', 'a ? { b: c', '} : undefined'],
    ['the : of a property after one', '{ a: b ? c : d, e: f', '}'],
    ['a ??, which is no conditional operator', 'a ?? b', ''],
    ['one after a ??', 'a ?? b ? c', ' : undefined'],
    ['a ?., which is no conditional operator', 'a?.b ?. c', ''],
    ['the . of a number', 'a ?.5', ' : undefined'],
    ['one in a string', '\'a ? b\'', ''],
    ['one in a comment', 'a /* ? */', ''],
    ['an optional member of a type', 'f(a as { b?: string, c?: number }, (', '))']
  ])('follows %s: %s', (_name, text, closers) => {
    expect(scan(text).closers).toBe(closers);
  });

  it('closes a conditional type as a conditional operator', () => {
    expect(scan('Map<A extends B ? C', true).closers).toBe(' : undefined>');
  });

  it('ends a text in a conditional operator without its :', () => {
    expect(endsAt('a ? b }', '}')).toBe(true);
    expect(endsAt('a ? b;', ';')).toBe(true);
    expect(scan('a ? b').isTopLevel).toBe(true);
  });

  it('reads the angle brackets as groups only in a type, out of an arrow', () => {
    expect(scan('a < b').closers).toBe('');
    expect(scan('Map<string, () => void', true).closers).toBe('>');
    expect(scan('Map<string, () => void>', true).closers).toBe('');
  });

  it.each([
    ['a block comment', 'f(a) /* x', false, ''],
    ['a line comment', 'f(a, // x', false, ')'],
    ['the code after a block comment', 'f(a /* ) */', true, ')'],
    ['the code after a line comment', 'f(a // )\n', true, ')'],
    ['the code after a line comment ended by a carriage return', 'a // x\r(', true, ')'],
    ['a block comment closed by the * that opens it, as in /*/', '/*/ x', false, ''],
    ['an empty block comment', '/**/ (', true, ')'],
    ['the / following the end of a block comment, opening no comment', '/* a *//(', true, ')'],
    ['a / starting no comment', 'a / (b', true, ')'],
    ['a comment in a substitution of a template literal', '`${ a /* }', false, '}`']
  ])('follows %s', (_name, text, isCode, closers) => {
    const scanner = scan(text);

    expect([scanner.isCode, scanner.closers]).toEqual([isCode, closers]);
  });

  it('reads the characters of a comment as part of it, the quotes and the groups included', () => {
    expect(scan('a /* \' ( ` */ + b').isTopLevel).toBe(true);
    expect(scan('a /* x').isTopLevel).toBe(false);
  });

  it('tells whether the scan is in a comment, from the character following its / to the one ending it', () => {
    expect(['a /', 'a /*', 'a /* x *', 'a /* x */', 'a //', 'a // x', 'a // x\n', '\'/*'].map(text => scan(text).isComment)).toEqual([
      false, true, true, false, true, true, false, false
    ]);
  });

  it('tells whether the scan is outside of any group and literal', () => {
    expect(scan('f(a) + b').isTopLevel).toBe(true);
    expect(scan('f(a').isTopLevel).toBe(false);
    expect(scan('\'a').isTopLevel).toBe(false);
  });

  describe('regular expression literals', () => {
    it.each([
      ['a brace', '/}/.test(a) + ('],
      ['a quote', 'a.replace(/\'/g, "") + ('],
      ['a double quote, after a !', '!/"/.test(a) + ('],
      ['a backtick', 'f(/`/) + ('],
      ['a parenthesis', 'f(/)/, /(/) + ('],
      ['a / in a class', '/[/\']/ + ('],
      ['an escaped /', '/\\/\'/ + ('],
      ['an escaped bracket, opening no class', '/\\[\'/ + ('],
      ['a bracket closing no class', '/]\'/ + ('],
      ['the characters opening a line comment, escaped', 'a.replace(/^https?:\\/\\/\'/, "") + ('],
      ['a quote, in an array', '[/\'/] + ('],
      ['a brace, in each branch of a conditional', '(a ? /}/ : /{/) + ('],
      ['a brace, in a substitution of a template literal', '`${/}/.test(a)}` + ('],
      ['a quote, in the body of an arrow', '((a) => /\'/.test(a)) + ('],
      ['a quote, in a property of an object', '{ a: /\'/, b: /\'/ }.a + ('],
      ['a quote, after a comma, a ;, an =, a ?, a :, an operator', 'f(a, /\'/); a = /\'/; a ? /\'/ : /\'/; a && /\'/; a || /\'/; a + /\'/; a - /\'/; a * /\'/; a % /\'/; a < /\'/; a ^ /\'/; ~/\'/; a / /\'/; ('],
      ['a quote, after a block comment written where a value is expected', 'f(/* note */ /\'/) + ('],
      ['a quote, after a line comment written where a value is expected', 'f(a, // note\n/\'/) + ('],
      ['a quote, after a spread', '[.../\'/.exec(a)] + ('],
      ['a < before the / closing it, no tag following', '/\'</.test(a) + ('],
      ['a < before the / closing it, its flags following', '/\'</i.test(a) + ('],
      ['a quote, compared with <', '/\'/ < a + ('],
      ['a brace, the code going on with it on the next line', '/}/\n  .test(a) + ('],
      ['a quote, ending the text', 'f(/\'/']
    ])('reads %s of a regular expression literal as part of it: %s', (_name, text) => {
      const scanner = scan(text);

      expect([scanner.isCode, scanner.closers]).toEqual([true, ')']);
    });

    it('reads a regular expression literal in a type too, where none is valid either', () => {
      const scanner = scan('Map</\'/, (', true);

      expect([scanner.isCode, scanner.closers]).toEqual([true, ')>']);
    });

    it.each([
      ['a name', 'a / b / ('],
      ['a number', '1 / 2 / ('],
      ['a number ending with a period', '1. / 2 / ('],
      ['a group', '(a) / 2 / ('],
      ['an index', 'a[0] / 2 / ('],
      ['an object', '{ a: 1 }.a / 2 / ('],
      ['a string', '\'a\' / 2 / ('],
      ['a template literal', '`a` / 2 / ('],
      ['a template literal ending with a substitution', '`${a}` / 2 / ('],
      ['a non-null assertion', 'a! / 2 / ('],
      ['a postfix ++', 'a++ / 2 / ('],
      ['a postfix --', 'a-- / 2 / ('],
      ['a block comment following a value', 'a /* note */ / 2 / ('],
      ['a line comment following a value', 'a // note\n / 2 / ('],
      ['a regular expression literal', '/a/g / 2 / ('],
      ['the / closing a regular expression literal, which opens no line comment', '/a// 2 / ('],
      ['the type arguments of a cast', 'a as Map<string, number> / 2 / ('],
      ['a keyword, not told from a name', 'typeof / 2 / ('],
      ['a tab', 'a\t/ 2 / ('],
      ['a line feed', 'a\n/ 2 / ('],
      ['a carriage return', 'a\r/ 2 / ('],
      ['a vertical tab', 'a\v/ 2 / ('],
      ['a form feed', 'a\f/ 2 / ('],
      ['a character that is no whitespace of the code read', 'a\u00A0/ 2 / (']
    ])('reads a / following %s as a division: %s', (_name, text) => {
      const scanner = scan(text);

      expect([scanner.isCode, scanner.closers]).toEqual([true, ')']);
    });

    it('reads the * following the / closing a regular expression literal as an operator, not as the start of a comment', () => {
      expect(scan('/a/* 2').isComment).toBe(false);
    });

    it.each([
      ['the text ends', '(/ ('],
      ['its line ends', '(/a\n/ ('],
      ['its line ends with a carriage return', '(/a\r/ ('],
      ['its line ends with a line separator', '(/a\u2028/ ('],
      ['its line ends with a paragraph separator', '(/a\u2029/ ('],
      ['the only / of its line is in a class', '(/[/] ('],
      ['the only / of its line is escaped', '(/\\/ (']
    ])('reads a / written where a value is expected as an operator when no literal is closed before %s', (_name, text) => {
      const scanner = scan(text);

      expect([scanner.isCode, scanner.closers]).toEqual([true, '))']);
    });

    it('ends the line of a regular expression literal at an escaped line break too', () => {
      // Read as part of a literal closed on the next line, the brace would end nothing
      expect(scanUpTo('(/}\\\n/', 2).endsAt('}'.charCodeAt(0), '}')).toBe(true);
    });

    it('looks for the / closing a regular expression literal in a limited number of characters', () => {
      const closed = scan(`/'${'a'.repeat(510)}/ + (`);
      const tooLong = scan(`/'${'a'.repeat(511)}/ + (`);

      expect([closed.isCode, closed.closers]).toEqual([true, ')']);
      // The quote opens a string
      expect(tooLong.isCode).toBe(false);
    });

    it.each([
      ['a space', 'a +/ }/'],
      ['a tab', 'a +/\t}/']
    ])('reads a / written where a value is expected as an operator when %s comes before the / closing its line, as between the words and the attributes of the template', (_name, text) => {
      expect(scanUpTo(text, 5).endsAt('}'.charCodeAt(0), '}')).toBe(true);
    });

    it.each([
      ['an end tag', 'a +/}</p>'],
      ['an end tag whose > follows whitespace', 'a +/}</my-list \t>'],
      ['an end tag whose > follows a line break', 'a +/}</p\n>'],
      ['an end tag naming a scope', 'a +/}</legacy:acme-button>'],
      ['a self-closing tag', 'a +/}/>']
    ])('reads a / written where a value is expected as an operator when the / closing its line is the one of %s', (_name, text) => {
      expect(scanUpTo(text, 4).endsAt('}'.charCodeAt(0), '}')).toBe(true);
    });

    it.each([
      ['a double quote, after its flags', 'a +/}">a/b"'],
      ['a quote', 'a +/}it/\'s'],
      ['a name, after whitespace', 'a +/}and/ or'],
      ['a number, after whitespace', 'a +/}c/ 2'],
      ['a brace', 'a +/}a/{b}'],
      ['an end tag', 'a +/}<b>/</b>'],
      ['a start tag', 'a +/}a/<b>']
    ])('reads a / written where a value is expected as an operator when the / closing its line is followed by what follows no value, %s', (_name, text) => {
      expect(scanUpTo(text, 4).endsAt('}'.charCodeAt(0), '}')).toBe(true);
    });

    it('is in a regular expression literal from the / opening it to the one closing it', () => {
      const text = 'f(/a,b/, c)';

      expect([2, 3, 6, 7].map(end => scanUpTo(text, end).isCode)).toEqual([true, false, false, true]);
      expect([3, 6, 11].map(end => scanUpTo(text, end).isTopLevel)).toEqual([false, false, true]);
      expect(scanUpTo(text, 4).endsAt(','.charCodeAt(0), ',)')).toBe(false);
      expect(scanUpTo('/a,b/, c', 5).endsAt(','.charCodeAt(0), ',)')).toBe(true);
    });
  });

  describe('endsAt', () => {
    it.each([
      ['a separator outside of any group', 'f(a, b) + c,', ',', true],
      ['a separator in a group', 'f(a,', ',', false],
      ['a closing character closing no open group', 'f(a }', '}', true],
      ['a closing character closing an open group', '{ a }', '}', false],
      ['a character that is not a terminator', 'a)', '}', false],
      ['a terminator in a string', '\'a,', ',', false],
      ['a terminator in the text of a template literal', '`a}', '}', false],
      ['a terminator in a substitution of a template literal', '`${ a,', ',', false],
      ['a terminator in a block comment', 'a /* }', '}', false],
      ['a terminator in a line comment', 'a // }', '}', false],
      ['a terminator after a block comment', 'a /* } */ }', '}', true]
    ])('ends at %s: %s', (_name, text, terminators, expected) => {
      expect(endsAt(text, terminators)).toBe(expected);
    });

    it('ends at the > closing no group of a type, not at the one of an arrow', () => {
      expect(endsAt('Map<string>>', '>', true)).toBe(true);
      expect(endsAt('Map<string>', '>', true)).toBe(false);
      expect(endsAt('() =>', '>', true)).toBe(false);
      expect(endsAt('a >', '>')).toBe(false);
    });
  });
});
