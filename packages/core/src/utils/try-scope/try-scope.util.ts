import type { NoArgsVoidFunction } from '@xaendar/types';
import type { TryScope } from '../../models/try-scope/try-scope';
import type { _Context } from '../../types/context.type';
import type { NodeStrategy } from '../../types/node-strategy.type';

/**
 * The innermost `@try` whose content the code running now renders for the first time, `undefined` outside of them. The
 * code of the components the content creates runs in it too, as a function runs in the `try` calling it in JavaScript.
 *
 * N.B. Deliberate, to keep the bundles small: what changes inside a `@try` is in the methods of its scope, which only
 * `_try` creates, so that an application without `@try` bundles none of it. Do not import the class of the scope here
 * but for its type.
 */
let current: TryScope | undefined;

/**
 * Makes what runs next render the content of a `@try` for the first time, or none.
 *
 * @param scope - The scope of the `@try`, `undefined` for none.
 * @returns The scope of the `@try` that was running, `undefined` for none, to give back when what runs next ends.
 */
export function enterTryScope(scope: TryScope | undefined): TryScope | undefined {
  const outer = current;
  current = scope;
  return outer;
}

/**
 * Suspends the `@try`s whose content renders for the first time, for code bound to no lifecycle they hold running
 * meanwhile (a component `createComponent` creates without owner, or for an owner outside of them): the contexts it
 * creates are not collected, so a content throwing later does not clear them, and its components report their errors,
 * as the ones other code inserts. The code of an owner whose context the innermost `@try` collected stays in it, which
 * clears that context when the content throws.
 *
 * @param owner - The context of the owner of the code, `null` for none.
 * @returns The scope of the innermost `@try`, to give to {@link enterTryScope} when the code ends.
 */
export function suspendTryScope(owner: _Context | null): TryScope | undefined {
  return owner !== null && current?.contexts.includes(owner) ? current : enterTryScope(undefined);
}

/**
 * Tells whether the code running now is in the first render of the content of a `@try`.
 *
 * @returns `true` inside one.
 */
export function isInTryScope(): boolean {
  return current !== undefined;
}

/**
 * Collects a context created in the first render of the content of a `@try` (see `TryScope.collect`).
 *
 * @param context - The context.
 */
export function captureContext(context: _Context): void {
  current?.collect(context);
}

/**
 * Creates the element of a custom element already defined in the content of a `@try`, which catches the error of its
 * constructor (see `TryScope.createElement`).
 *
 * @param tagName - The tag name of the element.
 * @param is - The selector of the customized built-in element the element is, `undefined` for any other element.
 * @param registry - The registry of the scope the element is created in, `undefined` for the global one.
 * @returns The element, `undefined` outside of any `@try` and when no class is defined for it.
 * @throws The error of the constructor of the custom element.
 */
export function createElementInTry(tagName: string, is: string | undefined, registry: CustomElementRegistry | undefined): HTMLElement | undefined {
  return current?.createElement(tagName, is, registry);
}

/**
 * Mounts the element of a template with the strategy getting its nodes. Inside a `@try`, the error of the component
 * the element is, connected by the insertion, is thrown here once the element is inserted (see `TryScope.mount`).
 *
 * N.B. Deliberate, to save memory: it receives what mounting needs, instead of an arrow mounting the element, which every
 * element of a template would create. Do not pass a closure.
 *
 * @param nodeStrategy - The strategy the element was got with, which mounts it.
 * @param element - The element.
 * @param parentNode - The node the element is inserted into.
 * @param anchor - The node the element is inserted before, `null` to append it.
 * @throws The error of the connection of the component, inside a `@try`.
 */
export function connectChild(nodeStrategy: NodeStrategy, element: Element, parentNode: Element, anchor: Comment | null): void {
  current ? current.mount(nodeStrategy, element, parentNode, anchor) : nodeStrategy.mount(element, parentNode, anchor);
}

/**
 * Runs the connection of a component. Mounted by a template inside a `@try` (see {@link connectChild}), its error is
 * handed to the template, which throws it; otherwise it is thrown, and the browser reports it (see `TryScope.connect`).
 *
 * @param connect - Connects the component.
 * @throws The error of the connection of a component no template mounts inside a `@try`.
 */
export function runConnection(connect: NoArgsVoidFunction): void {
  current ? current.connect(connect) : connect();
}
