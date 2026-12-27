import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import type { ExtensionKeywordProposal } from '../../../extension/types/extension-keyword-proposal.type';
import type { ExtensionToken } from '../../types/tokens/extension-token.type';
import { Lexer } from '../../lexer/lexer';
import type { KeywordContext } from '../../types/keyword-context.type';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import type { Token } from '../../types/token.type';
import { isImportSeparator } from '../import-header/import-header.utils';

/**
 * What ends right before an offset when a keyword is being written: a `@`, then the part of the keyword written so far.
 */
const KEYWORD_START = /@[a-z]*$/;

/**
 * The blocks that may follow the one of a `@defer`, by the token of their keyword.
 */
const DEFER_BLOCKS: ReadonlyMap<TokenType, KeywordContext['keywords'][number]> = new Map([
  [TokenType.PLACEHOLDER, 'placeholder'],
  [TokenType.LOADING, 'loading'],
  [TokenType.ERROR, 'error']
]);

/**
 * The blocks that may follow the one of a block, in any order and once each, by the token of the keyword of the block:
 * the ones of a `@defer`, and the `@loading` and the `@error` of an `@await`.
 */
const FOLLOWING_BLOCKS: ReadonlyMap<TokenType, ReadonlyMap<TokenType, KeywordContext['keywords'][number]>> = new Map([
  [TokenType.DEFER, DEFER_BLOCKS],
  [TokenType.AWAIT, new Map([[TokenType.LOADING, 'loading'], [TokenType.ERROR, 'error']])]
]);

/**
 * Tells whether the keyword of a block is being written at an offset of a template, and which keywords can be written
 * there, by lexing the template up to the `@` starting it: the template may not compile (e.g. while the user is
 * typing), as long as it can be lexed up to there. The `@@` of a directive starts no keyword.
 *
 * @example
 * getKeywordContext('<p>a</p>\n@', 10);                // { keywords: ['if', 'for', 'switch', 'hydrate', 'client', 'try', 'defer', 'await', 'render', 'let'], span: { start: 9, end: 10 } }
 * getKeywordContext('@if (a) {\n}\n@el', 15);          // { keywords: ['if', 'for', 'switch', 'hydrate', 'client', 'try', 'defer', 'await', 'render', 'let', 'else', 'else if'], span: { start: 12, end: 15 } }
 * getKeywordContext('@switch (a) {\n  @', 16);         // { keywords: ['case', 'default'], span: { start: 15, end: 16 } }
 *
 * @param source - The source of the template.
 * @param offset - The offset in the template.
 * @param registry - The extensions, whose keywords and lexer states the template may use.
 * @returns The keyword being written, `undefined` if the offset is not on the keyword of a block.
 */
export function getKeywordContext(source: string, offset: number, registry?: ExtensionRegistry): KeywordContext | undefined {
  const before = source.slice(0, offset);
  const match = KEYWORD_START.exec(before);
  if (!match) {
    return undefined;
  }

  const start = offset - match[0].length;
  if (before[start - 1] === '@') {
    return undefined;
  }

  const { tokens, state, error } = new Lexer(before.slice(0, start), registry).tokenizeTolerant();
  if (error) {
    return undefined;
  }

  const span = { start, end: offset };
  let keywords: KeywordContext['keywords'][number][];
  switch (state) {
    // The content of the template
    case LexerState.TEXT:
      keywords = ['if', 'for', 'switch', 'hydrate', 'client', 'try', 'defer', 'await', 'render', 'let'];
      break;

    // The bindings of a tag, of a conditional binding or of a directive
    case LexerState.TAG_BODY:
    case LexerState.CONDITIONAL_BINDING_BODY:
    case LexerState.DIRECTIVE_BODY:
      keywords = ['if', 'switch'];
      break;

    default:
      return undefined;
  }

  const openBlock = findOpenBlock(tokens, tokens.length);
  if (openBlock !== -1 && getBlockKeyword(tokens, openBlock) === TokenType.SWITCH) {
    /*
      The `@default` of the `@switch` may be declared after the offset too: the template is read without the keyword
      being written, as far as it can be lexed
    */
    const template = new Lexer(`${before.slice(0, start)}${source.slice(offset)}`, registry).tokenizeTolerant();
    return { keywords: declaresDefault(template.tokens, openBlock) ? ['case'] : ['case', 'default'], span };
  }

  // Between the braces of a block of an extension that holds only its branches
  const inside = getBranchesContext(tokens, openBlock, registry);
  if (inside) {
    return inside.extensions.length || inside.keywords.length ? { keywords: inside.keywords, span, extensions: inside.extensions } : undefined;
  }

  switch (getClosedBlockKeyword(tokens)) {
    case TokenType.IF:
    case TokenType.ELSE_IF:
      keywords.push('else', 'else if');
      break;

    case TokenType.FOR:
      keywords.push('empty');
      break;

    case TokenType.CLIENT:
      keywords.push('placeholder');
      return { keywords, span, clientPlaceholder: true };

    // A @try must be followed by its @catch
    case TokenType.TRY:
      return { keywords: ['catch'], span };
  }

  // The blocks following a @defer or an @await, each one written once
  const following = getFollowingBlocks(tokens);
  if (following) {
    for (const [type, keyword] of following.blocks) {
      if (!following.written.has(type)) {
        keywords.push(keyword);
      }
    }
  }

  // The `@import` statements come before anything else: the text between them only holds their `;`
  if (state === LexerState.TEXT && tokens.every(token => token.type === TokenType.IMPORT || token.type === TokenType.IMPORT_PATH || (token.type === TokenType.TEXT && isImportSeparator(token.parts[0])))) {
    keywords.push('import');
  }

  const extensions = getExtensionKeywords(tokens, state === LexerState.TEXT, registry);
  return extensions?.length ? { keywords, span, extensions } : { keywords, span };
}

