import type { ProvidersOf } from '../../types/providers-of.type';
import { defineClassProviders } from '../../utils/injector/injector.utils';

/**
 * Declares the providers of the elements of a class: each element gives their values to itself and to the nodes below
 * it, the ones of its shadow root included, creating each one the first time its token is injected. A subclass has the
 * providers of its parent classes, then its own; the provider given last wins for the same token.
 *
 * The providers belong to the class: an element holds nothing until a value of its providers is injected. A value
 * depending on the element is created by a `factory`, which receives it. The initializers among them (see
 * `provideInitializer`) are called as each element is connected, before the `connectedCallback` of the class: a
 * subclass overriding it calls `super.connectedCallback()`. Without decorators, call the decorator on the class before
 * defining it: `Provide([...])(MyElement)`, then `customElements.define(...)`.
 *
 * @template Values - The types of the values, in the order of the providers, inferred from their tokens.
 * @param providers - The providers: classes, objects naming a `token` with one of `value`, `class`, `factory` and
 *   `existing`, and initializers (see `provideInitializer`).
 * @returns The class decorator.
 * @throws A `TypeError` for a provider that is neither a class, an object with a token and one of `value`,
 *   `class`, `factory` and `existing`, nor an initializer, and for a class holding initializers already defined as a
 *   custom element, once applied.
 *
 * @example
 * ```ts
 * \@Provide([
 *   CartService,
 *   { token: API_URL, value: '/api' },
 *   { token: Logger, class: ConsoleLogger },
 *   { token: THEME, factory: () => new Signal.State<Theme>('dark') },
 *   { token: STORE, existing: CartService }
 * ])
 * class ShopPage extends HTMLElement {}
 * ```
 */
export function Provide<const Values extends readonly unknown[]>(providers: ProvidersOf<Values>): (target: abstract new (...args: never[]) => Node) => void {
  return target => defineClassProviders(target, providers);
}
