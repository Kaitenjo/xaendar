/**
 * The key, on an element added elsewhere in the page, of the node the lookups of `@xaendar/di` go on from in place of its
 * parent; on `globalThis`, `true` once an element holds it, which lets the lookups of the applications using none leave
 * the elements alone.
 *
 * N.B. Deliberate: a key shared through the registry of the symbols, so that this package gives the services without
 * depending on `@xaendar/di`, which may not be in the application. Do not import one from the other.
 */
const OWNER = Symbol.for('xaendar.owner');

/**
 * Makes what is inside an element added elsewhere in the page (the holder of a portal, a dialog) find the services of the
 * component showing it, as if it were in its place.
 *
 * @param element - The element.
 * @param owner - The node the services are looked up from: the place of the content in its template, or the component.
 */
export function lookUpFrom(element: Element, owner: Node): void {
  (element as unknown as Record<symbol, unknown>)[OWNER] = owner;
  (globalThis as Record<symbol, unknown>)[OWNER] = true;
}
