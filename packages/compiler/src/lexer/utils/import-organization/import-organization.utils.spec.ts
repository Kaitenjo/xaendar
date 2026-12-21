import { describe, expect, it } from 'vitest';
import { formatImportHeader, organizeImports, toImportKey } from './import-organization.utils';

/**
 * Applies the change computed for a template, to read the result as the user would.
 */
const organize = (source: string, options?: Parameters<typeof organizeImports>[1]) => {
  const change = organizeImports(source, options);
  return change ? `${source.slice(0, change.span.start)}${change.newText}${source.slice(change.span.end)}` : source;
};

describe('toImportKey', () => {
  it('writes the key of a specifier, by the path of its module', () => {
    expect(toImportKey('./a', 'B as C')).toBe('./a|B as C');
  });
});

describe('organizeImports', () => {
  it('does nothing for a template without statements, or whose statements are already in a regular form', () => {
    expect(organizeImports('<p></p>', { sort: true })).toBeUndefined();
    expect(organizeImports('@import { A, B } from \'./a\';\n<p></p>', { sort: true })).toBeUndefined();
    expect(organizeImports('@import { B, A } from \'./a\';\n<p></p>')).toBeUndefined();
  });

  it('removes the unused specifiers, and the statements left without any', () => {
    const source = '@import { A, B, C as D } from \'./a\';\n@import { E } from \'./e\';\n<p></p>';
    const unused = new Set([toImportKey('./a', 'B'), toImportKey('./a', 'C as D'), toImportKey('./e', 'E')]);

    expect(organize(source, { unused })).toBe('@import { A } from \'./a\';\n<p></p>');
  });

  it('removes the statements of a header whose specifiers are all unused, with the spaces following them', () => {
    const source = '@import { A } from \'./a\';\n\n<p></p>';

    expect(organize(source, { unused: new Set([toImportKey('./a', 'A')]) })).toBe('<p></p>');
  });

  it('removes an unused specifier written with several spaces or on several lines, read in its regular form', () => {
    const source = '@import {\n  A  as\n    B,\n  C\n} from \'./a\';\n<p></p>';

    expect(organize(source, { unused: new Set([toImportKey('./a', 'A as B')]) })).toBe('@import {\n  C\n} from \'./a\';\n<p></p>');
    expect(organize(source, { sort: true })).toBe('@import {\n  A as B,\n  C\n} from \'./a\';\n<p></p>');
  });

  it('keeps the no-break space following a header that is removed: it is content, not a space laying out the template', () => {
    const source = '@import { A } from \'./a\';\r\n \u00A0<p></p>';

    expect(organize(source, { unused: new Set([toImportKey('./a', 'A')]) })).toBe('\u00A0<p></p>');
  });

  it('reads the statements up to a no-break space, which ends the header as any content', () => {
    const source = '@import {B} from \'./b\';\n\u00A0\n@import {A} from \'./a\';';

    expect(organize(source, { sort: true })).toBe('@import { B } from \'./b\';\n\u00A0\n@import {A} from \'./a\';');
  });

  it('organizes the statements following the byte order mark a template starts with', () => {
    expect(organize('\uFEFF@import {B, A} from \'./a\';\n<p></p>', { sort: true })).toBe('\uFEFF@import { A, B } from \'./a\';\n<p></p>');
  });

  it('keeps the order of the statements and of the specifiers when it does not sort', () => {
    const source = '@import { B, A } from \'./b\';\n@import { C } from \'./a\';\n@import { D } from \'./b\';\n<p></p>';

    expect(organize(source, { unused: new Set([toImportKey('./b', 'A')]) })).toBe('@import { B } from \'./b\';\n@import { C } from \'./a\';\n@import { D } from \'./b\';\n<p></p>');
  });

  it('sorts the specifiers by name ignoring the case, the aliased ones by what they import', () => {
    expect(organize('@import { b, C as A, a, B } from \'./a\';', { sort: true })).toBe('@import { a, b, B, C as A } from \'./a\';');
  });

  it('merges the statements importing from the same module, dropping the specifiers written twice', () => {
    const source = '@import { B, A } from \'./a\';\n@import { C, A } from \'./a\';';

    expect(organize(source, { sort: true })).toBe('@import { A, B, C } from \'./a\';');
  });

  it('keeps a statement lazy, and does not merge it with one that is not', () => {
    const source = '@import lazy { B } from \'./a\';\n@import { A } from \'./a\';\n@import lazy { C } from \'./a\';';

    expect(organize(source, { sort: true })).toBe('@import lazy { B, C } from \'./a\';\n@import { A } from \'./a\';');
    expect(organizeImports(source)).toBeUndefined();
  });

  it('sorts the statements by path, the bare module names before the relative paths', () => {
    const source = '@import { A } from \'./b\';\n@import { B } from \'../c\';\n@import { C } from \'@xaendar/lib\';\n@import { D } from \'./B2\';\n@import { E } from \'./a\';';

    expect(organize(source, { sort: true })).toBe([
      '@import { C } from \'@xaendar/lib\';',
      '@import { B } from \'../c\';',
      '@import { E } from \'./a\';',
      '@import { A } from \'./b\';',
      '@import { D } from \'./B2\';'
    ].join('\n'));
  });

  it('writes again the statements in a regular form, keeping the quote, the semicolon and the lines of each', () => {
    const source = '@import {A,B} from "./a"\n@import {\n  C,\n  D\n} from \'./b\';\n<p></p>';

    expect(organize(source, { sort: true })).toBe('@import { A, B } from "./a"\n@import {\n  C,\n  D\n} from \'./b\';\n<p></p>');
  });

  it('keeps the line breaks of a template written with CRLF', () => {
    const source = '@import { B } from \'./b\';\r\n@import {\r\n  D,\r\n  C\r\n} from \'./a\';\r\n<p></p>';

    expect(organize(source, { sort: true })).toBe('@import {\r\n  C,\r\n  D\r\n} from \'./a\';\r\n@import { B } from \'./b\';\r\n<p></p>');
  });

  it('ignores the empty specifier of a trailing comma, and a statement that cannot be lexed', () => {
    expect(organize('@import { B, A, } from \'./a\';\n@import oops', { sort: true })).toBe('@import { A, B } from \'./a\';\n@import oops');
  });

  it('keeps a character only JavaScript reads as whitespace in the specifier holding it, as the lexer reads it', () => {
    expect(organize('@import {  B\u00A0,   \fA } from \'./a\';')).toBe('@import { B\u00A0, \fA } from \'./a\';');
    expect(organize('@import {\u00A0} from \'./a\';')).toBe('@import { \u00A0 } from \'./a\';');
  });

  it('organizes only the header of the template', () => {
    expect(organize('@import { B, A } from \'./a\';\n<p>@import { D, C } from \'./c\';</p>', { sort: true })).toBe('@import { A, B } from \'./a\';\n<p>@import { D, C } from \'./c\';</p>');
  });

  it.each([
    ['holding the other quote', '@import {B,A} from "./it\'s";\n<p></p>', '@import { A, B } from "./it\'s";\n<p></p>'],
    ['holding its quote escaped', '@import {B,A} from \'./it\\\'s\'\n<p></p>', '@import { A, B } from \'./it\\\'s\'\n<p></p>'],
    ['ending with an escaped backslash', '@import {B,A} from \'./a\\\\\';\n<p></p>', '@import { A, B } from \'./a\\\\\';\n<p></p>'],
    ['holding what opens a comment', '@import {B,A} from \'./<!--a\';\n<p></p>', '@import { A, B } from \'./<!--a\';\n<p></p>']
  ])('writes again a statement whose path is written %s with its path as written', (_description, source, expected) => {
    expect(organize(source, { sort: true })).toBe(expected);
  });

  it('writes the semicolon of a statement right after its path, whatever spaces precede it', () => {
    expect(organize('@import { A } from \'./a\' \t;\n@import { B } from "./b"   ;<p></p>')).toBe('@import { A } from \'./a\';\n@import { B } from "./b";<p></p>');
  });

  it('merges and sorts the statements by the path they name, however it is written', () => {
    const source = '@import { C } from \'./o\\\'brien\';\n@import { B } from \'./a\';\n@import { A } from "./o\'brien";\n<p></p>';

    expect(organize(source, { sort: true })).toBe('@import { B } from \'./a\';\n@import { A, C } from \'./o\\\'brien\';\n<p></p>');
  });

  it('removes the unused specifiers of a module by the path its statement names, however it is written', () => {
    const source = '@import { A, B } from \'./o\\\'brien\';\n<p></p>';

    expect(organize(source, { unused: new Set([toImportKey('./o\'brien', 'B')]) })).toBe('@import { A } from \'./o\\\'brien\';\n<p></p>');
  });
});

