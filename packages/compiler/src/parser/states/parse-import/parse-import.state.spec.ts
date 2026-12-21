import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { TokenType } from '../../../lexer/types/token-type.enum';
import { Token } from '../../../lexer/types/token.type';
import { ImportPathToken } from '../../../lexer/types/tokens/import-path-token.type';
import type { Span } from '../../../types/span.type';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import { Parser } from '../../parser/parser';
import { ASTNodeType } from '../../types/node.enum';
import type { ImportNode } from '../../types/nodes/import-node.type';
import { parseImport } from './parse-import.state';

const run = (specifiers: string[]) => {
  const tokens: Token[] = [
    ...specifiers.map<Token>((s, i) => ({ type: TokenType.IMPORT, parts: [s], span: { start: i, end: i + 1 }, specifierSpan: { start: i, end: i + 1 } })),
    { type: TokenType.IMPORT_PATH, parts: ['./x'], span: { start: 90, end: 95 }, pathSpan: { start: 91, end: 94 } }
  ];
  const cursor = new ParserCursor('', tokens);
  return parseImport(cursor, () => undefined, cursor.peek() as ImportPathToken);
};

describe('parseImport', () => {
  it('parses named, aliased, default and namespace specifiers', () => {
    expect(run(['foo', 'bar as baz', 'default  as  D', '*  as ns'])).toMatchObject({
      type: ASTNodeType.Import,
      specifiers: [
        { imported: 'foo', local: 'foo' },
        { imported: 'bar', local: 'baz' },
        { imported: 'default', local: 'D' },
        { imported: '*', local: 'ns' }
      ],
      path: './x'
    });
  });

  it.each([
    ['a form feed before its name', '@import {\fA } from \'./a\';', '\fA'],
    ['a form feed after its name', '@import { A\f} from \'./a\';', 'A\f'],
    ['a no-break space before its name', '@import {\u00A0A } from \'./a\';', '\u00A0A'],
    ['a no-break space after its name', '@import { A\u00A0} from \'./a\';', 'A\u00A0'],
    ['a no-break space before its as', '@import { A\u00A0as B } from \'./a\';', 'A\u00A0as B'],
    ['an ideographic space after its as', '@import { * as\u3000ns } from \'./a\';', '* as\u3000ns'],
    ['a vertical tab after its default', '@import { default\vas D } from \'./a\';', 'default\vas D']
  ])('throws for a specifier holding %s, a character of its names: only the whitespace of the template lays a specifier out', (_description, template, raw) => {
    expect(() => new Parser(template, new Lexer(template).tokenize()).parse()).toThrow(`Invalid import specifier "${raw}".`);
  });

  it('locates the names of a specifier written on several lines, with a comment between its words', () => {
    const template = '@import {\n\tA <!-- as --> as\r\n B\n} from \'./a\';';
    const [{ specifiers: [specifier] }] = new Parser(template, new Lexer(template).tokenize()).parse() as ImportNode[];

    expect(specifier).toMatchObject({ imported: 'A', local: 'B' });
    expect(template.slice(specifier.importedSpan.start, specifier.importedSpan.end)).toBe('A');
    expect(template.slice(specifier.localSpan.start, specifier.localSpan.end)).toBe('B');
  });

  it('marks the node of an @import lazy, and only that one', () => {
    const template = '@import lazy { A } from \'./a\';\n@import { B } from \'./b\';';
    const [lazy, eager] = new Parser(template, new Lexer(template).tokenize()).parse() as ImportNode[];

    expect(lazy.lazy).toBe(true);
    expect(lazy.specifiers.map(({ local }) => local)).toEqual(['A']);
    expect('lazy' in eager).toBe(false);
  });

  it('locates the names of the specifiers and the path in the template', () => {
    const template = '@import { foo, bar as baz, default as D, * as ns } from \'./from\';';
    const [node] = new Parser(template, new Lexer(template).tokenize()).parse() as ImportNode[];
    const text = ({ start, end }: Span) => template.slice(start, end);

    expect(node.specifiers.map(({ importedSpan, localSpan }) => [text(importedSpan), text(localSpan)])).toEqual([
      ['foo', 'foo'],
      ['bar', 'baz'],
      ['default', 'D'],
      ['*', 'ns']
    ]);
    // A path containing the `from` keyword is located after the keyword
    expect(node.pathSpan).toEqual({ start: 57, end: 63 });
    expect(text(node.pathSpan)).toBe('./from');
  });

  it.each([
    ['an escaped quote, read as the quote', '@import { A } from \'./o\\\'brien\';', './o\'brien', './o\\\'brien'],
    ['an escaped backslash', '@import { A } from "./a\\\\b";', './a\\b', './a\\\\b'],
    ['the other quote', '@import { A } from "./it\'s";', './it\'s', './it\'s'],
    ['nothing', '@import { A } from \'\';', '', ''],
    ['the text a comment before the from keyword holds', '@import { A } <!-- from \'./x\' --> from \'./x\';', './x', './x'],
    ['the text a comment after the from keyword holds', '@import { A } from <!-- \'./x\' --> \'./x\';', './x', './x'],
    ['the text a comment between the braces holds', '@import { A <!-- from \'./x\' --> } from \'./x\';', './x', './x']
  ])('locates a path holding %s where it is written, between its quotes', (_name, template, path, written) => {
    const [node] = new Parser(template, new Lexer(template).tokenize()).parse() as ImportNode[];
    // The statement ends with the quote closing its path, then its `;`
    const end = template.length - 2;

    expect(node.path).toBe(path);
    expect(node.pathSpan).toEqual({ start: end - written.length, end });
    expect(template.slice(node.pathSpan.start, node.pathSpan.end)).toBe(written);
    expect(template[node.pathSpan.start - 1]).toBe(template[end]);
  });

  it.each([
    ['several spaces between its words', '@import { Foo  as  Bar,   Baz  } from \'./x\';'],
    ['a line break between its words', '@import {\n  Foo as\n    Bar,\n  Baz\n} from \'./x\';'],
    ['the lazy modifier before the brace', '@import lazy { Foo as Bar, Baz } from \'./x\';']
  ])('locates the names of a specifier written with %s', (_name, template) => {
    const [node] = new Parser(template, new Lexer(template).tokenize()).parse() as ImportNode[];
    const text = ({ start, end }: Span) => template.slice(start, end);

    expect(node.specifiers.map(({ imported, local, importedSpan, localSpan }) => [text(importedSpan), text(localSpan)].join() === [imported, local].join())).toEqual([true, true]);
    // Each name once, where the braces hold it
    expect(node.specifiers.every(({ importedSpan, localSpan }) => importedSpan.start > template.indexOf('{') && localSpan.end < template.indexOf('}'))).toBe(true);
    expect(node.specifiers[0].importedSpan.start).toBeLessThan(node.specifiers[0].localSpan.start);
    expect(node.specifiers[1].importedSpan).toEqual(node.specifiers[1].localSpan);
  });

  it('locates the first name of an @import lazy between the braces, not in the modifier holding its letters', () => {
    const template = '@import lazy { a, lazy as y } from \'./x\';';
    const [node] = new Parser(template, new Lexer(template).tokenize()).parse() as ImportNode[];

    expect(node.specifiers.map(({ importedSpan, localSpan }) => [importedSpan, localSpan])).toEqual([
      [{ start: 15, end: 16 }, { start: 15, end: 16 }],
      [{ start: 18, end: 22 }, { start: 26, end: 27 }]
    ]);
  });

  it('throws for an invalid specifier', () => {
    expect(() => run(['1nvalid'])).toThrow('Invalid import specifier "1nvalid".');
  });

  it.each([
    ['a reserved word', '@import { A as class } from \'./a\';', 'class'],
    ['the default export without alias', '@import { default } from \'./a\';', 'default']
  ])('rejects a local name that is %s, which no expression could read', (_description, template, local) => {
    expect(() => new Parser(template, new Lexer(template).tokenize()).parse()).toThrow(expect.objectContaining({
      detail: `'${local}' is not a valid name for an import: it must be an identifier, e.g. { default as Card }`,
      span: { start: template.lastIndexOf(local), end: template.lastIndexOf(local) + local.length }
    }));
  });

  it.each([
    ['in one statement', '@import { A as B, C as B } from \'./a\';', 'C'],
    ['in two statements', '@import { A } from \'./a\';\n@import { A } from \'./b\';', 'A']
  ])('rejects a local name imported twice %s, which the generated module would declare twice', (_description, template, imported) => {
    const local = template.slice(template.lastIndexOf('{') + 1, template.lastIndexOf('}')).trim().split(' ').pop()!;

    expect(() => new Parser(template, new Lexer(template).tokenize()).parse()).toThrow(expect.objectContaining({
      detail: `'${local}' is already imported: import it once, or give this import another name with as, e.g. { ${imported} as other }`,
      span: { start: template.lastIndexOf(local), end: template.lastIndexOf(local) + local.length }
    }));
  });

  it('parses the names of JavaScript written with letters beyond ASCII', () => {
    expect(run(['Città', 'A as È', 'default as Ò', '* as ù', '\u{1D4B3} as \u{1D4B3}x'])).toMatchObject({
      specifiers: [
        { imported: 'Città', local: 'Città' },
        { imported: 'A', local: 'È' },
        { imported: 'default', local: 'Ò' },
        { imported: '*', local: 'ù' },
        { imported: '\u{1D4B3}', local: '\u{1D4B3}x' }
      ]
    });
  });

  it.each(['a€', '1à', 'A as 1è', '* as €', 'default as à-b'])('throws for the specifier %j, which holds no identifier', raw => {
    expect(() => run([raw])).toThrow(`Invalid import specifier "${raw}".`);
  });
});
