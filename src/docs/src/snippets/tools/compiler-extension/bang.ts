import {
  ASTNodeType,
  LexerState,
  TokenType,
  plain,
  type ExtensionClientGeneratorFunction,
  type ExtensionLexerStateFunction,
  type ExtensionNode,
  type ExtensionParserFunction,
  type ExtensionTypeCheckFunction
} from '@xaendar/compiler/extension';
import type { ServerExtensionFunction } from '@xaendar/ssr-compiler';

/**
 * What follows `@bang`: how many marks to write, then a semicolon.
 */
const COUNT = /[0-9]+;/y;

const SYNTAX_ERROR = '@bang writes how many marks to render, ending with a semicolon, e.g. @bang 3;';

/**
 * The lexer state of `@bang`, entered from its keyword: it reads `3;` and emits one token with the count, then the lexer
 * goes back to the text.
 */
export const lexBang: ExtensionLexerStateFunction = cursor => {
  if (!cursor.peekMatch(COUNT)) {
    throw SYNTAX_ERROR;
  }

  const start = cursor.currentChar.index + 1;
  const end = COUNT.lastIndex;
  cursor.advance(end - start);
  return {
    state: LexerState.TEXT,
    tokens: [{ type: TokenType.EXTENSION, extension: '@acme/shout', kind: 'count', value: cursor.source.slice(start, end - 1), span: { start, end } }]
  };
};

/**
 * Parses a `@bang`: its keyword, then the token of its count. The node keeps the count in its data.
 */
export const parseBang: ExtensionParserFunction = (cursor, _parseNode, token): ExtensionNode => {
  // consume the keyword
  cursor.advance();
  const count = cursor.peek();
  if (count.type !== TokenType.EXTENSION || count.kind !== 'count') {
    throw new Error(SYNTAX_ERROR, { cause: token.span });
  }

  // consume the count
  cursor.advance();
  return {
    type: ASTNodeType.Extension,
    extension: token.extension,
    kind: token.kind,
    parameters: [],
    children: [],
    branches: [],
    data: { count: Number(count.value) },
    span: { start: token.span.start, end: count.span.end }
  };
};

/**
 * Type-checks a `@bang`: it reads nothing of the component, so it writes a comment only.
 */
export const typeCheckBang: ExtensionTypeCheckFunction = node => {
  if (!node.data['count']) {
    throw new Error('@bang writes at least one mark: write @bang 1; or more', { cause: node.span });
  }

  return [plain(`// @bang ${node.data['count']}`)];
};

/**
 * Generates the code of a `@bang` for the browser: a call of the helper of the extension, with the count.
 */
export const generateBang: ExtensionClientGeneratorFunction = async (node, parentNode, _index, _generatorContext, anchor) => ({
  code: [`_shoutBang(${parentNode}, context, ${node.data['count']}, ${anchor});`]
});

/**
 * Generates the code of a `@bang` for the server: the marks, written as they are.
 */
export const generateServerBang: ServerExtensionFunction = node => ({
  pieces: [{ html: '!'.repeat(node.data['count'] as number) }]
});
