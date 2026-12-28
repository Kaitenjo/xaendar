import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import { isVoidElement } from '@xaendar/internals';
import { Lexer } from '../../lexer/lexer';
import type { ContentTemplateContext } from '../../types/content-template-context.type';
import type { OpenElement } from '../../types/open-element.type';
import { TokenType } from '../../types/token-type.enum';
import type { AttributeValueToken } from '../../types/tokens/attribute-value-token.type';
import { IDENTIFIER } from '../chars/chars.utils';

/**
 * Matches a `<template>` whose name is being written at the end of a text: the tag, its whitespace, then the part of
 * the name written so far, if any.
 */
const TEMPLATE_NAME_RE = new RegExp(`<template\\s+(${IDENTIFIER})?$`, 'u');

/**
 * Tells whether the name of a template is being written at an offset of a template, on a `<template>` inside an
 * element, by lexing the template up to the tag: the template may not compile (e.g. while the user is typing), as long
 * as it can be lexed up to the tag.
 *
 * @example
 * getContentTemplateContext('<my-list><template ro', 21); // { tagName: 'my-list', is: undefined, span: { start: 19, end: 21 } }
 *
 * @param source - The source of the template.
 * @param offset - The offset in the template.
 * @param registry - The extensions, whose keywords and lexer states the template may use.
 * @returns The element the template is given to, `undefined` if the offset is not on the name of a `<template>` or
 *   the `<template>` is in no element.
 */
export function getContentTemplateContext(source: string, offset: number, registry?: ExtensionRegistry): ContentTemplateContext | undefined {
  const before = source.slice(0, offset);
  const match = TEMPLATE_NAME_RE.exec(before);
  if (!match) {
    return undefined;
  }

  // The text before the cursor may end inside the construct being written: read it as far as it goes
  const { tokens, error } = new Lexer(before.slice(0, match.index), registry).tokenizeTolerant();
  if (error) {
    return undefined;
  }

  const parent = findOpenElement(tokens);
  const name = match[1] ?? '';
  return parent && { tagName: parent[0], is: parent[1], span: { start: offset - name.length, end: offset } };
}

/**
 * Finds the innermost element the tokens of a template leave open: opened, neither closed nor void nor self-closing.
 *
 * @param tokens - The tokens.
 * @returns The element, `undefined` when none is open.
 */
function findOpenElement(tokens: ReturnType<Lexer['tokenize']>): OpenElement | undefined {
  const open = new Array<OpenElement>();
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    switch (token.type) {
      case TokenType.TAG_OPEN_NAME:
        open.push([token.parts[0], undefined]);
        break;

      case TokenType.ATTRIBUTE:
        if (token.parts[0] === 'is' && tokens[i + 1]?.type === TokenType.ATTRIBUTE_VALUE && open.length) {
          open[open.length - 1][1] = (tokens[i + 1] as AttributeValueToken).parts[0];
        }

        break;

      case TokenType.TAG_SELF_CLOSE:
        open.pop();
        break;

      case TokenType.TAG_OPEN_END:
        if (open.length && isVoidElement(open[open.length - 1][0])) {
          open.pop();
        }

        break;

      case TokenType.TAG_CLOSE_NAME:
        closeElement(open, token.parts[0]);
        break;
    }
  }

  return open.at(-1);
}

/**
 * Closes the innermost open element of a tag name, and the ones opened inside it, left unclosed.
 *
 * @param open - The open elements, the innermost last, emptied in place.
 * @param tagName - The tag name of the closing tag.
 */
function closeElement(open: OpenElement[], tagName: string): void {
  const index = open.findLastIndex(([name]) => name === tagName);
  if (index !== -1) {
    open.length = index;
  }
}
