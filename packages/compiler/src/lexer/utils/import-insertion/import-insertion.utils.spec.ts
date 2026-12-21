import { describe, expect, it } from 'vitest';
import { TokenType } from '../../types/token-type.enum';
import { lexImportHeader } from '../import-header/import-header.utils';
import { getImportInsertion } from './import-insertion.utils';

/**
 * Applies the insertion computed for a template, to read the result as the user would.
 */
const importInto = (source: string, path = './b', symbol = 'B') => {
  const { span, newText } = getImportInsertion(source, path, symbol);
  return `${source.slice(0, span.start)}${newText}${source.slice(span.end)}`;
};

describe('getImportInsertion', () => {
  it('does not add the symbol to a lazy statement of the module, which would make it lazy', () => {
    expect(importInto('@import lazy { A } from \'./b\';\n<p></p>')).toBe('@import lazy { A } from \'./b\';\n@import { B } from \'./b\';\n<p></p>');
  });

  it.each([
    ['a template without statements', '<p></p>', '@import { B } from \'./b\';\n<p></p>'],
    ['an empty template', '', '@import { B } from \'./b\';\n'],
    ['a template starting with a byte order mark, which stays first', '\uFEFF<p></p>', '\uFEFF@import { B } from \'./b\';\n<p></p>'],
    ['a statement following a byte order mark', '\uFEFF@import { A } from \'./a\';\n<p></p>', '\uFEFF@import { A } from \'./a\';\n@import { B } from \'./b\';\n<p></p>'],
    ['a template whose text has nothing to do with imports', 'hello', '@import { B } from \'./b\';\nhello'],
    ['a statement from another module', '@import { A } from \'./a\';\n<p></p>', '@import { A } from \'./a\';\n@import { B } from \'./b\';\n<p></p>'],
    ['quotes and semicolon following the last statement', '@import { A } from "./a"\n<p></p>', '@import { A } from "./a"\n@import { B } from "./b"\n<p></p>'],
    ['the last of several statements', '@import { A } from \'./a\';\n@import { C } from \'./c\';\n<p></p>', '@import { A } from \'./a\';\n@import { C } from \'./c\';\n@import { B } from \'./b\';\n<p></p>'],
    ['a statement that cannot be lexed after a valid one', '@import { A } from \'./a\';\n@import oops', '@import { A } from \'./a\';\n@import { B } from \'./b\';\n@import oops']
  ])('writes a new statement for %s', (_name, source, expected) => {
    expect(importInto(source)).toBe(expected);
  });

  it.each([
    ['whose path holds the other quote', '@import { A } from "./it\'s";\n<p></p>', '@import { A } from "./it\'s";\n@import { B } from "./b";\n<p></p>'],
    ['whose path holds its quote escaped', '@import { A } from \'./it\\\'s\'\n<p></p>', '@import { A } from \'./it\\\'s\'\n@import { B } from \'./b\'\n<p></p>'],
    ['whose path ends with an escaped backslash', '@import { A } from \'./a\\\\\';\n<p></p>', '@import { A } from \'./a\\\\\';\n@import { B } from \'./b\';\n<p></p>'],
    ['whose semicolon follows spaces', '@import { A } from \'./a\' \t;\n<p></p>', '@import { A } from \'./a\' \t;\n@import { B } from \'./b\';\n<p></p>'],
    ['holding a comment before the from keyword', '@import { A } <!-- from "./b" --> from \'./a\';\n<p></p>', '@import { A } <!-- from "./b" --> from \'./a\';\n@import { B } from \'./b\';\n<p></p>'],
    ['holding a comment after the from keyword', '@import { A } from <!-- "./b"; --> "./a"\n<p></p>', '@import { A } from <!-- "./b"; --> "./a"\n@import { B } from "./b"\n<p></p>'],
    ['written without spaces around the from keyword', '@import { A }from"./a";<p></p>', '@import { A }from"./a";\n@import { B } from "./b";<p></p>']
  ])('writes a new statement after a statement %s, read to its end', (_name, source, expected) => {
    expect(importInto(source)).toBe(expected);
  });

  it.each([
    ['its quote', './o\'brien', '\'', '\'./o\\\'brien\''],
    ['the other quote, written as it is', './o\'brien', '"', '"./o\'brien"'],
    ['a double quote in a path between double quotes', './a"b', '"', '"./a\\"b"'],
    ['a double quote in a path between single quotes, written as it is', './a"b', '\'', '\'./a"b\''],
    ['a backslash', '.\\a\\', '\'', '\'.\\\\a\\\\\''],
    ['a line break, which the path of a statement cannot hold', './a\nb\rc', '"', '"./a\\nb\\rc"']
  ])('writes the path of a new statement holding %s as the lexer reads it back', (_name, path, quote, written) => {
    const source = `@import { A } from ${quote}./a${quote};\n<p></p>`;
    const result = importInto(source, path);

    expect(result).toBe(`@import { A } from ${quote}./a${quote};\n@import { B } from ${written};\n<p></p>`);
    expect(lexImportHeader(result).tokens.filter(({ type }) => type === TokenType.IMPORT_PATH).map(token => 'parts' in token && token.parts[0])).toEqual(['./a', path]);
  });

  it('writes the path of the first statement of a template between single quotes, the ones it holds escaped', () => {
    expect(importInto('<p></p>', './o\'brien')).toBe('@import { B } from \'./o\\\'brien\';\n<p></p>');
  });

  it.each([
    ['a statement from the same module', '@import { A } from \'./b\';\n<p></p>', '@import { A, B } from \'./b\';\n<p></p>'],
    ['spaces before the closing brace', '@import { A   } from \'./b\';', '@import { A, B   } from \'./b\';'],
    ['several specifiers', '@import { A, C as D } from \'./b\';', '@import { A, C as D, B } from \'./b\';'],
    ['a trailing comma', '@import { A, } from \'./b\';', '@import { A, B, } from \'./b\';'],
    ['a specifier made of a no-break space, which is no empty one', '@import { A,\u00A0} from \'./b\';', '@import { A,\u00A0, B} from \'./b\';'],
    ['a specifier ending with a form feed, one of its characters', '@import { A\f } from \'./b\';', '@import { A\f, B } from \'./b\';'],
    ['a specifier ending with a no-break space, followed by a comment', '@import { A\u00A0 <!-- a --> <!-- b -->\n} from \'./b\';', '@import { A\u00A0 <!-- a --> <!-- b -->, B\n} from \'./b\';'],
    ['no specifier', '@import { } from \'./b\';', '@import { B } from \'./b\';'],
    ['a statement after another one', '@import { A } from \'./a\';\n@import { C } from \'./b\';', '@import { A } from \'./a\';\n@import { C, B } from \'./b\';'],
    ['a comment before the from keyword', '@import { A } <!-- c --> from \'./b\';', '@import { A, B } <!-- c --> from \'./b\';'],
    ['a comment after the from keyword', '@import { A } from <!-- c --> \'./b\';', '@import { A, B } from <!-- c --> \'./b\';']
  ])('adds the symbol to the statement importing from the same module: %s', (_name, source, expected) => {
    expect(importInto(source)).toBe(expected);
  });

  it.each([
    ['alone between the braces', '@import { <!-- A, --> } from \'./b\';', '@import { <!-- A, --> B } from \'./b\';'],
    ['followed by a comma', '@import {<!-- A --> , } from \'./b\';', '@import {<!-- A --> B } from \'./b\';'],
    ['on its line, the brace on the next one', '@import {\n  <!-- A, -->\n} from \'./b\';', '@import {\n  <!-- A, --> B } from \'./b\';'],
    ['and another one', '@import { <!-- A, --><!-- C, -->} from \'./b\';', '@import { <!-- A, --><!-- C, --> B } from \'./b\';'],
    ['after a specifier', '@import { A <!-- C, --> } from \'./b\';', '@import { A <!-- C, -->, B } from \'./b\';']
  ])('keeps a comment written between the braces of the statement it adds the symbol to: %s', (_name, source, expected) => {
    expect(importInto(source)).toBe(expected);
  });

  it.each([
    ['a brace', '@import <!-- { --> { } from \'./b\';\n<p></p>', '@import <!-- { --> { B } from \'./b\';\n<p></p>'],
    ['braces holding a specifier', '@import <!-- {Foo} -->{  } from \'./b\';', '@import <!-- {Foo} -->{ B } from \'./b\';']
  ])('adds the symbol between the braces of a statement whose comment before them holds %s, which opens no braces', (_name, source, expected) => {
    expect(importInto(source)).toBe(expected);
  });

  it.each([
    ['with its quote escaped', '@import { A } from \'./o\\\'brien\';', '@import { A, B } from \'./o\\\'brien\';'],
    ['between the other quotes', '@import { A } from "./o\'brien";', '@import { A, B } from "./o\'brien";']
  ])('adds the symbol to the statement importing from the module whose path is written %s, read as the lexer reads it', (_name, source, expected) => {
    expect(importInto(source, './o\'brien')).toBe(expected);
  });

  it('adds the symbol to the statement whose path is written with a Unicode escape, read as JavaScript reads it', () => {
    expect(importInto('@import { A } from \'./\\u0062\';\n<p></p>')).toBe('@import { A, B } from \'./\\u0062\';\n<p></p>');
  });
});
