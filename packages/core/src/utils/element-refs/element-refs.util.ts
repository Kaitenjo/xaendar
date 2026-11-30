/**
 * Module-private registry mapping each element a template names with an element ref (`#name`) a query looks for to
 * the name.
 */
const refs = new WeakMap<Element, string>();

/**
 * The names of the element refs the queries look for (see {@link _queryElementRef}).
 *
 * N.B. Deliberate, to save memory and time: only the elements named by a ref a query looks for are registered. A
 * template reads its refs through their variables, with no registry, and almost no ref is looked for by a query:
 * registering every named element cost each one an entry of the table, whose room is never given back, and doubled the
 * time creating the element took. A query declares the name it looks for when its class is declared (see `Query.ref`),
 * before any element of its component is rendered. Do not register every ref.
 */
const queried = new Set<string>();

/**
 * Declares that a query looks for the elements an element ref names, so that the elements named by it from now on are
 * registered (see {@link _setElementRef}).
 *
 * @param name - The name of the ref.
 */
export function _queryElementRef(name: string): void {
  queried.add(name);
}

/**
 * Registers the element ref naming an element, when a query looks for the ref, so that the query finds it.
 *
 * @param element - The element.
 * @param name - The name of the ref.
 */
export function _setElementRef(element: Element, name: string): void {
  if (queried.has(name)) {
    refs.set(element, name);
  }
}

/**
 * Gets the name of the element ref naming an element, when a query looks for the ref.
 *
 * @param element - The element.
 * @returns The name of the ref, `undefined` when no ref a query looks for names the element.
 */
export function _getElementRef(element: Element): string | undefined {
  return refs.get(element);
}
