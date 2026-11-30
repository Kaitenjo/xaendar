import { isValidCustomElementName } from '@xaendar/internals';
import type { ElementNode } from '../../parser/types/nodes/element-node.type';

/**
 * Returns the name the component of an element is looked up by: the `is` attribute of a customized built-in element
 * (`copy-button` of `<button is="copy-button">`), the tag name qualified by the scope it names for an element of a
 * scope (`legacy:acme-button` of `<legacy:acme-button>`), the tag name of any other element (`my-card` of
 * `<my-card>`).
 *
 * @param element - The element.
 * @returns The selector of the component the element may be.
 */
export function getElementSelector({ tagName, is, scope }: Pick<ElementNode, 'tagName' | 'is' | 'scope'>): string {
  return scope === undefined ? is ?? tagName : `${scope}:${tagName}`;
}

/**
 * Splits a selector a template writes into the scope it names and the name it has there: `legacy:tooltip` gives
 * `['legacy', 'tooltip']`, `tooltip` gives `[undefined, 'tooltip']`.
 *
 * @param selector - The selector, of an element (see {@link getElementSelector}) or of a directive.
 * @returns The scope, `undefined` when it names none, and the name.
 */
export function splitScopedSelector(selector: string): [scope: string | undefined, name: string] {
  const colon = selector.indexOf(':');
  return colon === -1 ? [undefined, selector] : [selector.slice(0, colon), selector.slice(colon + 1)];
}

/**
 * Tells whether a selector of an element names a custom element, qualified by a scope or not (see
 * {@link getElementSelector}).
 *
 * @param selector - The selector.
 * @returns `true` for a custom element name.
 */
export function isCustomElementSelector(selector: string): boolean {
  return isValidCustomElementName(splitScopedSelector(selector)[1], false);
}