describe('organizeImports with comments', () => {
  const source = [
    '@import { B } from \'./b\';   <!-- b -->',
    '<!-- before a -->',
    '@import { A } from \'./a\';',
    '@import { C } from \'./b\'; <!-- c -->',
    '<p></p>'
  ].join('\n');

  it('keeps the comments written after a statement, as written, moving them with it', () => {
    expect(organize(source, { sort: true })).toBe([
      '@import { A } from \'./a\';',
      '@import { B, C } from \'./b\';   <!-- b -->',
      '<!-- before a --> <!-- c -->',
      '<p></p>'
    ].join('\n'));
  });

  it('removes the comments written after a statement removed', () => {
    expect(organize(source, { unused: new Set([toImportKey('./b', 'B')]) })).toBe([
      '@import { A } from \'./a\';',
      '@import { C } from \'./b\'; <!-- c -->',
      '<p></p>'
    ].join('\n'));
  });
});

describe('organizeImports with comments held by a statement', () => {
  it.each([
    ['after the keyword', '@import <!-- c --> { A, B } from \'./a\';'],
    ['after the lazy modifier', '@import lazy <!-- c --> { A, B } from \'./a\';'],
    ['among the specifiers', '@import { A, <!-- C, --> B } from \'./a\';'],
    ['inside a specifier', '@import { A <!-- a --> as <!-- b --> B } from \'./a\';'],
    ['on a line of its own between the braces', '@import {\n    A,\n  <!-- C, -->\n  B\n} from \'./a\';'],
    ['before the from keyword', '@import {A,B} <!-- c --> from \'./a\';'],
    ['after the from keyword', '@import { A, B } from <!-- c --> "./a"']
  ])('leaves a statement holding a comment %s as written while what it imports does not change', (_description, statement) => {
    expect(organizeImports(`${statement}\n<p></p>`, { sort: true })).toBeUndefined();
    // The statements around it are still written again, and it moves as it is
    expect(organize(`@import {D} from './b';\n${statement} <!-- after -->\n<p></p>`, { sort: true })).toBe(`${statement} <!-- after -->\n@import { D } from './b';\n<p></p>`);
  });

  it('writes the comments a statement holds after it when its unused specifiers are removed', () => {
    const source = '@import { A, <!-- B, --> C } <!-- why --> from \'./a\'; <!-- after -->\n<p></p>';

    expect(organize(source, { unused: new Set([toImportKey('./a', 'C')]) })).toBe('@import { A } from \'./a\'; <!-- B, --> <!-- why --> <!-- after -->\n<p></p>');
  });

  it('writes the comments a statement holds after it when its specifiers are sorted', () => {
    const source = '@import {\n  C,\n  <!-- B,\n  X, -->\n  A\n} from \'./a\';\n<p></p>';

    expect(organize(source, { sort: true })).toBe('@import {\n  A,\n  C\n} from \'./a\'; <!-- B,\n  X, -->\n<p></p>');
    expect(organizeImports(source)).toBeUndefined();
  });

  it('writes the comments held by a statement merged into another one after that one, before the ones following it', () => {
    const source = '@import { A } from \'./a\'; <!-- a -->\n@import { <!-- x --> B } from \'./a\'; <!-- y -->\n<p></p>';

    expect(organize(source, { sort: true })).toBe('@import { A, B } from \'./a\'; <!-- a --> <!-- x --> <!-- y -->\n<p></p>');
  });

  it('leaves a statement holding a comment as written when the one merged into it imports nothing more', () => {
    const source = '@import { A <!-- x --> } from \'./a\';\n@import { A } from \'./a\';\n<p></p>';

    expect(organize(source, { sort: true })).toBe('@import { A <!-- x --> } from \'./a\';\n<p></p>');
  });

  it('removes the comments a statement holds with it when it imports nothing used', () => {
    const source = '@import { <!-- B, --> A } from \'./a\';\n@import { C } from \'./c\';\n<p></p>';

    expect(organize(source, { unused: new Set([toImportKey('./a', 'A')]) })).toBe('@import { C } from \'./c\';\n<p></p>');
  });

  it('keeps the line breaks of a statement holding a comment in a template written with CRLF', () => {
    const source = '@import {B,A} from \'./b\';\r\n@import {\r\n  A, <!-- C, -->\r\n  B\r\n} from \'./a\';\r\n<p></p>';

    expect(organize(source, { sort: true })).toBe('@import {\r\n  A, <!-- C, -->\r\n  B\r\n} from \'./a\';\r\n@import { A, B } from \'./b\';\r\n<p></p>');
  });
});

