/**
 * The key, on an element added elsewhere in the page, of the node the lookups of `@xaendar/di` go on from in place of its
 * parent; on `globalThis`, `true` once an element holds it, which lets the lookups of the applications using none leave
 * the elements alone.
 *
 * N.B. Deliberate: a key shared through the registry of the symbols, so that the packages adding the elements give the
 * services without depending on `@xaendar/di`, which may not be in the application. Do not import one from the other.
 */
const OWNER: unique symbol = Symbol.for('xaendar.owner');

/**
 * Makes an element added elsewhere in the page (the holder of a portal, a dialog, a component created in the body), and
 * what is inside it, find the services of the component showing it, as if it were in its place.
 *
 * @param element - The element.
 * @param owner - The node the services are looked up from: the place of the content in its template, or the component.
 */
export function lookUpFrom(element: Element, owner: Node): void {
  (element as unknown as Record<symbol, unknown>)[OWNER] = owner;
  (globalThis as Record<symbol, unknown>)[OWNER] = true;
}

/**
 * Tells whether the lookups of `@xaendar/di` from a node reach an element by themselves: through the parents, the hosts
 * of the shadow roots and the owners {@link lookUpFrom} gives. An element added there needs no owner, which would hide
 * from it the services given between the two.
 *
 * @param from - The node the lookups start from.
 * @param element - The element.
 * @returns Whether they do.
 */
export function looksUpThrough(from: Node, element: Element): boolean {
  // Never the property itself: a form gives in place of it its control named `parentNode`
  const { get } = Object.getOwnPropertyDescriptor(Node.prototype, 'parentNode')!;
  let node: Node | null = from;
  while (node && node !== element) {
    node = (node as Node & Record<typeof OWNER, Node | undefined>)[OWNER] ?? get!.call(node) as Node | null ?? (node instanceof ShadowRoot ? node.host : null);
  }

  return node === element;
}
