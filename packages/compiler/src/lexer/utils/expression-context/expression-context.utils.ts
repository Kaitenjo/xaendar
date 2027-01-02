import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import { ExpressionScanner } from '../../../models/expression-scanner/expression-scanner.model';
import { Lexer } from '../../lexer/lexer';
import type { ExpressionContext } from '../../types/expression-context.type';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import { findClosing, findEnd } from '../balanced-text/balanced-text.utils';
import { isIdentifierChar } from '../chars/chars.utils';
import { outlineTemplate, writeEmptyBlock } from '../template-outline/template-outline.utils';
import { isTriggerExpression } from '../trigger-context/trigger-context.utils';

/**
 * The identifier written at the offset when no identifier is, read from the component like any unknown name, so
 * that the members of the component are proposed there.
 */
const PLACEHOLDER = '__xaendarCompletion__';

/**
 * The keywords whose parentheses hold no expression: the name of the error of a `@catch` and of an `@error`, the times
 * of a `@placeholder` and of a `@loading`.
 */
const WITHOUT_EXPRESSION: ReadonlySet<TokenType> = new Set([TokenType.CATCH, TokenType.ERROR, TokenType.PLACEHOLDER, TokenType.LOADING]);

/**
 * Tells where an expression is being written at an offset of a template, by lexing the template up to it, and closes
 * the expression there (see {@link ExpressionContext.source}): the template may not compile (e.g. while the user is
 * typing), as long as it can be lexed up to the offset. Nothing is being written in a string literal.
 *
 * @example
 * getExpressionContext('<b>{ ti</b>', 7);                  // { kind: 'interpolation', span: { start: 5, end: 7 }, source: '<b>{ ti }</b>' }
 * getExpressionContext('<b>{ ok ? ti</b>', 12);            // { kind: 'interpolation', span: { start: 10, end: 12 }, source: '<b>{ ok ? ti : undefined }</b>' }
 * getExpressionContext('<b (click)="">x</b>', 12);         // { kind: 'handler', span: { start: 12, end: 12 }, source: '<b (click)="__xaendarCompletion__($event)">x</b>' }
 * getExpressionContext('<b (click)="a.se">x</b>', 16);     // { kind: 'handler', span: { start: 14, end: 16 }, source: '<b (click)="a.se($event)">x</b>' }
 * getExpressionContext('<b (click)="pick()">x</b>', 17);   // { kind: 'argument', span: { start: 17, end: 17 }, source: '<b (click)="pick(__xaendarCompletion__, $event)">x</b>' }
 * getExpressionContext('@if (ok', 7);                      // { kind: 'condition', span: { start: 5, end: 7 }, source: '@if (ok) {}' }
 * getExpressionContext('@render row(it', 14);              // { kind: 'render', span: { start: 12, end: 14 }, source: '@render row(it)' }
 * getExpressionContext('@let a = it', 11);                 // { kind: 'let', span: { start: 9, end: 11 }, source: '@let a = it;' }
 *
 * @param source - The source of the template.
 * @param offset - The offset in the template.
 * @param registry - The extensions, whose keywords and lexer states the template may use.
 * @returns The expression being written, `undefined` if the offset is not in an interpolation, in the handler of an
 *   event, in the condition of `@if`, `@else if`, `@for` or `@switch`, in the values of a `@case`, in the resources of an
 *   `@await`, in the expression of the `when` of a `@defer` or of a `@hydrate` or in the arguments of one of their
 *   triggers, in the arguments of a `@render`, or in the value of a `@let`.
 */
