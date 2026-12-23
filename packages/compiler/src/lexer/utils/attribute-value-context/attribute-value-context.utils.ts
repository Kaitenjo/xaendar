import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import { Lexer } from '../../lexer/lexer';
import type { AttributeValueContext } from '../../types/attribute-value-context.type';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';

/**
 * The characters an attribute name cannot hold, which end the name written right before the `="` of its value.
 */
const NAME_END = /[\s(){}"'=<>/@*[\]]/;

/**
 * Tells whether the value of an attribute is being written at an offset of a template, between the double quotes that
 * open it and the ones closing it, by lexing the template up to the attribute: the template may not compile (e.g. while the
 * user is typing), as long as it can be lexed up to there. An event, a two-way binding, a binding of a directive and the
 * attributes of a `<template>` declaring a template are not read.
 *
 * @example
 * getAttributeValueContext('<h1 i18n="mea', 13);   // { tagName: 'h1', attribute: 'i18n', span: { start: 10, end: 13 } }
 *
 * @param source - The source of the template.
 * @param offset - The offset in the template.
 * @param registry - The extensions, whose keywords and lexer states the template may use.
 * @returns The attribute being written, `undefined` if the offset is not in the value of an attribute of an opening tag.
 */
export function getAttributeValueContext(source: string, offset: number, registry?: ExtensionRegistry): AttributeValueContext | undefined {
  const before = source.slice(0, offset);
  // Scans the text backwards, in linear time: the value runs from the last `="` and holds no other quote
  const quote = before.lastIndexOf('="');
  if (quote === -1 || before.includes('"', quote + 2)) {
    return undefined;
  }

  let start = quote;
  while (start > 0 && !NAME_END.test(before[start - 1])) {
    start--;
  }

  if (start === quote || start === 0 || !/\s/.test(before[start - 1])) {
    return undefined;
  }

  const lexer = new Lexer(before.slice(0, start), registry);
  const { tokens, error } = lexer.tokenizeTolerant();
  // At the name of an attribute of the opening tag of an element, not of a directive, a conditional binding or a template
  if (error || lexer.state !== LexerState.TAG_BODY) {
    return undefined;
  }

  const tag = tokens.findLast(token => token.type === TokenType.TAG_OPEN_NAME || token.type === TokenType.TEMPLATE_DECLARATION)!;
  return tag.type === TokenType.TAG_OPEN_NAME ? { tagName: tag.parts[0], attribute: before.slice(start, quote), span: { start: quote + 2, end: offset } } : undefined;
}
