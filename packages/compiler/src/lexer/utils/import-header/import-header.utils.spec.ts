import { describe, expect, it } from 'vitest';
import { TokenType } from '../../types/token-type.enum';
import type { ImportPathToken } from '../../types/tokens/import-path-token.type';
import type { ImportToken } from '../../types/tokens/import-token.type';
import { findOpeningBrace, lexImportHeader, readStatementEnd } from './import-header.utils';

/**
 * Reads the end of the first statement of a template.
 */
const endOf = (source: string) => readStatementEnd(source, lexImportHeader(source).tokens.find((token): token is ImportPathToken => token.type === TokenType.IMPORT_PATH)!);

/**
 * Finds the opening brace of the first statement of a template.
 */
const braceOf = (source: string) => findOpeningBrace(source, lexImportHeader(source).tokens.find((token): token is ImportToken => token.type === TokenType.IMPORT)!);

describe('readStatementEnd', () => {
  it.each([
    ['its quote and its semicolon', '@import { A } from \'./a\';\n<p></p>', { end: 25, quote: '\'', semicolon: ';', writtenPath: './a' }],
    ['no semicolon', '@import { A } from "./a"\n<p></p>', { end: 24, quote: '"', semicolon: '', writtenPath: './a' }],
    ['a semicolon after spaces and tabs, part of the statement', '@import { A } from \'./a\' \t;<p></p>', { end: 27, quote: '\'', semicolon: ';', writtenPath: './a' }],
    ['a semicolon on another line, which is not its own', '@import { A } from \'./a\'\n;', { end: 24, quote: '\'', semicolon: '', writtenPath: './a' }],
    ['a semicolon after a comment, which is not its own', '@import { A } from \'./a\' <!-- c -->;', { end: 24, quote: '\'', semicolon: '', writtenPath: './a' }],
    ['a path ending with a semicolon', '@import { A } from \'./a;\'\n', { end: 25, quote: '\'', semicolon: '', writtenPath: './a;' }],
    ['a path holding the other quote', '@import { A } from "./it\'s";', { end: 28, quote: '"', semicolon: ';', writtenPath: './it\'s' }],
    ['a path holding its quote escaped, kept as written', '@import { A } from \'./it\\\'s\';', { end: 29, quote: '\'', semicolon: ';', writtenPath: './it\\\'s' }],
    ['a path ending with an escaped backslash, kept as written', '@import { A } from \'./a\\\\\'', { end: 26, quote: '\'', semicolon: '', writtenPath: './a\\\\' }],
    ['an empty path', '@import { A } from "";', { end: 22, quote: '"', semicolon: ';', writtenPath: '' }],
    ['a comment holding a quote before the from keyword', '@import { A } <!-- " --> from \'./a\';', { end: 36, quote: '\'', semicolon: ';', writtenPath: './a' }],
    ['a comment holding a statement after the from keyword', '@import { A } from <!-- from "./b"; --> \'./a\'', { end: 45, quote: '\'', semicolon: '', writtenPath: './a' }],
    ['no space around the from keyword', '@import { A }from"./a";@import { B } from \'./b\'', { end: 23, quote: '"', semicolon: ';', writtenPath: './a' }]
  ])('reads the end of a statement with %s', (_description, source, expected) => {
    expect(endOf(source)).toEqual(expected);
  });

  it('reads the end of a statement following a byte order mark, which the offsets count', () => {
    expect(endOf('﻿@import { A } from \'./a\';')).toEqual({ end: 26, quote: '\'', semicolon: ';', writtenPath: './a' });
  });
});

describe('findOpeningBrace', () => {
  it.each([
    ['after a space', '@import { A } from \'./a\';', 8],
    ['after spaces and line breaks', '@import \n\t{ A } from \'./a\';', 10],
    ['after the lazy modifier', '@import lazy { A } from \'./a\';', 13],
    ['after a comment holding a brace', '@import <!-- { --> { } from \'./a\';', 19],
    ['after a comment holding braces and a specifier, on both sides of the lazy modifier', '@import <!-- {Foo} --> lazy <!-- { -->{ A } from \'./a\';', 38],
    ['after a comment starting with <!--->, which does not close it, holding a brace', '@import <!--->{ --> { A } from \'./a\';', 20]
  ])('finds the brace of a statement written %s', (_description, source, expected) => {
    expect(braceOf(source)).toBe(expected);
    expect(source[expected]).toBe('{');
  });
});