export function getExpressionContext(source: string, offset: number, registry?: ExtensionRegistry): ExpressionContext | undefined {
  const before = source.slice(0, offset);
  const lexer = new Lexer(before, registry);
  // The text before the cursor may end inside the construct being written: read it as far as it goes
  const { tokens, error } = lexer.tokenizeTolerant();
  if (error) {
    return undefined;
  }

  const span = { start: findIdentifierStart(before), end: offset };
  // The identifier written, a placeholder when none is
  const identifier = before.slice(span.start) || PLACEHOLDER;
  // The `{` opening an interpolation, or the `(` opening a condition, follows the last token emitted
  const lastToken = tokens.findLast(token => token.type !== TokenType.EOF);

  /*
    Closes the expression, and the construct it is written in, as the kind of expression needs: `closer` follows the
    identifier, then either what follows the construct in the template, or `end`, what the construct still misses where
    nothing follows it
  */
  const toContext = (kind: ExpressionContext['kind'], closer: string, after: string, end = ''): ExpressionContext => {
    const outline = outlineTemplate(before.slice(0, span.start), tokens, registry);
    return {
      kind,
      span,
      source: `${before.slice(0, span.start)}${identifier}${closer}${after}`,
      outline: `${outline.text}${identifier}${closer}${end}${outline.closer}`
    };
  };

  switch (lexer.state) {
    case LexerState.INTERPOLATION: {
      const closed = closeExpression(source, before.indexOf('{', lastToken?.span.end ?? 0) + 1, offset, '}');
      return closed && toContext('interpolation', `${closed.closers} }`, closed.after, lastToken?.type === TokenType.ATTRIBUTE ? '"' : '');
    }

    case LexerState.FLOW_CONTROL_CONDITION:
    case LexerState.CASE_FLOW_CONTROL_CONDITION: {
      // The keyword (`@if`, `@else if`, `@for`, `@switch`, `@case`, `@await`) is the last token, the condition starts after its `(`
      const open = before.indexOf('(', lastToken!.span.end);
      // The condition of a `@for` starts with the name of its item, written before ` of ` (or the `;` of an iterable without item)
      const isForItem = lastToken!.type === TokenType.FOR && !/\sof\s|;/.test(before.slice(open + 1, span.start));
      // The triggers of a @defer and of a @hydrate are keywords: only the expression of a when, and the arguments of a trigger, are expressions
      const isTriggerKeyword = (lastToken!.type === TokenType.DEFER || lastToken!.type === TokenType.HYDRATE) && !isTriggerExpression(before.slice(open + 1, span.start));
      if (open === -1 || isForItem || isTriggerKeyword || WITHOUT_EXPRESSION.has(lastToken!.type)) {
        return undefined;
      }

      const closed = closeExpression(source, open + 1, offset, ')');
      if (!closed) {
        return undefined;
      }

      // The condition is followed by its block, empty when not written yet: a `@case` shares the one of the `@case` after it
      const { closers, after } = closed;
      const block = writeEmptyBlock(lastToken!, registry);
      return toContext('condition', `${closers})`, /^\s*(?:\{|@case\b)/.test(after) ? after : `${block}${after}`, block);
    }

    case LexerState.RENDER: {
      // The keyword `@render` is the last token, the arguments start after the `(` following the name of the template
      const open = before.indexOf('(', lastToken!.span.end);
      const closed = open === -1 ? undefined : closeExpression(source, open + 1, offset, ')');
      return closed && toContext('render', `${closed.closers})`, closed.after);
    }

    case LexerState.LET: {
      // The keyword `@let` is the last token, the value starts after the `=` following the name
      const equal = before.indexOf('=', lastToken!.span.end);
      const closed = equal === -1 ? undefined : closeExpression(source, equal + 1, offset, ';');
      return closed && toContext('let', `${closed.closers};`, closed.after);
    }

    case LexerState.EVENT_HANDLER:
    case LexerState.EVENT_PARAMETER: {
      // The handler is written between the double quotes after the event, up to the one closing it, if written yet: what follows the offset is dropped
      const handlerStart = tokens.findLast(token => token.type === TokenType.EVENT)!.span.end;
      const handlerEnd = source.indexOf('"', offset);
      // The arguments start after the `(` of the call left open, not written yet while the method is
      const call = findOpenCall(before, handlerStart);
      const isPath = call === undefined;
      const closed = closeExpression(source, isPath ? handlerStart : call + 1, offset, ')');
      if (!closed) {
        return undefined;
      }

      // What is left open in the path of the method is the key of a member (`handlers[kind]`), an expression as an argument is
      const { closers } = closed;
      return toContext(isPath && !closers ? 'handler' : 'argument', `${closers}${isPath ? '(' : ', '}$event)`, handlerEnd === -1 ? '' : source.slice(handlerEnd), '"');
    }

    default:
      return undefined;
  }
}

/**
 * Finds the call the handler of an event is left in: the calls and the keys before it, closed, are part of what it is
 * called on (`cart()`, `handlers[kind]`).
 *
 * @param text - The text, ending in the handler.
 * @param start - The offset the handler starts at.
 * @returns The offset of the `(` of the call, `undefined` when the text ends outside of any, or in a key.
 */
function findOpenCall(text: string, start: number): number | undefined {
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (char === '(' || char === '[') {
      const close = findClosing(text, i);
      if (close === undefined) {
        return char === '(' ? i : undefined;
      }

      i = close;
    }
  }

  return undefined;
}

/**
 * Finds where the part of an identifier a text ends with starts.
 *
 * N.B. Deliberate, for speed: a loop, not a regular expression. The one anchored at the end of the text (`/[\w$]*$/`)
 * read every run of identifier characters again from each of its characters, quadratic for a long one written before
 * the offset (seconds at every completion request for 40,000 of them).
 *
 * @param text - The text.
 * @returns The offset of the first of the identifier characters the text ends with, its length when it ends with none.
 */
function findIdentifierStart(text: string): number {
  let start = text.length;
  while (start > 0 && isIdentifierChar(text.charCodeAt(start - 1))) {
    start--;
  }

  return start;
}

/**
 * Closes an expression at an offset: the groups, the template literals and the conditional operators open there are
 * closed, and the expression written after the offset is dropped up to the character ending it, if any (see `findEnd`).
 *
 * @param source - The source of the template.
 * @param start - The offset the expression starts at.
 * @param offset - The offset the expression is closed at.
 * @param terminator - The character ending the expression: the `}` of an interpolation, the `)` of a condition or of the
 *   call of an event, the `;` ending the value of a `@let`.
 * @returns What closes the expression at the offset (see `ExpressionScanner.closers`), and the template after the
 *   character ending the expression (after the offset when none does), `undefined` if the offset is in a string or in the
 *   text of a template literal, where nothing is being written.
 */
function closeExpression(source: string, start: number, offset: number, terminator: string): { closers: string, after: string } | undefined {
  const scanner = new ExpressionScanner();
  findEnd(source, start, terminator, scanner, offset);
  if (!scanner.isCode) {
    return undefined;
  }

  const { closers } = scanner;
  const end = findEnd(source, offset, terminator, scanner);
  return { closers, after: end === undefined ? source.slice(offset) : source.slice(end + 1) };
}
