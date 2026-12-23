import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import { ExpressionScanner } from '../../../models/expression-scanner/expression-scanner.model';
import { Lexer } from '../../lexer/lexer';
import type { AttributeValueContext } from '../../types/attribute-value-context.type';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import type { DirectiveToken } from '../../types/tokens/directive-token.type';
import type { StructuralDirectiveToken } from '../../types/tokens/structural-directive-token.type';

/**
 * The characters an attribute name cannot hold, which end the name written right before the `="` of its value.
 */
const NAME_END = /[\s(){}"'=<>/@*[\]]/;

/**
 * Tells whether the value of an attribute is being written at an offset of a template, between the double quotes that
 * open it and the ones closing it, by lexing the template up to the attribute: the template may not compile (e.g. while the
 * user is typing), as long as it can be lexed up to there. An event, a two-way binding and the attributes of a `<template>`
 * declaring a template are not read.
 *
 * The attribute of a directive is read too, wherever its parentheses hold it (a branch of a conditional binding included):
 * the result names the directive. Its value may be an expression, in whose code nothing is read, but the text of a string the
 * expression is, or chooses between others, is a value being written as well (see `AttributeValueContext.quote`): a string in
 * a group (an argument of a call, a property) is not the value of the attribute.
 *
 * @example
 * getAttributeValueContext('<h1 i18n="mea', 13);           // { tagName: 'h1', attribute: 'i18n', span: { start: 10, end: 13 } }
 * getAttributeValueContext('<a @@link(to="/us', 17);       // { tagName: 'a', attribute: 'to', span: { start: 14, end: 17 }, directive: 'link' }
 * getAttributeValueContext('<a @@link(to="{ \'/us', 20);   // { tagName: 'a', attribute: 'to', span: { start: 17, end: 20 }, directive: 'link', quote: '\'' }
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

  if (start === quote || start === 0 || !/[\s({]/.test(before[start - 1])) {
    return undefined;
  }

  const lexer = new Lexer(before.slice(0, start), registry);
  const { tokens, error } = lexer.tokenizeTolerant();
  if (error) {
    return undefined;
  }

  const inDirective = (lexer.state === LexerState.DIRECTIVE_BODY || lexer.state === LexerState.CONDITIONAL_BINDING_BODY) && lexer.history.some(state => state === LexerState.DIRECTIVE || state === LexerState.STRUCTURAL_DIRECTIVE);
  // At the name of an attribute of the opening tag of an element or of a directive, not of a conditional binding of the element or of a template
  if (!inDirective && lexer.state !== LexerState.TAG_BODY) {
    return undefined;
  }

  const tag = tokens.findLast(token => token.type === TokenType.TAG_OPEN_NAME || token.type === TokenType.TEMPLATE_DECLARATION)!;
  if (tag.type !== TokenType.TAG_OPEN_NAME) {
    return undefined;
  }

  const context: AttributeValueContext = { tagName: tag.parts[0], attribute: before.slice(start, quote), span: { start: quote + 2, end: offset } };
  if (!inDirective) {
    return context;
  }

  const directive = tokens.findLast((token): token is DirectiveToken | StructuralDirectiveToken => token.type === TokenType.DIRECTIVE || token.type === TokenType.STRUCTURAL_DIRECTIVE)!.parts[0];
  if (before[quote + 2] !== '{') {
    return { ...context, directive };
  }

  const string = findOpenString(before.slice(quote + 3));
  return string && { ...context, directive, quote: string.quote, span: { start: quote + 3 + string.start, end: offset } };
}

/**
 * Finds the string a text of code ends in, when it is in no group: the expression is the string, or an operator chooses it.
 *
 * @param text - The text, from the start of the expression.
 * @returns The quote opening the string and the index of its first character, `undefined` when the text ends in no string, in
 *   one a group holds, or in the text of a template literal after a substitution, which is only a part of the value.
 */
function findOpenString(text: string): { quote: AttributeValueContext['quote'], start: number } | undefined {
  const scanner = new ExpressionScanner();
  let open: { quote: AttributeValueContext['quote'], start: number } | undefined;
  for (let i = 0; i < text.length; i++) {
    const opens = scanner.isTopLevel;
    scanner.read(text, i);
    if (scanner.isCode || scanner.isComment) {
      open = undefined;
    } else if (opens) {
      // At the top level a character leaving the code opens a string: a regular expression is closed in the text, or not read
      open = { quote: text[i] as AttributeValueContext['quote'], start: i + 1 };
    }
  }

  return open;
}
