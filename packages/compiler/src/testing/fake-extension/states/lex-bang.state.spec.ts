import { describe, expect, it } from 'vitest';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { Lexer } from '../../../lexer/lexer/lexer';
import { TokenType } from '../../../lexer/types/token-type.enum';
import { fakeExtension } from '../fake-extension.constant';
import { BANG_SYNTAX_ERROR } from './lex-bang.state';

const registry = createRegistry([fakeExtension]);

describe('lexBang', () => {
  it('emits the keyword, then the count, and goes on with the text', () => {
    const tokens = new Lexer('@bang 3;hi', registry).tokenize();

    expect(tokens).toEqual([
      { type: TokenType.EXTENSION, extension: '@acme/fake', kind: 'bang', role: 'block', span: { start: 0, end: 6 } },
      { type: TokenType.EXTENSION, extension: '@acme/fake', kind: 'count', value: '3', span: { start: 6, end: 8 } },
      { type: TokenType.TEXT, parts: ['hi'], span: { start: 8, end: 10 } }
    ]);
  });

  it.each(['@bang x;', '@bang 3 ', '@bang ;'])('rejects %s with the syntax of the construct', template => {
    expect(() => new Lexer(template, registry).tokenize()).toThrow(BANG_SYNTAX_ERROR);
  });
});
