import { _SERVER_STYLE_ATTRIBUTE } from '@xaendar/core';
import { escapeRawText, parseStyleDeclarations } from '@xaendar/internals';
import type { ServerOutput } from '../../types/server-output.type';
import type { ServerStyles } from '../../types/server-styles.type';
import { writeNonceAttribute } from '../escape/escape.util';

/**
 * The name of a property a rule declares: a custom property, or one of CSS, with its vendor prefix if any.
 */
const PROPERTY_NAME = /^(?:--[\w-]+|-?[a-z_][\w-]*)$/i;

/**
 * The selectors the selector of a rule holds besides the attribute of its elements, which raise its specificity to the
 * one of five IDs: no element matches them, since an element has a single ID.
 *
 * N.B. The rule stands for the `style` attribute of its elements, which wins over every selector of the stylesheets:
 * `:is()` takes the specificity of its most specific selector, so that the rule wins over every selector with fewer IDs,
 * as `.card .title` of the stylesheet of a component, which would win over the attribute alone, and a `style` attribute
 * would not lose to. Do not write the rule with the attribute alone, nor with `!important`, which would win over the
 * animations and the `!important` of the stylesheets, as the `style` attribute does not.
 */
const NEVER_MATCHING = '#a#b#c#d#e';

/**
 * A hexadecimal digit, of an escape of CSS.
 */
const HEX_DIGIT = /^[0-9a-f]$/i;

/**
 * The character an escape of CSS writing the code of no character stands for: U+FFFD.
 */
const REPLACEMENT_CHARACTER = String.fromCharCode(0xfffd);

/**
 * A character of ASCII that can be part of a name of CSS: a letter, a digit, `-` or `_`.
 */
const NAME_CHARACTER = /^[\w-]$/;

/**
 * A code unit outside ASCII that can be part of a name of CSS: a non-ASCII ident code point of CSS Syntax, a surrogate
 * standing for a code point past U+FFFF, all of which are.
 *
 * N.B. Deliberate: CSS Syntax took any character outside ASCII before, and older browsers still do. `×url(` is then a
 * function for one, a delimiter followed by a URL for the other: the name ends there, so that a value is kept only when
 * both readings stay in the declaration (a URL without quotes ends at the `)` a function would end at). Do not take
 * every character outside ASCII again.
 */
const NON_ASCII_NAME_CHARACTER = /^(?:\u200C|\u200D|[\u00B7\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u037D\u037F-\u1FFF\u203F\u2040\u2070-\u218F\u2C00-\u2FEF\u3001-\uDFFF\uF900-\uFDCF\uFDF0-\uFFFD])$/;

/**
 * Moves the inline style of an element into the rules of its tree, as the block of declarations of a rule: the index of
 * the rule, which the element holds in its `data-xd-style` attribute in place of its `style` attribute. The elements
 * with the same declarations share a rule.
 *
 * @param styles - The inline styles of the tree.
 * @param text - The text of the `style` attribute of the element.
 * @returns The index of the rule, `undefined` when the attribute holds no declaration that can be moved.
 */
export function addStyleRule(styles: ServerStyles, text: string): number | undefined {
  const block = toDeclarationBlock(text);
  if (block === undefined) {
    return undefined;
  }

  const { blocks } = styles;
  const index = blocks?.get(block);
  if (index !== undefined) {
    return index;
  }

  const added = blocks ? blocks.size : 0;
  blocks ? blocks.set(block, added) : styles.blocks = new Map([[block, added]]);
  return added;
}

/**
 * Writes the `<style>` of a tree, holding the rules of the inline styles of its elements, with the nonce of the
 * `Content-Security-Policy` of the response. The one of a page, written right before its root in a document that may
 * hold other roots, each numbering its rules from 0, holds a mark of its rules (see {@link markOf}) and matches only the
 * element right after a `<style>` holding it: the rules of a root never style another.
 *
 * @param styles - The inline styles of the tree.
 * @param nonce - The nonce, if any.
 * @param page - Whether the tree is the page around a root, whose `<style>` is in the document.
 * @returns The `<style>`, an empty string when no element of the tree has an inline style.
 */
export function writeStyleElement(styles: ServerStyles, nonce: string | undefined, page?: boolean): string {
  const { blocks } = styles;
  if (!blocks?.size) {
    return '';
  }

  const mark = page ? markOf(blocks.keys()) : '';
  const scope = page ? `style[${_SERVER_STYLE_ATTRIBUTE}="${mark}"]+` : '';
  let css = '';
  for (const [block, index] of blocks) {
    css = `${css}${scope}:is([${_SERVER_STYLE_ATTRIBUTE}="${index}"],${NEVER_MATCHING}){${block}}`;
  }

  return `<style ${_SERVER_STYLE_ATTRIBUTE}="${mark}"${writeNonceAttribute(nonce)}>${escapeRawText(css, 'style')}</style>`;
}

/**
 * Gives the mark of the rules of a page (see {@link writeStyleElement}): a hash of their declarations (FNV-1a), the same
 * for the same rules, so the HTML of a page stays the same at each render; two roots holding the same mark hold the same
 * rules, and style their elements alike.
 *
 * @param blocks - The blocks of declarations of the rules, in their order.
 * @returns The mark: letters and digits.
 */
