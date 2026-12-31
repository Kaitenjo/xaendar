import { _attributeValue } from '@xaendar/core';
import { escapeAttribute, escapeRawTextPiece, escapeText, splitClasses } from '@xaendar/internals';

/**
 * Escapes the value of an interpolation written as text, converted to a string as the browser converts it (see
 * {@link toText}).
 *
 * @param value - The value.
 * @returns The escaped text.
 * @throws A `TypeError` for a symbol, as a text node throws it.
 */
export function _escapeText(value: unknown): string {
  return escapeText(toText(value));
}

/**
 * Escapes the value of an attribute, converted to a string as the client converts it when it writes the attribute.
 *
 * @param value - The value.
 * @returns The escaped value.
 */
export function _escapeAttribute(value: unknown): string {
  return escapeAttribute(String(value));
}

/**
 * Writes an attribute bound by a template in a start tag, as the client renders it (see `_attributeValue`): left out
 * when the browser removes it (`null`, `undefined`, and `false` on an attribute that is neither `aria-*` nor
 * enumerated), and written with its text escaped otherwise.
 *
 * @param name - The name of the attribute.
 * @param value - The value.
 * @returns The attribute, preceded by a space, or an empty string.
 */
export function _ssrAttribute(name: string, value: unknown): string {
  const text = _attributeValue(name, value);
  return text === null ? '' : ` ${name}="${escapeAttribute(text)}"`;
}

/**
 * Writes the `class` or the `part` of a native element in a start tag, as the client writes it (see
 * `_setExpressionStyling`): the tokens of a string, each once, `null` and `undefined` holding none and any other value
 * converted to a string, then the ones toggled, which win over the string: present for a truthy value, absent for any
 * other, while `null` and `undefined` leave what the string says. Left out without tokens.
 *
 * @param name - The name of the attribute.
 * @param value - The string.
 * @param tokens - The tokens toggled, each once.
 * @param toggles - The value toggling each token.
 * @returns The attribute, preceded by a space, or an empty string.
 */
export function _ssrTokens(name: 'class' | 'part', value: unknown, tokens: readonly string[] = [], toggles: readonly unknown[] = []): string {
  const written = (value === null || value === undefined ? undefined : splitClasses(String(value))) ?? [];
  for (let i = 0; i < tokens.length; i++) {
    const toggle = toggles[i];
    const index = written.indexOf(tokens[i]);
    if (toggle) {
      index === -1 && written.push(tokens[i]);
    } else if (index !== -1 && toggle !== null && toggle !== undefined) {
      written.splice(index, 1);
    }
  }

  return written.length ? ` ${name}="${escapeAttribute(written.join(' '))}"` : '';
}

/**
 * Prepares the value of an interpolation written as the text of an element whose content the parser does not decode,
 * such as `<style>`: converted as the browser converts it (see {@link toText}), and written as it is, except for the
 * sequences that could end the element, alone or with the texts around it (`escapeRawTextPiece`).
 *
 * @param value - The value.
 * @param tagName - The tag name of the element.
 * @returns The text.
 * @throws A `TypeError` for a symbol, as a text node throws it.
 */
export function _escapeRawText(value: unknown, tagName: string): string {
  return escapeRawTextPiece(toText(value), tagName);
}

/**
 * Writes the nonce of the `Content-Security-Policy` of the response on the start tag of a `<script>` or of a
 * `<style>` the server writes, which a strict policy would block as any inline script or style.
 *
 * @param nonce - The nonce, if any.
 * @returns The attribute, preceded by a space, or an empty string without a nonce.
 */
export function writeNonceAttribute(nonce: string | undefined): string {
  return nonce ? ` nonce="${escapeAttribute(nonce)}"` : '';
}

/**
 * Converts the value of an interpolation to the text the browser renders for it: `null` and `undefined` are an empty
 * text, as `textContent` writes them, any other value its string, a symbol its description (`Symbol(id)`), as an
 * attribute writes it.
 *
 * @param value - The value.
 * @returns The text.
 */
function toText(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}