/**
 * Finds the keywords of the extensions that can be written at the end of the tokens: the ones of their blocks in the
 * content of a template or among the bindings of a tag, and the ones of their branches right after a block of the
 * extension, or after one of its branches.
 *
 * @param tokens - The tokens before the `@`.
 * @param content - Whether the offset is in the content of the template, not among the bindings of a tag.
 * @param registry - The extensions.
 * @returns The keywords, `undefined` without extensions.
 */
function getExtensionKeywords(tokens: readonly Token[], content: boolean, registry?: ExtensionRegistry): ExtensionKeywordProposal[] | undefined {
  if (!registry || registry.isEmpty) {
    return undefined;
  }

  const last = tokens.length - 1;
  const open = tokens[last]?.type === TokenType.BLOCK_CLOSE ? findOpenBlock(tokens, last) : -1;
  const keyword = open === -1 ? undefined : tokens[open - 1].type === TokenType.CONDITION ? tokens[open - 2] : tokens[open - 1];
  const after = new Set<string>();
  if (keyword?.type === TokenType.EXTENSION) {
    after.add(keyword.kind);
    for (const parent of registry.getBranchParents(keyword.extension, keyword.kind)) {
      after.add(parent);
    }
  }

  return registry.getEditorKeywords().filter(({ context }) => context === (content ? 'content' : 'binding') || typeof context === 'object' && 'after' in context && toKinds(context.after).some(kind => after.has(kind)));
}

/**
 * Finds the keywords that can be written between the braces of a block of an extension whose body is its branches (the
 * innermost open block of the tokens): the `case` of the compiler and the keywords of the extension the block declares
 * and has not written, but for the ones it repeats.
 *
 * @param tokens - The tokens before the `@`.
 * @param openBlock - The index of the BLOCK_OPEN token opening the innermost open block, `-1` if no block is open.
 * @param registry - The extensions.
 * @returns The keywords, `undefined` when the innermost open block is not a block of branches of an extension.
 */
function getBranchesContext(tokens: readonly Token[], openBlock: number, registry?: ExtensionRegistry): { keywords: KeywordContext['keywords'][number][], extensions: ExtensionKeywordProposal[] } | undefined {
  if (!registry || openBlock === -1) {
    return undefined;
  }

  const holder = tokens[openBlock - 1].type === TokenType.CONDITION ? tokens[openBlock - 2] : tokens[openBlock - 1];
  const block = holder.type === TokenType.EXTENSION && holder.role === 'block' ? registry.getBlock(holder.extension, holder.kind) : undefined;
  if (block?.body !== 'branches') {
    return undefined;
  }

  // The branches written directly in the block: the ones of the blocks nested in them are not its
  const written = new Set<string>();
  for (let i = openBlock + 1, depth = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === TokenType.BLOCK_OPEN) {
      depth++;
    } else if (token.type === TokenType.BLOCK_CLOSE) {
      depth--;
    } else if (!depth && (token.type === TokenType.CASE || token.type === TokenType.EXTENSION)) {
      written.add(token.type === TokenType.CASE ? 'case' : token.kind);
    }
  }

  const { extension, kind } = holder as ExtensionToken;
  const available = new Set(block.branches!.filter(({ keyword, kind = keyword, repeatable }) => repeatable || !written.has(kind)).map(({ keyword }) => keyword));
  return {
    keywords: available.has('case') ? ['case'] : [],
    extensions: registry.getEditorKeywords().filter(entry => entry.extension === extension && available.has(entry.keyword) && typeof entry.context === 'object' && 'inside' in entry.context && toKinds(entry.context.inside).includes(kind))
  };
}