function markOf(blocks: Iterable<string>): string {
  let hash = 0x811c9dc5;
  for (const block of blocks) {
    // A brace after each block, as in the rules
    const text = `${block}}`;
    for (let i = 0; i < text.length; i++) {
      hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    }
  }

  return `p${(hash >>> 0).toString(36)}`;
}

/**
 * Writes the `<style>` of a declarative shadow root once its content is rendered (see {@link writeStyleElement}): at
 * once, or, while a part of the content rendered later is pending, the promise of it, which settles once every part has,
 * since their elements add rules too.
 *
 * @param content - The output of the content of the shadow root.
 * @param styles - The inline styles of the shadow root.
 * @param nonce - The nonce of the `Content-Security-Policy` of the response, if any.
 * @returns The `<style>`, or the promise of the output holding it.
 */
export function writeShadowStyles(content: ServerOutput, styles: ServerStyles, nonce: string | undefined): string | Promise<ServerOutput> {
  return content.some(part => typeof part !== 'string')
    ? settle(content).then(() => [writeStyleElement(styles, nonce)])
    : writeStyleElement(styles, nonce);
}

/**
 * Waits for the parts of an output rendered later, and for the ones of their own output, all at once: a part waited
 * for after another would have no handler while the other is pending, and its rejection would end Node.
 *
 * @param output - The output.
 * @returns A promise resolving once every part is rendered, rejected as soon as one is.
 */
async function settle(output: ServerOutput): Promise<void> {
  const parts = new Array<Promise<void>>();
  for (let i = 0; i < output.length; i++) {
    const part = output[i];
    if (typeof part !== 'string') {
      parts.push(part.then(settle));
    }
  }

  await Promise.all(parts);
}

/**
 * Writes the declarations of the text of a `style` attribute as the block of a rule, each one whose name is a property
 * and whose value stays inside its declaration, with its `!important` (see {@link staysInDeclaration}).
 *
 * @param text - The text of the attribute.
 * @returns The block, without its braces, `undefined` when no declaration is kept.
 */
function toDeclarationBlock(text: string): string | undefined {
  const declarations = parseStyleDeclarations(text);
  let block: string | undefined;
  if (declarations?.length) {
    for (let i = 0; i < declarations.length; i += 2) {
      const name = declarations[i];
      const value = declarations[i + 1];
      if (PROPERTY_NAME.test(name) && staysInDeclaration(value)) {
        block = block ? `${block} ${name}: ${value};` : `${name}: ${value};`;
      }
    }
  }

  return block;
}

/**
 * Tells whether a value, written into the block of a rule, stays inside its declaration: no `;` outside parentheses
 * and brackets ends it, no brace ends the block, no comment takes in what follows, no string, parenthesis or bracket is
 * left open, no backslash escapes what follows the value or ends a line, and every URL without quotes is one CSS reads
 * up to its own `)` (see {@link findUrlEnd}). A `style` attribute holds its declarations alone, so a value it keeps can
 * still end the rule of a stylesheet and add others.
 *
 * N.B. A value bound to the style of an element may come from a user, and written into the `<style>` of the page it
 * would style any element, of the page or of the shadow root, in place of its own, which its `style` attribute could
 * not: the value is left out, as the browser ignores it in the attribute. Do not write it as it is.
 *
 * @param value - The value.
 * @returns `true` when it stays inside its declaration.
 */
function staysInDeclaration(value: string): boolean {
  // The closing parentheses and brackets expected, the last one first
  let closing = '';
  let quote = '';
  // The name written right before the character, its escapes decoded, which makes a `(` open a URL when it is `url`
  let name = '';
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char === '\\') {
      // An escape takes the next character, which ends no line
      if (endsLine(value[i + 1])) {
        return false;
      }

      if (quote) {
        i++;
        continue;
      }

      const end = findEscapeEnd(value, i + 1);
      name = `${name}${decodeEscape(value.slice(i + 1, end))}`;
      i = end - 1;
    } else if (quote) {
      if (char === quote) {
        quote = '';
      } else if (endsLine(char)) {
        return false;
      }
    } else if (isNameCharacter(char)) {
      name = `${name}${char}`;
    } else if (char === '(' && name.toLowerCase() === 'url' && !opensQuotedUrl(value, i + 1)) {
      const end = findUrlEnd(value, i + 1);
      if (end === -1) {
        return false;
      }

      name = '';
      i = end;
    } else {
      // `#` and `@` start a hash or an at-keyword taking in the name that follows: `#url(` and `@url(` open no URL
      name = char === '#' || char === '@' ? char : '';
      switch (char) {
        case '"':
        case '\'':
          quote = char;
          break;

        case '(':
          closing = `${closing})`;
          break;

        case '[':
          closing = `${closing}]`;
          break;

        case ')':
        case ']':
          if (!closing.endsWith(char)) {
            return false;
          }

          closing = closing.slice(0, -1);
          break;

        case '{':
        case '}':
          return false;

        case ';':
          if (!closing) {
            return false;
          }
          break;

        case '/':
          if (value[i + 1] === '*') {
            return false;
          }
          break;
      }
    }
  }

  return !quote && !closing;
}

