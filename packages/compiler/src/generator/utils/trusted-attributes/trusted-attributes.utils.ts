/**
 * The attributes holding a document or the URL of a plugin, which a browser takes from a Trusted Types policy alone where
 * the `Content-Security-Policy` requires them, by the tag name of their element: every browser the `srcdoc` of an
 * `<iframe>`, Chromium the others.
 */
const TRUSTED_ATTRIBUTES: ReadonlyMap<string, readonly string[]> = new Map([
  ['embed', ['src']],
  ['iframe', ['srcdoc']],
  ['object', ['codebase', 'data']]
]);

/**
 * Tells whether the static value of an attribute has to be written through the Trusted Types policy of core (see
 * `_setTrustedProperty`): one of {@link TRUSTED_ATTRIBUTES}, or the code of an event (`onload`), on any element.
 *
 * @param tagName - The tag name of the element.
 * @param name - The name of the attribute.
 * @returns `true` for an attribute asking for a trusted value.
 */
export function isTrustedAttribute(tagName: string, name: string): boolean {
  const lowerCase = name.toLowerCase();
  return lowerCase.startsWith('on') || !!TRUSTED_ATTRIBUTES.get(tagName.toLowerCase())?.includes(lowerCase);
}
