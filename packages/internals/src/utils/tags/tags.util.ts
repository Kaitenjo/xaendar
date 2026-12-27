import { NOT_ALLOWED_TAGS } from '../../costants/not-alllowed-tags.constants';

/**
 * Matches the characters of a custom element name: a lowercase ASCII letter, then any number of `PCENChar` of the HTML
 * specification (lowercase ASCII letters, digits, `-`, `.`, `_` and most non-ASCII characters). The hyphen the name must
 * hold is looked for apart (see {@link isValidCustomElementName}).
 *
 * N.B. Deliberate: a literal, which a bundler drops where nothing uses it, as in the applications, and one run of
 * characters. Asking for the hyphen here too (`[…]*-[…]*`) tries again from each hyphen of a name that is not valid, in
 * a time that grows with the square of its length: a hostile template would stall the editor.
 *
 * @see https://html.spec.whatwg.org/multipage/custom-elements.html#valid-custom-element-name
 */
const CUSTOM_ELEMENT_NAME_CHARACTERS = /^[a-z][-.0-9_a-z\u00B7\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u037D\u037F-\u1FFF\u200C-\u200D\u203F-\u2040\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}]*$/u;

/**
 * The tags of the native elements accepting a shadow root (`attachShadow`), the custom elements apart: the only native
 * elements a customized built-in element renders a template into.
 *
 * @see https://dom.spec.whatwg.org/#dom-element-attachshadow
 */
const SHADOW_HOST_TAG_NAMES: ReadonlySet<string> = new Set(['article', 'aside', 'blockquote', 'body', 'div', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'main', 'nav', 'p', 'section', 'span']);

/**
 * Checks whether a given tag name is valid for use as a custom element name, with the rules of the HTML
 * specification. A valid custom element name must:
 * - start with a lowercase ASCII letter;
 * - contain a hyphen;
 * - contain only lowercase ASCII letters, digits, `.`, `_`, `-` and the non-ASCII characters the specification
 *   accepts (see {@link CUSTOM_ELEMENT_NAME_CHARACTERS}): no uppercase ASCII letter, whitespace or other ASCII symbol;
 * - not be a reserved tag name (see {@link isReservedTagName}).
 *
 * Native HTML tag names contain no hyphen, so the rules above already exclude them.
 *
 * @param tagName - The tag name to validate.
 * @param logErrors - Whether the reason a name is invalid is logged with `console.error`. Defaults to `true`.
 * @returns `true` if the tag name is a valid custom element name, `false` otherwise.
 */
export function isValidCustomElementName(tagName: string, logErrors = true): boolean {
  if (!tagName.includes('-') || !CUSTOM_ELEMENT_NAME_CHARACTERS.test(tagName)) {
    logErrors && console.error(`Tag <${tagName}> is not a valid custom element name. Custom element names must:
- start with a lowercase ASCII letter.
- contain a hyphen.
- not contain uppercase ASCII letters, whitespace, or ASCII symbols other than '-', '.' and '_'.
`);
    return false;
  }

  if (isReservedTagName(tagName)) {
    logErrors && console.error(`Tag <${tagName}> is a reserved tag name and cannot be used as a custom element name.
Reserved names are: 
- ${NOT_ALLOWED_TAGS.join('\n- ')}`);
    return false;
  }

  return true;
}

/**
 * Tells whether a native element accepts a shadow root, so that a customized built-in element extending it can render
 * a template (`extends` of `@WebComponent`): `div`, `section` and a few others do, `button`, `input`, `li` and most of
 * them do not.
 *
 * @param tagName - The tag name of the native element.
 * @returns `true` when the element accepts a shadow root.
 */
export function acceptsShadowRoot(tagName: string): boolean {
  return SHADOW_HOST_TAG_NAMES.has(tagName);
}

/**
 * Checks whether a tag name matches one of the patterns declaring the custom elements of other libraries,
 * where `*` stands for any sequence of characters (`sl-*` matches `sl-button` and `sl-icon-button`).
 * Any other character of a pattern matches itself.
 *
 * @param tagName - The tag name to check.
 * @param patterns - The patterns of the custom elements, e.g. `['sl-*', 'my-legacy-widget']`.
 * @returns `true` if the tag name matches at least one pattern, `false` otherwise.
 */
export function matchesCustomElementPattern(tagName: string, patterns: readonly string[]): boolean {
  for (let i = 0; i < patterns.length; i++) {
    if (matchesPattern(tagName, patterns[i])) {
      return true;
    }
  }

  return false;
}

/**
 * Tells whether a whole tag name matches a pattern of custom elements: it starts with what comes before the first `*`,
 * ends with what follows the last one, and holds between them the other parts in order, each looked for from the end of
 * the one before.
 *
 * N.B. Deliberate: never a regular expression. Each `*` would become a `.*`, tried again from every character for each
 * place of the one before: the `customElements` of a hostile project (`*-*-*-*-*-!`) would stall the editor.
 *
 * @param tagName - The tag name to check.
 * @param pattern - The pattern, where `*` stands for any sequence of characters.
 * @returns `true` if the tag name matches the pattern, `false` otherwise.
 */
function matchesPattern(tagName: string, pattern: string): boolean {
  const first = pattern.indexOf('*');
  if (first === -1) {
    return tagName === pattern;
  }

  const last = pattern.lastIndexOf('*');
  // Where the end of the pattern begins in the tag name: it cannot share characters with its beginning
  const end = tagName.length - (pattern.length - last - 1);
  if (end < first || !tagName.startsWith(pattern.slice(0, first)) || !tagName.endsWith(pattern.slice(last + 1))) {
    return false;
  }

  if (first === last) {
    return true;
  }

  const parts = pattern.slice(first + 1, last).split('*');
  let position = first;
  for (let i = 0; i < parts.length; i++) {
    const found = tagName.indexOf(parts[i], position);
    if (found === -1) {
      return false;
    }

    position = found + parts[i].length;
  }

  return position <= end;
}

/**
 * Checks if a tag name is reserved and cannot be used for a custom element.
 * 
 * Reserved names include certain HTML, SVG, or other names that are forbidden by the specification.
 * https://html.spec.whatwg.org/multipage/custom-elements.html#valid-custom-element-name
 * 
 * @param tagName - The tag name to check.
 * @returns `true` if the tag name is reserved, `false` otherwise.
 */
function isReservedTagName(tagName: string): boolean {
  return NOT_ALLOWED_TAGS.includes(tagName);
}