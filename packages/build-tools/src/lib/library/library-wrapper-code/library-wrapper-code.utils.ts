import type { CustomElementsManifestDocumented } from '../../types/custom-elements-manifest/custom-elements-manifest-documented.type';

/**
 * A name written as it is after a dot.
 */
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/**
 * Gives the text of the JSDoc of a member of a wrapper: the description of the element's, and its deprecation.
 *
 * @param documented - What the Custom Elements Manifest tells of the member.
 * @returns The text, empty when it tells nothing.
 */
export function toDocText({ description = '', deprecated }: Omit<CustomElementsManifestDocumented, 'name'>): string {
  const tag = deprecated === undefined ? '' : `@deprecated ${deprecated === true ? '' : deprecated}`.trim();
  return [description, tag].filter(Boolean).join('\n\n');
}

/**
 * Writes the JSDoc of a member of a wrapper, on the lines before it.
 *
 * @param text - The text (see {@link toDocText}).
 * @param indent - The indentation of the member.
 * @returns The JSDoc with a line break after it, empty for an empty text.
 */
export function writeDoc(text: string, indent = ''): string {
  if (!text) {
    return '';
  }

  // Never the end of the comment inside it
  const lines = text.replaceAll('*/', '*\\/').split('\n').map(line => `${indent} * ${line}`.trimEnd());
  return `${indent}/**\n${lines.join('\n')}\n${indent} */\n`;
}

/**
 * Writes the name of a member as the key of an object or of a class: an input a host directive exposes may have a name
 * that is not an identifier (`aria-label`).
 *
 * @param name - The name.
 * @returns The key.
 */
export function toKey(name: string): string {
  return IDENTIFIER.test(name) ? name : JSON.stringify(name);
}

/**
 * Writes the name of an input or of an event as the types of the templates of Vue read it: `hint-text` is `hintText`, and
 * `aria-label` itself.
 *
 * @param name - The name.
 * @returns The name in the types of a component of Vue.
 */
export function toVueName(name: string): string {
  return name.startsWith('aria-') ? name : name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());
}

/**
 * Writes the access to a member of an object.
 *
 * @param name - The name of the member.
 * @returns The access (`.label`, `["aria-label"]`).
 */
export function toAccess(name: string): string {
  return IDENTIFIER.test(name) ? `.${name}` : `[${JSON.stringify(name)}]`;
}
