import { describe, expect, it } from 'vitest';
import { parseTemplate } from '../../../compile/compile';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { TokenType } from '../../../lexer/types/token-type.enum';
import type { ExtensionToken } from '../../../lexer/types/tokens/extension-token.type';
import { ParserCursor } from '../../../parser/models/parser-cursor/parser-cursor.model';
import { ASTNodeType } from '../../../parser/types/node.enum';
import { fakeExtension } from '../fake-extension.constant';
import { BANG_SYNTAX_ERROR } from './lex-bang.state';
import { parseBang } from './parse-bang.state';

const registry = createRegistry([fakeExtension]);

describe('parseBang', () => {
  it('parses the keyword and its count into a node keeping the count in its data', () => {
    expect(parseTemplate('<b></b>@bang 12;', registry)[1]).toEqual({
      type: ASTNodeType.Extension, extension: '@acme/fake', kind: 'bang', parameters: [], children: [], branches: [], data: { count: 12 }, span: { start: 7, end: 16 }
    });
  });

  it('rejects a keyword the count does not follow', () => {
    const keyword: ExtensionToken = { type: TokenType.EXTENSION, extension: '@acme/fake', kind: 'bang', role: 'block', span: { start: 0, end: 5 } };
    const cursor = new ParserCursor('@bang', [keyword, { type: TokenType.EOF, span: { start: 5, end: 5 } } as never], registry);

    expect(() => parseBang(cursor, () => undefined, keyword)).toThrow(BANG_SYNTAX_ERROR);
  });

  it('rejects a keyword followed by another token of the extension', () => {
    const keyword: ExtensionToken = { type: TokenType.EXTENSION, extension: '@acme/fake', kind: 'bang', role: 'block', span: { start: 0, end: 5 } };
    const cursor = new ParserCursor('@bang', [keyword, { ...keyword, kind: 'other' }, { type: TokenType.EOF, span: { start: 5, end: 5 } } as never], registry);

    expect(() => parseBang(cursor, () => undefined, keyword)).toThrow(BANG_SYNTAX_ERROR);
  });
});
