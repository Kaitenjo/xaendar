import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import { Lexer } from '../../lexer/lexer';
import { TokenType } from '../../types/token-type.enum';
import type { Token } from '../../types/token.type';
import type { TagOpenNameToken } from '../../types/tokens/tag-open-name-token.type';

/**
 * Lists the names of the attributes of the opening tag holding an offset of a template, as they are written: the ones
 * written before the offset, and the ones after it when the template can be read up to the end of the tag. The one being
 * written at the offset (its name started and not ended) is not among them.
 *
 * The template may not compile (e.g. while the user is typing): the tokens it can be lexed into are read.
 *
 * @example
 * getTagAttributes('<a href="x" ti rel="y">', 14);   // ['href', 'rel']
 *
 * @param source - The source of the template.
 * @param offset - The offset in the template.
 * @param registry - The extensions, whose keywords and lexer states the template may use.
 * @returns The names in the order they are written, none when the offset is not in an opening tag.
 */
export function getTagAttributes(source: string, offset: number, registry?: ExtensionRegistry): string[] {
  const before = new Lexer(source.slice(0, offset), registry).tokenizeTolerant().tokens;
  const tag = before.findLastIndex(({ type }) => type === TokenType.TAG_OPEN_NAME);
  if (tag === -1) {
    return [];
  }

  // The tokens of a name being written, which the template cut at the offset leaves unfinished, are missing from the first
  // lexing: the whole template gives the ones after the offset, and the tag it starts is the one found (the same text up to
  // the offset is lexed the same)
  const all = new Lexer(source, registry).tokenizeTolerant().tokens;
  const { start } = (before[tag] as TagOpenNameToken).span;
  return readNames(all, all.findIndex(token => token.type === TokenType.TAG_OPEN_NAME && token.span.start === start), offset);
}

/**
 * Reads the names of the attributes of the tag whose name is at an index, up to the end of the tag.
 *
 * @param tokens - The tokens of the template.
 * @param tag - The index of the token of the tag name.
 * @param offset - The offset of the cursor, whose attribute is left out.
 * @returns The names.
 */
function readNames(tokens: readonly Token[], tag: number, offset: number): string[] {
  const names = new Array<string>();
  for (let i = tag + 1; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === TokenType.TAG_OPEN_END || token.type === TokenType.TAG_SELF_CLOSE || token.type === TokenType.TAG_OPEN_NAME || token.type === TokenType.TAG_CLOSE_NAME) {
      break;
    }

    // The span of a name takes the `="` opening its value
    if (token.type === TokenType.ATTRIBUTE && !(token.span.start < offset && offset <= token.span.end)) {
      names.push(token.parts[0]);
    }
  }

  return names;
}