describe('formatImportHeader', () => {
  it('writes a statement holding comments as it is, whose regular form has no place for them', () => {
    const source = '@import {A} from "./a"\n@import {\n    B, <!-- C, -->\n  D\n}   from \'./b\';\n@import <!-- c --> {E} from \'./e\'; <!-- e -->\n<p></p>';
    const header = formatImportHeader(source)!;

    expect(header.text).toBe('@import { A } from "./a"\n@import {\n    B, <!-- C, -->\n  D\n}   from \'./b\';\n@import <!-- c --> {E} from \'./e\'; <!-- e -->');
    expect(source.slice(header.end)).toBe('\n<p></p>');
  });

  it('keeps the comments between the statements and on the line of the last one, as written', () => {
    const source = '@import {A} from \'./a\'   <!-- a -->\n\n<!-- own line -->\n@import {B} from \'./b\' <!-- b --> <!-- again -->\n<!-- not in the header -->\n<p></p>';
    const header = formatImportHeader(source)!;

    expect(header.text).toBe('@import { A } from \'./a\'   <!-- a -->\n\n<!-- own line -->\n@import { B } from \'./b\' <!-- b --> <!-- again -->');
    expect(source.slice(header.end)).toBe('\n<!-- not in the header -->\n<p></p>');
  });
});
