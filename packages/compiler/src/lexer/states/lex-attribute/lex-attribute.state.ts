import { CR, DOUBLE_QUOTE, EQUAL_THEN, GREATER_THEN, LEFT_BRACE, LF, LPAREN, RIGHT_BRACE, RPAREN, SINGLE_QUOTE, SLASH, SPACE, TAB } from '../../../costants/chars.constant';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type';
import { LexerTransitionFunctionReturnType } from '../../types/transition-function/transition-function-return-type.type';
import { findClosing } from '../../utils/balanced-text/balanced-text.utils';
import { describeNameChar, isForbiddenNameChar } from '../../utils/chars/chars.utils';
import { CLASS_PREFIX, findClassNameEnd } from '../../utils/class-name/class-name.utils';
import { resolveTagBodyState } from '../../utils/tag-body-state/tag-body-state.utils';

/**
 * Consumes an attribute name and optional value from the current position,
 * transitioning back to TAG_BODY when a whitespace, `/`, or `>` is encountered.
 * If the attribute value is an interpolation, pushes the INTERPOLATION state.
 * The name of a class binding holds what the name of a class does (`class.w-1/2`, `class.[&>p]:mt-4`): see
 * `findClassNameEnd`.
 *
 * @param cursor - The lexer cursor positioned at the start of the attribute.
 * @param context - Unused lexer context.
 * @returns Transition result with the ATTRIBUTE token and next state.
 * @throws If a `{` stands where the name starts (`{...attrs}`, `{disabled}`), the attribute name is malformed or
 *   contains `(` (but the parentheses of the name of a two-way binding, `[(value)]`), a `)` is found outside of a
 *   directive, a `}` is found outside of a conditional binding, or the name holds a character no attribute name can hold
 *   (`isForbiddenNameChar`).
 */
