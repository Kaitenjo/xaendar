import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import { Lexer } from '../../lexer/lexer';
import type { LexerStateName } from '../../types/lexer-state-name.type';
import type { BindingContext } from '../../types/binding-context.type';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import type { AttributeValueToken } from '../../types/tokens/attribute-value-token.type';
import type { DirectiveToken } from '../../types/tokens/directive-token.type';
import type { StructuralDirectiveToken } from '../../types/tokens/structural-directive-token.type';
import type { TagOpenNameToken } from '../../types/tokens/tag-open-name-token.type';
import type { TemplateDeclarationToken } from '../../types/tokens/template-declaration-token.type';

/**
 * The characters an attribute or event name cannot hold, which end the part of a name written right before an offset.
 */
const NAME_END = /[\s(){}"'=<>/@*]/;

/**
 * Tells where a binding is being written at an offset of a template, by lexing the template up to it: the template
 * may not compile (e.g. while the user is typing), as long as it can be lexed up to the offset.
 *
 * @example
 * getBindingContext('<my-child la', 12);              // { kind: 'attribute', tagName: 'my-child', directive: undefined, span: { start: 10, end: 12 } }
 * getBindingContext('<my-child @@tooltip((sh', 23);  // { kind: 'event', tagName: 'my-child', directive: 'tooltip', span: { start: 21, end: 23 } }
 * getBindingContext('<my-child [(va', 14);           // { kind: 'twoWay', tagName: 'my-child', directive: undefined, span: { start: 12, end: 14 } }
 * getBindingContext('<a is="x-link" la', 17);         // { kind: 'attribute', tagName: 'a', is: 'x-link', directive: undefined, span: { start: 15, end: 17 } }
 *
 * @param source - The source of the template.
 * @param offset - The offset in the template.
 * @param registry - The extensions, whose keywords and lexer states the template may use.
 * @returns The binding being written, `undefined` if the offset is not on the name of an attribute or event of an opening tag,
 *   or the tag is a `<template>` declaring a template, whose attributes describe it to the component reading it.
 */
export function getBindingContext(source: string, offset: number, registry?: ExtensionRegistry): BindingContext | undefined {
  const before = source.slice(0, offset);
  const start = findNameStart(before);
  /*
    A name starts after a space, a `(` or a `{`: checked first, as it is cheaper than lexing. The attribute state is
    also left open by its `=` or by the quote opening its value, the event state by its `)`
  */
  if (!/[\s({]/.test(before[start - 1])) {
    return undefined;
  }

  const lexer = new Lexer(before, registry);
  // The text before the cursor may end inside the construct being written: read it as far as it goes
  const { tokens, error } = lexer.tokenizeTolerant();
  if (error) {
    return undefined;
  }

  const state = getBindingKind(lexer.state);
  if (!state) {
    return undefined;
  }

  // The name of a two-way binding follows its `[(`
  const kind = state === 'attribute' && before.endsWith('[(', start) ? 'twoWay' : state;

  // A <template> declaring a template takes only static attributes, no binding: a standard <template> takes any
  const tag = tokens.findLast((token): token is TagOpenNameToken | TemplateDeclarationToken => token.type === TokenType.TAG_OPEN_NAME || token.type === TokenType.TEMPLATE_DECLARATION)!;
  if (tag.type === TokenType.TEMPLATE_DECLARATION) {
    return undefined;
  }

  const tagName = tag.parts[0];

  const inDirective = lexer.history.some(state => state === LexerState.DIRECTIVE || state === LexerState.STRUCTURAL_DIRECTIVE);
  const directive = inDirective
    ? tokens.findLast((token): token is DirectiveToken | StructuralDirectiveToken => token.type === TokenType.DIRECTIVE || token.type === TokenType.STRUCTURAL_DIRECTIVE)!.parts[0]
    : undefined;

  return { kind, tagName, is: readIs(tokens, tokens.lastIndexOf(tag)), directive, span: { start, end: offset } };
}

/**
 * Finds where the part of a name written at the end of a text starts: after the last character a name cannot hold.
 *
 * N.B. It scans the text backwards, in linear time: the regular expression `/[^\s(){}"'=<>/@*]*$/` it replaces tried
 * every offset, quadratic in a long run of name characters (80,000 took 11 s), and the editor runs it on every
 * completion. Do not match it with an unanchored regular expression.
 *
 * @param text - The text, up to the offset.
 * @returns The offset of the first character of the name, the length of the text when it ends with no name.
 */
function findNameStart(text: string): number {
  let start = text.length;
  while (start > 0 && !NAME_END.test(text[start - 1])) {
    start--;
  }

  return start;
}

/**
 * Tells which name the lexer is expecting or reading in a state.
 *
 * @param state - The state the lexer ended in.
 * @returns The kind of the name, `undefined` if the state is not on a binding name.
 */
function getBindingKind(state: LexerStateName): Exclude<BindingContext['kind'], 'twoWay'> | undefined {
  switch (state) {
    case LexerState.TAG_BODY:
    case LexerState.DIRECTIVE_BODY:
    case LexerState.CONDITIONAL_BINDING_BODY:
    case LexerState.ATTRIBUTE:
      return 'attribute';

    case LexerState.EVENT:
      return 'event';

    default:
      return undefined;
  }
}

/**
 * Reads the static `is` attribute written after the tag name of an opening tag, the selector of a customized built-in
 * element.
 *
 * @param tokens - The tokens of the template up to the binding.
 * @param tag - The index of the token of the tag name.
 * @returns The selector, `undefined` when the tag has no static `is` up to the binding.
 */
function readIs(tokens: ReturnType<Lexer['tokenize']>, tag: number): string | undefined {
  for (let i = tag + 1; i < tokens.length - 1; i++) {
    const token = tokens[i];
    if (token.type === TokenType.ATTRIBUTE && token.parts[0] === 'is' && tokens[i + 1].type === TokenType.ATTRIBUTE_VALUE) {
      return (tokens[i + 1] as AttributeValueToken).parts[0];
    }
  }

  return undefined;
}
