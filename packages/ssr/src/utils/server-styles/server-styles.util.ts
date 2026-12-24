import { _SERVER_STYLE_ATTRIBUTE } from '@xaendar/core';
import { escapeRawText, readStyleDeclarations, readStyleValue } from '@xaendar/internals';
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
 * element right after a `<style>` holding it: the rules of a root never style another. The one of a part of a streamed page
 * holds the number of the part, as the attributes of its elements do (see `ServerStyles.part`).
 *
 * @param styles - The inline styles of the tree.
 * @param nonce - The nonce, if any.
 * @param page - Whether the tree is the page around a root, whose `<style>` is in the document.
 * @returns The `<style>`, an empty string when no element of the tree has an inline style.
 */
export function writeStyleElement(styles: ServerStyles, nonce: string | undefined, page?: boolean): string {
  const { blocks, part } = styles;
  if (!blocks?.size) {
    return '';
  }

  const mark = page ? markOf(blocks.keys()) : part ?? '';
  const scope = page ? `style[${_SERVER_STYLE_ATTRIBUTE}="${mark}"]+` : '';
  let css = '';
  for (const [block, index] of blocks) {
    css = `${css}${scope}:is([${_SERVER_STYLE_ATTRIBUTE}="${toStyleAttribute(styles, index)}"],${NEVER_MATCHING}){${block}}`;
  }

  return `<style ${_SERVER_STYLE_ATTRIBUTE}="${mark}"${writeNonceAttribute(nonce)}>${escapeRawText(css, 'style')}</style>`;
}

/**
 * Gives the value of the `data-xd-style` attribute of an element: the index of its rule, after the number of the part of
 * a streamed page holding it, if any.
 *
 * @param styles - The inline styles of the tree.
 * @param index - The index of the rule.
 * @returns The value.
 */
export function toStyleAttribute({ part }: ServerStyles, index: number): string {
  return part === undefined ? `${index}` : `${part}.${index}`;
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
export async function settle(output: ServerOutput): Promise<void> {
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
 * and whose value stays inside its declaration, with its `!important` (see {@link staysInDeclaration}), in the order
 * they are written, a property declared twice included: the browser applies the one it reads, as from the attribute
 * (`height: 100vh; height: 100dvh` keeps a fallback).
 *
 * @param text - The text of the attribute.
 * @returns The block, without its braces, `undefined` when no declaration is kept.
 */
function toDeclarationBlock(text: string): string | undefined {
  const declarations = readStyleDeclarations(text);
  let block: string | undefined;
  if (declarations?.length) {
    for (let i = 0; i < declarations.length; i += 2) {
      const name = declarations[i];
      const value = declarations[i + 1];
      if (PROPERTY_NAME.test(name) && staysInDeclaration(name, value)) {
        block = block ? `${block} ${name}: ${value};` : `${name}: ${value};`;
      }
    }
  }

  return block;
}

/**
 * Tells whether a value, written into the block of a rule, stays inside its declaration: read back as it is (see
 * `readStyleValue`), no `;` ending it, no block, string or URL left open, no backslash escaping what follows it, and no
 * brace a browser could read as a rule. A `style` attribute holds its declarations alone, so a value it keeps can still
 * end the rule of a stylesheet and add others.
 *
 * N.B. A value bound to the style of an element may come from a user, and written into the `<style>` of the page it
 * would style any element, of the page or of the shadow root, in place of its own, which its `style` attribute could
 * not: the value is left out, as the browser ignores it in the attribute. Do not write it as it is.
 *
 * @param name - The name of the property.
 * @param value - The value, as `readStyleDeclarations` reads it.
 * @returns `true` when it stays inside its declaration.
 */
function staysInDeclaration(name: string, value: string): boolean {
  return readStyleValue(name, value, true) === value;
}