/**
 * Lists the kinds an editor context names.
 *
 * @param kinds - One kind, or several.
 * @returns The kinds.
 */
function toKinds(kinds: string | readonly string[]): readonly string[] {
  return typeof kinds === 'string' ? [kinds] : kinds;
}

/**
 * Finds the innermost block open before a token.
 *
 * @param tokens - The tokens.
 * @param end - The index of the token, excluded.
 * @returns The index of the BLOCK_OPEN token opening the block, `-1` if no block is open.
 */
function findOpenBlock(tokens: readonly Token[], end: number): number {
  let depth = 0;
  for (let i = end - 1; i >= 0; i--) {
    switch (tokens[i].type) {
      case TokenType.BLOCK_CLOSE:
        depth++;
        break;

      case TokenType.BLOCK_OPEN:
        if (!depth) {
          return i;
        }

        depth--;
        break;
    }
  }

  return -1;
}

/**
 * Finds the keyword of the block the tokens end with. The lexer keeps no whitespace at the end of what it reads, so the
 * last token is the end of the block.
 *
 * N.B. The lexer reads a `}` after the `@default never;` of a tag whether or not a `@switch` is open
 * (`<div @default never; }`): a BLOCK_CLOSE token may close no block, here and in {@link getFollowingBlocks}.
 *
 * @param tokens - The tokens.
 * @returns The type of the token of the keyword, `undefined` if the tokens don't end with a block.
 */
function getClosedBlockKeyword(tokens: readonly Token[]): TokenType | undefined {
  const last = tokens.length - 1;
  const open = tokens[last]?.type === TokenType.BLOCK_CLOSE ? findOpenBlock(tokens, last) : -1;
  return open === -1 ? undefined : getBlockKeyword(tokens, open);
}

/**
 * Finds the blocks following the one of a `@defer` or of an `@await` written so far, when the tokens end with such a
 * block or with one of the blocks following it: the lexer keeps no whitespace before the keyword of a block going on with
 * another one, so each block ends right before the keyword of the next one.
 *
 * @param tokens - The tokens.
 * @returns The token of the keyword of the first block, the blocks that may follow it and the tokens of the keywords of
 *   the ones written, `undefined` if the tokens don't end with one.
 */
export function getFollowingBlocks(tokens: readonly Token[]): { keyword: TokenType, blocks: ReadonlyMap<TokenType, KeywordContext['keywords'][number]>, written: Set<TokenType> } | undefined {
  const written = new Set<TokenType>();
  for (let end = tokens.length - 1; tokens[end]?.type === TokenType.BLOCK_CLOSE;) {
    const open = findOpenBlock(tokens, end);
    if (open === -1) {
      return undefined;
    }

    const keyword = getBlockKeyword(tokens, open);
    const blocks = FOLLOWING_BLOCKS.get(keyword);
    if (blocks) {
      // A block that does not follow this one (the @placeholder of a @defer after an @await) ends no list of them
      for (const type of written) {
        if (!blocks.has(type)) {
          return undefined;
        }
      }

      return { keyword, blocks, written };
    }

    if (!DEFER_BLOCKS.has(keyword)) {
      return undefined;
    }

    written.add(keyword);
    end = tokens[open - 1].type === TokenType.CONDITION ? open - 3 : open - 2;
  }

  return undefined;
}

/**
 * Tells whether a block declares a `@default` branch among its direct children.
 *
 * @param tokens - The tokens.
 * @param openBlock - The index of the BLOCK_OPEN token opening the block.
 * @returns `true` if a DEFAULT token is declared in the block, outside of its nested blocks.
 */
function declaresDefault(tokens: readonly Token[], openBlock: number): boolean {
  let depth = 0;
  for (let i = openBlock + 1; i < tokens.length; i++) {
    switch (tokens[i].type) {
      case TokenType.BLOCK_OPEN:
        depth++;
        break;

      case TokenType.BLOCK_CLOSE:
        if (!depth) {
          return false;
        }

        depth--;
        break;

      case TokenType.DEFAULT:
        if (!depth) {
          return true;
        }
        break;
    }
  }

  return false;
}

/**
 * Finds the keyword of the block a token opens: the token before it, or before its condition.
 *
 * @param tokens - The tokens.
 * @param index - The index of the BLOCK_OPEN token.
 * @returns The type of the token of the keyword.
 */
function getBlockKeyword(tokens: readonly Token[], index: number): TokenType {
  const previous = tokens[index - 1];
  return (previous.type === TokenType.CONDITION ? tokens[index - 2] : previous).type;
}