/**
 * Tells whether a character ends a line in CSS, which neither an escape nor a string may hold: the end of the value, a
 * line feed, a carriage return or a form feed.
 *
 * @param char - The character, `undefined` past the end of the value.
 * @returns `true` when it ends a line.
 */
function endsLine(char: string | undefined): boolean {
  return char === undefined || char === '\n' || char === '\r' || char === '\f';
}

/**
 * Finds the end of an escape of CSS, after its backslash: up to six hexadecimal digits with the white space following
 * them, a carriage return and a line feed counting as one, or a single character.
 *
 * @param value - The value.
 * @param start - The position after the backslash, of a character ending no line.
 * @returns The position after the escape.
 */
function findEscapeEnd(value: string, start: number): number {
  let end = start;
  while (end < value.length && end - start < 6 && HEX_DIGIT.test(value[end])) {
    end++;
  }

  if (end === start) {
    return start + 1;
  }

  if (value[end] === '\r' && value[end + 1] === '\n') {
    return end + 2;
  }

  return isCssWhitespace(value[end]) ? end + 1 : end;
}

/**
 * Decodes an escape of CSS (see {@link findEscapeEnd}), as the tokenizer does: the character of the code its
 * hexadecimal digits write, U+FFFD for a code no character has, or the character escaped.
 *
 * @param escape - The escape, without its backslash.
 * @returns The character.
 */
function decodeEscape(escape: string): string {
  if (!HEX_DIGIT.test(escape[0])) {
    return escape;
  }

  const code = parseInt(escape, 16);
  return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? REPLACEMENT_CHARACTER : String.fromCodePoint(code);
}

/**
 * Tells whether a character can be part of a name of CSS: a letter, a digit, `-`, `_`, or a character outside of
 * ASCII CSS Syntax counts as such (see {@link NON_ASCII_NAME_CHARACTER}).
 *
 * @param char - The character, a code unit.
 * @returns `true` for a character of a name.
 */
function isNameCharacter(char: string): boolean {
  return NAME_CHARACTER.test(char) || NON_ASCII_NAME_CHARACTER.test(char);
}

/**
 * Tells whether the URL `url(` opens holds its address between quotes, the first character after its white spaces
 * being one: CSS reads it as a function holding a string.
 *
 * @param value - The value.
 * @param start - The position after the `(`.
 * @returns `true` for a URL between quotes.
 */
function opensQuotedUrl(value: string, start: number): boolean {
  let i = start;
  while (isCssWhitespace(value[i])) {
    i++;
  }

  return value[i] === '"' || value[i] === '\'';
}

/**
 * Finds the `)` ending a URL without quotes, as the tokenizer of CSS reads it: its address up to the white spaces before
 * the `)`, if any. A quote, a `(`, a character that cannot be printed, an escape ending a line or a white space before
 * other characters make it a bad URL, which CSS ends at its next `)` whatever it is in, a string included.
 *
 * N.B. A bad URL is not read as the scanning of {@link staysInDeclaration} reads the rest of the value: in
 * `url(a'b);}*{color:red}x{y:'z)` CSS ends the URL at its first `)`, and the `}` ends the rule, while a string would
 * hold it. Such a value is left out. Do not let a URL without quotes hold a quote.
 *
 * @param value - The value.
 * @param start - The position after the `(`.
 * @returns The position of the `)`, `-1` for a bad URL or one left open.
 */
function findUrlEnd(value: string, start: number): number {
  let i = start;
  while (isCssWhitespace(value[i])) {
    i++;
  }

  for (; i < value.length; i++) {
    const char = value[i];
    switch (char) {
      case ')':
        return i;

      case '"':
      case '\'':
      case '(':
        return -1;

      case '\\':
        if (endsLine(value[i + 1])) {
          return -1;
        }

        i++;
        break;

      default:
        if (isNonPrintable(char.charCodeAt(0))) {
          return -1;
        }

        if (isCssWhitespace(char)) {
          while (isCssWhitespace(value[i])) {
            i++;
          }

          return value[i] === ')' ? i : -1;
        }
    }
  }

  return -1;
}

/**
 * Tells whether a character cannot be printed, which makes a URL without quotes holding it a bad URL: a control but the
 * white spaces (U+0000 to U+0008, U+000B, U+000E to U+001F), or DELETE.
 *
 * @param code - The code of the character.
 * @returns `true` for a character that cannot be printed.
 */
function isNonPrintable(code: number): boolean {
  return code <= 0x08 || code === 0x0b || (code >= 0x0e && code <= 0x1f) || code === 0x7f;
}

/**
 * Tells whether a character is a white space of CSS: a space, a tab, a line feed, a carriage return or a form feed.
 *
 * @param char - The character, `undefined` past the end of the value.
 * @returns `true` for a white space.
 */
function isCssWhitespace(char: string | undefined): boolean {
  return char === ' ' || char === '\t' || char === '\n' || char === '\r' || char === '\f';
}
