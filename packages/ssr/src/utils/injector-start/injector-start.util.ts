/**
 * The key of the function, on `globalThis`, starting the injector of a node entering its tree, which `@xaendar/di`
 * installs once initializers are given to it: the DOM of the server calls no `connectedCallback`.
 *
 * N.B. Deliberate: a key shared through the registry of the symbols, so that the server starts the injectors without
 * depending on `@xaendar/di`, which may not be in the application. Do not import it.
 */
const CONNECTED = Symbol.for('xaendar.connected');

/**
 * Starts the injector of a node of a page entering its tree, as a browser connecting it does: the document of the page,
 * whose root calls its initializers, before its components are rendered; an element of a component, whose initializers
 * are called before its `onInit`. Nothing without `@xaendar/di` or without initializers.
 *
 * @param node - The node.
 * @param run - Runs each initializer, in the runtime of the page: the ones called once a promise settled too, when the
 *   synchronous part the node starts in is over.
 * @returns What the node waits for before being rendered: for the document, the initializers of its root; for an
 *   element waiting for its injectors (`waitForConnection` of `@Provide`), its own and the ones above it. Rejected when
 *   one fails; `undefined` when there is nothing to wait for.
 * @throws What an initializer called at once throws.
 */
export function startInjector(node: object, run: <Result>(fn: () => Result) => Result): PromiseLike<void> | undefined {
  const connected = (globalThis as Record<symbol, ((node: object, run: <Result>(fn: () => Result) => Result) => PromiseLike<void> | undefined) | undefined>)[CONNECTED];
  return connected?.(node, run);
}
