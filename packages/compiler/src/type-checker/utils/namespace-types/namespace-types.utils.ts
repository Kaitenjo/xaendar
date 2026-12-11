import type { ElementNamespace } from '../../../types/element-namespace.type';
import type { ElementEventMap } from '../../types/element-event-map.type';

/**
 * Returns the global DOM interface mapping the names of the native events of the elements of a namespace to their type.
 *
 * N.B. A type of the DOM or of TypeScript the type-check writes is read on `globalThis` (`globalThis.Event`), here and
 * wherever one is written: a template may import a symbol under the name of one (`@import { Event } from './model'`),
 * which the unqualified name would then read, typing `$event` or an element by a class of the application.
 *
 * @param namespace - The namespace of the elements.
 * @returns The event map, `globalThis.HTMLElementEventMap` for the HTML namespace.
 */
export function getEventMap(namespace: ElementNamespace): ElementEventMap {
  switch (namespace) {
    case 'svg':
      return 'globalThis.SVGElementEventMap';
    case 'mathml':
      return 'globalThis.MathMLElementEventMap';
    default:
      return 'globalThis.HTMLElementEventMap';
  }
}

/**
 * Returns the type of a native element, as the DOM declares it for its tag name in the map of its namespace, e.g.
 * `HTMLInputElement` for an `<input>` or `SVGCircleElement` for a `<circle>`. The type is inferred instead of indexed, so
 * that a tag name the map doesn't declare (an unknown element, a custom element of another library not declaring
 * itself in the map) gets the type every element of the namespace has.
 *
 * @example
 * getElementType('html', 'input');  // "(globalThis.HTMLElementTagNameMap extends { 'input': infer Type } ? Type : globalThis.HTMLElement)"
 *
 * @param namespace - The namespace of the element.
 * @param tagName - The tag name of the element.
 * @returns The type of the element.
 */
export function getElementType(namespace: ElementNamespace, tagName: string): string {
  const [tagNameMap, element] = getTagNameMap(namespace);
  return `(${tagNameMap} extends { '${tagName}': infer Type } ? Type : ${element})`;
}

/**
 * Returns the global DOM interface mapping the tag names of the elements of a namespace to their type, and the
 * interface every element of the namespace implements.
 *
 * @param namespace - The namespace of the elements.
 * @returns The tag name map and the element interface of the namespace.
 */
function getTagNameMap(namespace: ElementNamespace): [tagNameMap: string, element: string] {
  switch (namespace) {
    case 'svg':
      return ['globalThis.SVGElementTagNameMap', 'globalThis.SVGElement'];
    case 'mathml':
      return ['globalThis.MathMLElementTagNameMap', 'globalThis.MathMLElement'];
    default:
      return ['globalThis.HTMLElementTagNameMap', 'globalThis.HTMLElement'];
  }
}
