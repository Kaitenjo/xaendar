import type { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { TokenType } from '../../types/token-type.enum';
import type { Token } from '../../types/token.type';
import { IDENTIFIER } from '../chars/chars.utils';

/**
 * The start of the declaration of a template: a name directly followed by the parenthesis opening its parameters.
 */
const DECLARATION_START = new RegExp(`${IDENTIFIER}\\(`, 'uy');

/**
 * What the tokens emitted so far tell, for each list of tokens: how many were read, and whether the last opening tag
 * among them is a `<template>` declaring no template yet. The lexer only appends tokens, so each call reads only the ones
 * emitted since the previous one: walking back to the name of the tag at each item took a time growing with the square
 * of the items of a tag.
 */
const scans = new WeakMap<readonly Token[], { read: number, openTemplate: boolean }>();

/**
 * Tells whether the next item of the opening tag being lexed is the declaration of a template: the tag is a
 * `<template>` that declares none yet, e.g. after `<template ` but not after `<template row() `, and the item is a name
 * followed by its parameters, `row(item: Item)`. Any other item of a `<template>` is an attribute of a standard
 * `<template>` element, e.g. `id="row"`.
 *
 * @param tokens - The tokens emitted so far.
 * @param cursor - The lexer cursor, positioned before the item.
 * @returns `true` if the opening tag is a `<template>` without a declaration, and the item declares one.
 */
export function expectsTemplateDeclaration(tokens: readonly Token[], cursor: LexerCursor): boolean {
  let scan = scans.get(tokens);
  if (!scan || scan.read > tokens.length) {
    scan = { read: 0, openTemplate: false };
    scans.set(tokens, scan);
  }

  for (; scan.read < tokens.length; scan.read++) {
    const token = tokens[scan.read];
    switch (token.type) {
      case TokenType.TEMPLATE_DECLARATION:
        scan.openTemplate = false;
        break;

      case TokenType.TAG_OPEN_NAME:
        scan.openTemplate = token.parts[0] === 'template';
        break;
    }
  }

  return scan.openTemplate && cursor.peekMatch(DECLARATION_START);
}
