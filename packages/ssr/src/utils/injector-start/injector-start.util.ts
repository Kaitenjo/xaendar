/**
 * The key of the function, on `globalThis`, starting the injector of a node entering its tree, which `@xaendar/di`
 * installs once initializers are given to it: the DOM of the server calls no `connectedCallback`.
 *
 * N.B. Deliberate: a key shared through the registry of the symbols, so that the server starts the injectors without
 * depending on `@xaendar/di`, which may not be in the application. Do not import it.
 */
const CONNECTED = Symbol.for('xaendar.connected');

/**
 * The key of the function, on `globalThis`, disposing of what the providers of a node created, which `@xaendar/di`
 * installs (see {@link CONNECTED}).
 */
const DISPOSED = Symbol.for('xaendar.disposed');

/**
 * Starts the injector of a node of a page entering its tree, as a browser connecting it does: the document of the page,
 * whose root calls its initializers, before its components are rendered; an element of a component, whose initializers
 * are called before its `onInit`. Nothing without `@xaendar/di` or without initializers.
 *
 * @param node - The node.
 * @param run - Runs each initializer, in the runtime of the page: the ones called once a promise settled too, when the
 *   synchronous part the node starts in is over.
 * @returns What the node waits for before being rendered: for the document, the initializers of its root; for an
 *   element waiting for its injectors (`waitForInitializers` of `@xaendar/di`), its own and the ones above it. Rejected when
 *   one fails; `undefined` when there is nothing to wait for.
 * @throws What an initializer called at once throws.
 */
export function startInjector(node: object, run: <Result>(fn: () => Result) => Result): PromiseLike<void> | undefined {
  const connected = (globalThis as Record<symbol, ((node: object, run: <Result>(fn: () => Result) => Result) => PromiseLike<void> | undefined) | undefined>)[CONNECTED];
  return connected?.(node, run);
}

/**
 * Disposes of what the providers of the nodes of a page created, once it is written, as a browser destroying its
 * components does: the elements of its components, the last first, then its document, whose root goes with it. What a
 * `[Symbol.dispose]()` throws is written with `console.error`, the page being written. Nothing without `@xaendar/di`.
 *
 * @param elements - The elements of the components whose injector started.
 * @param document - The document of the page.
 */
export function disposeInjectors(elements: readonly object[], document: object): void {
  const disposed = (globalThis as Record<symbol, ((node: object) => void) | undefined>)[DISPOSED];
  if (!disposed) {
    return;
  }

  for (let i = elements.length - 1; i >= -1; i--) {
    try {
      disposed(i < 0 ? document : elements[i]);
    } catch (error) {
      console.error(error);
    }
  }
}