export function lexAttribute(cursor: LexerCursor, context: LexerTransitionFunctionContext): LexerTransitionFunctionReturnType {
  let read = true;
  let attribute = '';
  let retVal!: LexerTransitionFunctionReturnType;

  if (cursor.peek() === LEFT_BRACE) {
    // The error marks the braces, or the opening one when nothing closes it
    const start = cursor.currentChar.index + 1;
    cursor.advance((findClosing(cursor.source, start) ?? start) - start + 1);
    throw new Error('An attribute is written with its name, name="{ … }": the ones of an object cannot be written together');
  }

  if (cursor.peekMatch(CLASS_PREFIX)) {
    const start = cursor.currentChar.index + 1;
    const end = findClassNameEnd(cursor.source, start + CLASS_PREFIX.length);
    cursor.advance(end - start);
    attribute = cursor.source.slice(start, end);
  }

  while (read) {
    switch (cursor.peek()) {
      /*
        Cover the cases where the attribute is applied without any value
        Ex:
        <input disabled />

        A tag can span multiple lines, so the attribute name can also be followed
        by a tab or a line break instead of a space.
      */
      case SPACE:
      case TAB:
      case LF:
      case CR:
        cursor.advance();
        read = false;
        retVal = {
          state: resolveTagBodyState(context.history.at(-1)),
          tokens: [{
            type: TokenType.ATTRIBUTE,
            parts: [attribute]
          }]
        }
        break;

      /*
        Cover cases where the attribute name is immediately followed by '>' or '/'
        without a separating space.
        Ex:
        <input disabled>
        <input disabled/>
      */
      case GREATER_THEN:
      case SLASH:
        read = false;
        retVal = {
          state: resolveTagBodyState(context.history.at(-1)),
          tokens: [{
            type: TokenType.ATTRIBUTE,
            parts: [attribute]
          }]
        }
        break;

      /*
        Cover cases where the attribute name is immediately followed by the ')'
        closing a directive, without a separating space.
        The ')' is left to the directive body, which closes the directive.
        Ex:
        <input @@myDirective(disabled) />

        Outside of a directive there is nothing for ')' to close.
        The ')' closing the name of a two-way binding, opened by its '[(', is part of the name.
        Ex:
        <x-counter [(value)]="count" />
      */
      case RPAREN:
        if (isOpenTwoWayBinding(attribute)) {
          cursor.advance();
          attribute = `${attribute}${cursor.currentChar.value}`;
          break;
        }

        if (resolveTagBodyState(context.history.at(-1)) !== LexerState.DIRECTIVE_BODY) {
          throw new Error('Unexpected \')\': there is no directive to close');
        }

        read = false;
        retVal = {
          state: LexerState.DIRECTIVE_BODY,
          tokens: [{
            type: TokenType.ATTRIBUTE,
            parts: [attribute]
          }]
        }
        break;

      /*
        Cover cases where the attribute name is immediately followed by the '}'
        closing a block of a conditional binding, without a separating space.
        The '}' is left to the conditional binding body, which closes the block.
        Ex:
        <input @if (isDisabled()) { disabled} />

        Outside of a conditional binding there is nothing for '}' to close.
      */
      case RIGHT_BRACE:
        if (resolveTagBodyState(context.history.at(-1)) !== LexerState.CONDITIONAL_BINDING_BODY) {
          throw new Error('Unexpected \'}\': there is no conditional binding to close');
        }

        read = false;
        retVal = {
          state: LexerState.CONDITIONAL_BINDING_BODY,
          tokens: [{
            type: TokenType.ATTRIBUTE,
            parts: [attribute]
          }]
        }
        break;

      /*
        '(' opens an event binding, so it cannot be part of an attribute name:
        it means the separating space before the event binding is missing.
        Ex:
        <input disabled(input)="onInput()" />

        Right after a '[' it opens the name of a two-way binding instead, part of the name.
        Ex:
        <x-counter [(value)]="count" />
      */
      case LPAREN:
        if (attribute === '[') {
          cursor.advance();
          attribute = `${attribute}${cursor.currentChar.value}`;
          break;
        }

        throw new Error('Unexpected \'(\' in attribute name: event bindings must be separated from the previous binding by a space');

      case EQUAL_THEN:
        /*
          Unlike event handler where we can simply throw error if eventName is
          followed by a space instead of "=", in the attributes the situation is 
          different.

          Attributes can have a name without any value
          e.g. <input disabled />
          
          So we cannot throw if an attribute is followed by a space instead of "="
          But we have to check if we find a "=" without a previous valid attribute name
          e.g. <input disabled ="false" />
        */
        if (!attribute) {
          throw new Error('Attribute cannot start with \'=\'');
        }

        cursor.advance();
        
        // If attribute has a value, it must start with double quotes
        if (cursor.peek() !== DOUBLE_QUOTE) {
          throw 'Attribute value must start with double quotes \'"\'';
        }

        // Consume '"'
        cursor.advance();
        read = false;
        const isInterpolatedValue = cursor.peekVerbatim() === LEFT_BRACE;

        retVal = {
          state: isInterpolatedValue ? LexerState.INTERPOLATION : LexerState.ATTRIBUTE_VALUE,
          /*
            This push is needed by
            - Interpolation Expression
            - Interpolation Literal

            When we go back to their calling state, we need to consume Double Quotes '"'
            if we arrived there from an Attribute Value state, otherwise we are arrived from 'tag body' (or others in the future) state.
            In the case of 'tag body', we do not need to consume the double quotes beacuse there are no surrounding quotes to handle.

            Example:
              <input class="{expression}" /> <-- We must consume Double Quotes

              <div>
                {expression}                 <-- We do not need to consume Double Quotes
              </div>

           */
          pushState: true,
          tokens: [{
            type: TokenType.ATTRIBUTE,
            parts: [attribute]
          }]
        }
        break;

      case DOUBLE_QUOTE:
      case SINGLE_QUOTE:
        if (!attribute) {
          throw new Error('Attribute cannot start with \' or \"');
        }

      // Break is missing on purpose: a quote after the start of the name is rejected by the default case

      default:
        if (isForbiddenNameChar(cursor.peek())) {
          throw new Error(`${describeNameChar(cursor.peek())} cannot be part of an attribute name`);
        }

        cursor.advance();
        attribute = `${attribute}${cursor.currentChar.value}`;
    }
  }

  return retVal;
}

/**
 * Tells whether the name of an attribute read so far is the one of a two-way binding whose `(` is not closed yet:
 * `[(value` in `[(value)]`.
 *
 * @param attribute - The name read so far.
 * @returns `true` if the name opens a two-way binding and holds no `)`.
 */
function isOpenTwoWayBinding(attribute: string): boolean {
  return attribute.startsWith('[(') && !attribute.includes(')');
}
